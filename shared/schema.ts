import { sql } from "drizzle-orm";
import { pgTable, text, varchar, real, jsonb, timestamp, integer } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

// Product schema for supplements database
export const products = pgTable("products", {
  id: varchar("id").primaryKey(),
  name: text("name").notNull(),
  dosage: text("dosage").notNull(),
  composition: text("composition").notNull(),
  price: real("price").notNull(),
  searchTerms: jsonb("search_terms").$type<string[]>().notNull(),
  bestImageId: varchar("best_image_id"), // FK to product_images (optional)
  imagesCount: integer("images_count").notNull().default(0), // Denormalized counter for crowd-sourcing progress
});

export const insertProductSchema = createInsertSchema(products);
export type InsertProduct = z.infer<typeof insertProductSchema>;
export type Product = typeof products.$inferSelect;

// Analysis results schema  
export const analysisResults = pgTable("analysis_results", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  productId: varchar("product_id").notNull().references(() => products.id),
  activeIngredientsScore: real("active_ingredients_score").notNull(),
  therapeuticDoseScore: real("therapeutic_dose_score").notNull(),
  contraindicationsScore: real("contraindications_score").notNull(),
  synergyScore: real("synergy_score").notNull(),
  formEfficiencyScore: real("form_efficiency_score").notNull(),
  scientificEvidenceScore: real("scientific_evidence_score").notNull().default(0),
  manufacturerQualityScore: real("manufacturer_quality_score").notNull().default(0),
  drugInteractionsScore: real("drug_interactions_score").notNull().default(0),
  valueForMoneyScore: real("value_for_money_score").notNull().default(0),
  overallRating: real("overall_rating").notNull(),
  alternatives: jsonb("alternatives").$type<string[]>().notNull(),
});

export const insertAnalysisResultSchema = createInsertSchema(analysisResults).omit({ id: true });
export type InsertAnalysisResult = z.infer<typeof insertAnalysisResultSchema>;
export type AnalysisResult = typeof analysisResults.$inferSelect;

// Product Images schema for OCR quality tracking and perceptual hashing
export const productImages = pgTable("product_images", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  productId: varchar("product_id").notNull().references(() => products.id),
  ocrText: text("ocr_text"), // Raw OCR extracted text (nullable for hash-first uploads)
  matchScore: real("match_score"), // 0-100% similarity score (nullable until OCR'd)
  imageUrl: text("image_url").notNull(), // Path to compressed thumbnail (1024px)
  originalImageUrl: text("original_image_url"), // Path to original high-res image (2048px) for re-OCR
  width: integer("width"), // Image width in pixels
  height: integer("height"), // Image height in pixels
  sizeBytes: integer("size_bytes"), // File size in bytes
  phash64: text("phash64"), // 64-bit perceptual hash (16 hex chars) for image similarity (nullable until computed)
  hashMethod: text("hash_method").default('dhash64'), // Hash algorithm used
  hashVersion: integer("hash_version").default(1), // Hash version for future upgrades
  qualityScore: real("quality_score").notNull().default(0), // Image quality metric for bestImage selection
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const insertProductImageSchema = createInsertSchema(productImages).omit({ id: true, createdAt: true });
export type InsertProductImage = z.infer<typeof insertProductImageSchema>;
export type ProductImage = typeof productImages.$inferSelect;
