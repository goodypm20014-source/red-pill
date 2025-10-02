import { storage } from './storage';
import { GoogleGenerativeAI } from '@google/generative-ai';

// AI-powered product analysis function
async function generateProductAnalysis(product: any): Promise<any> {
  try {
    console.log(`🤖 Generating analysis for: ${product.name}`);
    
    const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY || '');
    const model = genAI.getGenerativeModel({ 
      model: "gemini-2.5-flash",
      generationConfig: {
        responseMimeType: "application/json"
      }
    });

    const prompt = `Анализирай следната хранителна добавка и предостави задълбочен експертен анализ на БЪЛГАРСКИ език.

ПРОДУКТ:
Име: ${product.name}
Дозировка/Форма: ${product.dosage}
Състав: ${product.composition}
Цена: ${product.price} лв

Отговори в JSON формат със следната структура:
{
  "scores": {
    "activeIngredientsScore": <число 0-100>,
    "therapeuticDoseScore": <число 0-100>,
    "contraindicationsScore": <число 0-100>,
    "synergyScore": <число 0-100>,
    "formEfficiencyScore": <число 0-100>,
    "scientificEvidenceScore": <число 0-100>,
    "manufacturerQualityScore": <число 0-100>,
    "drugInteractionsScore": <число 0-100>,
    "valueForMoneyScore": <число 0-100>
  },
  "reasoning": {
    "activeIngredientsReasoning": "<кратко обяснение 2-3 изречения>",
    "therapeuticDoseReasoning": "<кратко обяснение 2-3 изречения>",
    "contraindicationsReasoning": "<кратко обяснение 2-3 изречения>",
    "synergyReasoning": "<кратко обяснение 2-3 изречения>",
    "formEfficiencyReasoning": "<кратко обяснение 2-3 изречения>",
    "scientificEvidenceReasoning": "<кратко обяснение 2-3 изречения>",
    "manufacturerQualityReasoning": "<кратко обяснение 2-3 изречения>",
    "drugInteractionsReasoning": "<кратко обяснение 2-3 изречения>",
    "valueForMoneyReasoning": "<кратко обяснение 2-3 изречения>"
  },
  "safetyWarnings": "<Съвети за безопасност, предпазни мерки, противопоказания. 2-3 абзаца.>",
  "consultation": "<Препоръка дали е нужна консултация с лекар. 1-2 абзаца.>"
}`;

    const result = await model.generateContent(prompt);
    const responseText = result.response.text();
    
    const analysisData = JSON.parse(responseText);
    
    return {
      id: `analysis_${product.id}_${Date.now()}`,
      productId: product.id,
      ...analysisData,
      createdAt: new Date()
    };
  } catch (error) {
    console.error(`❌ Error generating analysis for ${product.name}:`, error);
    return null;
  }
}

async function main() {
  console.log('🔍 Finding products without analyses...\n');
  
  const allProducts = await storage.getAllProducts();
  const productsWithoutAnalysis = [];
  
  for (const product of allProducts) {
    const analysis = await storage.getAnalysisResult(product.id);
    if (!analysis) {
      productsWithoutAnalysis.push(product);
    }
  }
  
  console.log(`Found ${productsWithoutAnalysis.length} products without analysis:\n`);
  productsWithoutAnalysis.forEach(p => console.log(`  - ${p.name} (${p.id})`));
  
  if (productsWithoutAnalysis.length === 0) {
    console.log('\n✅ All products have analyses!');
    return;
  }
  
  console.log(`\n🚀 Generating ${productsWithoutAnalysis.length} analyses...\n`);
  
  for (const product of productsWithoutAnalysis) {
    try {
      const analysis = await generateProductAnalysis(product);
      if (analysis) {
        await storage.saveAnalysisResult(analysis);
        console.log(`  ✅ ${product.name}`);
      } else {
        console.log(`  ❌ ${product.name} - Failed to generate`);
      }
      
      // Wait 2 seconds between API calls to avoid rate limiting
      await new Promise(resolve => setTimeout(resolve, 2000));
    } catch (error) {
      console.error(`  ❌ ${product.name} - Error:`, error);
    }
  }
  
  console.log('\n✨ Done!');
}

main().catch(console.error);
