import * as fs from 'fs';
import * as path from 'path';

export interface Product {
  id: string;
  name: string;
  dosage: string;
  composition: string;
  price: number;
  searchTerms: string[];
}

// Функция за нормализация на текст - премахва специални символи
function normalizeText(text: string): string {
  return text.replace(/ĸ/g, 'к').replace(/ĸ/g, 'К').trim();
}

// Транслитерация от български на латински
function transliterate(text: string): string {
  const map: Record<string, string> = {
    'а': 'a', 'б': 'b', 'в': 'v', 'г': 'g', 'д': 'd', 'е': 'e', 'ж': 'zh', 'з': 'z',
    'и': 'i', 'й': 'y', 'к': 'k', 'л': 'l', 'м': 'm', 'н': 'n', 'о': 'o', 'п': 'p',
    'р': 'r', 'с': 's', 'т': 't', 'у': 'u', 'ф': 'f', 'х': 'h', 'ц': 'ts', 'ч': 'ch',
    'ш': 'sh', 'щ': 'sht', 'ъ': 'a', 'ь': 'y', 'ю': 'yu', 'я': 'ya',
    'А': 'A', 'Б': 'B', 'В': 'V', 'Г': 'G', 'Д': 'D', 'Е': 'E', 'Ж': 'Zh', 'З': 'Z',
    'И': 'I', 'Й': 'Y', 'К': 'K', 'Л': 'L', 'М': 'M', 'Н': 'N', 'О': 'O', 'П': 'P',
    'Р': 'R', 'С': 'S', 'Т': 'T', 'У': 'U', 'Ф': 'F', 'Х': 'H', 'Ц': 'Ts', 'Ч': 'Ch',
    'Ш': 'Sh', 'Щ': 'Sht', 'Ъ': 'A', 'Ь': 'Y', 'Ю': 'Yu', 'Я': 'Ya'
  };
  
  return text.split('').map(char => map[char] || char).join('');
}

// Генериране на търсачни термини
function generateSearchTerms(name: string, composition: string): string[] {
  const terms = new Set<string>();
  
  // Добавяме името както е
  terms.add(name.toLowerCase());
  
  // Транслитерация на името
  terms.add(transliterate(name).toLowerCase());
  
  // Извличаме ключови думи от име то (над 3 символа)
  name.split(/[\s\-,]+/).forEach(word => {
    if (word.length > 3) {
      terms.add(word.toLowerCase());
      terms.add(transliterate(word).toLowerCase());
    }
  });
  
  // Извличаме основни съставки
  const ingredientMatches = composition.match(/[А-Яа-яA-Za-z]+(?:\s+[А-Яа-яA-Za-z]+){0,2}/g) || [];
  ingredientMatches.slice(0, 5).forEach(ingredient => {
    const clean = ingredient.trim();
    if (clean.length > 3) {
      terms.add(clean.toLowerCase());
      terms.add(transliterate(clean).toLowerCase());
    }
  });
  
  return Array.from(terms);
}

// Парсва текст от PDF формата
function parseProductText(text: string): Product[] {
  const products: Product[] = [];
  
  // Regex pattern за извличане на продукти
  // Формат: Име Дозировка Състав Цена
  const lines = text.split('\n');
  let currentProduct: Partial<Product> | null = null;
  let buffer = '';
  
  for (let i = 0; i < lines.length; i++) {
    const line = normalizeText(lines[i]);
    if (!line) continue;
    
    buffer += line + ' ';
    
    // Търсим цена в края (число с . или лв)
    const priceMatch = buffer.match(/(\d+\.\d+)(?:\s*лв\.?)?$/);
    
    if (priceMatch) {
      const price = parseFloat(priceMatch[1]);
      const textBeforePrice = buffer.substring(0, buffer.lastIndexOf(priceMatch[0])).trim();
      
      // Разделяме на име, дозировка и състав
      // Обикновено дозировката съдържа числа и единици
      const parts = textBeforePrice.split(/(?<=\d\s+(?:mg|mcg|g|ml|капсули|таблетки|капки|бар|порция|порции|флакон|софтджели|дневно))/i);
      
      if (parts.length >= 2) {
        const name = parts[0].trim();
        const rest = parts.slice(1).join('').trim();
        
        // Намираме дозировката - обикновено е в началото
        const dosageMatch = rest.match(/^(.+?(?:mg|mcg|g|ml|IU|капсули|таблетки|капки|бар|порция|порции|флакон|софтджели|дневно|ч\.л\.)[^А-Я]*)/i);
        
        let dosage = '';
        let composition = rest;
        
        if (dosageMatch) {
          dosage = dosageMatch[1].trim();
          composition = rest.substring(dosageMatch[0].length).trim();
        }
        
        if (name && composition) {
          const id = `prod_${products.length + 1}`;
          products.push({
            id,
            name,
            dosage,
            composition,
            price,
            searchTerms: generateSearchTerms(name, composition)
          });
        }
      }
      
      buffer = '';
    }
  }
  
  return products;
}

// Главна функция за обработка на PDF файловете
export function parseAllProducts(): Product[] {
  const products: Product[] = [];
  const assetsDir = path.join(process.cwd(), 'attached_assets');
  
  const pdfFiles = fs.readdirSync(assetsDir).filter(f => f.endsWith('.pdf'));
  
  for (const file of pdfFiles) {
    const filePath = path.join(assetsDir, file);
    const content = fs.readFileSync(filePath, 'utf-8');
    const parsed = parseProductText(content);
    products.push(...parsed);
  }
  
  console.log(`Parsed ${products.length} products from ${pdfFiles.length} files`);
  
  return products;
}

// Запис в JSON файл
export function saveProductsToJson(products: Product[], outputPath: string) {
  fs.writeFileSync(outputPath, JSON.stringify(products, null, 2), 'utf-8');
  console.log(`Saved ${products.length} products to ${outputPath}`);
}

// Експортираме главна функция
export function main() {
  const products = parseAllProducts();
  const outputPath = path.join(process.cwd(), 'server', 'data', 'products.json');
  
  // Създаваме директорията ако не съществува
  const dir = path.dirname(outputPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  
  saveProductsToJson(products, outputPath);
  return products;
}

// Изпълняваме
main();
