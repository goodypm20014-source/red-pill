import sharp from 'sharp';
import fs from 'fs/promises';
import { type Product } from '@shared/schema';
import { calculateOCRMatchScore } from './utils/ocr-scoring';
import { ObjectStorageService } from './objectStorage';
import { setObjectAclPolicy } from './objectAcl';

export interface ImageUploadResult {
  imageUrl: string;
  matchScore: number;
  imageId: string;
}

/**
 * Process and upload product image to Object Storage
 * 200x200px square thumbnails for mobile verification
 * 
 * @param sourceFile - Path to uploaded file
 * @param productId - ID of product
 * @param matchedProduct - Product data for scoring
 * @param ocrText - Raw OCR text for scoring
 * @returns Image metadata with cloud storage URL
 */
export async function processProductImage(
  sourceFile: string,
  productId: string,
  matchedProduct: Product,
  ocrText: string
): Promise<ImageUploadResult> {
  
  const imageId = `img_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  
  try {
    // Compress to 200x200px square with Sharp (server-side final processing)
    const compressedBuffer = await sharp(sourceFile)
      .resize(200, 200, { 
        fit: 'cover', // Crop to square
        position: 'center'
      })
      .jpeg({ 
        quality: 80,
        progressive: true 
      })
      .toBuffer();
    
    // Upload to Object Storage
    const objectStorage = new ObjectStorageService();
    const uploadURL = await objectStorage.getObjectEntityUploadURL();
    
    // Upload buffer to cloud storage
    const uploadResponse = await fetch(uploadURL, {
      method: 'PUT',
      headers: {
        'Content-Type': 'image/jpeg',
      },
      body: compressedBuffer,
    });

    if (!uploadResponse.ok) {
      throw new Error(`Failed to upload to object storage: ${uploadResponse.statusText}`);
    }

    // Get clean URL without query parameters
    const storageURL = uploadURL.split('?')[0];
    
    // Set ACL policy for public access
    const normalizedPath = objectStorage.normalizeObjectEntityPath(storageURL);
    const objectFile = await objectStorage.getObjectEntityFile(normalizedPath);
    await setObjectAclPolicy(objectFile, {
      owner: 'system',
      visibility: 'public'
    });
    
    // Calculate OCR match score
    const matchScore = calculateOCRMatchScore(ocrText, matchedProduct);
    
    console.log(`✅ Image uploaded to cloud: ${normalizedPath} (score: ${matchScore.toFixed(1)}%)`);
    
    return {
      imageUrl: normalizedPath,
      matchScore,
      imageId
    };
  } finally {
    // Always cleanup temp file
    await fs.unlink(sourceFile).catch(() => {});
  }
}

