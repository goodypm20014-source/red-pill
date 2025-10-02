import type { Express } from "express";
import { createServer, type Server } from "http";
import { storage } from "./storage";
import multer from 'multer';
import { createWorker, type Worker } from 'tesseract.js';
import sharp from 'sharp';
import path from 'path';
import fs from 'fs';
import { searchExternalAPIs } from './external-api';
import { processProductImage } from './image-handler';
import { isHighConfidence } from './utils/ocr-scoring';
import { ObjectStorageService, ObjectNotFoundError } from './objectStorage';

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
  
  // Version check endpoint
  app.get('/api/version', async (req, res) => {
    try {
      // Read package.json for version info
      const packageJson = JSON.parse(
        await fs.promises.readFile(path.join(import.meta.dirname, '..', 'package.json'), 'utf-8')
      );
      
      res.json({
        version: packageJson.version || '1.0.0',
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

  // Add new product (for saving external API results)
  app.post('/api/products', async (req, res) => {
    try {
      const product = req.body;
      if (!product.id || !product.name || !product.dosage || !product.composition || !product.price || !product.searchTerms) {
        return res.status(400).json({ error: 'Missing required product fields' });
      }
      
      // Check if product already exists
      const existing = await storage.getProductById(product.id);
      if (existing) {
        return res.status(409).json({ error: 'Product already exists', product: existing });
      }
      
      const newProduct = await storage.addProduct(product);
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
2. Key active ingredients with dosages
3. Product type (capsules, tablets, powder, etc.)

Return ONLY a JSON object with this structure:
{
  "name": "Brand Product Name",
  "ingredients": "Ingredient 1 (dosage), Ingredient 2 (dosage)...",
  "type": "capsules/tablets/powder"
}

Be precise with the brand and product name. If you can't read it clearly, return null.`;

      // Call Gemini Vision API with proper format
      const result = await model.generateContent([
        {
          inlineData: {
            data: base64Image,
            mimeType: req.file.mimetype, // Use actual uploaded file MIME type
          },
        },
        { text: prompt }
      ]);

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

        return res.json({
          found: true,
          product: exactMatch,
          analysis,
          source: 'vision_api',
          visionData,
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
        const savedProduct = await storage.addProduct(externalProduct);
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

      // Not found in external APIs - CREATE NEW PRODUCT from Gemini Vision data
      console.log('📝 Creating new product from Gemini Vision data...');
      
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
      
      const savedProduct = await storage.addProduct(newProduct);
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
      if (error.message?.includes('API key')) {
        userMessage = 'Gemini API key е невалиден';
      } else if (error.message?.includes('quota')) {
        userMessage = 'Превишен лимит на API заявки';
      } else if (error.message?.includes('parse')) {
        userMessage = 'Не успях да разчета отговора на AI';
      }
      
      res.status(500).json({ 
        error: 'Vision search failed',
        message: userMessage || 'Възникна грешка при разпознаване'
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

  // Upload product image with OCR quality scoring
  app.post('/api/images/upload', upload.single('image'), async (req: any, res) => {
    // Check for rejected files (MIME validation failed)
    if (!req.file) {
      return res.status(415).json({ error: 'Invalid file type. Only JPEG, PNG, and WebP images are allowed.' });
    }

    const uploadedFilePath = req.file.path;

    try {
      const { productId, ocrText } = req.body;
      
      if (!productId || !ocrText) {
        return res.status(400).json({ error: 'Product ID and OCR text required' });
      }

      // Get product for scoring
      const product = await storage.getProductById(productId);
      if (!product) {
        return res.status(404).json({ error: 'Product not found' });
      }

      // Process and compress image (this creates final compressed file)
      const result = await processProductImage(
        uploadedFilePath,
        productId,
        product,
        ocrText
      );

      // Save image metadata to database
      const savedImage = await storage.saveProductImage({
        productId,
        ocrText,
        matchScore: result.matchScore,
        imageUrl: result.imageUrl,
        originalImageUrl: null,
        width: null,
        height: null,
        sizeBytes: null,
        phash64: null,
        hashMethod: 'dhash64',
        hashVersion: 1,
        qualityScore: result.matchScore
      });

      // Get current best image to check if upgrade needed
      const currentBestImageId = product.bestImageId;
      let oldImageDeleted = false;

      if (currentBestImageId) {
        const currentBestImage = await storage.getProductImageById(currentBestImageId);
        
        // If new image has higher score, replace the old one
        if (currentBestImage && 
            savedImage.matchScore !== null && 
            currentBestImage.matchScore !== null &&
            savedImage.matchScore > currentBestImage.matchScore) {
          const objectStorageService = new ObjectStorageService();
          
          // Delete old image from Object Storage
          try {
            await objectStorageService.deleteObjectEntity(currentBestImage.imageUrl);
            console.log(`🔄 Upgraded image for product ${productId}: ${currentBestImage.matchScore}% → ${savedImage.matchScore}%`);
            oldImageDeleted = true;
          } catch (error) {
            console.error('Failed to delete old image from storage:', error);
          }

          // Delete old image metadata from database
          await storage.deleteProductImage(currentBestImageId);
          
          // Set new image as best
          await storage.updateProductBestImage(productId, savedImage.id);
        }
      } else {
        // No best image yet, set this as best
        await storage.updateProductBestImage(productId, savedImage.id);
      }

      res.json({
        success: true,
        image: savedImage,
        highConfidence: isHighConfidence(result.matchScore),
        message: result.matchScore >= 70 
          ? 'Снимката е качествена и ясна' 
          : 'Ниско качество - моля потвърдете продукта'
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

// AI-powered product analysis function
async function generateProductAnalysis(product: any): Promise<any> {
  // This is a rule-based AI system that evaluates products
  // In production, this could use a more sophisticated ML model
  
  const analysis = {
    id: `analysis_${Date.now()}`,
    productId: product.id,
    activeIngredientsScore: 0,
    activeIngredientsReasoning: '',
    therapeuticDoseScore: 0,
    therapeuticDoseReasoning: '',
    contraindicationsScore: 0,
    contraindicationsReasoning: '',
    synergyScore: 0,
    synergyReasoning: '',
    formEfficiencyScore: 0,
    formEfficiencyReasoning: '',
    scientificEvidenceScore: 0,
    scientificEvidenceReasoning: '',
    manufacturerQualityScore: 0,
    manufacturerQualityReasoning: '',
    drugInteractionsScore: 0,
    drugInteractionsReasoning: '',
    valueForMoneyScore: 0,
    valueForMoneyReasoning: '',
    overallRating: 0,
    alternatives: [] as string[]
  };

  // 1. Active Ingredients Score (0-100)
  const composition = product.composition.toLowerCase();
  let ingredientScore = 50;
  const reasonParts: string[] = [];
  
  // Check for high-value ingredients
  const premiumIngredients = ['collagen', 'колаген', 'omega', 'омега', 'coq10', 'коензим'];
  const hasPremium = premiumIngredients.some(ing => composition.includes(ing));
  if (hasPremium) {
    ingredientScore += 20;
    reasonParts.push('Съдържа ценни активни съставки като колаген, омега-3 или коензим Q10');
  }
  
  // Check for vitamins
  if (/vitamin|витамин/.test(composition)) {
    ingredientScore += 10;
    reasonParts.push('Включва витамини за допълнителна полза');
  }
  
  // Check for minerals
  if (/zinc|цинк|selenium|селен|magnesium|магнезий/.test(composition)) {
    ingredientScore += 10;
    reasonParts.push('Съдържа важни минерали');
  }
  
  analysis.activeIngredientsScore = Math.min(100, ingredientScore);
  analysis.activeIngredientsReasoning = reasonParts.length > 0 
    ? reasonParts.join('. ') + '.'
    : 'Съдържа основни активни съставки без значителни премиум добавки.';

  // 2. Therapeutic Dose Score (0-100)
  let doseScore = 60;
  const doseReasonParts: string[] = [];
  
  // Check for specific dosage amounts
  if (/\d+\s*(?:mg|mcg|g|iu)/i.test(product.composition)) {
    doseScore += 20;
    doseReasonParts.push('Посочени са точни дозировки на съставките');
  }
  
  // Check for standardized extracts
  if (/\d+%/.test(product.composition)) {
    doseScore += 15;
    doseReasonParts.push('Използват се стандартизирани екстракти с гарантирано съдържание');
  }
  
  analysis.therapeuticDoseScore = Math.min(100, doseScore);
  analysis.therapeuticDoseReasoning = doseReasonParts.length > 0
    ? doseReasonParts.join('. ') + '.'
    : 'Дозировките са в приемлив диапазон, но липсва детайлна информация.';

  // 3. Contraindications Score (0-100) - higher is safer
  let safetyScore = 80;
  const safetyReasonParts: string[] = [];
  
  // Natural ingredients are generally safer
  if (/organic|органичен|natural|природен/.test(composition)) {
    safetyScore += 10;
    safetyReasonParts.push('Съдържа натурални или органични съставки с по-малък риск');
  }
  
  analysis.contraindicationsScore = Math.min(100, safetyScore);
  analysis.contraindicationsReasoning = safetyReasonParts.length > 0
    ? safetyReasonParts.join('. ') + '. Консултирайте лекар при хронични заболявания или бременност.'
    : 'Общо добра поносимост, но винаги консултирайте лекар при хронични заболявания или бременност.';

  // 4. Synergy Score (0-100)
  let synergyScore = 50;
  const synergyReasonParts: string[] = [];
  
  // Multiple complementary ingredients increase synergy
  const ingredientCount = (composition.match(/,/g) || []).length + 1;
  if (ingredientCount >= 3) {
    synergyScore += 20;
    synergyReasonParts.push(`Съдържа ${ingredientCount} взаимно допълващи се съставки`);
  }
  if (ingredientCount >= 5) {
    synergyScore += 10;
  }
  
  // Check for known synergies
  if (composition.includes('vitamin c') && composition.includes('collagen')) {
    synergyScore += 15;
    synergyReasonParts.push('Витамин C подпомага усвояването на колагена');
  }
  
  analysis.synergyScore = Math.min(100, synergyScore);
  analysis.synergyReasoning = synergyReasonParts.length > 0
    ? synergyReasonParts.join('. ') + '.'
    : 'Основни съставки без изразена синергия между тях.';

  // 5. Form Efficiency Score (0-100)
  let formScore = 70;
  const formReasonParts: string[] = [];
  
  const dosage = product.dosage.toLowerCase();
  
  // Liquid forms are generally more bioavailable
  if (/liquid|течен|флакон/i.test(dosage)) {
    formScore += 15;
    formReasonParts.push('Течната форма осигурява по-бързо и пълно усвояване');
  }
  
  // Capsules are convenient
  if (/капсул/i.test(dosage)) {
    formScore += 10;
    formReasonParts.push('Капсулите са удобни за прием и добре се усвояват');
  }
  
  if (/таблетк/i.test(dosage)) {
    formReasonParts.push('Таблетките са удобна и стандартна форма за прием');
  }
  
  analysis.formEfficiencyScore = Math.min(100, formScore);
  analysis.formEfficiencyReasoning = formReasonParts.length > 0
    ? formReasonParts.join('. ') + '.'
    : 'Стандартна форма на продукта с добра биодостъпност.';

  // 6. Scientific Evidence Score (0-100)
  let scienceScore = 50;
  const scienceReasonParts: string[] = [];
  
  // Check for standardized extracts and specific concentrations
  if (/\d+%/.test(composition)) {
    scienceScore += 20;
    scienceReasonParts.push('Използва стандартизирани екстракти с гарантирано съдържание');
  }
  
  // Check for well-researched ingredients
  const researchedIngredients = ['coq10', 'коензим', 'silymarin', 'силимарин', 'curcumin', 'куркумин', 'resveratrol', 'ресвератрол'];
  const hasResearched = researchedIngredients.some(ing => composition.includes(ing));
  if (hasResearched) {
    scienceScore += 25;
    scienceReasonParts.push('Съдържа научно изследвани съставки с доказана ефективност');
  }
  
  // Check for scientific terminology
  if (/extract|екстракт|standardized|стандартизиран/.test(composition)) {
    scienceScore += 15;
    scienceReasonParts.push('Посочена е форма и степен на преработка на съставките');
  }
  
  analysis.scientificEvidenceScore = Math.min(100, scienceScore);
  analysis.scientificEvidenceReasoning = scienceReasonParts.length > 0
    ? scienceReasonParts.join('. ') + '.'
    : 'Липсва подробна информация за научна обоснованост на съставките.';

  // 7. Manufacturer Quality Score (0-100)
  let qualityScore = 60;
  const qualityReasonParts: string[] = [];
  
  const productName = product.name.toLowerCase();
  
  // Check for reputable manufacturer indicators
  if (/pharma|фарма|labs|лабс/i.test(productName)) {
    qualityScore += 20;
    qualityReasonParts.push('Произведен от фармацевтична компания с висок стандарт');
  }
  
  // Check for quality indicators in composition
  if (/gmp|haccp|iso|сертификат/.test(composition)) {
    qualityScore += 20;
    qualityReasonParts.push('Има сертификати за качество (GMP, HACCP, ISO)');
  }
  
  // Natural/organic = higher quality control expected
  if (/organic|органичен|bio|био/.test(composition)) {
    qualityScore += 10;
    qualityReasonParts.push('Органичен или БИО продукт с строг контрол');
  }
  
  analysis.manufacturerQualityScore = Math.min(100, qualityScore);
  analysis.manufacturerQualityReasoning = qualityReasonParts.length > 0
    ? qualityReasonParts.join('. ') + '.'
    : 'Няма видими индикатори за специални стандарти на качество. Проверете производителя.';

  // 8. Drug Interactions Score (0-100) - higher means lower risk
  let interactionScore = 75;
  const interactionReasonParts: string[] = [];
  
  // Natural ingredients = lower interaction risk
  if (/natural|природен|plant|растителен/.test(composition)) {
    interactionScore += 15;
    interactionReasonParts.push('Растителни съставки с нисък риск от взаимодействия');
  }
  
  // Vitamins/minerals = well-studied interactions
  if (/vitamin|витамин|mineral|минерал/.test(composition)) {
    interactionScore += 10;
    interactionReasonParts.push('Витамини и минерали с добре изследвани взаимодействия');
  }
  
  // Potent extracts = potential for interactions
  if (/extract.*\d+%|екстракт.*\d+%/.test(composition)) {
    interactionScore -= 10;
    interactionReasonParts.push('Концентрирани екстракти могат да взаимодействат с лекарства');
  }
  
  analysis.drugInteractionsScore = Math.min(100, Math.max(60, interactionScore)); // Clamp to [60, 100]
  analysis.drugInteractionsReasoning = interactionReasonParts.length > 0
    ? interactionReasonParts.join('. ') + '. Консултирайте лекар ако приемате медикаменти.'
    : 'Умерен риск от взаимодействия. Винаги консултирайте лекар ако приемате медикаменти.';

  // 9. Value for Money Score (0-100)
  let valueScore = 50;
  const valueReasonParts: string[] = [];
  
  // Price-to-quality ratio
  const price = product.price || 0;
  const hasQualityIngredients = premiumIngredients.some(ing => composition.includes(ing));
  
  if (price === 0) {
    valueScore = 60;
    valueReasonParts.push('Цената не е известна');
  } else if (price < 20) {
    if (hasQualityIngredients) {
      valueScore = 85;
      valueReasonParts.push('Отлично съотношение цена-качество за премиум съставки');
    } else {
      valueScore = 70;
      valueReasonParts.push('Добра цена за базов продукт');
    }
  } else if (price < 40) {
    if (hasQualityIngredients) {
      valueScore = 75;
      valueReasonParts.push('Средна цена, оправдана от качествени съставки');
    } else {
      valueScore = 55;
      valueReasonParts.push('Средна цена за базови съставки');
    }
  } else {
    if (hasQualityIngredients && scienceScore > 70) {
      valueScore = 70;
      valueReasonParts.push('Висока цена, но оправдана от премиум качество и научна обоснованост');
    } else {
      valueScore = 45;
      valueReasonParts.push('Висока цена, съмнително съотношение цена-качество');
    }
  }
  
  analysis.valueForMoneyScore = Math.min(85, Math.max(45, valueScore)); // Clamp to [45, 85]
  analysis.valueForMoneyReasoning = valueReasonParts.length > 0
    ? valueReasonParts.join('. ') + '.'
    : 'Средно съотношение цена-качество.';

  // Calculate overall rating (weighted average of all 9 categories)
  analysis.overallRating = Math.round(
    (analysis.activeIngredientsScore * 0.20 +      // Active ingredients quality
     analysis.therapeuticDoseScore * 0.15 +        // Therapeutic dosage
     analysis.contraindicationsScore * 0.15 +      // Safety profile
     analysis.synergyScore * 0.10 +                // Ingredient synergy
     analysis.formEfficiencyScore * 0.05 +         // Form bioavailability
     analysis.scientificEvidenceScore * 0.15 +     // Scientific backing
     analysis.manufacturerQualityScore * 0.10 +    // Manufacturing standards
     analysis.drugInteractionsScore * 0.05 +       // Medication compatibility
     analysis.valueForMoneyScore * 0.05)           // Price-quality ratio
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
