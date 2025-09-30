import { sql } from "drizzle-orm";
import { pgTable, text, varchar, real, jsonb } from "drizzle-orm/pg-core";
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
  overallRating: real("overall_rating").notNull(),
  alternatives: jsonb("alternatives").$type<string[]>().notNull(),
});

export const insertAnalysisResultSchema = createInsertSchema(analysisResults).omit({ id: true });
export type InsertAnalysisResult = z.infer<typeof insertAnalysisResultSchema>;
export type AnalysisResult = typeof analysisResults.$inferSelect;
