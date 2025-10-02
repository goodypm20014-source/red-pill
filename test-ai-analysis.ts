import { storage } from './server/storage';

async function testAIAnalysis() {
  try {
    // Get product
    const product = await storage.getProductById('prod_14');
    if (!product) {
      console.error('Product not found');
      process.exit(1);
    }
    
    console.log('Testing AI analysis for:', product.name);
    console.log('Composition:', product.composition);
    console.log('Price:', product.price);
    
    // Delete old analysis
    const oldAnalysis = await storage.getAnalysisResult('prod_14');
    if (oldAnalysis) {
      console.log('Deleting old analysis...');
      // Analysis will be auto-generated
    }
    
    // Import generateProductAnalysis
    const routes = await import('./server/routes');
    
    console.log('\nGenerating NEW AI analysis with Gemini...');
    // Note: We need to access generateProductAnalysis from routes module
    // For now, let's just test manual AI call
    
    const { GoogleGenerativeAI } = await import('@google/generative-ai');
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

Върни JSON с narrative секция за composition (3-4 абзаца детайлно описание на състава).`;

    const result = await model.generateContent(prompt);
    const response = result.response.text();
    console.log('\n✅ AI Response:');
    console.log(response.substring(0, 500) + '...\n');
    
  } catch (error) {
    console.error('Error:', error);
    process.exit(1);
  }
}

testAIAnalysis();
