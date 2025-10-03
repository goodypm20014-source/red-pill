/**
 * Browser-side image compression using Canvas API
 * Reduces file size while maintaining visual quality for OCR verification
 */

import { computeDHash } from './perceptual-hash';

export interface CompressionOptions {
  size?: number; // Square size (default 200x200)
  quality?: number; // 0-1
  removeBackground?: boolean; // AI background removal
}

/**
 * Remove background from image using AI (browser-based, free)
 * Uses @imgly/background-removal for client-side processing
 */
async function removeBackground(file: File): Promise<Blob> {
  // Dynamic import to avoid loading on every page
  const { removeBackground: removeBg } = await import('@imgly/background-removal');
  
  console.log('🎨 Removing background with AI...');
  
  // Remove background (returns Blob with transparent PNG)
  const blob = await removeBg(file);
  
  console.log('✅ Background removed successfully');
  return blob;
}

/**
 * Add white background to transparent PNG
 */
function addWhiteBackground(transparentBlob: Blob): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    
    reader.onerror = () => reject(new Error('Failed to read blob'));
    
    reader.onload = (e) => {
      const img = new Image();
      
      img.onerror = () => reject(new Error('Failed to load image'));
      
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Failed to get canvas context'));
          return;
        }
        
        // Fill with white background
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        
        // Draw transparent image on top
        ctx.drawImage(img, 0, 0);
        
        canvas.toBlob(
          (blob) => {
            if (!blob) {
              reject(new Error('Failed to create blob'));
              return;
            }
            resolve(blob);
          },
          'image/png',
          1.0 // Max quality for white background
        );
      };
      
      img.src = e.target?.result as string;
    };
    
    reader.readAsDataURL(transparentBlob);
  });
}

export async function compressImage(
  file: File,
  options: CompressionOptions = {}
): Promise<File> {
  const {
    size = 200, // Square thumbnail for mobile verification
    quality = 0.8,
    removeBackground: shouldRemoveBackground = false
  } = options;

  // Step 1: Remove background if requested
  let processedFile: File | Blob = file;
  
  if (shouldRemoveBackground) {
    try {
      // Remove background (returns transparent PNG)
      const transparentBlob = await removeBackground(file);
      
      // Add white background (clean product image)
      const whiteBackgroundBlob = await addWhiteBackground(transparentBlob);
      
      processedFile = new File([whiteBackgroundBlob], file.name, {
        type: 'image/png',
        lastModified: Date.now()
      });
      
      console.log('✅ Background removed and replaced with white');
    } catch (error) {
      console.warn('⚠️ Background removal failed, using original:', error);
      // Continue with original file on error
    }
  }

  // Step 2: Compress to target size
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

        // Fill with white background (for transparent images)
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, size, size);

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

    reader.readAsDataURL(processedFile);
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
  
  // Compress to 200x200px square (fast client-side compression)
  const compressedFile = await compressImage(imageFile, {
    size: 200,
    quality: 0.8,
    removeBackground: false // Disabled for speed - background doesn't affect OCR accuracy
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
