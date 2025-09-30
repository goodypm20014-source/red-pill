import type { Express } from "express";
import { createServer, type Server } from "http";
import { storage } from "./storage";
import multer from 'multer';
import { createWorker, type Worker } from 'tesseract.js';
import path from 'path';
import fs from 'fs';

// Multer configuration for file uploads
const upload = multer({ 
  dest: 'uploads/',
  limits: { fileSize: 10 * 1024 * 1024 } // 10MB limit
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
  
  // Get all products
  app.get('/api/products', async (req, res) => {
    try {
      const products = await storage.getAllProducts();
      res.json(products);
    } catch (error) {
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

  // Get product by ID
  app.get('/api/products/:id', async (req, res) => {
    try {
      const product = await storage.getProductById(req.params.id);
      if (!product) {
        return res.status(404).json({ error: 'Product not found' });
      }
      res.json(product);
    } catch (error) {
      res.status(500).json({ error: 'Failed to fetch product' });
    }
  });

  // OCR endpoint - scan image and extract text
  app.post('/api/ocr/scan', upload.single('image'), async (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({ error: 'No image file provided' });
      }

      const worker = await initializeOCR();
      const imagePath = req.file.path;

      // Perform OCR
      const { data: { text } } = await worker.recognize(imagePath);

      // Clean up uploaded file
      fs.unlinkSync(imagePath);

      res.json({ text });
    } catch (error) {
      console.error('OCR error:', error);
      res.status(500).json({ error: 'Failed to process image' });
    }
  });

  // Analyze scanned product
  app.post('/api/analyze', async (req, res) => {
    try {
      const { text } = req.body;
      
      if (!text) {
        return res.status(400).json({ error: 'Text is required' });
      }

      // Extract product name from OCR text
      const productName = extractProductName(text);
      
      // Search for matching products
      const matchingProducts = await storage.searchProducts(productName);
      
      if (matchingProducts.length === 0) {
        return res.json({ 
          found: false, 
          message: 'Продуктът не е намерен в базата данни',
          suggestedQuery: productName
        });
      }

      // Get the best match (first result)
      const product = matchingProducts[0];

      // Check if we have cached analysis
      let analysis = await storage.getAnalysisResult(product.id);

      if (!analysis) {
        // Generate new analysis
        analysis = await generateProductAnalysis(product);
        await storage.saveAnalysisResult(analysis);
      }

      res.json({ 
        found: true, 
        product, 
        analysis 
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

  const httpServer = createServer(app);

  return httpServer;
}

// Helper function to extract product name from OCR text
function extractProductName(text: string): string {
  // Split by lines first to preserve structure
  const lines = text.split(/[\r\n]+/).filter(line => line.trim().length > 2);
  
  if (lines.length === 0) {
    return text.substring(0, 50);
  }
  
  // Find the first line that looks like a product name
  // Skip common labels
  const skipPatterns = [
    /състав|composition|ingredients|съставки/i,
    /дозировка|dosage|dose/i,
    /цена|price|лв/i,
    /^\d+\s*$/,  // Pure numbers
  ];
  
  for (const line of lines) {
    const cleaned = line
      .replace(/[^\wа-яА-ЯёЁ\s\-]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    
    if (cleaned.length < 3) continue;
    
    // Skip lines matching skip patterns
    if (skipPatterns.some(pattern => pattern.test(cleaned))) {
      continue;
    }
    
    // Return first 5 words max
    const words = cleaned.split(/\s+/);
    return words.slice(0, Math.min(5, words.length)).join(' ');
  }
  
  // Fallback: return first line
  return lines[0].replace(/[^\wа-яА-ЯёЁ\s\-]/g, ' ').replace(/\s+/g, ' ').trim().substring(0, 50);
}

// AI-powered product analysis function
async function generateProductAnalysis(product: any): Promise<any> {
  // This is a rule-based AI system that evaluates products
  // In production, this could use a more sophisticated ML model
  
  const analysis = {
    id: `analysis_${Date.now()}`,
    productId: product.id,
    activeIngredientsScore: 0,
    therapeuticDoseScore: 0,
    contraindicationsScore: 0,
    synergyScore: 0,
    formEfficiencyScore: 0,
    overallRating: 0,
    alternatives: [] as string[]
  };

  // 1. Active Ingredients Score (0-100)
  const composition = product.composition.toLowerCase();
  let ingredientScore = 50;
  
  // Check for high-value ingredients
  const premiumIngredients = ['collagen', 'колаген', 'omega', 'омега', 'coq10', 'коензим'];
  const hasPremium = premiumIngredients.some(ing => composition.includes(ing));
  if (hasPremium) ingredientScore += 20;
  
  // Check for vitamins
  if (/vitamin|витамин/.test(composition)) ingredientScore += 10;
  
  // Check for minerals
  if (/zinc|цинк|selenium|селен|magnesium|магнезий/.test(composition)) ingredientScore += 10;
  
  analysis.activeIngredientsScore = Math.min(100, ingredientScore);

  // 2. Therapeutic Dose Score (0-100)
  let doseScore = 60;
  
  // Check for specific dosage amounts
  if (/\d+\s*(?:mg|mcg|g|iu)/i.test(product.composition)) {
    doseScore += 20;
  }
  
  // Check for standardized extracts
  if (/\d+%/.test(product.composition)) {
    doseScore += 15;
  }
  
  analysis.therapeuticDoseScore = Math.min(100, doseScore);

  // 3. Contraindications Score (0-100) - higher is safer
  let safetyScore = 80;
  
  // Natural ingredients are generally safer
  if (/organic|органичен|natural|природен/.test(composition)) {
    safetyScore += 10;
  }
  
  analysis.contraindicationsScore = Math.min(100, safetyScore);

  // 4. Synergy Score (0-100)
  let synergyScore = 50;
  
  // Multiple complementary ingredients increase synergy
  const ingredientCount = (composition.match(/,/g) || []).length + 1;
  if (ingredientCount >= 3) synergyScore += 20;
  if (ingredientCount >= 5) synergyScore += 10;
  
  // Check for known synergies
  if (composition.includes('vitamin c') && composition.includes('collagen')) {
    synergyScore += 15;
  }
  
  analysis.synergyScore = Math.min(100, synergyScore);

  // 5. Form Efficiency Score (0-100)
  let formScore = 70;
  
  const dosage = product.dosage.toLowerCase();
  
  // Liquid forms are generally more bioavailable
  if (/liquid|течен|флакон/i.test(dosage)) {
    formScore += 15;
  }
  
  // Capsules are convenient
  if (/капсул/i.test(dosage)) {
    formScore += 10;
  }
  
  analysis.formEfficiencyScore = Math.min(100, formScore);

  // Calculate overall rating (weighted average)
  analysis.overallRating = Math.round(
    (analysis.activeIngredientsScore * 0.3 +
     analysis.therapeuticDoseScore * 0.25 +
     analysis.contraindicationsScore * 0.2 +
     analysis.synergyScore * 0.15 +
     analysis.formEfficiencyScore * 0.1)
  );

  // Generate alternatives (products with similar ingredients but better scores)
  const allProducts = await storage.getAllProducts();
  const alternatives = allProducts
    .filter(p => p.id !== product.id)
    .filter(p => {
      // Find products with similar base ingredients
      const baseIngredient = extractBaseIngredient(product.composition);
      return p.composition.toLowerCase().includes(baseIngredient.toLowerCase());
    })
    .slice(0, 3)
    .map(p => p.id);
  
  analysis.alternatives = alternatives;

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
