import { type Product, type AnalysisResult } from "@shared/schema";
import * as fs from 'fs';
import * as path from 'path';
import { fuzzyMatch, generateSearchVariations } from './utils/transliteration';

export interface IStorage {
  // Product methods
  getAllProducts(): Promise<Product[]>;
  searchProducts(query: string): Promise<Product[]>;
  getProductById(id: string): Promise<Product | undefined>;
  
  // Analysis methods
  saveAnalysisResult(result: AnalysisResult): Promise<AnalysisResult>;
  getAnalysisResult(productId: string): Promise<AnalysisResult | undefined>;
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
    return Array.from(this.products.values());
  }

  async searchProducts(query: string): Promise<Product[]> {
    const products = Array.from(this.products.values());
    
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

  async saveAnalysisResult(result: AnalysisResult): Promise<AnalysisResult> {
    this.analysisResults.set(result.productId, result);
    return result;
  }

  async getAnalysisResult(productId: string): Promise<AnalysisResult | undefined> {
    return this.analysisResults.get(productId);
  }
}

export const storage = new MemStorage();
