import { storage } from './storage';
import { db } from './db';
import { productImages } from '@shared/schema';
import { eq } from 'drizzle-orm';

async function cleanupPendingImages() {
  console.log('🧹 Cleaning up old pending image records...');
  
  const oldDate = new Date(Date.now() - 5 * 60 * 1000);
  
  const pendingImages = await db.select()
    .from(productImages)
    .where(eq(productImages.processingStatus, 'pending'));
  
  console.log(`Found ${pendingImages.length} pending images`);
  
  let cleaned = 0;
  for (const img of pendingImages) {
    if (img.imageUrl !== 'pending') {
      await db.update(productImages)
        .set({ processingStatus: 'completed' })
        .where(eq(productImages.id, img.id));
      cleaned++;
    } else if (img.createdAt < oldDate) {
      await db.update(productImages)
        .set({ 
          processingStatus: 'failed',
          errorMessage: 'Timeout - file no longer available'
        })
        .where(eq(productImages.id, img.id));
      cleaned++;
    }
  }
  
  console.log(`✅ Cleaned up ${cleaned} old pending records`);
  process.exit(0);
}

cleanupPendingImages().catch(console.error);
