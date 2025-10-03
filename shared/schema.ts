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
  isMedicine: integer("is_medicine").notNull().default(0), // 0 = supplement, 1 = medicine (we don't provide info for medicines)
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const insertProductSchema = createInsertSchema(products).omit({ createdAt: true });
export type InsertProduct = z.infer<typeof insertProductSchema>;
export type Product = typeof products.$inferSelect;

// Partial product schema for creating products without ID/searchTerms
export const createProductSchema = insertProductSchema.omit({ id: true, searchTerms: true });
export type CreateProduct = z.infer<typeof createProductSchema>;

// Analysis results schema  
export const analysisResults = pgTable("analysis_results", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  productId: varchar("product_id").notNull().references(() => products.id),
  activeIngredientsScore: real("active_ingredients_score").notNull(),
  activeIngredientsReasoning: text("active_ingredients_reasoning").notNull().default(""),
  therapeuticDoseScore: real("therapeutic_dose_score").notNull(),
  therapeuticDoseReasoning: text("therapeutic_dose_reasoning").notNull().default(""),
  contraindicationsScore: real("contraindications_score").notNull(),
  contraindicationsReasoning: text("contraindications_reasoning").notNull().default(""),
  synergyScore: real("synergy_score").notNull(),
  synergyReasoning: text("synergy_reasoning").notNull().default(""),
  formEfficiencyScore: real("form_efficiency_score").notNull(),
  formEfficiencyReasoning: text("form_efficiency_reasoning").notNull().default(""),
  scientificEvidenceScore: real("scientific_evidence_score").notNull().default(0),
  scientificEvidenceReasoning: text("scientific_evidence_reasoning").notNull().default(""),
  manufacturerQualityScore: real("manufacturer_quality_score").notNull().default(0),
  manufacturerQualityReasoning: text("manufacturer_quality_reasoning").notNull().default(""),
  drugInteractionsScore: real("drug_interactions_score").notNull().default(0),
  drugInteractionsReasoning: text("drug_interactions_reasoning").notNull().default(""),
  valueForMoneyScore: real("value_for_money_score").notNull().default(0),
  valueForMoneyReasoning: text("value_for_money_reasoning").notNull().default(""),
  overallRating: real("overall_rating").notNull(),
  alternatives: jsonb("alternatives").$type<string[]>().notNull(),
  
  // Extended narrative sections (nullable for backward compatibility)
  composition: text("composition"), // Detailed ingredient breakdown with exact amounts and helper ingredients
  dosage: text("dosage"), // Dosage guidance (timing, frequency, servings per container)
  efficacy: text("efficacy"), // Scientific evidence, supported effects, contradictions in research
  advantages: text("advantages"), // Key benefits and why this formulation works
  disadvantages: text("disadvantages"), // Limitations, missing ingredients, long-term risks
  absorption: text("absorption"), // Bioavailability, form efficiency, synergistic combinations
  contraindicationsDetailed: text("contraindications_detailed"), // Detailed safety info, side effects, drug interactions
  usageRecommendations: text("usage_recommendations"), // Guidance for beginners/advanced, stacks, cycling
  summary: text("summary"), // Overall summary with pros/cons and rating explanation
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
  processingStatus: text("processing_status").notNull().default('pending'), // 'pending', 'processing', 'completed', 'failed'
  errorMessage: text("error_message"), // Error details if processing failed
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const insertProductImageSchema = createInsertSchema(productImages).omit({ id: true, createdAt: true });
export type InsertProductImage = z.infer<typeof insertProductImageSchema>;
export type ProductImage = typeof productImages.$inferSelect;

// Users schema for authentication
export const users = pgTable("users", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  email: text("email").notNull().unique(),
  phoneNumber: text("phone_number").notNull().unique(), // E.164 format: +359...
  phoneVerified: integer("phone_verified").notNull().default(0), // 0 = not verified, 1 = verified
  
  // Health profile data
  name: text("name").notNull(),
  gender: text("gender").notNull(), // 'male', 'female', 'other'
  city: text("city").notNull(),
  country: text("country").notNull(),
  
  subscriptionTier: text("subscription_tier").notNull().default("free"), // 'free' or 'paid'
  subscriptionExpiresAt: timestamp("subscription_expires_at"), // null for free tier
  createdAt: timestamp("created_at").notNull().defaultNow(),
  lastLoginAt: timestamp("last_login_at"),
});

export const insertUserSchema = createInsertSchema(users).omit({ id: true, createdAt: true, lastLoginAt: true });
export type InsertUser = z.infer<typeof insertUserSchema>;
export type User = typeof users.$inferSelect;

// User sessions for auto-login
export const userSessions = pgTable("user_sessions", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull().references(() => users.id),
  sessionToken: text("session_token").notNull().unique(),
  expiresAt: timestamp("expires_at").notNull(),
  deviceInfo: text("device_info"), // User agent
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const insertUserSessionSchema = createInsertSchema(userSessions).omit({ id: true, createdAt: true });
export type InsertUserSession = z.infer<typeof insertUserSessionSchema>;
export type UserSession = typeof userSessions.$inferSelect;

// SMS verifications for PIN codes
export const smsVerifications = pgTable("sms_verifications", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  phoneNumber: text("phone_number").notNull(), // E.164 format
  pinCode: text("pin_code").notNull(), // 4-digit hashed PIN
  attemptsCount: integer("attempts_count").notNull().default(0),
  verified: integer("verified").notNull().default(0), // 0 = pending, 1 = verified
  expiresAt: timestamp("expires_at").notNull(), // 5 minutes from creation
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const insertSmsVerificationSchema = createInsertSchema(smsVerifications).omit({ id: true, createdAt: true });
export type InsertSmsVerification = z.infer<typeof insertSmsVerificationSchema>;
export type SmsVerification = typeof smsVerifications.$inferSelect;
