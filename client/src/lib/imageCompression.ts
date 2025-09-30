/**
 * Browser-side image compression using Canvas API
 * Reduces file size while maintaining visual quality for OCR verification
 */

export interface CompressionOptions {
  maxWidth?: number;
  maxHeight?: number;
  quality?: number; // 0-1
}

export async function compressImage(
  file: File,
  options: CompressionOptions = {}
): Promise<File> {
  const {
    maxWidth = 1200,
    maxHeight = 1200,
    quality = 0.8
  } = options;

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    
    reader.onerror = () => reject(new Error('Failed to read file'));
    
    reader.onload = (e) => {
      const img = new Image();
      
      img.onerror = () => reject(new Error('Failed to load image'));
      
      img.onload = () => {
        // Calculate new dimensions
        let { width, height } = img;
        
        if (width > maxWidth || height > maxHeight) {
          const ratio = Math.min(maxWidth / width, maxHeight / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }

        // Create canvas and compress
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Failed to get canvas context'));
          return;
        }

        ctx.drawImage(img, 0, 0, width, height);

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
}> {
  // Compress before upload
  const compressedFile = await compressImage(imageFile, {
    maxWidth: 1200,
    maxHeight: 1200,
    quality: 0.8
  });

  const formData = new FormData();
  formData.append('image', compressedFile);
  formData.append('productId', productId);
  formData.append('ocrText', ocrText);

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
    message: result.message
  };
}
