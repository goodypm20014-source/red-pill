/**
 * Browser-side image compression using Canvas API
 * Reduces file size while maintaining visual quality for OCR verification
 */

import { computeDHash } from './perceptual-hash';

export interface CompressionOptions {
  size?: number; // Square size (default 200x200)
  quality?: number; // 0-1
}

export async function compressImage(
  file: File,
  options: CompressionOptions = {}
): Promise<File> {
  const {
    size = 200, // Square thumbnail for mobile verification
    quality = 0.8
  } = options;

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    
    reader.onerror = () => reject(new Error('Failed to read file'));
    
    reader.onload = (e) => {
      const img = new Image();
      
      img.onerror = () => reject(new Error('Failed to load image'));
      
      img.onload = () => {
        // Create square canvas
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Failed to get canvas context'));
          return;
        }

        // Calculate crop dimensions for square (cover mode)
        const { width, height } = img;
        const scale = Math.max(size / width, size / height);
        const scaledWidth = width * scale;
        const scaledHeight = height * scale;
        const offsetX = (size - scaledWidth) / 2;
        const offsetY = (size - scaledHeight) / 2;

        // Draw image centered and cropped to square
        ctx.drawImage(img, offsetX, offsetY, scaledWidth, scaledHeight);

        canvas.toBlob(
          (blob) => {
            if (!blob) {
              reject(new Error('Failed to compress image'));
              return;
            }

            // Create new File object
            const compressedFile = new File([blob], file.name, {
              type: 'image/jpeg',
              lastModified: Date.now()
            });

            resolve(compressedFile);
          },
          'image/jpeg',
          quality
        );
      };

      img.src = e.target?.result as string;
    };

    reader.readAsDataURL(file);
  });
}

export async function uploadProductImage(
  productId: string,
  imageFile: File,
  ocrText: string
): Promise<{
  success: boolean;
  matchScore: number;
  highConfidence: boolean;
  imageUrl: string;
  message: string;
  imageUpgraded?: boolean;
}> {
  // Compute perceptual hash BEFORE compression (more accurate on original image)
  const imageHash = await computeDHash(imageFile);
  
  // Compress to 200x200px square for verification
  const compressedFile = await compressImage(imageFile, {
    size: 200,
    quality: 0.8
  });

  const formData = new FormData();
  formData.append('image', compressedFile);
  formData.append('productId', productId);
  formData.append('ocrText', ocrText);
  formData.append('phash64', imageHash); // Send perceptual hash

  const response = await fetch('/api/images/upload', {
    method: 'POST',
    body: formData
  });

  if (!response.ok) {
    throw new Error('Failed to upload image');
  }

  const result = await response.json();
  return {
    success: result.success,
    matchScore: result.image.matchScore,
    highConfidence: result.highConfidence,
    imageUrl: result.image.imageUrl,
    message: result.message,
    imageUpgraded: result.imageUpgraded
  };
}
