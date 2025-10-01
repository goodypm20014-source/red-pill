/**
 * Perceptual Image Hashing for Product Recognition
 * 
 * Implements dHash (Difference Hash) algorithm for fast image similarity detection.
 * Used to match user scans against database of known product images BEFORE calling AI.
 * 
 * dHash Algorithm:
 * 1. Normalize image orientation (EXIF)
 * 2. Resize image to 9x8 pixels (72 pixels total)
 * 3. Convert to grayscale
 * 4. Compare each pixel with its right neighbor
 * 5. Generate 64-bit hash based on pixel differences
 * 
 * Advantages:
 * - Fast: O(72) operations
 * - Lighting-invariant (relative differences work in all lighting)
 * - Scale-invariant (downsampled to 9x8 regardless of size)
 * - Small: 64 bits = 16 hex characters
 * 
 * Note: NOT rotation-invariant. Rotated images will have different hashes.
 */

/**
 * Compute dHash (difference hash) for an image
 * @param imageFile - File object from camera/file input
 * @returns Promise<string> - 16 hex character hash (64 bits)
 */
export async function computeDHash(imageFile: File): Promise<string> {
  try {
    // Use createImageBitmap for proper EXIF orientation handling
    const imageBitmap = await createImageBitmap(imageFile, {
      imageOrientation: 'from-image', // Respect EXIF orientation
    });
    
    // Create canvas for resizing to 9x8
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    
    if (!ctx) {
      throw new Error('Failed to get canvas context');
    }
    
    // Resize to 9x8 (we need 9 columns to compare 8 differences)
    const width = 9;
    const height = 8;
    canvas.width = width;
    canvas.height = height;
    
    // Fill with white background (for transparent images)
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, width, height);
    
    // Enable high-quality resampling
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    
    // Draw resized image
    ctx.drawImage(imageBitmap, 0, 0, width, height);
    imageBitmap.close(); // Clean up bitmap
    
    // Get pixel data
    const imageData = ctx.getImageData(0, 0, width, height);
    const pixels = imageData.data;
    
    // Convert to grayscale and compute differences
    const grayscale: number[] = [];
    for (let i = 0; i < pixels.length; i += 4) {
      // Grayscale formula: 0.299*R + 0.587*G + 0.114*B
      const gray = Math.round(
        pixels[i] * 0.299 +
        pixels[i + 1] * 0.587 +
        pixels[i + 2] * 0.114
      );
      grayscale.push(gray);
    }
    
    // Compute hash from horizontal differences
    let hash = '';
    for (let row = 0; row < height; row++) {
      for (let col = 0; col < width - 1; col++) {
        const leftPixel = grayscale[row * width + col];
        const rightPixel = grayscale[row * width + col + 1];
        
        // If left > right, bit is 1, else 0
        hash += leftPixel > rightPixel ? '1' : '0';
      }
    }
    
    // Convert binary string to hex (64 bits = 16 hex chars)
    const hexHash = binaryToHex(hash);
    
    // Validate output format
    if (!/^[0-9a-f]{16}$/.test(hexHash)) {
      throw new Error(`Invalid hash format: ${hexHash}`);
    }
    
    return hexHash;
  } catch (error) {
    throw new Error(`Failed to compute dHash: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/**
 * Convert binary string to hexadecimal
 * @param binary - 64-character binary string
 * @returns 16-character hex string
 */
function binaryToHex(binary: string): string {
  let hex = '';
  for (let i = 0; i < binary.length; i += 4) {
    const chunk = binary.substr(i, 4);
    const value = parseInt(chunk, 2);
    hex += value.toString(16);
  }
  return hex.padStart(16, '0');
}

/**
 * Calculate Hamming distance between two hashes
 * (number of differing bits)
 * 
 * @param hash1 - 16 hex character hash
 * @param hash2 - 16 hex character hash
 * @returns Hamming distance (0-64)
 */
export function hammingDistance(hash1: string, hash2: string): number {
  if (hash1.length !== 16 || hash2.length !== 16) {
    throw new Error('Hashes must be 16 hex characters');
  }
  
  let distance = 0;
  
  for (let i = 0; i < 16; i++) {
    const xor = parseInt(hash1[i], 16) ^ parseInt(hash2[i], 16);
    // Count set bits in XOR result
    distance += countSetBits(xor);
  }
  
  return distance;
}

/**
 * Count number of set bits in a number
 */
function countSetBits(n: number): number {
  let count = 0;
  while (n > 0) {
    count += n & 1;
    n >>= 1;
  }
  return count;
}

/**
 * Check if two images are similar based on Hamming distance
 * 
 * Thresholds:
 * - 0-8: Strong match (same product, different angle/lighting)
 * - 9-12: Probable match (ask user to confirm)
 * - 13+: Different images
 * 
 * @param hash1 - First image hash
 * @param hash2 - Second image hash
 * @returns Match strength: 'strong' | 'probable' | 'different'
 */
export function compareHashes(hash1: string, hash2: string): 'strong' | 'probable' | 'different' {
  const distance = hammingDistance(hash1, hash2);
  
  if (distance <= 8) return 'strong';
  if (distance <= 12) return 'probable';
  return 'different';
}
