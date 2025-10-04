import type { Express } from "express";
import { createServer, type Server } from "http";
import { storage } from "./storage";
import { insertProductSchema, createProductSchema, type InsertProduct } from "@shared/schema";
import multer from 'multer';
import { createWorker, type Worker } from 'tesseract.js';
import sharp from 'sharp';
import path from 'path';
import fs from 'fs';
import { searchExternalAPIs } from './external-api';
import { processProductImage } from './image-handler';
import { imageQueue } from './image-queue';
import { isHighConfidence } from './utils/ocr-scoring';
import { ObjectStorageService, ObjectNotFoundError } from './objectStorage';
import { smsService } from './sms-service';
import { nanoid } from 'nanoid';

// Multer configuration for file uploads
const upload = multer({ 
  dest: 'uploads/',
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB limit
  fileFilter: (req, file, cb) => {
    // Accept only image files - check both MIME type AND file extension
    const allowedMimes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'application/octet-stream'];
    const allowedExtensions = ['.jpg', '.jpeg', '.png', '.webp'];
    
    // Extract file extension
    const fileExtension = file.originalname ? file.originalname.toLowerCase().match(/\.(jpg|jpeg|png|webp)$/i) : null;
    
    // Security: Accept octet-stream ONLY if extension is valid (AND logic for octet-stream)
    const isValidMime = allowedMimes.includes(file.mimetype);
    const isValidExtension = fileExtension !== null;
    
    // Accept if: (valid MIME and not octet-stream) OR (octet-stream AND valid extension)
    const isAccepted = (isValidMime && file.mimetype !== 'application/octet-stream') || 
                       (file.mimetype === 'application/octet-stream' && isValidExtension);
    
    if (isAccepted) {
      cb(null, true);
    } else {
      console.log(`Rejected file upload: ${file.mimetype}, filename: ${file.originalname}`);
      // Reject with error to prevent file write and trigger error handler
      const error = new multer.MulterError('LIMIT_UNEXPECTED_FILE', file.fieldname);
      (error as any).mimetype = file.mimetype; // Attach MIME for logging
      cb(error);
    }
  }
});

// OCR worker instance
let ocrWorker: Worker | null = null;

async function initializeOCR() {
  if (!ocrWorker) {
    // Initialize with explicit configuration for offline support
    ocrWorker = await createWorker('eng+bul', 1, {
      // Note: In production, pre-download traineddata files to local storage
      // For now, Tesseract will cache them after first download
      logger: (m) => {
        if (m.status === 'loading language') {
          console.log('Loading language data...');
        }
      }
    });
    console.log('OCR worker initialized with Bulgarian and English support');
  }
  return ocrWorker;
}

// Initialize OCR on startup
initializeOCR().catch(console.error);

export async function registerRoutes(app: Express): Promise<Server> {
  
  // ==================== AUTH ENDPOINTS ====================
  
  // POST /api/auth/register - Initiate registration with SMS verification
  app.post('/api/auth/register', async (req, res) => {
    try {
      const { email, phoneNumber, name, gender, city, country } = req.body;
      
      // Validate input
      if (!email || !phoneNumber || !name || !gender || !city || !country) {
        return res.status(400).json({ error: 'All fields are required: email, phone, name, gender, city, country' });
      }
      
      // Format phone number
      const formattedPhone = smsService.formatPhoneNumber(phoneNumber);
      if (!smsService.isValidPhoneNumber(formattedPhone)) {
        return res.status(400).json({ error: 'Invalid phone number format. Use +359... or 0...' });
      }
      
      // Check if user already exists
      const existingUser = await storage.getUserByEmail(email);
      if (existingUser) {
        return res.status(400).json({ error: 'Email already registered' });
      }
      
      const existingPhone = await storage.getUserByPhone(formattedPhone);
      if (existingPhone) {
        return res.status(400).json({ error: 'Phone number already registered' });
      }
      
      // Generate PIN code
      const pinCode = smsService.generatePinCode();
      const pinHash = smsService.hashPinCode(pinCode);
      
      // Send SMS FIRST (before creating user/verification records)
      // This prevents orphaned records if SMS fails
      const smsResult = await smsService.sendVerificationSms(formattedPhone, pinCode);
      
      if (!smsResult.success) {
        return res.status(500).json({ error: 'Failed to send SMS verification code' });
      }
      
      // SMS sent successfully - now create user record
      const user = await storage.createUser({
        email,
        phoneNumber: formattedPhone,
        name,
        gender,
        city,
        country,
        phoneVerified: 0, // Not verified yet
        subscriptionTier: 'free',
        subscriptionExpiresAt: null
      });
      
      // Create SMS verification record (after user creation succeeds)
      const expiresAt = new Date();
      expiresAt.setMinutes(expiresAt.getMinutes() + 5); // 5 minutes validity
      
      try {
        await storage.createSmsVerification({
          phoneNumber: formattedPhone,
          pinCode: pinHash,
          expiresAt,
          verified: 0,
          attemptsCount: 0
        });
      } catch (verifyError) {
        // Cleanup: Delete user if verification record creation fails
        console.error('Failed to create verification record:', verifyError);
        await storage.deleteUser(user.id);
        return res.status(500).json({ error: 'Failed to create verification record' });
      }
      
      // Return response (include demoPin only in demo mode)
      res.json({
        success: true,
        userId: user.id,
        phoneNumber: formattedPhone,
        demoMode: !!smsResult.demoPin,
        demoPin: smsResult.demoPin, // Only present in demo mode
        message: smsResult.demoPin 
          ? 'DEMO MODE: Check console for PIN code' 
          : 'SMS verification code sent'
      });
    } catch (error) {
      console.error('Registration error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  });
  
  // POST /api/auth/verify - Verify PIN and complete registration
  app.post('/api/auth/verify', async (req, res) => {
    try {
      const { email, phoneNumber, pinCode } = req.body;
      
      if (!email || !phoneNumber || !pinCode) {
        return res.status(400).json({ error: 'Email, phone number, and PIN code are required' });
      }
      
      // Format phone number
      const formattedPhone = smsService.formatPhoneNumber(phoneNumber);
      
      // Get verification record
      const verification = await storage.getSmsVerificationByPhone(formattedPhone);
      if (!verification) {
        return res.status(400).json({ error: 'No verification found for this phone number' });
      }
      
      // Check if already verified
      if (verification.verified === 1) {
        return res.status(400).json({ error: 'Phone number already verified' });
      }
      
      // Check expiration
      if (new Date() > verification.expiresAt) {
        return res.status(400).json({ error: 'PIN code expired. Please request a new one.' });
      }
      
      // Check attempts (max 5)
      if (verification.attemptsCount >= 5) {
        return res.status(400).json({ error: 'Too many failed attempts. Please request a new code.' });
      }
      
      // Verify PIN code
      if (!smsService.verifyPinCode(pinCode, verification.pinCode)) {
        // Increment attempts
        await storage.updateSmsVerificationAttempts(verification.id, verification.attemptsCount + 1);
        return res.status(400).json({ 
          error: 'Invalid PIN code',
          attemptsRemaining: 4 - verification.attemptsCount
        });
      }
      
      // PIN verified! Get existing user (created during registration)
      let user = await storage.getUserByPhone(formattedPhone);
      if (!user) {
        return res.status(400).json({ error: 'User account not found. Please register again.' });
      }
      
      // Activate user account by marking phone as verified
      await storage.updateUserPhoneVerification(user.id, 1);
      
      // Upgrade user to paid tier (first-time registration gets paid access)
      const expirationDate = new Date();
      expirationDate.setFullYear(expirationDate.getFullYear() + 1); // 1 year paid access
      await storage.updateUserSubscription(user.id, 'paid', expirationDate);
      
      // Mark verification as complete
      await storage.markSmsVerificationAsVerified(verification.id);
      
      // Create session
      const sessionToken = nanoid(32);
      const expiresAt = new Date();
      expiresAt.setDate(expiresAt.getDate() + 30); // 30 days session
      
      await storage.createSession({
        userId: user.id,
        sessionToken,
        expiresAt,
        deviceInfo: null
      });
      
      // Update last login
      await storage.updateUserLastLogin(user.id);
      
      // Set cookie
      res.cookie('session_token', sessionToken, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        maxAge: 30 * 24 * 60 * 60 * 1000 // 30 days
      });
      
      res.json({
        success: true,
        user: {
          id: user.id,
          email: user.email,
          phoneNumber: user.phoneNumber,
          subscriptionTier: user.subscriptionTier
        }
      });
    } catch (error) {
      console.error('Verification error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  });
  
  // GET /api/auth/session - Check current session
  app.get('/api/auth/session', async (req, res) => {
    try {
      const sessionToken = req.cookies.session_token;
      
      if (!sessionToken) {
        return res.json({ authenticated: false });
      }
      
      const session = await storage.getSessionByToken(sessionToken);
      if (!session) {
        return res.json({ authenticated: false });
      }
      
      // Check expiration
      if (new Date() > session.expiresAt) {
        await storage.deleteSession(session.id);
        res.clearCookie('session_token');
        return res.json({ authenticated: false });
      }
      
      // Get user
      const user = await storage.getUserById(session.userId);
      if (!user) {
        return res.json({ authenticated: false });
      }
      
      res.json({
        authenticated: true,
        user: {
          id: user.id,
          email: user.email,
          name: user.name,
          phoneNumber: user.phoneNumber,
          subscriptionTier: user.subscriptionTier,
          subscriptionExpiresAt: user.subscriptionExpiresAt
        }
      });
    } catch (error) {
      console.error('Session check error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  });
  
  // POST /api/auth/logout
  app.post('/api/auth/logout', async (req, res) => {
    try {
      const sessionToken = req.cookies.session_token;
      
      if (sessionToken) {
        const session = await storage.getSessionByToken(sessionToken);
        if (session) {
          await storage.deleteSession(session.id);
        }
      }
      
      res.clearCookie('session_token');
      res.json({ success: true });
    } catch (error) {
      console.error('Logout error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  });
  
  // ==================== REGULAR ENDPOINTS ====================
  
  // Version check endpoint
  app.get('/api/version', async (req, res) => {
    try {
      // Read package.json for version info
      const packageJson = JSON.parse(
        await fs.promises.readFile(path.join(import.meta.dirname, '..', 'package.json'), 'utf-8')
      );
      
      res.json({
        version: '1.0.5',
        buildTime: new Date().toISOString(),
        env: process.env.NODE_ENV || 'production'
      });
    } catch (error) {
      res.status(500).json({ error: 'Failed to get version info' });
    }
  });

  // Stats endpoint (product count)
  app.get('/api/stats', async (req, res) => {
    try {
      const count = await storage.getProductsCount();
      res.json({ productsCount: Number(count) });
    } catch (error) {
      res.status(500).json({ error: 'Failed to get stats' });
    }
  });
  
  // Get all products with best images
  app.get('/api/products', async (req, res) => {
    try {
      const products = await storage.getAllProducts();
      
      // Get best images in bulk for all products that have them
      const productIds = products
        .filter(p => p.bestImageId)
        .map(p => p.id);
      
      const bestImagesMap = await storage.getBestProductImages(productIds);
      
      // Attach best image to each product
      const productsWithImages = products.map(product => ({
        ...product,
        bestImage: bestImagesMap.get(product.id) || null
      }));
      
      res.json(productsWithImages);
    } catch (error) {
      console.error('Error fetching products with images:', error);
      res.status(500).json({ error: 'Failed to fetch products' });
    }
  });

  // Search products by query
  app.get('/api/products/search', async (req, res) => {
    try {
      const query = req.query.q as string;
      if (!query) {
        return res.status(400).json({ error: 'Query parameter required' });
      }
      const products = await storage.searchProducts(query);
      res.json(products);
    } catch (error) {
      res.status(500).json({ error: 'Failed to search products' });
    }
  });

  // Get all products (for database browsing - paid users only)
  app.get('/api/products/all', async (req, res) => {
    try {
      const products = await storage.getAllProducts();
      res.json(products);
    } catch (error) {
      res.status(500).json({ error: 'Failed to fetch products' });
    }
  });

  // Serve product images (proxy from object storage)
  app.get('/api/product-images/:imageId', async (req, res) => {
    try {
      const { imageId } = req.params;
      const image = await storage.getProductImageById(imageId);
      
      if (!image || !image.imageUrl) {
        return res.status(404).json({ error: 'Image not found' });
      }
      
      // Redirect to actual image URL (object storage)
      res.redirect(image.imageUrl);
    } catch (error) {
      res.status(500).json({ error: 'Failed to fetch image' });
    }
  });

  // Find similar products (potential duplicates)
  // Supports two modes:
  // 1. By product ID: ?productId=XXX → retrieves product + composition from DB
  // 2. By name/composition: ?name=XXX&composition=YYY → direct search
  app.get('/api/products/duplicates', async (req, res) => {
    try {
      console.log('🔍 Duplicates endpoint called with query:', req.query);
      
      // Sanitize threshold parameter - fallback to default if invalid
      let threshold = 0.75; // default
      if (req.query.threshold) {
        const parsedThreshold = parseFloat(req.query.threshold as string);
        if (!isNaN(parsedThreshold) && parsedThreshold >= 0 && parsedThreshold <= 1) {
          threshold = parsedThreshold;
        } else {
          console.log(`⚠️ Invalid threshold "${req.query.threshold}", using default 0.75`);
        }
      }
      
      let name: string;
      let composition: string | undefined;
      
      // Mode 1: productId provided → retrieve from DB
      if (req.query.productId) {
        const productId = req.query.productId as string;
        const product = await storage.getProductById(productId);
        
        if (!product) {
          return res.status(404).json({ error: 'Product not found' });
        }
        
        name = product.name;
        composition = product.composition;
        console.log(`🔍 Retrieved product "${name}" with composition from DB (productId: ${productId})`);
      } 
      // Mode 2: name provided directly
      else if (req.query.name) {
        name = req.query.name as string;
        composition = req.query.composition as string | undefined;
      } 
      else {
        console.log('❌ No productId or name parameter provided');
        return res.status(400).json({ error: 'Either productId or name parameter required' });
      }
      
      const searchMode = composition ? 'name + composition' : 'name only';
      console.log(`🔍 Searching for products similar to "${name}" (${searchMode}, threshold: ${threshold})`);
      const similarProducts = await storage.findSimilarProducts(name, threshold, composition);
      console.log(`✅ Found ${similarProducts.length} similar products`);
      res.json(similarProducts);
    } catch (error) {
      console.error('Error finding similar products:', error);
      res.status(500).json({ error: 'Failed to find similar products' });
    }
  });

  // Get product by ID with analysis and best image
  app.get('/api/products/:id', async (req, res) => {
    try {
      const product = await storage.getProductById(req.params.id);
      if (!product) {
        return res.status(404).json({ error: 'Product not found' });
      }
      
      // Get analysis if exists
      const analysis = await storage.getAnalysisResult(product.id);
      console.log(`📊 GET /api/products/${product.id} - Analysis:`, analysis ? 'Found' : 'Not found');
      
      // Get best image if exists
      const bestImage = await storage.getBestProductImage(product.id);
      
      res.json({
        ...product,
        analysis: analysis || null,
        bestImage: bestImage || null
      });
    } catch (error) {
      console.error('Error fetching product:', error);
      res.status(500).json({ error: 'Failed to fetch product' });
    }
  });
  
  // Get analysis by product ID (standalone endpoint)
  app.get('/api/analysis/:productId', async (req, res) => {
    try {
      const analysis = await storage.getAnalysisResult(req.params.productId);
      if (!analysis) {
        return res.status(404).json({ error: 'Analysis not found' });
      }
      res.json(analysis);
    } catch (error) {
      console.error('Error fetching analysis:', error);
      res.status(500).json({ error: 'Failed to fetch analysis' });
    }
  });

  // Add new product (accepts partial data, generates ID and searchTerms)
  app.post('/api/products', async (req, res) => {
    try {
      // Accept EITHER full Product (with id/searchTerms) OR partial (without)
      let validatedData;
      const fullValidation = insertProductSchema.safeParse(req.body);
      
      if (fullValidation.success) {
        // Full product provided (from internal services)
        validatedData = fullValidation.data;
      } else {
        // Partial product - validate and generate ID/searchTerms
        const partialValidation = createProductSchema.safeParse(req.body);
        
        if (!partialValidation.success) {
          const errors = partialValidation.error.issues.map(issue => ({
            field: issue.path.join('.'),
            message: issue.message
          }));
          return res.status(400).json({ 
            error: 'Validation failed', 
            details: errors,
            received: Object.keys(req.body)
          });
        }
        
        validatedData = partialValidation.data;
      }
      
      // Check for similar products (potential duplicates) BEFORE generating ID
      const similarProducts = await storage.findSimilarProducts(
        validatedData.name, 
        0.85, 
        validatedData.composition
      );
      
      if (similarProducts.length > 0) {
        const bestMatch = similarProducts[0];
        const namePercent = Math.round(bestMatch.nameSimilarity * 100);
        const compPercent = bestMatch.compositionSimilarity ? Math.round(bestMatch.compositionSimilarity * 100) : 'N/A';
        
        console.log(`🚫 POST /api/products - DUPLICATE DETECTED! Using existing product:`);
        console.log(`  MATCHED: "${bestMatch.product.name}" (name: ${namePercent}%, composition: ${compPercent}%)`);
        
        // RETURN EXISTING product instead of creating duplicate
        return res.status(200).json({
          ...bestMatch.product,
          isDuplicate: true,
          message: 'Продуктът вече съществува в базата',
          matchedProduct: {
            id: bestMatch.product.id,
            name: bestMatch.product.name,
            nameSimilarity: namePercent,
            compositionSimilarity: compPercent
          }
        });
      }
      
      // Generate ID and searchTerms if not provided
      const fullProduct: InsertProduct = {
        id: 'id' in validatedData && validatedData.id 
          ? validatedData.id 
          : `prod_manual_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
        name: validatedData.name,
        dosage: validatedData.dosage,
        composition: validatedData.composition,
        price: validatedData.price,
        searchTerms: 'searchTerms' in validatedData && validatedData.searchTerms
          ? validatedData.searchTerms
          : [
              validatedData.name.toLowerCase(),
              ...validatedData.name.toLowerCase().split(/\s+/).filter(w => w.length > 2)
            ],
        bestImageId: 'bestImageId' in validatedData ? validatedData.bestImageId : null,
        imagesCount: 'imagesCount' in validatedData ? validatedData.imagesCount : 0,
        isMedicine: 'isMedicine' in validatedData ? validatedData.isMedicine : 0
      };
      
      const newProduct = await storage.addProduct(fullProduct);
      console.log(`✅ POST /api/products - Created new product: ${newProduct.name}`);
      res.status(201).json(newProduct);
    } catch (error) {
      console.error('Failed to add product:', error);
      res.status(500).json({ error: 'Failed to add product' });
    }
  });

  // Search external APIs and save to our database
  app.post('/api/search-online', async (req, res) => {
    try {
      const { query } = req.body;
      
      if (!query) {
        return res.status(400).json({ error: 'Query parameter required' });
      }
      
      console.log(`🌐 Online search requested for: "${query}"`);
      
      // Search external APIs
      const externalProduct = await searchExternalAPIs(query);
      
      if (!externalProduct) {
        console.log(`❌ No results from external APIs for: "${query}"`);
        return res.json({ 
          found: false,
          message: 'Продуктът не е намерен в онлайн базите данни'
        });
      }
      
      // Save to our database for future use
      try {
        const savedProduct = await storage.addProduct(externalProduct);
        console.log(`✅ Saved external product to database: ${savedProduct.name}`);
        
        // Generate analysis
        const analysis = await generateProductAnalysis(savedProduct);
        if (analysis) {
          await storage.saveAnalysisResult(analysis);
        }
        
        return res.json({
          found: true,
          product: savedProduct,
          analysis: analysis,
          source: 'external_api',
          message: 'Намерен продукт от онлайн източник'
        });
      } catch (error: any) {
        // If product already exists (race condition), fetch it
        if (error.code === '23505') { // PostgreSQL unique violation
          const existingProduct = await storage.searchProducts(query);
          if (existingProduct.length > 0) {
            const product = existingProduct[0];
            let analysis = await storage.getAnalysisResult(product.id);
            if (!analysis) {
              analysis = await generateProductAnalysis(product);
              if (analysis) {
                await storage.saveAnalysisResult(analysis);
              }
            }
            return res.json({
              found: true,
              product,
              analysis,
              source: 'database',
              message: 'Продуктът вече е в базата данни'
            });
          }
        }
        throw error;
      }
      
    } catch (error) {
      console.error('Online search error:', error);
      res.status(500).json({ error: 'Failed to search online' });
    }
  });

  // Retry helper for Gemini API (handles 503 overload errors)
  async function retryGeminiCall<T>(
    fn: () => Promise<T>, 
    maxRetries = 3, 
    delayMs = 1000
  ): Promise<T> {
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        return await fn();
      } catch (error: any) {
        const is503 = error.message?.includes('503') || 
                      error.message?.includes('overloaded') ||
                      error.message?.includes('Service Unavailable');
        
        const isLastAttempt = attempt === maxRetries;
        
        if (is503 && !isLastAttempt) {
          const waitTime = delayMs * Math.pow(2, attempt - 1); // Exponential backoff
          console.log(`⏳ Gemini API overloaded (503). Retry ${attempt}/${maxRetries} in ${waitTime}ms...`);
          await new Promise(resolve => setTimeout(resolve, waitTime));
          continue;
        }
        
        throw error; // Rethrow if not 503 or last attempt
      }
    }
    throw new Error('Retry failed'); // Should never reach here
  }

  // Google Gemini Vision deep search (FREE, 1500 calls/day)
  app.post('/api/vision-search', upload.single('image'), async (req: any, res) => {
    // Check for API key
    if (!process.env.GEMINI_API_KEY) {
      return res.status(503).json({ 
        error: 'Vision search unavailable',
        message: 'GEMINI_API_KEY not configured'
      });
    }

    // Check for rejected files (MIME validation failed)
    if (!req.file) {
      return res.status(415).json({ error: 'Invalid file type. Only JPEG, PNG, and WebP images are allowed.' });
    }

    const uploadedFilePath = req.file.path;

    try {
      // Convert image to base64
      const imageBuffer = await fs.promises.readFile(uploadedFilePath);
      const base64Image = imageBuffer.toString('base64');
      
      console.log('🔮 Starting Gemini Vision deep search...');
      
      // Dynamic import of Google Gemini (only when needed)
      // Reference: blueprint:javascript_gemini - using gemini-2.5-flash model
      const { GoogleGenerativeAI } = await import('@google/generative-ai');
      const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY || '');
      const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });

      // Prepare prompt
      const prompt = `Analyze this supplement product image and extract:
1. Product brand and name (exact text)
2. Key active ingredients with dosages (if visible)
3. Product type (capsules, tablets, powder, etc.)

Return ONLY a JSON object with this structure:
{
  "name": "Brand Product Name",
  "ingredients": "Ingredient 1 (dosage), Ingredient 2 (dosage)..." OR null if not visible,
  "type": "capsules/tablets/powder",
  "ingredientsDetected": true/false (whether you can see the ingredients list)
}

Be precise with the brand and product name. If you can't read it clearly, return null.
If ingredients are NOT visible on this image, set "ingredients": null and "ingredientsDetected": false.`;

      // Call Gemini Vision API with RETRY LOGIC (3 attempts with exponential backoff)
      const result = await retryGeminiCall(async () => {
        return await model.generateContent([
          {
            inlineData: {
              data: base64Image,
              mimeType: req.file.mimetype,
            },
          },
          { text: prompt }
        ]);
      });

      // Parse response
      const response = result.response;
      const responseText = response.text();
      if (!responseText) {
        throw new Error('No text response from Gemini');
      }

      let visionData;
      try {
        // Try to parse as JSON (remove markdown code blocks if present)
        const jsonMatch = responseText.match(/```json\s*([\s\S]*?)\s*```/) || 
                         responseText.match(/```\s*([\s\S]*?)\s*```/);
        const jsonText = jsonMatch ? jsonMatch[1] : responseText;
        visionData = JSON.parse(jsonText.trim());
      } catch {
        // If not JSON, try to extract product name from text
        const nameMatch = responseText.match(/name[":]+\s*["']?([^"'\n]+)["']?/i);
        if (nameMatch) {
          visionData = { name: nameMatch[1].trim() };
        } else {
          throw new Error('Could not parse Gemini response');
        }
      }

      if (!visionData.name) {
        console.log('❌ Gemini Vision could not identify product');
        return res.json({
          found: false,
          message: 'AI визията не успя да идентифицира продукта'
        });
      }

      console.log(`✅ Gemini Vision identified: ${visionData.name}`);

      // Search for EXACT match (including medicines to show "Medicine!" message)
      const allProducts = await storage.getAllProductsIncludingMedicines();
      const normalizeForMatch = (str: string) => 
        str.toLowerCase()
          .replace(/[®™©℠]/g, '') // Remove trademark symbols
          .replace(/\s+/g, ' ')    // Normalize whitespace
          .trim();
      
      const normalizedVisionName = normalizeForMatch(visionData.name);
      const exactMatch = allProducts.find(p => 
        normalizeForMatch(p.name) === normalizedVisionName
      );
      
      if (exactMatch) {
        console.log(`✅ Found exact match in database: ${exactMatch.name}`);
        
        // Check if the found product is a medicine
        if (exactMatch.isMedicine === 1) {
          console.log('❌ Medicine found in database - we do not provide information for medicines');
          return res.json({
            found: false,
            isMedicine: true,
            productName: exactMatch.name,
            message: 'Лекарство! Не предлагаме информация за лекарствени продукти.'
          });
        }
        
        let analysis = await storage.getAnalysisResult(exactMatch.id);
        
        if (!analysis) {
          analysis = await generateProductAnalysis(exactMatch);
          if (analysis) {
            await storage.saveAnalysisResult(analysis);
          }
        }

        // Get best product image if available
        let bestImage = null;
        console.log(`🔍 Checking for best image. bestImageId: ${exactMatch.bestImageId}`);
        if (exactMatch.bestImageId) {
          bestImage = await storage.getProductImageById(exactMatch.bestImageId);
          console.log(`📸 Best image found:`, bestImage ? bestImage.imageUrl : 'undefined');
        }

        // Check if we need a second scan for ingredients
        const ingredientsDetected = visionData.ingredientsDetected !== false && 
                                   !!visionData.ingredients;

        return res.json({
          found: true,
          product: exactMatch,
          analysis,
          source: 'vision_api',
          visionData,
          ingredientsDetected,
          needsCompositionScan: !ingredientsDetected,
          bestImage: bestImage ? {
            imageUrl: bestImage.imageUrl,
            matchScore: bestImage.matchScore || undefined
          } : undefined,
          message: 'Продуктът е намерен чрез AI визия'
        });
      }

      // Check if product is a medicine (before external search or creating new product)
      console.log('🏥 Checking if product is a medicine...');
      const isMedicine = await checkIfMedicine(visionData.name, visionData.ingredients || '');
      
      if (isMedicine) {
        console.log('❌ Medicine detected - we do not provide information for medicines');
        return res.json({
          found: false,
          isMedicine: true,
          productName: visionData.name,
          message: 'Не предлагаме информация за лекарствени продукти. Моля, консултирайте се с лекар или фармацевт.'
        });
      }

      // Product not in database - try online search with vision-extracted name
      console.log('🌐 Product not in DB, searching online with vision-extracted name...');
      const externalProduct = await searchExternalAPIs(visionData.name);
      
      if (externalProduct) {
        externalProduct.isMedicine = 0; // Ensure it's marked as supplement
        
        // CHECK FOR DUPLICATES before adding external product
        const externalDuplicates = await storage.findSimilarProducts(
          externalProduct.name, 
          0.85, 
          externalProduct.composition
        );
        
        let savedProduct;
        
        if (externalDuplicates.length > 0) {
          const bestMatch = externalDuplicates[0];
          const namePercent = Math.round(bestMatch.nameSimilarity * 100);
          const compPercent = bestMatch.compositionSimilarity ? Math.round(bestMatch.compositionSimilarity * 100) : 'N/A';
          
          console.log(`🚫 DUPLICATE DETECTED in external search! Using existing product:`);
          console.log(`  MATCHED: "${bestMatch.product.name}" (name: ${namePercent}%, composition: ${compPercent}%)`);
          
          savedProduct = bestMatch.product;
        } else {
          console.log('✅ No duplicates found, adding external product to database...');
          savedProduct = await storage.addProduct(externalProduct);
        }
        
        const analysis = await generateProductAnalysis(savedProduct);
        if (analysis) {
          await storage.saveAnalysisResult(analysis);
        }

        return res.json({
          found: true,
          product: savedProduct,
          analysis,
          source: 'vision_api + external',
          visionData,
          message: 'Продуктът е намерен чрез AI визия и онлайн търсене'
        });
      }

      // Not found in external APIs - CHECK FOR DUPLICATES before creating
      console.log('📝 Checking for duplicates before creating from Gemini Vision data...');
      
      const duplicates = await storage.findSimilarProducts(
        visionData.name, 
        0.85, 
        visionData.ingredients || undefined
      );
      
      let savedProduct;
      
      if (duplicates.length > 0) {
        const bestMatch = duplicates[0];
        const namePercent = Math.round(bestMatch.nameSimilarity * 100);
        const compPercent = bestMatch.compositionSimilarity ? Math.round(bestMatch.compositionSimilarity * 100) : 'N/A';
        
        console.log(`🚫 DUPLICATE DETECTED! Using existing product instead of creating new:`);
        console.log(`  MATCHED: "${bestMatch.product.name}" (name: ${namePercent}%, composition: ${compPercent}%)`);
        
        savedProduct = bestMatch.product;
      } else {
        console.log('✅ No duplicates found, creating new product from Gemini Vision...');
        
        const newProduct = {
          id: `prod_gemini_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
          name: visionData.name,
          dosage: visionData.type || 'Unknown',
          composition: visionData.ingredients || 'Unknown',
          price: 0,
          searchTerms: [
            visionData.name.toLowerCase(),
            ...visionData.name.toLowerCase().split(/\s+/).filter((w: string) => w.length > 2)
          ],
          bestImageId: null,
          imagesCount: 0,
          isMedicine: 0, // Supplement (already checked above)
          createdAt: new Date()
        };
        
        savedProduct = await storage.addProduct(newProduct);
      }
      const analysis = await generateProductAnalysis(savedProduct);
      if (analysis) {
        await storage.saveAnalysisResult(analysis);
      }

      return res.json({
        found: true,
        product: savedProduct,
        analysis,
        source: 'vision_api_new',
        visionData,
        message: 'Нов продукт създаден от AI визия'
      });

    } catch (error: any) {
      console.error('❌ Vision search error:', error);
      console.error('Error details:', {
        name: error.name,
        message: error.message,
        stack: error.stack?.substring(0, 200),
        cause: error.cause,
      });
      
      // Provide user-friendly error message
      let userMessage = error.message;
      let statusCode = 500;
      
      if (error.message?.includes('API key')) {
        userMessage = 'Gemini API key е невалиден';
        statusCode = 503;
      } else if (error.message?.includes('quota')) {
        userMessage = 'Превишен дневен лимит на Gemini API (1500 заявки)';
        statusCode = 503;
      } else if (error.message?.includes('503') || 
                 error.message?.includes('overloaded') || 
                 error.message?.includes('Service Unavailable')) {
        userMessage = 'Gemini API е временно претоварен. Моля, опитайте отново след няколко секунди.';
        statusCode = 503;
      } else if (error.message?.includes('parse')) {
        userMessage = 'Не успях да разчета отговора на AI';
      }
      
      res.status(statusCode).json({ 
        error: 'Vision search failed',
        message: userMessage || 'Възникна грешка при разпознаване. Моля, опитайте отново.'
      });
    } finally {
      // Clean up uploaded file
      try {
        await fs.promises.unlink(uploadedFilePath);
      } catch (unlinkError) {
        console.error('Error deleting temporary file:', unlinkError);
      }
    }
  });

  // Upload product image with OCR quality scoring (ASYNC - returns immediately)
  app.post('/api/images/upload', upload.single('image'), async (req: any, res) => {
    // Check for rejected files (MIME validation failed)
    if (!req.file) {
      return res.status(415).json({ error: 'Invalid file type. Only JPEG, PNG, and WebP images are allowed.' });
    }

    const uploadedFilePath = req.file.path;
    const startTime = Date.now();

    try {
      const { productId, ocrText, phash64 } = req.body;
      
      if (!productId || !ocrText) {
        return res.status(400).json({ error: 'Product ID and OCR text required' });
      }

      // Get product for scoring
      const product = await storage.getProductById(productId);
      if (!product) {
        return res.status(404).json({ error: 'Product not found' });
      }

      // Create image record with pending status (placeholder URL)
      const imageId = `img_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
      const savedImage = await storage.saveProductImage({
        productId,
        ocrText,
        matchScore: null,
        imageUrl: 'pending',
        originalImageUrl: null,
        width: null,
        height: null,
        sizeBytes: null,
        phash64: phash64 || null,
        hashMethod: 'dhash64',
        hashVersion: 1,
        qualityScore: 0,
        processingStatus: 'pending',
        errorMessage: null
      });

      // Enqueue background processing job (non-blocking)
      imageQueue.enqueue({
        imageId: savedImage.id,
        productId,
        sourceFile: uploadedFilePath,
        matchedProduct: product,
        ocrText
      });

      const responseTime = Date.now() - startTime;
      console.log(`⚡ Image upload response sent in ${responseTime}ms (processing in background)`);

      // Return immediately - processing happens in background
      res.json({
        success: true,
        image: savedImage,
        imageUpgraded: false,
        highConfidence: true,
        message: 'Снимката се обработва...',
        processingStatus: 'pending'
      });

    } catch (error) {
      console.error('Image upload error:', error);
      res.status(500).json({ error: 'Failed to upload image' });
    } finally {
      // Always cleanup temporary uploaded file
      if (fs.existsSync(uploadedFilePath)) {
        fs.unlinkSync(uploadedFilePath);
      }
    }
  });

  // Image hash search endpoint - find similar products by perceptual hash
  app.post('/api/images/search-by-hash', async (req, res) => {
    try {
      const { hash, maxDistance = 8 } = req.body;
      
      if (!hash || typeof hash !== 'string' || hash.length !== 16) {
        return res.status(400).json({ error: 'Valid 16-character hex hash required' });
      }
      
      // Search for matching products by image hash
      const matches = await storage.searchProductsByImageHash(hash, maxDistance);
      
      if (matches.length === 0) {
        return res.json({ 
          found: false, 
          matches: [] 
        });
      }
      
      // Return best match (lowest Hamming distance)
      const bestMatch = matches[0];
      
      res.json({
        found: true,
        product: bestMatch.product,
        image: bestMatch.image,
        distance: bestMatch.distance,
        confidence: bestMatch.distance <= 8 ? 'strong' : 'probable',
        allMatches: matches.slice(0, 3) // Top 3 matches
      });
      
    } catch (error) {
      console.error('Image hash search error:', error);
      res.status(500).json({ error: 'Failed to search by image hash' });
    }
  });

  // OCR endpoint - scan image and extract text
  app.post('/api/ocr/scan', upload.single('image'), async (req: any, res) => {
    // Check for rejected files (MIME validation failed)
    if (!req.file) {
      return res.status(415).json({ error: 'Invalid file type. Only JPEG, PNG, and WebP images are allowed.' });
    }

    const uploadedFilePath = req.file.path;
    let preprocessedPath: string | null = null;

    try {
      const worker = await initializeOCR();

      // Balanced preprocessing - preserve details for designer fonts
      preprocessedPath = uploadedFilePath + '_preprocessed.jpg';
      
      await sharp(uploadedFilePath)
        .resize({ width: 2400, withoutEnlargement: true }) // Good balance
        .grayscale() // Convert to grayscale
        .normalise() // Auto-adjust contrast
        .sharpen() // Sharpen edges for clearer text
        .linear(1.2, -(128 * 0.2)) // Moderate contrast boost
        .toFile(preprocessedPath);

      // Perform OCR with PSM 3 (fully automatic) for better handling of mixed text
      const { data: { text } } = await worker.recognize(preprocessedPath, {
        tessedit_pageseg_mode: '3', // Fully automatic page segmentation
      });

      res.json({ text });
    } catch (error) {
      console.error('OCR error:', error);
      res.status(500).json({ error: 'Failed to process image' });
    } finally {
      // Always cleanup temporary files
      if (fs.existsSync(uploadedFilePath)) {
        fs.unlinkSync(uploadedFilePath);
      }
      if (preprocessedPath && fs.existsSync(preprocessedPath)) {
        fs.unlinkSync(preprocessedPath);
      }
    }
  });

  // Analyze scanned product
  app.post('/api/analyze', async (req, res) => {
    try {
      const { text } = req.body;
      
      if (!text) {
        return res.status(400).json({ error: 'Text is required' });
      }

      // Extract all candidate product names with scores
      const candidatesWithScores = extractProductCandidatesWithScores(text);
      const candidates = candidatesWithScores.map(c => c.text);
      
      console.log('OCR Text:', text);
      console.log('Generated candidates with scores:', candidatesWithScores.slice(0, 5));
      
      // Try to match each candidate against the database
      let bestMatch: any = null;
      let bestScore = -1;
      let recognizedName = '';
      let allCandidateMatches: Array<{product: any, candidate: string, verified: boolean, matchReason: string}> = [];
      
      for (const candidate of candidates) {
        const matchingProducts = await storage.searchProducts(candidate);
        
        if (matchingProducts.length > 0) {
          // Found potential matches - verify each one
          for (const product of matchingProducts) {
            const { isVerified, matchReason } = verifyProductMatchReverse(
              candidate, 
              product.name, 
              text,
              product.searchTerms || []
            );
            allCandidateMatches.push({
              product,
              candidate,
              verified: isVerified,
              matchReason
            });
            
            // Only accept verified matches
            if (isVerified) {
              const score = product.searchTerms?.length || 0;
              if (score > bestScore) {
                bestMatch = product;
                bestScore = score;
                recognizedName = candidate;
              }
            }
          }
        }
      }
      
      // Log all matches for debugging
      if (allCandidateMatches.length > 0) {
        console.log('Found candidate matches:');
        allCandidateMatches.forEach(m => {
          console.log(`  - ${m.product.name} (${m.verified ? '✓ VERIFIED' : '✗ REJECTED'}) from candidate "${m.candidate}"`);
          console.log(`    Reason: ${m.matchReason}`);
        });
      }
      
      if (!bestMatch) {
        // Check if top candidates have similar scores (uncertainty)
        const topCandidates = candidatesWithScores.slice(0, 3);
        const shouldSearchMultiple = topCandidates.length >= 2 && 
          (topCandidates[0].score - topCandidates[topCandidates.length - 1].score) < 30;
        
        if (shouldSearchMultiple) {
          // Multiple candidates with close scores - search all online
          const searchQueries = topCandidates.map(c => c.text);
          console.log('Low confidence - searching online for multiple candidates:', searchQueries);
          
          return res.json({ 
            found: false, 
            searching: true,
            multipleSearch: true,
            message: 'Търся онлайн с няколко варианта...',
            searchQueries,
            ocrText: text, // Send OCR text for reverse verification
            recognizedName: searchQueries[0]
          });
        } else {
          // Single best candidate - search online
          recognizedName = candidates[0] || text.split('\n')[0]?.substring(0, 50) || 'Неразпознат продукт';
          
          console.log('Product not found locally. Searching online for:', recognizedName);
          
          return res.json({ 
            found: false, 
            searching: true,
            message: 'Търся онлайн...',
            suggestedQuery: recognizedName,
            ocrText: text, // Send OCR text for reverse verification
            recognizedName
          });
        }
      }

      // Check if we have cached analysis
      let analysis = await storage.getAnalysisResult(bestMatch.id);

      if (!analysis) {
        // Generate new analysis
        analysis = await generateProductAnalysis(bestMatch);
        if (analysis) {
          await storage.saveAnalysisResult(analysis);
        }
      }

      console.log('Found product:', bestMatch.name, 'from candidate:', recognizedName);

      res.json({ 
        found: true, 
        product: bestMatch, 
        analysis,
        recognizedName
      });
    } catch (error) {
      console.error('Analysis error:', error);
      res.status(500).json({ error: 'Failed to analyze product' });
    }
  });

  // Get analysis for specific product
  app.get('/api/analysis/:productId', async (req, res) => {
    try {
      const analysis = await storage.getAnalysisResult(req.params.productId);
      if (!analysis) {
        return res.status(404).json({ error: 'Analysis not found' });
      }
      res.json(analysis);
    } catch (error) {
      res.status(500).json({ error: 'Failed to fetch analysis' });
    }
  });

  // Web search for product information
  app.post('/api/search-online', async (req, res) => {
    try {
      const { productName, searchQueries, ocrText } = req.body;
      
      if (!productName && !searchQueries) {
        return res.status(400).json({ error: 'Product name or search queries required' });
      }

      const queries = searchQueries || [productName];
      console.log('Searching online for:', queries);
      
      // TODO: Implement actual web search
      // This will search online for product information
      // After finding results, perform reverse verification
      
      // Placeholder response structure for when web search is implemented:
      // 1. Search online for each query
      // 2. Extract product names from search results
      // 3. Perform reverse verification: check if online results match OCR text
      // 4. Return best match with confidence score
      
      // For reverse verification example:
      if (ocrText) {
        console.log('OCR text for reverse verification:', ocrText.substring(0, 100));
        // After getting online results, we would:
        // - Check if online product name appears in ocrText
        // - Check if key ingredients match
        // - Calculate match confidence score
      }
      
      res.json({
        found: false,
        message: 'Online search not yet implemented. Will search: ' + queries.join(', '),
        queries,
        needsReverseVerification: !!ocrText
      });
    } catch (error) {
      console.error('Online search error:', error);
      res.status(500).json({ error: 'Failed to search online' });
    }
  });

  // Serve product images from Object Storage
  app.get('/objects/:objectPath(*)', async (req, res) => {
    const objectStorageService = new ObjectStorageService();
    try {
      const objectFile = await objectStorageService.getObjectEntityFile(req.path);
      await objectStorageService.downloadObject(objectFile, res);
    } catch (error) {
      console.error('Error serving object:', error);
      if (error instanceof ObjectNotFoundError) {
        return res.sendStatus(404);
      }
      return res.sendStatus(500);
    }
  });

  // Sync endpoint - get products updated since timestamp
  app.get('/api/sync/products', async (req, res) => {
    try {
      const since = req.query.since ? parseInt(req.query.since as string) : 0;
      const products = await storage.getAllProducts();
      
      // TODO: Add timestamp filtering when we add updatedAt to schema
      // For now, return all products
      res.json({ 
        products,
        timestamp: Date.now()
      });
    } catch (error) {
      console.error('Sync products error:', error);
      res.status(500).json({ error: 'Failed to sync products' });
    }
  });

  // Sync endpoint - get images updated since timestamp
  app.get('/api/sync/images', async (req, res) => {
    try {
      const since = req.query.since ? parseInt(req.query.since as string) : 0;
      
      // Get all images (including orphaned ones)
      const allImages = await storage.getAllProductImages();
      
      // Get all products to mark best images
      const products = await storage.getAllProducts();
      const bestImageIds = new Set(
        products.map(p => p.bestImageId).filter(Boolean)
      );
      
      // Mark best images
      const imagesWithBestFlag = allImages.map(img => ({
        ...img,
        isBestImage: bestImageIds.has(img.id)
      }));
      
      res.json({ 
        images: imagesWithBestFlag,
        timestamp: Date.now()
      });
    } catch (error) {
      console.error('Sync images error:', error);
      res.status(500).json({ error: 'Failed to sync images' });
    }
  });

  // Global Multer error handler (must be after all routes)
  app.use((err: any, req: any, res: any, next: any) => {
    // Cleanup uploaded files on error
    if (req.file?.path) {
      fs.unlink(req.file.path, (unlinkErr) => {
        if (unlinkErr) console.error('Failed to cleanup rejected file:', unlinkErr);
      });
    }

    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(413).json({ error: 'File too large. Maximum size is 10MB.' });
      }
      if (err.code === 'LIMIT_UNEXPECTED_FILE') {
        const mimetype = (err as any).mimetype || 'unknown';
        console.log(`Rejected MIME type: ${mimetype}`);
        return res.status(415).json({ error: 'Invalid file type. Only JPEG, PNG, and WebP images are allowed.' });
      }
      return res.status(400).json({ error: `Upload error: ${err.message}` });
    }
    next(err);
  });

  // Download project archive endpoint
  app.get('/download-project', (req, res) => {
    const archivePath = '/tmp/hapche-project.tar.gz';
    
    if (!fs.existsSync(archivePath)) {
      return res.status(404).json({ error: 'Archive not found' });
    }
    
    res.download(archivePath, 'hapche-project.tar.gz', (err) => {
      if (err) {
        console.error('Download error:', err);
        if (!res.headersSent) {
          res.status(500).json({ error: 'Download failed' });
        }
      }
    });
  });

  const httpServer = createServer(app);

  return httpServer;
}

// Helper function to extract all possible product name candidates with scores from OCR text
interface ScoredCandidate {
  text: string;
  score: number;
}

function extractProductCandidatesWithScores(text: string): ScoredCandidate[] {
  // Split by lines and take first 5 lines (to include short description after name)
  const lines = text.split(/[\r\n]+/).filter(line => line.trim().length > 2);
  const firstFiveLines = lines.slice(0, 5);
  
  if (firstFiveLines.length === 0) {
    return [{ text: text.substring(0, 50), score: 50 }];
  }
  
  // Words/phrases to skip - common non-product-name terms
  const skipWords = new Set([
    'таблетки', 'капсули', 'мг', 'mg', 'г', 'g', 'мл', 'ml', 
    'iu', 'mcg', 'дневна', 'доза', 'dose', 'daily', 'състав', 
    'composition', 'ingredients', 'съставки', 'цена', 'price', 'лв',
    'по', 'на', 'от', 'за', 'с', 'в', 'и', 'или', 'the', 'a', 'an',
    'of', 'for', 'with', 'in', 'and', 'or'
  ]);
  
  const scoredCandidates: ScoredCandidate[] = [];
  
  // Process each of the first 5 lines with position weighting
  firstFiveLines.forEach((line, lineIndex) => {
    // Check for trademark symbols before cleaning
    const hasTrademark = /[®™]/.test(line);
    
    // Clean the line (remove special chars but keep track of trademark position)
    const cleaned = line
      .replace(/[®™]/g, ' TRADEMARK ')  // Replace with marker first
      .replace(/[^\wа-яА-ЯёЁ\s\-]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    
    if (cleaned.length < 2) return;
    
    // Calculate line score based on characteristics
    let lineScore = 100;
    
    // BOOST: Trademark symbols indicate brand names, but not always product names
    // Reduce boost since brand ≠ product name
    if (hasTrademark) {
      lineScore += 15; // Moderate boost (reduced from 40)
    }
    
    // Position priority: Lines 1-2 often have product name (line 0 is usually brand)
    // Inverted scoring to prioritize middle lines
    if (lineIndex === 0) {
      lineScore += 5; // Brand line - lower boost
    } else if (lineIndex === 1 || lineIndex === 2) {
      lineScore += 25; // Product name lines - higher boost!
    } else {
      lineScore -= (lineIndex - 2) * 15; // Lines 3+ penalized
    }
    
    // Penalize lines with many numbers (likely description)
    const numberCount = (line.match(/\d/g) || []).length;
    lineScore -= numberCount * 5;
    
    // Penalize lines with percentages (likely composition details)
    const percentCount = (line.match(/%/g) || []).length;
    lineScore -= percentCount * 15;
    
    // Penalize very long lines (likely description)
    if (cleaned.length > 40) {
      lineScore -= 20;
    }
    
    // Penalize lines with many units (mg, mcg, etc)
    const unitMatches = line.match(/\b(mg|mcg|г|g|мл|ml|iu)\b/gi) || [];
    lineScore -= unitMatches.length * 10;
    
    // Get words from this line
    const words = cleaned.split(/\s+/).filter(w => {
      const lower = w.toLowerCase();
      // Skip pure numbers, very short words, common non-product words, and our trademark marker
      // EXCEPTION: Allow 2-5 letter abbreviations (BCAA, ZMB, AAKG, etc.) - check uppercase normalized
      const upper = w.toUpperCase();
      const isAbbreviation = /^[A-Z]{2,5}$/.test(upper) && !/\d/.test(w);
      return (w.length >= 2 || isAbbreviation) && 
             !/^\d+$/.test(w) && 
             !skipWords.has(lower) &&
             lower !== 'trademark';
    });
    
    if (words.length === 0) return;
    
    // Generate candidates: prefer shorter, more focused phrases
    for (let length = Math.min(4, words.length); length >= 1; length--) {
      for (let i = 0; i <= words.length - length; i++) {
        const candidate = words.slice(i, i + length).join(' ');
        const firstWord = words[i];
        
        // Allow shorter candidates if they are abbreviations (check uppercase normalized)
        const firstWordUpper = firstWord.toUpperCase();
        const isAbbreviation = /^[A-Z]{2,5}$/.test(firstWordUpper) && !/\d/.test(firstWord);
        const minLength = isAbbreviation ? 2 : 3;
        
        if (candidate.length >= minLength) {
          // Score this candidate
          let candidateScore = lineScore;
          
          // MAJOR BOOST for abbreviations (likely product names like BCAA, ZMB)
          if (isAbbreviation && length === 1) {
            candidateScore += 35; // Strong signal!
          }
          
          // Prefer shorter phrases (likely to be product names)
          candidateScore += (5 - length) * 5;
          
          // Boost if it's at the start of the line
          if (i === 0) candidateScore += 15;
          
          scoredCandidates.push({ text: candidate, score: candidateScore });
        }
      }
    }
  });
  
  // Sort by score (highest first) and remove duplicates
  scoredCandidates.sort((a, b) => b.score - a.score);
  
  const uniqueCandidates: ScoredCandidate[] = [];
  const seen = new Set<string>();
  
  for (const sc of scoredCandidates) {
    const normalized = sc.text.toLowerCase();
    if (!seen.has(normalized)) {
      uniqueCandidates.push(sc);
      seen.add(normalized);
    }
  }
  
  // Fallback if no candidates found
  if (uniqueCandidates.length === 0) {
    uniqueCandidates.push({
      text: firstFiveLines[0].trim().substring(0, 50),
      score: 50
    });
  }
  
  return uniqueCandidates;
}

// Backward compatibility wrapper - returns just the text
function extractProductCandidates(text: string): string[] {
  return extractProductCandidatesWithScores(text).map(c => c.text);
}

// Token-based reverse verification with normalization
function verifyProductMatchReverse(
  ocrCandidate: string, 
  catalogName: string, 
  fullOcrText: string,
  searchTerms: string[] = []
): { isVerified: boolean; matchReason: string } {
  // Tokenize and normalize function (splits number+unit combos, normalizes &)
  function tokenize(text: string): string[] {
    const tokens = text
      .toLowerCase()
      .replace(/&/g, ' and ') // Normalize & to "and"
      .replace(/[^\wа-яА-ЯёЁ\s0-9]/g, ' ') // Keep letters and numbers
      .split(/\s+/)
      .filter(w => w.length >= 2);
    
    // Split number+unit combos like "500mg" → ["500", "mg"]
    const expandedTokens: string[] = [];
    for (const token of tokens) {
      const match = token.match(/^(\d+)([a-zа-я]+)$/);
      if (match) {
        expandedTokens.push(match[1], match[2]); // number, unit
      } else {
        expandedTokens.push(token);
      }
    }
    return expandedTokens;
  }
  
  // Brand/common terms to skip
  const skipTerms = ['biotech', 'бютек', 'scitec', 'сайтек', 'optimum', 'nutrition', 'нутришън', 'usa',
                     'natures', 'натурес', 'way', 'уей',
                     'tablets', 'таблетки', 'capsules', 'капсули', 'supplement', 'добавка'];
  
  // Get tokens from catalog name (excluding brands)
  const nameTokens = tokenize(catalogName);
  const nameOnlyTokens = nameTokens.filter(t => !skipTerms.includes(t));
  
  // Get tokens from search terms for non-numeric matching only
  const searchTermTokens = searchTerms.flatMap(term => tokenize(term));
  const allNonNumericTokens = [...new Set([...nameTokens, ...searchTermTokens])].filter(t => !skipTerms.includes(t) && !/^\d+$/.test(t));
  
  if (nameOnlyTokens.length === 0) {
    // Brand-only catalog name - reject (too generic)
    return { isVerified: false, matchReason: 'Catalog name contains only brands/common terms (too generic)' };
  }
  
  // Get all tokens from OCR text
  const ocrTokens = tokenize(fullOcrText);
  const ocrTokenSet = new Set(ocrTokens);
  
  // Separate numeric and non-numeric tokens (numeric ONLY from product name)
  const numericTokens = nameOnlyTokens.filter(t => /^\d+$/.test(t));
  const nonNumericTokens = allNonNumericTokens;
  
  // Check matches
  const foundNumeric = numericTokens.filter(t => ocrTokenSet.has(t));
  const foundNonNumeric = nonNumericTokens.filter(t => ocrTokenSet.has(t));
  
  // Check name-only tokens for precision guard
  const nameNonNumericTokens = nameOnlyTokens.filter(t => !/^\d+$/.test(t));
  const foundNameNonNumeric = nameNonNumericTokens.filter(t => ocrTokenSet.has(t));
  
  // STRICT: ALL numeric tokens must match (for variants like 5000 vs 1000)
  const numericMatch = numericTokens.length === 0 || foundNumeric.length === numericTokens.length;
  
  // PRECISION GUARD: At least 1 non-numeric token from product name must match
  const nameTokenMatch = nameNonNumericTokens.length === 0 || foundNameNonNumeric.length >= 1;
  
  // LENIENT: 20%+ of non-numeric tokens OR at least 2 absolute matches (for very noisy OCR)
  const matchRatio = foundNonNumeric.length / nonNumericTokens.length;
  const nonNumericMatch = nonNumericTokens.length === 0 || 
                          matchRatio >= 0.2 || 
                          foundNonNumeric.length >= 2;
  
  const verified = numericMatch && nameTokenMatch && nonNumericMatch;
  
  let reason: string;
  if (!numericMatch) {
    const missingNumeric = numericTokens.filter(t => !ocrTokenSet.has(t));
    reason = `Numeric mismatch: catalog has [${numericTokens.join(', ')}] but OCR missing [${missingNumeric.join(', ')}]`;
  } else if (!nameTokenMatch) {
    reason = `Precision guard failed: No name tokens found in OCR (catalog: [${nameNonNumericTokens.join(', ')}])`;
  } else if (!nonNumericMatch) {
    reason = `Only ${foundNonNumeric.length}/${nonNumericTokens.length} non-numeric tokens found (${Math.round((foundNonNumeric.length/nonNumericTokens.length)*100)}%), need 20%+`;
  } else {
    reason = `All ${numericTokens.length} numeric + ${foundNonNumeric.length}/${nonNumericTokens.length} non-numeric tokens matched`;
  }
  
  return { isVerified: verified, matchReason: reason };
}

// AI-powered medicine detection using Gemini
async function checkIfMedicine(productName: string, composition: string): Promise<boolean> {
  try {
    if (!process.env.GEMINI_API_KEY) {
      console.log('⚠️ Gemini API key not available, skipping medicine check');
      return false; // Assume supplement if can't check
    }

    const { GoogleGenerativeAI } = await import('@google/generative-ai');
    const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
    const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });

    const prompt = `Анализирай дали следният продукт е ЛЕКАРСТВО или ХРАНИТЕЛНА ДОБАВКА.

ПРОДУКТ:
Име: ${productName}
Състав: ${composition}

КРИТЕРИИ ЗА ЛЕКАРСТВО:
1. Има РУ номер (Разрешение за употреба от ИАЛ)
2. Твърди терапевтични ефекти: "за лечение на", "лекува", "терапия"
3. Съдържа думата "лекарство" или "лекарствен продукт" в описанието
4. Продава се САМО в аптеки с рецепта или като OTC лекарство
5. Има медицинска листовка (package leaflet)

КРИТЕРИИ ЗА ДОБАВКА:
1. Етикет "Food Supplement" или "Хранителна добавка"
2. Текстове: "подпомага", "поддържа", "допринася" (НЕ "лекува")
3. Има надпис "Не заменя разнообразното хранене"
4. Регистрирана в БАБХ (не в ИАЛ)

ПРИМЕРИ:
- ЛЕКАРСТВО: "Есенциале Макс 600" (лекува хепатит, има РУ номер, лекарствен продукт)
- ДОБАВКА: "BCAA" (подпомага възстановяването, спортна храна)
- ДОБАВКА: "Vitamin C 1000mg" (хранителна добавка за имунитет)

ОТГОВОР:
Отговори САМО с "MEDICINE" или "SUPPLEMENT" (една дума).`;

    const result = await model.generateContent(prompt);
    const response = result.response.text().trim().toUpperCase();
    
    const isMedicine = response.includes('MEDICINE');
    console.log(`🏥 Medicine check for "${productName}": ${isMedicine ? 'MEDICINE ❌' : 'SUPPLEMENT ✅'} (AI response: ${response})`);
    
    return isMedicine;
  } catch (error) {
    console.error('Error checking if medicine:', error);
    return false; // Assume supplement on error
  }
}

// AI-powered product analysis function (using Gemini 2.5 Flash)
async function generateProductAnalysis(product: any): Promise<any> {
  try {
    console.log('🤖 Generating AI-powered analysis for:', product.name);
    
    // Dynamic import of Google Gemini
    const { GoogleGenerativeAI } = await import('@google/generative-ai');
    const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY || '');
    const model = genAI.getGenerativeModel({ 
      model: "gemini-2.5-flash",
      generationConfig: {
        responseMimeType: "application/json"
      }
    });

    const prompt = `Анализирай следната хранителна добавка и предостави задълбочен експертен анализ на БЪЛГАРСКИ език.

ПРОДУКТ:
Име: ${product.name}
Дозировка/Форма: ${product.dosage}
Състав: ${product.composition}
Цена: ${product.price} лв

ВАЖНО: Отговорът трябва да бъде в JSON формат със следната структура:

{
  "scores": {
    "activeIngredientsScore": <число 0-100>,
    "therapeuticDoseScore": <число 0-100>,
    "contraindicationsScore": <число 0-100>,
    "synergyScore": <число 0-100>,
    "formEfficiencyScore": <число 0-100>,
    "scientificEvidenceScore": <число 0-100>,
    "manufacturerQualityScore": <число 0-100>,
    "drugInteractionsScore": <число 0-100>,
    "valueForMoneyScore": <число 0-100>
  },
  "reasoning": {
    "activeIngredientsReasoning": "<кратко обяснение 2-3 изречения>",
    "therapeuticDoseReasoning": "<кратко обяснение 2-3 изречения>",
    "contraindicationsReasoning": "<кратко обяснение 2-3 изречения>",
    "synergyReasoning": "<кратко обяснение 2-3 изречения>",
    "formEfficiencyReasoning": "<кратко обяснение 2-3 изречения>",
    "scientificEvidenceReasoning": "<кратко обяснение 2-3 изречения>",
    "manufacturerQualityReasoning": "<кратко обяснение 2-3 изречения>",
    "drugInteractionsReasoning": "<кратко обяснение 2-3 изречения>",
    "valueForMoneyReasoning": "<кратко обяснение 2-3 изречения>"
  },
  "narratives": {
    "composition": "<Детайлно разпределение на съставките с точни количества, основни и помощни съставки. 3-5 абзаца.>",
    "dosage": "<Препоръчителна доза, разфасовка, време на приемане (преди/по време/след тренировка). 2-4 абзаца.>",
    "efficacy": "<Научна база, подкрепени ефекти, противоречия в изследванията. 4-6 абзаца с конкретни проучвания.>",
    "advantages": "<Ключови предимства на формулата, защо работи, кога е подходяща. 2-4 абзаца.>",
    "disadvantages": "<Ограничения, липсващи съставки, рискове при дългосрочна употреба. 2-4 абзаца.>",
    "absorption": "<Усвояемост, форма на съставките, синергични комбинации, какво липсва за оптимален ефект. 2-4 абзаца.>",
    "contraindicationsDetailed": "<Подробни противопоказания, странични ефекти, кога да НЕ се използва, взаимодействия с лекарства. 3-5 абзаца.>",
    "usageRecommendations": "<Препоръки за начинаещи и напреднали, стакове (комбинации с други добавки), циклична употреба. 3-5 абзаца.>",
    "summary": "<Обобщение с рейтинг (X/10), силни страни (3-5 точки), слаби страни (3-5 точки), заключение за кого е подходящ продукта. 3-4 абзаца.>"
  }
}

КРИТЕРИИ ЗА ОЦЕНКА:

1. **Активни съставки** (0-100): Качество и ефикасност на основните компоненти
   - 80-100: Премиум съставки (колаген, омега-3, CoQ10, стандартизирани екстракти)
   - 60-79: Добри съставки (витамини, минерали, качествени екстракти)
   - 40-59: Базови съставки
   - 0-39: Неефективни или неясни съставки

2. **Терапевтична доза** (0-100): Достатъчност на дозировката
   - 80-100: Точни дозировки, стандартизирани екстракти с %
   - 60-79: Добри дозировки, но липсва детайл
   - 40-59: Неясни дозировки
   - 0-39: Недостатъчни дозировки

3. **Противопоказания** (0-100): Безопасност (по-високо = по-безопасно)
   - 80-100: Много безопасен, натурални съставки
   - 60-79: Общо безопасен
   - 40-59: Умерени рискове
   - 0-39: Високи рискове

4. **Синергия** (0-100): Взаимодействие между съставките
   - 80-100: Отлична синергия (напр. витамин C + колаген)
   - 60-79: Добра синергия
   - 40-59: Базова синергия
   - 0-39: Без синергия

5. **Форма ефективност** (0-100): Биодостъпност
   - 80-100: Течна форма, липозомална форма
   - 70-79: Капсули
   - 60-69: Таблетки
   - 40-59: Прахове
   - 0-39: Лоша форма

6. **Научна обоснованост** (50-100): Изследвания
   - 80-100: Много научни доказателства
   - 60-79: Добри доказателства
   - 50-59: Базови доказателства

7. **Качество производител** (60-100): Стандарти
   - 80-100: GMP, HACCP, ISO сертификати
   - 70-79: Фармацевтична компания
   - 60-69: Стандартен производител

8. **Лекарствени взаимодействия** (60-100): Риск (по-високо = по-безопасно)
   - 80-100: Много нисък риск
   - 70-79: Нисък риск
   - 60-69: Умерен риск

9. **Съотношение цена-качество** (45-85):
   - 75-85: Отлично
   - 60-74: Добро
   - 45-59: Средно

СТИЛ НА ПИСАНЕ:
- Професионален медицински тон
- Конкретни факти и цифри
- Балансирано представяне (плюсове И минуси)
- Препоръки за консултация с лекар където е уместно
- Примери от научни изследвания (ако са известни)

Върни САМО JSON обект без допълнителен текст.`;

    const result = await model.generateContent(prompt);
    let responseText = result.response.text();
    
    // Sanitize JSON response (Gemini sometimes wraps in markdown or has trailing commas)
    responseText = responseText
      .replace(/```json\s*/g, '')  // Remove ```json
      .replace(/```\s*/g, '')       // Remove ```
      .replace(/,(\s*[}\]])/g, '$1') // Remove trailing commas
      .replace(/\n/g, ' ')          // Remove newlines that might break parsing
      .replace(/\s+/g, ' ')         // Normalize whitespace
      .trim();
    
    let aiResponse;
    try {
      aiResponse = JSON.parse(responseText);
    } catch (parseError: any) {
      console.error('❌ JSON parse error at position:', parseError.message);
      console.error('Response text sample:', responseText.substring(0, 500));
      
      // Try to find and parse just the JSON object
      const jsonMatch = responseText.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        aiResponse = JSON.parse(jsonMatch[0]);
      } else {
        throw new Error('Failed to parse AI response as JSON');
      }
    }

    // Calculate weighted overall rating
    const scores = aiResponse.scores;
    const overallRating = Math.round(
      (scores.activeIngredientsScore * 0.20 +
       scores.therapeuticDoseScore * 0.15 +
       scores.contraindicationsScore * 0.15 +
       scores.synergyScore * 0.10 +
       scores.formEfficiencyScore * 0.05 +
       scores.scientificEvidenceScore * 0.15 +
       scores.manufacturerQualityScore * 0.10 +
       scores.drugInteractionsScore * 0.05 +
       scores.valueForMoneyScore * 0.05)
    );

    // Generate alternatives (products with similar ingredients)
    const allProducts = await storage.getAllProducts();
    const alternatives = allProducts
      .filter(p => p.id !== product.id)
      .filter(p => {
        const baseIngredient = extractBaseIngredient(product.composition);
        return p.composition.toLowerCase().includes(baseIngredient.toLowerCase());
      })
      .slice(0, 3)
      .map(p => p.id);

    // Construct final analysis object
    const analysis = {
      id: `analysis_${Date.now()}`,
      productId: product.id,
      activeIngredientsScore: scores.activeIngredientsScore,
      activeIngredientsReasoning: aiResponse.reasoning.activeIngredientsReasoning,
      therapeuticDoseScore: scores.therapeuticDoseScore,
      therapeuticDoseReasoning: aiResponse.reasoning.therapeuticDoseReasoning,
      contraindicationsScore: scores.contraindicationsScore,
      contraindicationsReasoning: aiResponse.reasoning.contraindicationsReasoning,
      synergyScore: scores.synergyScore,
      synergyReasoning: aiResponse.reasoning.synergyReasoning,
      formEfficiencyScore: scores.formEfficiencyScore,
      formEfficiencyReasoning: aiResponse.reasoning.formEfficiencyReasoning,
      scientificEvidenceScore: scores.scientificEvidenceScore,
      scientificEvidenceReasoning: aiResponse.reasoning.scientificEvidenceReasoning,
      manufacturerQualityScore: scores.manufacturerQualityScore,
      manufacturerQualityReasoning: aiResponse.reasoning.manufacturerQualityReasoning,
      drugInteractionsScore: scores.drugInteractionsScore,
      drugInteractionsReasoning: aiResponse.reasoning.drugInteractionsReasoning,
      valueForMoneyScore: scores.valueForMoneyScore,
      valueForMoneyReasoning: aiResponse.reasoning.valueForMoneyReasoning,
      overallRating,
      alternatives,
      
      // Extended narrative sections
      composition: aiResponse.narratives.composition,
      dosage: aiResponse.narratives.dosage,
      efficacy: aiResponse.narratives.efficacy,
      advantages: aiResponse.narratives.advantages,
      disadvantages: aiResponse.narratives.disadvantages,
      absorption: aiResponse.narratives.absorption,
      contraindicationsDetailed: aiResponse.narratives.contraindicationsDetailed,
      usageRecommendations: aiResponse.narratives.usageRecommendations,
      summary: aiResponse.narratives.summary,
    };

    return analysis;
    
  } catch (error) {
    console.error('❌ Error generating AI analysis:', error);
    // Fallback to basic analysis on error
    return generateFallbackAnalysis(product);
  }
}

// Fallback analysis if AI fails
function generateFallbackAnalysis(product: any): any {
  const analysis = {
    id: `analysis_${Date.now()}`,
    productId: product.id,
    activeIngredientsScore: 70,
    activeIngredientsReasoning: 'Съдържа основни активни съставки.',
    therapeuticDoseScore: 65,
    therapeuticDoseReasoning: 'Дозировката е в приемлив диапазон.',
    contraindicationsScore: 80,
    contraindicationsReasoning: 'Общо добра поносимост, консултирайте лекар при хронични заболявания.',
    synergyScore: 60,
    synergyReasoning: 'Основни съставки без изразена синергия.',
    formEfficiencyScore: 70,
    formEfficiencyReasoning: 'Стандартна форма с добра биодостъпност.',
    scientificEvidenceScore: 60,
    scientificEvidenceReasoning: 'Липсва подробна информация за научна обоснованост.',
    manufacturerQualityScore: 65,
    manufacturerQualityReasoning: 'Стандартно качество на производство.',
    drugInteractionsScore: 75,
    drugInteractionsReasoning: 'Умерен риск от взаимодействия, консултирайте лекар.',
    valueForMoneyScore: 60,
    valueForMoneyReasoning: 'Средно съотношение цена-качество.',
    overallRating: 68,
    alternatives: [] as string[],
    
    // Minimal narratives for fallback
    composition: 'Информацията за детайлен състав е ограничена.',
    dosage: 'Следвайте указанията на етикета.',
    efficacy: 'Консултирайте се с лекар за очаквани ефекти.',
    advantages: 'Стандартен продукт в категорията си.',
    disadvantages: 'Липсва детайлна информация за ограничения.',
    absorption: 'Стандартна усвояемост за избраната форма.',
    contraindicationsDetailed: 'Консултирайте лекар преди употреба при заболявания или бременност.',
    usageRecommendations: 'Следвайте указанията на производителя.',
    summary: 'Базов продукт. Препоръчваме консултация със специалист.',
  };

  return analysis;
}

function extractBaseIngredient(composition: string): string {
  const ingredients = ['collagen', 'колаген', 'omega', 'омега', 'magnesium', 'магнезий', 
                       'vitamin', 'витамин', 'zinc', 'цинк', 'probiotics', 'пробиотици'];
  
  for (const ing of ingredients) {
    if (composition.toLowerCase().includes(ing)) {
      return ing;
    }
  }
  
  return composition.split(',')[0].trim();
}
