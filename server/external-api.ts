import { type Product } from "@shared/schema";
import { generateSearchVariations } from './utils/transliteration';

interface OpenFoodFactsProduct {
  product_name?: string;
  brands?: string;
  ingredients_text?: string;
  nutriments?: {
    [key: string]: number;
  };
  serving_size?: string;
}

interface OpenFoodFactsResponse {
  products: OpenFoodFactsProduct[];
  count: number;
}

interface MyMemoryTranslationResponse {
  responseData: {
    translatedText: string;
  };
  responseStatus: number;
}

/**
 * Detect if text contains Cyrillic characters (Bulgarian)
 */
function isCyrillic(text: string): boolean {
  return /[\u0400-\u04FF]/.test(text);
}

/**
 * In-memory cache for translations to reduce API calls
 * Key: Bulgarian text, Value: English translation
 */
const translationCache = new Map<string, string>();

/**
 * Translate Bulgarian text to English using MyMemory Translation API
 * Free API - 1000 words/day per IP
 * 
 * Uses in-memory caching to minimize API calls for repeated queries
 */
async function translateBulgarianToEnglish(text: string): Promise<string | null> {
  try {
    if (!isCyrillic(text)) {
      // Not Bulgarian, return original
      return null;
    }

    // Check cache first
    const cacheKey = text.toLowerCase().trim();
    if (translationCache.has(cacheKey)) {
      const cached = translationCache.get(cacheKey)!;
      console.log(`💾 Using cached translation: "${text}" → "${cached}"`);
      return cached;
    }

    console.log(`🔤 Translating Bulgarian to English: "${text}"`);

    const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=bg|en`;
    
    const response = await fetch(url, {
      headers: {
        'User-Agent': 'HAPCHE Mobile Supplement Analyzer - Educational Project'
      }
    });

    if (!response.ok) {
      console.error('Translation API error:', response.statusText);
      return null;
    }

    const data: MyMemoryTranslationResponse = await response.json();

    if (data.responseStatus !== 200 || !data.responseData?.translatedText) {
      console.error('Translation failed:', data.responseStatus);
      return null;
    }

    const translated = data.responseData.translatedText;
    console.log(`✅ Translated: "${text}" → "${translated}"`);
    
    // Cache the translation
    translationCache.set(cacheKey, translated);
    
    return translated;

  } catch (error) {
    console.error('Translation error:', error);
    return null;
  }
}

/**
 * Search for products on Open Food Facts
 * Free, open source database of food/supplement products
 * 
 * Strategy:
 * 1. If Bulgarian (Cyrillic) → translate to English first
 * 2. If translation fails → fallback to transliteration
 * 3. Search Open Food Facts with English term
 */
export async function searchOpenFoodFacts(query: string): Promise<Product | null> {
  try {
    let searchTerm = query;
    let translatedTerm: string | null = null;
    
    // Step 1: Try translation for Bulgarian queries
    if (isCyrillic(query)) {
      translatedTerm = await translateBulgarianToEnglish(query);
      
      if (translatedTerm) {
        searchTerm = translatedTerm;
        console.log(`🌐 Using translated term for search: "${searchTerm}"`);
      } else {
        // Translation failed, fallback to transliteration
        console.log('⚠️ Translation failed, using transliteration fallback');
        const queryVariations = generateSearchVariations(query);
        const latinVariants = queryVariations.filter(v => /^[a-z0-9\s&-]+$/i.test(v));
        searchTerm = latinVariants[0] || query;
        console.log(`🌐 Using transliterated term for search: "${searchTerm}"`);
      }
    } else {
      console.log(`🌐 Using original English term for search: "${searchTerm}"`);
    }
    
    // Generate all variations for searchTerms storage
    const queryVariations = generateSearchVariations(query);
    
    // Open Food Facts API endpoint with "supplement" filter for better results
    const supplementQuery = `${searchTerm} supplement`;
    const url = `https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(supplementQuery)}&search_simple=1&action=process&json=1&page_size=10`;
    
    const response = await fetch(url, {
      headers: {
        'User-Agent': 'HAPCHE Mobile Supplement Analyzer - Educational Project'
      }
    });
    
    if (!response.ok) {
      console.error('Open Food Facts API error:', response.statusText);
      return null;
    }
    
    const data: OpenFoodFactsResponse = await response.json();
    
    if (!data.products || data.products.length === 0) {
      console.log('❌ No results from Open Food Facts');
      return null;
    }
    
    // Take first result (most relevant)
    const offProduct = data.products[0];
    
    if (!offProduct.product_name) {
      console.log('❌ Product has no name');
      return null;
    }
    
    console.log(`✅ Found product: ${offProduct.product_name}`);
    
    // Convert to our Product schema
    const product: Product = {
      id: `off_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      name: `${offProduct.brands || ''} ${offProduct.product_name}`.trim(),
      dosage: offProduct.serving_size || 'Виж етикета',
      composition: offProduct.ingredients_text || 'Информация липсва',
      price: 0, // Price not available from Open Food Facts
      searchTerms: [
        query.toLowerCase(), // Original Bulgarian query
        ...(translatedTerm ? [translatedTerm.toLowerCase()] : []), // Translated English
        ...queryVariations, // Transliteration variants (fallback)
        offProduct.product_name.toLowerCase(),
        ...(offProduct.brands?.toLowerCase().split(/\s+/) || [])
      ].filter((term, index, arr) => arr.indexOf(term) === index), // Remove duplicates
      bestImageId: null,
      imagesCount: 0,
      isMedicine: 0,
      createdAt: new Date()
    };
    
    return product;
    
  } catch (error) {
    console.error('Open Food Facts API error:', error);
    return null;
  }
}

/**
 * Master external search function
 * Tries multiple sources in order of preference
 */
export async function searchExternalAPIs(query: string): Promise<Product | null> {
  console.log(`🔍 Starting external API search for: "${query}"`);
  
  // Try Open Food Facts first (free, comprehensive)
  const offResult = await searchOpenFoodFacts(query);
  if (offResult) {
    console.log(`✅ Found via Open Food Facts: ${offResult.name}`);
    return offResult;
  }
  
  // Future: Add more sources here
  // - iHerb API
  // - Amazon Product API
  // - Bulgarian supplement registries
  
  console.log('❌ No results from any external API');
  return null;
}
