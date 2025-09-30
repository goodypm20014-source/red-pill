// Transliteration and normalization utilities for Bulgarian/English search

// Cyrillic to Latin transliteration map
const CYRILLIC_TO_LATIN: Record<string, string> = {
  'а': 'a', 'б': 'b', 'в': 'v', 'г': 'g', 'д': 'd', 'е': 'e', 'ж': 'zh', 'з': 'z',
  'и': 'i', 'й': 'y', 'к': 'k', 'л': 'l', 'м': 'm', 'н': 'n', 'о': 'o', 'п': 'p',
  'р': 'r', 'с': 's', 'т': 't', 'у': 'u', 'ф': 'f', 'х': 'h', 'ц': 'ts', 'ч': 'ch',
  'ш': 'sh', 'щ': 'sht', 'ъ': 'a', 'ь': 'y', 'ю': 'yu', 'я': 'ya',
  'А': 'A', 'Б': 'B', 'В': 'V', 'Г': 'G', 'Д': 'D', 'Е': 'E', 'Ж': 'Zh', 'З': 'Z',
  'И': 'I', 'Й': 'Y', 'К': 'K', 'Л': 'L', 'М': 'M', 'Н': 'N', 'О': 'O', 'П': 'P',
  'Р': 'R', 'С': 'S', 'Т': 'T', 'У': 'U', 'Ф': 'F', 'Х': 'H', 'Ц': 'Ts', 'Ч': 'Ch',
  'Ш': 'Sh', 'Щ': 'Sht', 'Ъ': 'A', 'Ь': 'Y', 'Ю': 'Yu', 'Я': 'Ya'
};

// Latin to Cyrillic (reverse mapping - approximate)
const LATIN_TO_CYRILLIC: Record<string, string> = {
  'a': 'а', 'b': 'б', 'v': 'в', 'g': 'г', 'd': 'д', 'e': 'е', 'z': 'з',
  'i': 'и', 'y': 'й', 'k': 'к', 'l': 'л', 'm': 'м', 'n': 'н', 'o': 'о', 'p': 'п',
  'r': 'р', 's': 'с', 't': 'т', 'u': 'у', 'f': 'ф', 'h': 'х', 'c': 'к',
  'A': 'А', 'B': 'Б', 'V': 'В', 'G': 'Г', 'D': 'Д', 'E': 'Е', 'Z': 'З',
  'I': 'И', 'Y': 'Й', 'K': 'К', 'L': 'Л', 'M': 'М', 'N': 'Н', 'O': 'О', 'P': 'П',
  'R': 'Р', 'S': 'С', 'T': 'Т', 'U': 'У', 'F': 'Ф', 'H': 'Х', 'C': 'К'
};

/**
 * Transliterate Cyrillic to Latin
 */
export function transliterateCyrillicToLatin(text: string): string {
  return text.split('').map(char => CYRILLIC_TO_LATIN[char] || char).join('');
}

/**
 * Transliterate Latin to Cyrillic (approximate)
 */
export function transliterateLatinToCyrillic(text: string): string {
  return text.split('').map(char => LATIN_TO_CYRILLIC[char] || char).join('');
}

/**
 * Normalize text for search:
 * - Convert to lowercase
 * - Normalize & to "and" (handles multi-component product names)
 * - Remove special characters (keep letters, numbers, spaces)
 * - Collapse multiple spaces
 * - Trim
 */
export function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .replace(/&/g, ' and ') // Normalize & to "and" for products like "Echinacea & Vitamin C"
    .replace(/[^\wа-яА-ЯёЁ\s]/g, ' ') // Keep letters, numbers, Cyrillic
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Generate all search variations for a text:
 * - Original normalized
 * - Cyrillic to Latin transliteration
 * - Latin to Cyrillic transliteration (for mixed input)
 * - Individual words
 */
export function generateSearchVariations(text: string): string[] {
  const variations = new Set<string>();
  
  const normalized = normalizeText(text);
  variations.add(normalized);
  
  // Add transliterations
  variations.add(transliterateCyrillicToLatin(normalized));
  variations.add(transliterateLatinToCyrillic(normalized));
  
  // Add individual significant words (> 3 chars)
  const words = normalized.split(/\s+/).filter(w => w.length > 3);
  words.forEach(word => {
    variations.add(word);
    variations.add(transliterateCyrillicToLatin(word));
    variations.add(transliterateLatinToCyrillic(word));
  });
  
  return Array.from(variations).filter(v => v.length > 0);
}

/**
 * Check if search query matches target text with transliteration support
 */
export function fuzzyMatch(query: string, target: string): boolean {
  const queryVariations = generateSearchVariations(query);
  const targetVariations = generateSearchVariations(target);
  
  // Check if any query variation is found in any target variation
  return queryVariations.some(qVar =>
    targetVariations.some(tVar => tVar.includes(qVar) || qVar.includes(tVar))
  );
}
