import sharp from 'sharp';
import path from 'path';
import fs from 'fs/promises';
import { type Product } from '@shared/schema';
import { calculateOCRMatchScore } from './utils/ocr-scoring';

export interface ImageUploadResult {
  imageUrl: string;
  matchScore: number;
  imageId: string;
}

/**
 * Compress and save product image
 * 
 * @param sourceFile - Path to uploaded file
 * @param productId - ID of product
 * @param matchedProduct - Product data for scoring
 * @param ocrText - Raw OCR text for scoring
 * @returns Image metadata
 */
export async function processProductImage(
  sourceFile: string,
  productId: string,
  matchedProduct: Product,
  ocrText: string
): Promise<ImageUploadResult> {
  
  // Generate unique image ID
  const imageId = `img_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  
  // Create target directory
  const targetDir = path.join(process.cwd(), 'public', 'product-images', productId);
  await fs.mkdir(targetDir, { recursive: true });
  
  // Target file path
  const filename = `${imageId}.jpg`;
  const targetPath = path.join(targetDir, filename);
  
  // Compress image with Sharp
  await sharp(sourceFile)
    .resize(1200, 1200, { 
      fit: 'inside', // Maintain aspect ratio
      withoutEnlargement: true // Don't upscale small images
    })
    .jpeg({ 
      quality: 80, // Good balance of quality/size
      progressive: true 
    })
    .toFile(targetPath);
  
  // Delete original uploaded file
  await fs.unlink(sourceFile).catch(() => {}); // Ignore errors
  
  // Calculate OCR match score
  const matchScore = calculateOCRMatchScore(ocrText, matchedProduct);
  
  // Return relative URL (for serving via Express static)
  const imageUrl = `/product-images/${productId}/${filename}`;
  
  console.log(`✅ Image processed: ${imageUrl} (score: ${matchScore.toFixed(1)}%)`);
  
  return {
    imageUrl,
    matchScore,
    imageId
  };
}

/**
 * Create thumbnail version of image for client-side caching
 */
export async function createThumbnail(
  sourceFile: string,
  targetPath: string
): Promise<void> {
  await sharp(sourceFile)
    .resize(480, 480, {
      fit: 'inside',
      withoutEnlargement: true
    })
    .jpeg({
      quality: 70,
      progressive: true
    })
    .toFile(targetPath);
}
