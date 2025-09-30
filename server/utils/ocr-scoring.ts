import { type Product } from "@shared/schema";

/**
 * Calculate Levenshtein distance between two strings
 */
function levenshtein(a: string, b: string): number {
  const matrix: number[][] = [];

  for (let i = 0; i <= b.length; i++) {
    matrix[i] = [i];
  }

  for (let j = 0; j <= a.length; j++) {
    matrix[0][j] = j;
  }

  for (let i = 1; i <= b.length; i++) {
    for (let j = 1; j <= a.length; j++) {
      if (b.charAt(i - 1) === a.charAt(j - 1)) {
        matrix[i][j] = matrix[i - 1][j - 1];
      } else {
        matrix[i][j] = Math.min(
          matrix[i - 1][j - 1] + 1,
          matrix[i][j - 1] + 1,
          matrix[i - 1][j] + 1
        );
      }
    }
  }

  return matrix[b.length][a.length];
}

/**
 * Calculate similarity ratio (0-1) using Levenshtein distance
 */
function similarityRatio(a: string, b: string): number {
  const distance = levenshtein(a.toLowerCase(), b.toLowerCase());
  const maxLen = Math.max(a.length, b.length);
  if (maxLen === 0) return 1;
  return 1 - distance / maxLen;
}

/**
 * Tokenize text into words
 */
function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-zA-Z0-9\u0400-\u04FF\s]/g, ' ') // Keep only letters (Latin + Cyrillic), numbers, spaces
    .split(/\s+/)
    .filter(word => word.length > 2); // Filter short words
}

/**
 * Calculate Jaccard similarity between two token sets
 */
function jaccardSimilarity(tokens1: string[], tokens2: string[]): number {
  const set1 = new Set(tokens1);
  const set2 = new Set(tokens2);
  
  // Calculate intersection
  const intersection = new Set<string>();
  set1.forEach(x => {
    if (set2.has(x)) {
      intersection.add(x);
    }
  });
  
  // Calculate union
  const union = new Set<string>();
  tokens1.forEach(x => union.add(x));
  tokens2.forEach(x => union.add(x));
  
  if (union.size === 0) return 0;
  return intersection.size / union.size;
}

/**
 * Calculate OCR match score between extracted text and matched product
 * 
 * Score breakdown:
 * - 60%: Name similarity (fuzzy match using Levenshtein)
 * - 25%: Composition token overlap (Jaccard similarity)
 * - 15%: Keyword presence bonus
 * 
 * @param ocrText - Raw text extracted from OCR
 * @param matchedProduct - Product found from 3-layer search
 * @returns Score from 0-100
 */
export function calculateOCRMatchScore(
  ocrText: string,
  matchedProduct: Product
): number {
  // Normalize inputs
  const ocrNormalized = ocrText.toLowerCase().trim();
  const productName = matchedProduct.name.toLowerCase().trim();
  const productComposition = matchedProduct.composition.toLowerCase().trim();

  // 1. Name similarity (60% weight)
  const nameSimilarity = similarityRatio(ocrNormalized, productName);
  const nameScore = nameSimilarity * 60;

  // 2. Composition token overlap (25% weight)
  const ocrTokens = tokenize(ocrText);
  const compositionTokens = tokenize(productComposition);
  const tokenOverlap = jaccardSimilarity(ocrTokens, compositionTokens);
  const compositionScore = tokenOverlap * 25;

  // 3. Keyword presence bonus (15% weight)
  // Check if key terms from product appear in OCR text
  const keywords = matchedProduct.searchTerms || [];
  let keywordMatches = 0;
  
  for (const keyword of keywords) {
    if (ocrNormalized.includes(keyword.toLowerCase())) {
      keywordMatches++;
    }
  }
  
  const keywordRatio = keywords.length > 0 ? keywordMatches / keywords.length : 0;
  const keywordScore = keywordRatio * 15;

  // Total score
  const totalScore = nameScore + compositionScore + keywordScore;

  console.log(`📊 OCR Match Score Breakdown:
    Name: ${nameSimilarity.toFixed(2)} → ${nameScore.toFixed(1)} pts
    Composition: ${tokenOverlap.toFixed(2)} → ${compositionScore.toFixed(1)} pts
    Keywords: ${keywordRatio.toFixed(2)} → ${keywordScore.toFixed(1)} pts
    TOTAL: ${totalScore.toFixed(1)}/100`);

  return Math.round(totalScore * 10) / 10; // Round to 1 decimal
}

/**
 * Determine if OCR confidence is high enough to skip manual confirmation
 */
export function isHighConfidence(score: number): boolean {
  return score >= 70; // Threshold: 70%
}
