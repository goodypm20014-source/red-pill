import { storage } from './storage';
import sharp from 'sharp';
import fs from 'fs/promises';
import { type Product } from '@shared/schema';
import { calculateOCRMatchScore } from './utils/ocr-scoring';
import { ObjectStorageService } from './objectStorage';
import { setObjectAclPolicy } from './objectAcl';

interface ImageProcessingJob {
  imageId: string;
  productId: string;
  sourceFile: string;
  matchedProduct: Product;
  ocrText: string;
}

class ImageQueue {
  private queue: ImageProcessingJob[] = [];
  private isProcessing = false;

  async enqueue(job: ImageProcessingJob): Promise<void> {
    console.log(`📋 Enqueued image processing job: ${job.imageId}`);
    this.queue.push(job);
    
    if (!this.isProcessing) {
      this.processQueue().catch(error => {
        console.error('❌ Queue processing error:', error);
        this.isProcessing = false;
      });
    }
  }

  private async processQueue(): Promise<void> {
    if (this.isProcessing || this.queue.length === 0) {
      return;
    }

    this.isProcessing = true;

    while (this.queue.length > 0) {
      const job = this.queue.shift();
      if (job) {
        await this.processJob(job);
      }
    }

    this.isProcessing = false;
  }

  private async processJob(job: ImageProcessingJob): Promise<void> {
    console.log(`🔄 Processing image in background: ${job.imageId}`);
    
    try {
      await storage.updateImageProcessingStatus(job.imageId, 'processing', null);

      const compressedBuffer = await sharp(job.sourceFile)
        .resize(200, 200, { 
          fit: 'cover',
          position: 'center'
        })
        .jpeg({ 
          quality: 80,
          progressive: true 
        })
        .toBuffer();
      
      const objectStorage = new ObjectStorageService();
      const uploadURL = await objectStorage.getObjectEntityUploadURL();
      
      const uploadResponse = await fetch(uploadURL, {
        method: 'PUT',
        headers: {
          'Content-Type': 'image/jpeg',
        },
        body: compressedBuffer,
      });

      if (!uploadResponse.ok) {
        throw new Error(`Failed to upload to object storage: ${uploadResponse.statusText}`);
      }

      const storageURL = uploadURL.split('?')[0];
      
      const normalizedPath = objectStorage.normalizeObjectEntityPath(storageURL);
      const objectFile = await objectStorage.getObjectEntityFile(normalizedPath);
      await setObjectAclPolicy(objectFile, {
        owner: 'system',
        visibility: 'public'
      });
      
      const matchScore = calculateOCRMatchScore(job.ocrText, job.matchedProduct);
      
      await storage.updateImageAfterProcessing(job.imageId, {
        imageUrl: normalizedPath,
        matchScore,
        processingStatus: 'completed',
        errorMessage: null
      });

      await storage.updateProductBestImage(job.productId, job.imageId);

      console.log(`✅ Background processing completed: ${job.imageId} (score: ${matchScore.toFixed(1)}%)`);
      
    } catch (error) {
      console.error(`❌ Background processing failed for ${job.imageId}:`, error);
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      await storage.updateImageProcessingStatus(job.imageId, 'failed', errorMessage);
    } finally {
      await fs.unlink(job.sourceFile).catch(() => {});
    }
  }
}

export const imageQueue = new ImageQueue();
