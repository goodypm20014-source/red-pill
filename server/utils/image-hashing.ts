/**
 * Image Perceptual Hashing Utilities (Backend)
 * 
 * Hamming distance calculation for dHash comparison.
 * Frontend computes dHash, backend compares hashes for similarity search.
 */

/**
 * Calculate Hamming distance between two 64-bit hashes (16 hex chars)
 * Returns number of differing bits (0-64)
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
 */
export function compareHashes(hash1: string, hash2: string): 'strong' | 'probable' | 'different' {
  const distance = hammingDistance(hash1, hash2);
  
  if (distance <= 8) return 'strong';
  if (distance <= 12) return 'probable';
  return 'different';
}
