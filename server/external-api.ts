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

/**
 * Search for products on Open Food Facts
 * Free, open source database of food/supplement products
 */
export async function searchOpenFoodFacts(query: string): Promise<Product | null> {
  try {
    // Generate transliteration variants for better matching
    // Then use LATIN version for API (not Cyrillic)
    const queryVariations = generateSearchVariations(query);
    const latinVariants = queryVariations.filter(v => /^[a-z0-9\s&-]+$/i.test(v));
    const searchTerm = latinVariants[0] || query; // Use first Latin variant or original
    
    console.log(`🌐 Searching Open Food Facts for: "${searchTerm}" (from "${query}")`);
    
    // Open Food Facts API endpoint
    const url = `https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(searchTerm)}&search_simple=1&action=process&json=1&page_size=10`;
    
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
        ...queryVariations, // Include all transliteration variants
        offProduct.product_name.toLowerCase(),
        ...(offProduct.brands?.toLowerCase().split(/\s+/) || [])
      ].filter((term, index, arr) => arr.indexOf(term) === index) // Remove duplicates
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
