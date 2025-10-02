import { normalizeText } from './transliteration';

/**
 * Calculate Levenshtein distance between two strings
 * Returns the minimum number of single-character edits (insertions, deletions, substitutions)
 */
export function levenshteinDistance(str1: string, str2: string): number {
  const m = str1.length;
  const n = str2.length;
  
  if (m === 0) return n;
  if (n === 0) return m;
  
  const dp: number[][] = Array(m + 1).fill(null).map(() => Array(n + 1).fill(0));
  
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      if (str1[i - 1] === str2[j - 1]) {
        dp[i][j] = dp[i - 1][j - 1];
      } else {
        dp[i][j] = Math.min(
          dp[i - 1][j] + 1,     // deletion
          dp[i][j - 1] + 1,     // insertion
          dp[i - 1][j - 1] + 1  // substitution
        );
      }
    }
  }
  
  return dp[m][n];
}

/**
 * Calculate similarity score (0-1) between two strings
 * 1 = identical, 0 = completely different
 */
export function calculateSimilarity(str1: string, str2: string): number {
  const normalized1 = normalizeText(str1);
  const normalized2 = normalizeText(str2);
  
  if (normalized1 === normalized2) return 1.0;
  if (normalized1.length === 0 || normalized2.length === 0) return 0;
  
  const distance = levenshteinDistance(normalized1, normalized2);
  const maxLength = Math.max(normalized1.length, normalized2.length);
  
  return 1 - (distance / maxLength);
}

/**
 * Check if two product names are similar enough to be potential duplicates
 * Threshold: 0.85 (85% similarity or higher)
 */
export function areSimilarNames(name1: string, name2: string, threshold = 0.85): boolean {
  const similarity = calculateSimilarity(name1, name2);
  return similarity >= threshold;
}

/**
 * Extract key tokens from product name for comparison
 * Removes common words and focuses on brand/product identifiers
 */
export function extractKeyTokens(productName: string): string[] {
  const normalized = normalizeText(productName);
  const commonWords = new Set(['and', 'or', 'with', 'plus', 'extra', 'super', 'mega', 'premium', 'advanced']);
  
  return normalized
    .split(/\s+/)
    .filter(word => word.length > 2 && !commonWords.has(word));
}

/**
 * Calculate token-based similarity
 * Checks how many key tokens are shared between two product names
 */
export function calculateTokenSimilarity(name1: string, name2: string): number {
  const tokens1 = new Set(extractKeyTokens(name1));
  const tokens2 = new Set(extractKeyTokens(name2));
  
  if (tokens1.size === 0 || tokens2.size === 0) return 0;
  
  const intersection = new Set(Array.from(tokens1).filter(t => tokens2.has(t)));
  const union = new Set([...Array.from(tokens1), ...Array.from(tokens2)]);
  
  return intersection.size / union.size; // Jaccard similarity
}

/**
 * Combined similarity score using both Levenshtein and token-based methods
 * Returns weighted average: 60% Levenshtein + 40% Token similarity
 */
export function calculateCombinedSimilarity(name1: string, name2: string): number {
  const levenshteinSim = calculateSimilarity(name1, name2);
  const tokenSim = calculateTokenSimilarity(name1, name2);
  
  return (levenshteinSim * 0.6) + (tokenSim * 0.4);
}

/**
 * Normalize numeric amounts with units to standardized format
 * Converts mg→g, mcg→mg, IU→standardized for accurate comparison
 */
function normalizeAmounts(text: string): string {
  return text
    // Convert g to mg: "0.5 g" → "500 mg", "1g" → "1000 mg" (with space!)
    .replace(/(\d+(?:\.\d+)?)\s*g\b/gi, (_, num) => `${parseFloat(num) * 1000} mg`)
    // Convert mcg to mg: "500 mcg" → "0.5 mg" (with space!)
    .replace(/(\d+(?:\.\d+)?)\s*mcg\b/gi, (_, num) => `${parseFloat(num) / 1000} mg`)
    // Convert μg to mg (alternative notation for mcg)
    .replace(/(\d+(?:\.\d+)?)\s*μg\b/gi, (_, num) => `${parseFloat(num) / 1000} mg`)
    // Normalize mg spacing: "500mg" → "500 mg" (standardize spacing)
    .replace(/(\d+(?:\.\d+)?)\s*mg\b/gi, (_, num) => `${num} mg`)
    // Normalize IU spacing: "1000iu" → "1000 iu" (standardize spacing)
    .replace(/(\d+(?:\.\d+)?)\s*iu\b/gi, (_, num) => `${num} iu`);
}

/**
 * Calculate composition similarity for duplicate detection
 * Focuses on ingredient types and amounts with proper unit normalization
 */
export function calculateCompositionSimilarity(composition1: string, composition2: string): number {
  if (!composition1 || !composition2) return 0;
  
  // CRITICAL: normalizeAmounts() FIRST (preserves decimals like "0.5"), then normalizeText() (removes punctuation)
  const normalized1 = normalizeText(normalizeAmounts(composition1.toLowerCase()));
  const normalized2 = normalizeText(normalizeAmounts(composition2.toLowerCase()));
  
  if (normalized1 === normalized2) return 1.0;
  
  // Extract key ingredients with amounts (words longer than 2 chars, filter common terms)
  const commonTerms = new Set(['протеини', 'протеин', 'въглехидрати', 'витамин', 'минерал', 'екстракт', 'комплекс']);
  const extractIngredients = (text: string) => {
    return text
      .split(/[,:;\(\)]/)
      .flatMap(part => part.split(/\s+/))
      .filter(word => word.length > 2 && !commonTerms.has(word));
  };
  
  const ingredients1 = new Set(extractIngredients(normalized1));
  const ingredients2 = new Set(extractIngredients(normalized2));
  
  if (ingredients1.size === 0 || ingredients2.size === 0) {
    // Fallback to Levenshtein if no ingredients extracted
    return calculateSimilarity(normalized1, normalized2);
  }
  
  // Jaccard similarity for ingredients with normalized amounts
  const intersection = new Set(Array.from(ingredients1).filter(i => ingredients2.has(i)));
  const union = new Set([...Array.from(ingredients1), ...Array.from(ingredients2)]);
  
  return intersection.size / union.size;
}

/**
 * Check if two products are duplicates based on name AND composition
 * Logic:
 * - If names are very different (<threshold) → NOT duplicate
 * - If composition is missing/empty → Fallback to name-only comparison (for legacy data)
 * - If names are EXTREMELY similar (≥0.95) → Duplicate (multilingual composition fallback)
 * - If names are similar (>=threshold) but composition is very different (<0.85) → NOT duplicate
 * - If names are similar AND composition is highly similar (>=0.92) → Definite duplicate
 * 
 * MULTILINGUAL FIX: Names matching ≥95% override composition conflicts ("Ginger" vs "Ingwer")
 */
export function isDuplicateProduct(
  name1: string, 
  composition1: string, 
  name2: string, 
  composition2: string,
  nameThreshold = 0.92
): { isDuplicate: boolean; nameSimilarity: number; compositionSimilarity: number } {
  const nameSimilarity = calculateCombinedSimilarity(name1, name2);
  
  // Names too different → definitely not duplicates
  if (nameSimilarity < nameThreshold) {
    return { isDuplicate: false, nameSimilarity, compositionSimilarity: 0 };
  }
  
  // If either composition is explicitly missing/empty → Fallback to name-only comparison (for legacy data)
  // Use explicit undefined/null/empty check, not length-based (to support short but valid compositions like "BCAA")
  if (!composition1?.trim() || !composition2?.trim()) {
    const isDuplicate = nameSimilarity >= nameThreshold;
    return { isDuplicate, nameSimilarity, compositionSimilarity: 0 };
  }
  
  // Names are similar, check composition
  const compositionSimilarity = calculateCompositionSimilarity(composition1, composition2);
  
  // MULTILINGUAL FALLBACK: If names match EXTREMELY well (≥95%), treat as duplicate 
  // even if compositions conflict (handles "Ginger" vs "Ingwer", "Collagen" vs "Kollagen")
  if (nameSimilarity >= 0.95) {
    return { isDuplicate: true, nameSimilarity, compositionSimilarity };
  }
  
  // Similar names but very different composition → different products (e.g., Vitamin C 500mg vs 1000mg)
  if (compositionSimilarity < 0.85) {
    return { isDuplicate: false, nameSimilarity, compositionSimilarity };
  }
  
  // Similar names AND highly similar composition → definite duplicate
  const isDuplicate = compositionSimilarity >= 0.92;
  return { isDuplicate, nameSimilarity, compositionSimilarity };
}
