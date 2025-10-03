import { type Product, type AnalysisResult, type ProductImage, type User, type UserSession, type SmsVerification, products, analysisResults, productImages, users, userSessions, smsVerifications } from "@shared/schema";
import * as fs from 'fs';
import * as path from 'path';
import { fuzzyMatch, generateSearchVariations } from './utils/transliteration';
import { calculateCombinedSimilarity, isDuplicateProduct } from './utils/similarity';
import { db } from "./db";
import { eq, ilike, or, sql, inArray } from "drizzle-orm";

export interface IStorage {
  // Product methods
  getAllProducts(): Promise<Product[]>;
  getAllProductsIncludingMedicines(): Promise<Product[]>; // For medicine detection only
  getProductsCount(): Promise<number>;
  searchProducts(query: string): Promise<Product[]>;
  getProductById(id: string): Promise<Product | undefined>;
  addProduct(product: Product): Promise<Product>;
  findSimilarProducts(
    productName: string, 
    threshold?: number,
    productComposition?: string
  ): Promise<Array<{ product: Product; nameSimilarity: number; compositionSimilarity?: number }>>;
  
  // Analysis methods
  saveAnalysisResult(result: AnalysisResult): Promise<AnalysisResult>;
  getAnalysisResult(productId: string): Promise<AnalysisResult | undefined>;
  
  // Product Image methods
  saveProductImage(image: Omit<ProductImage, 'id' | 'createdAt'>): Promise<ProductImage>;
  getProductImages(productId: string): Promise<ProductImage[]>;
  getAllProductImages(): Promise<ProductImage[]>;
  getProductImageById(imageId: string): Promise<ProductImage | undefined>;
  getBestProductImage(productId: string): Promise<ProductImage | undefined>;
  getBestProductImages(productIds: string[]): Promise<Map<string, ProductImage>>;
  updateProductBestImage(productId: string, imageId: string): Promise<void>;
  deleteProductImage(imageId: string): Promise<void>;
  updateImageProcessingStatus(imageId: string, status: string, errorMessage: string | null): Promise<void>;
  updateImageAfterProcessing(imageId: string, data: { imageUrl: string; matchScore: number; processingStatus: string; errorMessage: string | null }): Promise<void>;
  
  // User auth methods
  createUser(user: Omit<User, 'id' | 'createdAt' | 'lastLoginAt'>): Promise<User>;
  getUserById(userId: string): Promise<User | undefined>;
  getUserByEmail(email: string): Promise<User | undefined>;
  getUserByPhone(phoneNumber: string): Promise<User | undefined>;
  updateUserLastLogin(userId: string): Promise<void>;
  updateUserSubscription(userId: string, tier: string, expiresAt: Date | null): Promise<void>;
  updateUserPhoneVerification(userId: string, phoneVerified: number): Promise<void>;
  deleteUser(userId: string): Promise<void>;
  
  // Session methods
  createSession(session: Omit<UserSession, 'id' | 'createdAt'>): Promise<UserSession>;
  getSessionByToken(token: string): Promise<UserSession | undefined>;
  deleteSession(sessionId: string): Promise<void>;
  
  // SMS verification methods
  createSmsVerification(verification: Omit<SmsVerification, 'id' | 'createdAt'>): Promise<SmsVerification>;
  getSmsVerificationByPhone(phoneNumber: string): Promise<SmsVerification | undefined>;
  updateSmsVerificationAttempts(verificationId: string, attempts: number): Promise<void>;
  markSmsVerificationAsVerified(verificationId: string): Promise<void>;
}

export class MemStorage implements IStorage {
  private products: Map<string, Product>;
  private analysisResults: Map<string, AnalysisResult>;

  constructor() {
    this.products = new Map();
    this.analysisResults = new Map();
    this.loadProducts();
  }

  private loadProducts() {
    try {
      const productsPath = path.join(process.cwd(), 'server', 'data', 'products.json');
      const data = fs.readFileSync(productsPath, 'utf-8');
      const products: Product[] = JSON.parse(data);
      products.forEach(product => {
        this.products.set(product.id, product);
      });
      console.log(`Loaded ${products.length} products into memory`);
    } catch (error) {
      console.error('Failed to load products:', error);
    }
  }

  async getAllProducts(): Promise<Product[]> {
    // Filter out medicines (isMedicine = 1), only return supplements
    return Array.from(this.products.values())
      .filter(p => p.isMedicine === 0)
      .sort((a, b) => 
        a.name.localeCompare(b.name, 'bg-BG', { sensitivity: 'base' })
      );
  }

  async getAllProductsIncludingMedicines(): Promise<Product[]> {
    // Return ALL products including medicines (for medicine detection only)
    return Array.from(this.products.values())
      .sort((a, b) => 
        a.name.localeCompare(b.name, 'bg-BG', { sensitivity: 'base' })
      );
  }

  async getProductsCount(): Promise<number> {
    // Count only supplements (exclude medicines)
    return Array.from(this.products.values()).filter(p => p.isMedicine === 0).length;
  }

  async searchProducts(query: string): Promise<Product[]> {
    // Filter out medicines from search results
    const products = Array.from(this.products.values()).filter(p => p.isMedicine === 0);
    
    // Generate all search variations with transliteration
    const queryVariations = generateSearchVariations(query);
    
    // Score and filter products
    const scoredProducts = products.map(product => {
      let score = 0;
      
      // Check name (highest priority)
      if (fuzzyMatch(query, product.name)) {
        score += 100;
      }
      
      // Check search terms
      for (const term of product.searchTerms) {
        if (fuzzyMatch(query, term)) {
          score += 50;
          break;
        }
      }
      
      // Check composition (lower priority)
      if (fuzzyMatch(query, product.composition)) {
        score += 25;
      }
      
      // Exact substring matches get bonus
      const normalizedQuery = query.toLowerCase();
      if (product.name.toLowerCase().includes(normalizedQuery)) score += 50;
      
      return { product, score };
    });
    
    // Return products with score > 0, sorted by score (descending)
    return scoredProducts
      .filter(({ score }) => score > 0)
      .sort((a, b) => b.score - a.score)
      .map(({ product }) => product);
  }

  async getProductById(id: string): Promise<Product | undefined> {
    return this.products.get(id);
  }

  async addProduct(product: Product): Promise<Product> {
    this.products.set(product.id, product);
    return product;
  }

  async findSimilarProducts(
    productName: string, 
    threshold = 0.92,
    productComposition?: string
  ): Promise<Array<{ product: Product; nameSimilarity: number; compositionSimilarity?: number }>> {
    const allProducts = Array.from(this.products.values()).filter(p => p.isMedicine === 0);
    const similarProducts: Array<{ product: Product; nameSimilarity: number; compositionSimilarity?: number }> = [];

    for (const product of allProducts) {
      if (productComposition) {
        // Use composition-aware duplicate detection
        const result = isDuplicateProduct(
          productName,
          productComposition,
          product.name,
          product.composition,
          threshold
        );
        
        // Only include if it's actually a duplicate (name + composition match)
        if (result.isDuplicate) {
          similarProducts.push({ 
            product, 
            nameSimilarity: result.nameSimilarity,
            compositionSimilarity: result.compositionSimilarity 
          });
        }
      } else {
        // Fallback to name-only comparison (for /api/products/duplicates?name=XXX queries)
        const nameSimilarity = calculateCombinedSimilarity(productName, product.name);
        
        if (nameSimilarity >= threshold) {
          similarProducts.push({ product, nameSimilarity });
        }
      }
    }

    return similarProducts.sort((a, b) => b.nameSimilarity - a.nameSimilarity);
  }

  async saveAnalysisResult(result: AnalysisResult): Promise<AnalysisResult> {
    this.analysisResults.set(result.productId, result);
    return result;
  }

  async getAnalysisResult(productId: string): Promise<AnalysisResult | undefined> {
    return this.analysisResults.get(productId);
  }

  // Product Image methods (stub - not used in production)
  async saveProductImage(image: Omit<ProductImage, 'id' | 'createdAt'>): Promise<ProductImage> {
    throw new Error("Image storage not supported in MemStorage");
  }

  async getProductImages(productId: string): Promise<ProductImage[]> {
    return [];
  }

  async getAllProductImages(): Promise<ProductImage[]> {
    return [];
  }

  async getBestProductImage(productId: string): Promise<ProductImage | undefined> {
    return undefined;
  }

  async getBestProductImages(productIds: string[]): Promise<Map<string, ProductImage>> {
    return new Map();
  }

  async updateProductBestImage(productId: string, imageId: string): Promise<void> {
    // No-op
  }

  async getProductImageById(imageId: string): Promise<ProductImage | undefined> {
    return undefined;
  }

  async deleteProductImage(imageId: string): Promise<void> {
    // No-op
  }

  async updateImageProcessingStatus(imageId: string, status: string, errorMessage: string | null): Promise<void> {
    // No-op
  }

  async updateImageAfterProcessing(imageId: string, data: { imageUrl: string; matchScore: number; processingStatus: string; errorMessage: string | null }): Promise<void> {
    // No-op
  }
  
  // User auth methods (stub - not used in production)
  async createUser(user: Omit<User, 'id' | 'createdAt' | 'lastLoginAt'>): Promise<User> {
    throw new Error("User auth not supported in MemStorage");
  }
  
  async getUserById(userId: string): Promise<User | undefined> {
    return undefined;
  }
  
  async getUserByEmail(email: string): Promise<User | undefined> {
    return undefined;
  }
  
  async getUserByPhone(phoneNumber: string): Promise<User | undefined> {
    return undefined;
  }
  
  async updateUserLastLogin(userId: string): Promise<void> {
    // No-op
  }
  
  async updateUserSubscription(userId: string, tier: string, expiresAt: Date | null): Promise<void> {
    // No-op
  }
  
  async updateUserPhoneVerification(userId: string, phoneVerified: number): Promise<void> {
    // No-op
  }
  
  async deleteUser(userId: string): Promise<void> {
    // No-op
  }
  
  // Session methods (stub)
  async createSession(session: Omit<UserSession, 'id' | 'createdAt'>): Promise<UserSession> {
    throw new Error("Sessions not supported in MemStorage");
  }
  
  async getSessionByToken(token: string): Promise<UserSession | undefined> {
    return undefined;
  }
  
  async deleteSession(sessionId: string): Promise<void> {
    // No-op
  }
  
  // SMS verification methods (stub)
  async createSmsVerification(verification: Omit<SmsVerification, 'id' | 'createdAt'>): Promise<SmsVerification> {
    throw new Error("SMS verification not supported in MemStorage");
  }
  
  async getSmsVerificationByPhone(phoneNumber: string): Promise<SmsVerification | undefined> {
    return undefined;
  }
  
  async updateSmsVerificationAttempts(verificationId: string, attempts: number): Promise<void> {
    // No-op
  }
  
  async markSmsVerificationAsVerified(verificationId: string): Promise<void> {
    // No-op
  }
}

export class PostgreStorage implements IStorage {
  async getAllProducts(): Promise<Product[]> {
    // Filter out medicines (isMedicine = 1), only return supplements
    const allProducts = await db.select().from(products).where(eq(products.isMedicine, 0));
    // Sort in JavaScript using locale-aware case-insensitive comparison (bg-BG)
    // This ensures Cyrillic characters come before Latin, as expected in Bulgarian locale
    return allProducts.sort((a, b) => 
      a.name.localeCompare(b.name, 'bg-BG', { sensitivity: 'base' })
    );
  }

  async getAllProductsIncludingMedicines(): Promise<Product[]> {
    // Return ALL products including medicines (for medicine detection only)
    const allProducts = await db.select().from(products);
    // Sort in JavaScript using locale-aware case-insensitive comparison (bg-BG)
    return allProducts.sort((a, b) => 
      a.name.localeCompare(b.name, 'bg-BG', { sensitivity: 'base' })
    );
  }

  async getProductsCount(): Promise<number> {
    // Count only supplements (exclude medicines)
    const result = await db.select({ count: sql<number>`count(*)::int` }).from(products).where(eq(products.isMedicine, 0));
    return Number(result[0]?.count) || 0;
  }

  async searchProducts(query: string): Promise<Product[]> {
    const normalizedQuery = query.toLowerCase();
    
    // Get all products (excluding medicines)
    const allProducts = await db.select().from(products).where(eq(products.isMedicine, 0));
    
    // Score and filter products using same logic as MemStorage
    const scoredProducts = allProducts.map((product: Product) => {
      let score = 0;
      
      // Check name (highest priority)
      if (fuzzyMatch(query, product.name)) {
        score += 100;
      }
      
      // Check search terms
      for (const term of product.searchTerms) {
        if (fuzzyMatch(query, term)) {
          score += 50;
          break;
        }
      }
      
      // Check composition (lower priority)
      if (fuzzyMatch(query, product.composition)) {
        score += 25;
      }
      
      // Exact substring matches get bonus
      if (product.name.toLowerCase().includes(normalizedQuery)) score += 50;
      
      return { product, score };
    });
    
    // Return products with score > 0, sorted by score (descending)
    return scoredProducts
      .filter(({ score }: { score: number }) => score > 0)
      .sort((a: { score: number }, b: { score: number }) => b.score - a.score)
      .map(({ product }: { product: Product }) => product);
  }

  async getProductById(id: string): Promise<Product | undefined> {
    const result = await db.select().from(products).where(eq(products.id, id));
    return result[0];
  }

  async addProduct(product: Product): Promise<Product> {
    const result = await db.insert(products).values(product).returning();
    return result[0];
  }

  async findSimilarProducts(
    productName: string, 
    threshold = 0.92,
    productComposition?: string
  ): Promise<Array<{ product: Product; nameSimilarity: number; compositionSimilarity?: number }>> {
    // Get all products (excluding medicines)
    const allProducts = await db.select().from(products).where(eq(products.isMedicine, 0));
    const similarProducts: Array<{ product: Product; nameSimilarity: number; compositionSimilarity?: number }> = [];

    for (const product of allProducts) {
      if (productComposition) {
        // Use composition-aware duplicate detection
        const result = isDuplicateProduct(
          productName,
          productComposition,
          product.name,
          product.composition,
          threshold
        );
        
        // Only include if it's actually a duplicate (name + composition match)
        if (result.isDuplicate) {
          similarProducts.push({ 
            product, 
            nameSimilarity: result.nameSimilarity,
            compositionSimilarity: result.compositionSimilarity 
          });
        }
      } else {
        // Fallback to name-only comparison (for /api/products/duplicates?name=XXX queries)
        const nameSimilarity = calculateCombinedSimilarity(productName, product.name);
        
        if (nameSimilarity >= threshold) {
          similarProducts.push({ product, nameSimilarity });
        }
      }
    }

    return similarProducts.sort((a, b) => b.nameSimilarity - a.nameSimilarity);
  }

  async saveAnalysisResult(result: AnalysisResult): Promise<AnalysisResult> {
    const inserted = await db.insert(analysisResults).values(result).returning();
    return inserted[0];
  }

  async getAnalysisResult(productId: string): Promise<AnalysisResult | undefined> {
    const result = await db.select().from(analysisResults).where(eq(analysisResults.productId, productId));
    return result[0];
  }

  // Product Image methods
  async saveProductImage(image: Omit<ProductImage, 'id' | 'createdAt'>): Promise<ProductImage> {
    const inserted = await db.insert(productImages).values({
      productId: image.productId,
      ocrText: image.ocrText,
      matchScore: image.matchScore,
      imageUrl: image.imageUrl,
      originalImageUrl: image.originalImageUrl,
      width: image.width,
      height: image.height,
      sizeBytes: image.sizeBytes,
      phash64: image.phash64,
      hashMethod: image.hashMethod,
      hashVersion: image.hashVersion,
      qualityScore: image.qualityScore
    }).returning();
    return inserted[0];
  }

  async getProductImages(productId: string): Promise<ProductImage[]> {
    return await db.select().from(productImages).where(eq(productImages.productId, productId));
  }

  async getAllProductImages(): Promise<ProductImage[]> {
    return await db.select().from(productImages);
  }

  async getBestProductImage(productId: string): Promise<ProductImage | undefined> {
    const product = await this.getProductById(productId);
    if (!product?.bestImageId) {
      return undefined;
    }
    
    const result = await db.select().from(productImages).where(eq(productImages.id, product.bestImageId));
    return result[0];
  }

  async getBestProductImages(productIds: string[]): Promise<Map<string, ProductImage>> {
    if (productIds.length === 0) {
      return new Map();
    }
    
    // Get all products with their best image IDs in one query
    const productsData = await db.select({
      id: products.id,
      bestImageId: products.bestImageId
    }).from(products).where(inArray(products.id, productIds));
    
    // Get image IDs that are not null
    const imageIds = productsData
      .filter(p => p.bestImageId)
      .map(p => p.bestImageId!);
    
    if (imageIds.length === 0) {
      return new Map();
    }
    
    // Fetch all images in one query
    const images = await db.select()
      .from(productImages)
      .where(inArray(productImages.id, imageIds));
    
    // Create a map of imageId -> image
    const imageMap = new Map(images.map(img => [img.id, img]));
    
    // Map productId -> image
    const result = new Map<string, ProductImage>();
    productsData.forEach(p => {
      if (p.bestImageId) {
        const image = imageMap.get(p.bestImageId);
        if (image) {
          result.set(p.id, image);
        }
      }
    });
    
    return result;
  }

  async updateProductBestImage(productId: string, imageId: string): Promise<void> {
    await db.update(products)
      .set({ bestImageId: imageId })
      .where(eq(products.id, productId));
  }

  async getProductImageById(imageId: string): Promise<ProductImage | undefined> {
    const result = await db.select().from(productImages).where(eq(productImages.id, imageId));
    return result[0];
  }

  async deleteProductImage(imageId: string): Promise<void> {
    await db.delete(productImages).where(eq(productImages.id, imageId));
  }

  async updateImageProcessingStatus(imageId: string, status: string, errorMessage: string | null): Promise<void> {
    await db.update(productImages)
      .set({ 
        processingStatus: status,
        errorMessage 
      })
      .where(eq(productImages.id, imageId));
  }

  async updateImageAfterProcessing(imageId: string, data: { imageUrl: string; matchScore: number; processingStatus: string; errorMessage: string | null }): Promise<void> {
    await db.update(productImages)
      .set({
        imageUrl: data.imageUrl,
        matchScore: data.matchScore,
        processingStatus: data.processingStatus,
        errorMessage: data.errorMessage
      })
      .where(eq(productImages.id, imageId));
  }
  
  // User auth methods
  async createUser(user: Omit<User, 'id' | 'createdAt' | 'lastLoginAt'>): Promise<User> {
    const result = await db.insert(users).values(user).returning();
    return result[0];
  }
  
  async getUserById(userId: string): Promise<User | undefined> {
    const result = await db.select().from(users).where(eq(users.id, userId));
    return result[0];
  }
  
  async getUserByEmail(email: string): Promise<User | undefined> {
    const result = await db.select().from(users).where(eq(users.email, email));
    return result[0];
  }
  
  async getUserByPhone(phoneNumber: string): Promise<User | undefined> {
    const result = await db.select().from(users).where(eq(users.phoneNumber, phoneNumber));
    return result[0];
  }
  
  async updateUserLastLogin(userId: string): Promise<void> {
    await db.update(users)
      .set({ lastLoginAt: new Date() })
      .where(eq(users.id, userId));
  }
  
  async updateUserSubscription(userId: string, tier: string, expiresAt: Date | null): Promise<void> {
    await db.update(users)
      .set({ 
        subscriptionTier: tier,
        subscriptionExpiresAt: expiresAt
      })
      .where(eq(users.id, userId));
  }
  
  async updateUserPhoneVerification(userId: string, phoneVerified: number): Promise<void> {
    await db.update(users)
      .set({ phoneVerified })
      .where(eq(users.id, userId));
  }
  
  async deleteUser(userId: string): Promise<void> {
    await db.delete(users).where(eq(users.id, userId));
  }
  
  // Session methods
  async createSession(session: Omit<UserSession, 'id' | 'createdAt'>): Promise<UserSession> {
    const result = await db.insert(userSessions).values(session).returning();
    return result[0];
  }
  
  async getSessionByToken(token: string): Promise<UserSession | undefined> {
    const result = await db.select().from(userSessions).where(eq(userSessions.sessionToken, token));
    return result[0];
  }
  
  async deleteSession(sessionId: string): Promise<void> {
    await db.delete(userSessions).where(eq(userSessions.id, sessionId));
  }
  
  // SMS verification methods
  async createSmsVerification(verification: Omit<SmsVerification, 'id' | 'createdAt'>): Promise<SmsVerification> {
    const result = await db.insert(smsVerifications).values(verification).returning();
    return result[0];
  }
  
  async getSmsVerificationByPhone(phoneNumber: string): Promise<SmsVerification | undefined> {
    const result = await db.select()
      .from(smsVerifications)
      .where(eq(smsVerifications.phoneNumber, phoneNumber))
      .orderBy(sql`${smsVerifications.createdAt} DESC`)
      .limit(1);
    return result[0];
  }
  
  async updateSmsVerificationAttempts(verificationId: string, attempts: number): Promise<void> {
    await db.update(smsVerifications)
      .set({ attemptsCount: attempts })
      .where(eq(smsVerifications.id, verificationId));
  }
  
  async markSmsVerificationAsVerified(verificationId: string): Promise<void> {
    await db.update(smsVerifications)
      .set({ verified: 1 })
      .where(eq(smsVerifications.id, verificationId));
  }

  async searchProductsByImageHash(queryHash: string, maxDistance: number = 8): Promise<Array<{
    product: Product;
    image: ProductImage;
    distance: number;
  }>> {
    // Import Hamming distance function
    const { hammingDistance } = await import('./utils/image-hashing');
    
    // Get all product images with hashes
    const allImages = await db.select().from(productImages).where(sql`phash64 IS NOT NULL`);
    
    const matches: Array<{ product: Product; image: ProductImage; distance: number }> = [];
    
    for (const image of allImages) {
      if (image.phash64) {
        const distance = hammingDistance(queryHash, image.phash64);
        
        if (distance <= maxDistance) {
          // Get associated product
          const product = await this.getProductById(image.productId);
          if (product) {
            matches.push({ product, image, distance });
          }
        }
      }
    }
    
    // Sort by distance (closest first)
    return matches.sort((a, b) => a.distance - b.distance);
  }
}

export const storage = new PostgreStorage();
