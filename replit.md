# ХАПЧЕ - Mobile Supplement Analyzer

## Overview

ХАПЧЕ (Bulgarian for "pill") is a mobile-first web application designed to analyze nutritional supplements using camera-based OCR. Users photograph supplement labels to receive AI-powered quality assessments, including ratings on active ingredients, therapeutic dosages, contraindications, synergistic components, and ingredient form efficiency. The application aims to provide trust and clarity with a medical-grade design, supports both Bulgarian and English text recognition with transliteration, and is optimized for offline-first usage. The business vision is to empower users with transparent and reliable information about their nutritional supplements, tapping into a growing market for health and wellness transparency.

## User Preferences

Preferred communication style: Simple, everyday language.

## System Architecture

### Frontend Architecture

The frontend is built with React and TypeScript, using Vite. It employs Shadcn/ui (New York variant) with Radix UI primitives for accessible components and Tailwind CSS for utility-first styling, adhering to a medical-grade design philosophy with a clinical color palette and typography optimized for Cyrillic. TanStack Query manages server state, while React hooks handle component-level state. Wouter provides lightweight client-side routing, focusing on a single-page application with modal overlays for results.

### Backend Architecture

The backend utilizes Express.js on Node.js with TypeScript, providing RESTful APIs for OCR processing, product search, and analysis retrieval. It incorporates a multi-layer search strategy with translation and transliteration support. OCR processing is handled server-side using Tesseract.js. The system includes an intelligent search mechanism with translation-first (MyMemory API) and transliteration fallbacks, along with in-memory caching.

**API Endpoints (Oct 2025):**
- **`GET /api/products/:id`**: Returns product with embedded analysis data (overallRating, scores, narrative sections)
- **`GET /api/analysis/:productId`**: Standalone endpoint for fetching analysis only
- **`GET /api/products/search?q=`**: Search products by name (returns basic product info without analysis)

### Data Storage

PostgreSQL with Drizzle ORM is used for data storage, defining typed schemas for products and analysis results. The system features a 4-layer search architecture:
1.  **Local Database (PostgreSQL)**: Primary search layer with fuzzy search and transliteration.
2.  **External APIs (Open Food Facts)**: Fallback using translated queries.
3.  **Deep Search Prompt**: User-triggered deep search with Claude Vision AI.
4.  **Claude Vision API**: Premium visual product recognition for complex labels.
External findings and vision-identified products are automatically saved to PostgreSQL, creating a self-enriching database.

**Product Database (Oct 2025):**
- **Total Products**: 53 total (1 medicine + 52 supplements)
- **Medicine Filtering**: Application ONLY provides information for dietary supplements, not pharmaceutical medicines
  - `isMedicine` field: 0 = supplement, 1 = medicine
  - Storage layer filters medicines from getAllProducts(), searchProducts(), getProductsCount()
  - getAllProductsIncludingMedicines() used ONLY for medicine detection in Vision API
  - When medicine detected: Shows "Лекарство!" message, no information/analysis provided
  - Detection points: Gemini Vision recognition, AI checkIfMedicine() before adding products, manual search
- **createdAt Timestamp**: All products now track creation time with automatic `defaultNow()` generation
- **Alphabetical Sorting**: Products sorted using bg-BG locale-aware, case-insensitive comparison
  - Cyrillic characters appear BEFORE Latin (e.g., "ALIN Глухарче" before "Ashwagandha")
  - Case-insensitive ordering (e.g., "bioherba" properly sorted with "BioTech")
  - Implementation: JavaScript `localeCompare('bg-BG', { sensitivity: 'base' })` in both MemStorage and PostgreStorage
- **Duplicate Prevention**: SQL-based deduplication completed, removed 5 duplicate entries with FK constraint awareness
- **Automatic Duplicate Detection** (Added Oct 2025):
  - **Similarity Algorithm**: Levenshtein distance + token-based Jaccard similarity (weighted 60/40)
  - **Case-Insensitive Matching**: All comparisons normalized to lowercase
  - **API Endpoint**: `GET /api/products/duplicates?name=XXX&threshold=0.75` returns similar products
  - **POST Validation**: Warning (not blocking) when adding products with similar names (threshold 0.80)
  - **Threshold Sanitization**: Invalid values fallback to default 0.75, range validated (0-1)
  - **Exact Match Detection**: Includes products with similarity = 1.0 (fixed bug where exact matches were excluded)
  - **Examples**: "BioTech HYPER MASS" finds "BioTech HYPER MASS 5000" (77% similarity)
  - **Storage Interface**: findSimilarProducts() method in both MemStorage and PostgreStorage
  - **Performance**: O(n×m) complexity acceptable for current product count (~53 products)
  - **Composition-Aware Detection** (Enhanced Oct 2025):
    - **Problem Solved**: Products with similar names but different compositions incorrectly flagged as duplicates (e.g., "Vitamin C 500mg" vs "Vitamin C 1000mg")
    - **Hybrid Similarity**: Name similarity (60%) + Composition similarity (40%) for accurate duplicate detection
    - **Composition Comparison**: Token-based Jaccard similarity on extracted ingredients (mg/mcg/IU values normalized)
    - **Smart Thresholds**: 
      - Composition similarity < 0.3 → Different products (no duplicate warning)
      - Composition similarity ≥ 0.5 → Similar products (duplicate warning shown)
    - **Legacy Data Fallback**: Products with missing/empty composition (explicit undefined/null/empty check) use name-only comparison for backward compatibility
    - **Test Results**: "Vitamin C 500mg" vs "Vitamin C 1000mg" correctly identified as different products despite 80% name similarity

### OCR and Recognition Pipeline (SIMPLIFIED: Gemini Vision Only)

**SIMPIFIED APPROACH (Oct 2025):** Native camera integration with direct Gemini Vision recognition.

**Recognition Flow:**
1. **Native Camera Menu** → HTML5 `capture="environment"` attribute opens native Android/iOS camera/gallery picker
2. **Gemini Vision AI (Only)** → Directly recognizes product name from image (no Tesseract OCR pre-processing)
3. **4-Layer Search** → Searches local DB, external APIs, transliteration matching
4. **Manual Search Input** (NEW Oct 2025) → Direct search input field on home screen allows users to type product name and press Enter
   - Triggers same 4-layer search as camera recognition
   - Fetches full product details with analysis from `/api/products/:id`
   - Displays analysis modal with complete ratings and detailed sections

**Why Simplified?**
- ✅ **Native UX**: System camera/gallery picker (no custom UI needed)
- ✅ **Higher accuracy**: Gemini Vision handles all fonts, languages, and layouts better than Tesseract
- ✅ **Simpler code**: ~285 lines reduced to ~80 lines in handleFileSelect function
- ✅ **Free tier**: Gemini provides 1,500 vision calls/day (sufficient for ~50 users/day)
- ✅ **Faster**: No OCR pre-processing step, direct to AI Vision

**Previous Hybrid Approach Removed:** Tesseract OCR was completely removed as it failed to recognize Bulgarian text accurately, producing gibberish results. Gemini Vision now handles all text recognition.

Images are compressed, stored in Replit Object Storage, and upgraded based on user contributions. The product matching system uses exact, fuzzy, and transliteration-based matching with reverse verification for accuracy, including strict numeric matching and cross-language support.

### Analysis Engine

**9-Category Rating System** (expanded from 5 to 9 criteria based on "10 questions for choosing supplements" framework):

**Core 5 Categories:**
1. **Active Ingredients** (20% weight): Quality and efficacy of primary components
2. **Therapeutic Dose** (15% weight): Dosage sufficiency for therapeutic effect
3. **Contraindications** (15% weight): Safety profile and risk assessment
4. **Synergistic Components** (10% weight): Ingredient interactions and complementarity
5. **Form Efficiency** (5% weight): Bioavailability of delivery form (capsules, liquid, etc.)

**NEW 4 Categories** (added Oct 2025):
6. **Scientific Evidence** (15% weight): Research backing and standardization (scores: 50-100)
7. **Manufacturer Quality** (10% weight): Production standards and certifications (scores: 60-100)
8. **Drug Interactions** (5% weight): Compatibility with medications (scores: 60-100, higher = safer)
9. **Value for Money** (5% weight): Price-to-quality ratio (scores: 45-85)

**Overall Rating Formula**: Weighted average of all 9 scores (total: 100%)

**Database Schema**: 
- `analysis_results` table stores 9 scores + 9 reasoning text columns (Bulgarian)
- All reasoning fields include safety warnings and consultation recommendations
- Alternatives generated based on similar active ingredients

The engine provides Bulgarian-language analysis with detailed reasoning for each category, helping users make informed decisions about supplement quality and safety.

### Design System Integration

A custom CSS architecture with design tokens defines colors, shadows, and interactive states. The design is mobile-first, ensuring responsiveness and a full-screen web app experience. Accessibility is prioritized through Radix UI primitives, semantic HTML, and WCAG guidelines.

### Cache Management & Version Control (Added Oct 2025)

**Problem Solved:** Users getting stuck on stale frontend versions after backend updates, requiring manual cache clearing.

**Implementation:**
1. **HTTP Cache Headers** (server/index.ts):
   - `no-store` for index.html, API endpoints, and SPA deep links (never cached)
   - `immutable, max-age=31536000` for hashed assets /assets/*.js (1 year cache)
   - Applied globally before route registration to ensure all endpoints are covered

2. **Version Check Endpoint** (/api/version):
   - Returns current version from package.json
   - Explicitly set to `no-store` to prevent intermediary caching
   - Includes buildTime for diagnostics

3. **UpdateBanner Component** (client/src/components/UpdateBanner.tsx):
   - Automatically polls /api/version every 15 minutes
   - Checks on app startup and tab visibility change
   - Shows blue banner when new version detected: "Налична е нова версия на приложението"
   - One-click reload updates localStorage and refreshes app
   - Prevents infinite loop by updating stored version after successful check

**User Experience:**
- Zero manual intervention required
- Automatic notification when updates are available
- Seamless reload to latest version
- No "stuck on old version" issues after deployment

## External Dependencies

### Core Framework Dependencies
-   **React 18**: UI library.
-   **TypeScript**: Type safety.
-   **Vite**: Build tool and dev server.
-   **Express**: Node.js web server.

### UI Component Libraries
-   **Radix UI**: Headless accessible components.
-   **Shadcn/ui**: Pre-styled components.
-   **Tailwind CSS**: Utility-first CSS.
-   **Lucide React**: Icon library.

### Data & State Management
-   **TanStack Query**: Server state management.
-   **Drizzle ORM**: Type-safe SQL toolkit.
-   **Zod**: Schema validation.
-   **React Hook Form**: Form state and validation.

### Database & Storage
-   **@neondatabase/serverless**: PostgreSQL driver.
-   **Drizzle Kit**: Database migrations.
-   **PostgreSQL**: Production database.
-   **Open Food Facts API**: External supplement database.
-   **MyMemory Translation API**: Bulgarian→English translation.

### OCR & Text Processing
-   **@google/generative-ai (Gemini 2.5 Flash)**: PRIMARY vision recognition system. Free tier provides 1,500 calls/day. Accurately identifies product names from any label design, handling designer fonts, complex graphics, and multiple languages that defeat traditional OCR.
-   **Tesseract.js**: FALLBACK OCR engine with Bulgarian and English support for offline scenarios or when Gemini Vision is unavailable.
-   **Multer**: File upload handling with enhanced security validation.

### Build & Development Tools
-   **esbuild**: JavaScript bundler.
-   **tsx**: TypeScript execution for Node.js.
-   **PostCSS**: CSS transformation.

### Replit-Specific Integrations
-   **@replit/vite-plugin-runtime-error-modal**: Development error overlay.
-   **@replit/vite-plugin-cartographer**: Code mapping.
-   **@replit/vite-plugin-dev-banner**: Development environment indicator.

### Additional Libraries
-   **wouter**: Lightweight routing.
-   **nanoid**: Unique ID generation.