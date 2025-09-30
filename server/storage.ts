import { type Product, type AnalysisResult } from "@shared/schema";
import * as fs from 'fs';
import * as path from 'path';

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
    const lowerQuery = query.toLowerCase();
    const products = Array.from(this.products.values());
    
    return products.filter(product => {
      // Търсим в името, състава и търсачните термини
      return product.name.toLowerCase().includes(lowerQuery) ||
             product.composition.toLowerCase().includes(lowerQuery) ||
             product.searchTerms.some(term => term.toLowerCase().includes(lowerQuery));
    });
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
