import { db } from './db';
import { productImages } from '@shared/schema';
import { like } from 'drizzle-orm';
import sharp from 'sharp';
import fs from 'fs/promises';
import path from 'path';
import { ObjectStorageService } from './objectStorage';
import { setObjectAclPolicy } from './objectAcl';

/**
 * Migration script to move existing filesystem images to Object Storage
 * Run with: tsx server/migrate-images-to-storage.ts
 */

async function migrateImagesToStorage() {
  console.log('🔄 Starting image migration to Object Storage...');

  // Find all images with filesystem paths
  const filesystemImages = await db
    .select()
    .from(productImages)
    .where(like(productImages.imageUrl, '/product-images/%'));

  console.log(`Found ${filesystemImages.length} images to migrate`);

  let migrated = 0;
  let failed = 0;

  for (const image of filesystemImages) {
    try {
      console.log(`\n📸 Migrating image ${image.id} for product ${image.productId}`);
      
      // Construct filesystem path
      const filesystemPath = path.join(process.cwd(), 'public', image.imageUrl);
      
      // Check if file exists
      try {
        await fs.access(filesystemPath);
      } catch {
        console.warn(`⚠️  File not found: ${filesystemPath}, skipping...`);
        failed++;
        continue;
      }

      // Read and compress image to 200x200px square
      const compressedBuffer = await sharp(filesystemPath)
        .resize(200, 200, { 
          fit: 'cover',
          position: 'center'
        })
        .jpeg({ 
          quality: 80,
          progressive: true 
        })
        .toBuffer();

      // Upload to Object Storage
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
        throw new Error(`Upload failed: ${uploadResponse.statusText}`);
      }

      // Get normalized path
      const storageURL = uploadURL.split('?')[0];
      const normalizedPath = objectStorage.normalizeObjectEntityPath(storageURL);
      
      // Set public ACL
      const objectFile = await objectStorage.getObjectEntityFile(normalizedPath);
      await setObjectAclPolicy(objectFile, {
        owner: 'system',
        visibility: 'public'
      });

      // Update database
      await db
        .update(productImages)
        .set({ imageUrl: normalizedPath })
        .where(like(productImages.id, image.id));

      console.log(`✅ Migrated: ${image.imageUrl} → ${normalizedPath}`);
      
      // Delete old file
      await fs.unlink(filesystemPath);
      console.log(`🗑️  Deleted filesystem file: ${filesystemPath}`);
      
      migrated++;
    } catch (error) {
      console.error(`❌ Failed to migrate image ${image.id}:`, error);
      failed++;
    }
  }

  console.log(`\n🎉 Migration complete!`);
  console.log(`   Migrated: ${migrated}`);
  console.log(`   Failed: ${failed}`);
  
  // Cleanup empty directories
  try {
    const productImagesDir = path.join(process.cwd(), 'public', 'product-images');
    const subdirs = await fs.readdir(productImagesDir);
    
    for (const subdir of subdirs) {
      const subdirPath = path.join(productImagesDir, subdir);
      const files = await fs.readdir(subdirPath);
      
      if (files.length === 0) {
        await fs.rmdir(subdirPath);
        console.log(`🗑️  Removed empty directory: ${subdirPath}`);
      }
    }
  } catch (error) {
    console.warn('⚠️  Could not cleanup directories:', error);
  }
}

migrateImagesToStorage()
  .then(() => {
    console.log('\n✨ Migration script finished successfully');
    process.exit(0);
  })
  .catch((error) => {
    console.error('\n💥 Migration script failed:', error);
    process.exit(1);
  });
