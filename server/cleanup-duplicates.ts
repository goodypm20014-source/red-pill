import { storage } from './storage';
import { db } from './db';
import { eq, sql } from 'drizzle-orm';
import { products, analysisResults, productImages, type Product } from '@shared/schema';

/**
 * Cleanup script to merge duplicate products in the database
 * 
 * Strategy:
 * 1. Find all products
 * 2. Group duplicates using findSimilarProducts (≥0.85 threshold)
 * 3. For each group, keep the "best" product (most complete data)
 * 4. Merge analysis_results and product_images to the best product
 * 5. Delete inferior duplicates
 */

interface DuplicateGroup {
  bestProduct: Product;
  duplicates: Product[];
}

async function findAllDuplicateGroups(): Promise<DuplicateGroup[]> {
  console.log('🔍 Finding all duplicate groups...');
  
  const allProducts = await storage.getAllProducts();
  const processedIds = new Set<string>();
  const groups: DuplicateGroup[] = [];
  
  for (const product of allProducts) {
    if (processedIds.has(product.id)) {
      continue; // Already part of a group
    }
    
    // Find similar products (lower threshold for cleanup to catch more variations)
    const similarProducts = await storage.findSimilarProducts(
      product.name,
      0.80, // Lower threshold for aggressive cleanup
      product.composition
    );
    
    if (similarProducts.length === 0) {
      // No duplicates found
      processedIds.add(product.id);
      continue;
    }
    
    // Build group (current product + similar products)
    const groupProducts = [
      { 
        product,
        nameSimilarity: 1.0,
        compositionSimilarity: 1.0
      },
      ...similarProducts
    ];
    
    // Select best product (prioritize: composition length, images count, earliest created)
    const bestMatch = groupProducts.reduce((best, current) => {
      const bestComp = best.product.composition?.length || 0;
      const currentComp = current.product.composition?.length || 0;
      const bestImages = best.product.imagesCount || 0;
      const currentImages = current.product.imagesCount || 0;
      
      // Prioritize longer composition (more complete data)
      if (currentComp > bestComp) return current;
      if (currentComp < bestComp) return best;
      
      // If composition is equal, prioritize more images
      if (currentImages > bestImages) return current;
      if (currentImages < bestImages) return best;
      
      // If still equal, keep the earliest created
      const bestDate = new Date(best.product.createdAt).getTime();
      const currentDate = new Date(current.product.createdAt).getTime();
      return currentDate < bestDate ? current : best;
    });
    
    const duplicates = groupProducts
      .filter(p => p.product.id !== bestMatch.product.id)
      .map(p => p.product);
    
    if (duplicates.length > 0) {
      console.log(`\n📦 Group: "${bestMatch.product.name}"`);
      console.log(`  ✅ KEEP: ${bestMatch.product.id} (composition: ${bestMatch.product.composition?.length || 0} chars, images: ${bestMatch.product.imagesCount || 0})`);
      duplicates.forEach(dup => {
        console.log(`  ❌ DELETE: ${dup.id} (name: "${dup.name}", composition: ${dup.composition?.length || 0} chars)`);
      });
      
      groups.push({
        bestProduct: bestMatch.product,
        duplicates
      });
    }
    
    // Mark all products in this group as processed
    groupProducts.forEach(p => processedIds.add(p.product.id));
  }
  
  return groups;
}

async function mergeAndDelete(group: DuplicateGroup): Promise<void> {
  const { bestProduct, duplicates } = group;
  
  console.log(`\n🔧 Merging duplicates into ${bestProduct.id}...`);
  
  for (const duplicate of duplicates) {
    try {
      // Check if bestProduct already has analysis
      const existingAnalysis = await db
        .select()
        .from(analysisResults)
        .where(eq(analysisResults.productId, bestProduct.id))
        .limit(1);
      
      // Only migrate analysis if bestProduct doesn't have one
      if (existingAnalysis.length === 0) {
        await db
          .update(analysisResults)
          .set({ productId: bestProduct.id })
          .where(eq(analysisResults.productId, duplicate.id));
        
        console.log(`    📊 Migrated analysis from ${duplicate.id}`);
      } else {
        // Delete duplicate's analysis
        await db
          .delete(analysisResults)
          .where(eq(analysisResults.productId, duplicate.id));
        
        console.log(`    🗑️  Deleted duplicate analysis from ${duplicate.id}`);
      }
      
      // Migrate product_images to best product
      await db
        .update(productImages)
        .set({ productId: bestProduct.id })
        .where(eq(productImages.productId, duplicate.id));
      
      console.log(`    🖼️  Migrated images from ${duplicate.id}`);
      
      // Update imagesCount on best product
      const imageCount = await db
        .select({ count: sql<number>`count(*)` })
        .from(productImages)
        .where(eq(productImages.productId, bestProduct.id));
      
      await db
        .update(products)
        .set({ imagesCount: Number(imageCount[0]?.count || 0) })
        .where(eq(products.id, bestProduct.id));
      
      // Delete duplicate product
      await db
        .delete(products)
        .where(eq(products.id, duplicate.id));
      
      console.log(`  ✅ Merged and deleted ${duplicate.id}`);
    } catch (error) {
      console.error(`  ❌ Failed to merge ${duplicate.id}:`, error);
    }
  }
}

async function main() {
  try {
    console.log('🧹 Starting duplicate cleanup...\n');
    
    const groups = await findAllDuplicateGroups();
    
    if (groups.length === 0) {
      console.log('✅ No duplicates found!');
      return;
    }
    
    console.log(`\n📊 Found ${groups.length} duplicate group(s)\n`);
    console.log('=' .repeat(60));
    
    // Ask for confirmation (in production, we'd prompt user here)
    console.log('\n⚠️  This will DELETE duplicate products and merge their data.');
    console.log('Press Ctrl+C to cancel, or wait 5 seconds to proceed...\n');
    
    await new Promise(resolve => setTimeout(resolve, 5000));
    
    console.log('🚀 Starting merge process...\n');
    
    for (const group of groups) {
      await mergeAndDelete(group);
    }
    
    console.log('\n✅ Cleanup complete!');
    
    // Show final stats
    const finalCount = await db
      .select({ count: sql<number>`count(*)` })
      .from(products);
    console.log(`\n📊 Final product count: ${finalCount[0]?.count || 0}`);
    
  } catch (error) {
    console.error('❌ Cleanup failed:', error);
    process.exit(1);
  }
}

main();
