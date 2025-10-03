# ХАПЧЕ - Mobile Supplement Analyzer

## Overview

ХАПЧЕ (Pill) is a mobile-first web application that uses camera-based OCR and AI to analyze nutritional supplements. Users photograph labels to receive quality assessments, including ratings on active ingredients, dosages, contraindications, synergistic components, and ingredient form efficiency. The application provides transparent, medical-grade information, supports Bulgarian and English text recognition with transliteration, and is optimized for offline-first usage. The business vision is to empower users with reliable supplement information, addressing the growing market need for health and wellness transparency.

## Recent Changes

### Version 1.0.7 (October 3, 2025) - COMPLETED
**Authentication & Monetization System:**

1. **User Registration with SMS Verification**
   - Email + Phone number registration flow
   - 4-digit PIN code sent via SMS (SHA-256 hashed, 5-minute validity)
   - Auto-login after verification with cookie-based sessions (30-day expiry)
   - Database schema: users (phoneVerified flag), user_sessions, sms_verifications tables
   - **Critical Fix:** User created AFTER SMS send succeeds (prevents orphaned accounts)
   - **Cleanup Logic:** Verification record creation wrapped in try-catch with user deletion on failure
   - **Idempotent Activation:** Verify endpoint updates existing user.phoneVerified (0→1), doesn't recreate user

2. **Frontend Authentication**
   - AuthContext provides session state via GET /api/auth/session
   - useAuth hook exposes: user, isAuthenticated, isPaidUser, logout, refreshSession
   - AuthProvider wraps entire app in client/src/App.tsx
   - RegisterPage component with two-step flow (input → PIN verification)
   - Demo mode displays PIN in yellow banner when Twilio not configured

3. **Subscription Tiers & Feature Gating**
   - **Free tier**: Camera scanning + AI analysis ONLY
   - **Paid tier**: Search, database browsing, all features (to be implemented)
   - Subscription managed via App Store/Play Store in-app purchases (planned)
   - isPaidUser flag available in AuthContext for conditional rendering

4. **Simplified Landing Page**
   - Logo at top, product counter, camera scan button (primary action)
   - Register/Login button for unauthenticated users
   - **Removed for free tier:** Search bar, database browse button
   - Free users restricted to scanning workflow only

5. **Twilio SMS Integration**
   - Demo mode active (displays PIN in console/UI until credentials added)
   - Required secrets: TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_PHONE_NUMBER
   - server/sms-service.ts handles PIN generation, hashing, and SMS sending
   - Production-ready: Add secrets via Replit Secrets panel to enable real SMS

6. **Security Implementation**
   - PIN codes hashed with SHA-256 before database storage
   - Session tokens generated with nanoid(32) for cryptographic randomness
   - Cookie-based sessions with httpOnly, secure (production), sameSite: 'lax'
   - Max 5 PIN verification attempts per SMS (prevents brute force)
   - SMS verification expires after 5 minutes

7. **Storage Methods Added**
   - createUser, getUserById, getUserByEmail, getUserByPhone
   - updateUserPhoneVerification (activates account after PIN verify)
   - updateUserLastLogin, updateUserSubscription
   - deleteUser (cleanup orphaned accounts on SMS/verification failures)
   - createSession, getSessionByToken, deleteSession
   - createSmsVerification, getSmsVerificationByPhone, updateSmsVerificationAttempts, markSmsVerificationAsVerified

8. **E2E Test Coverage**
   - Complete registration flow validated (email/phone → SMS PIN → verification → auto-login)
   - Database state verified at each step (phoneVerified: 0→1)
   - Session authentication confirmed via GET /api/auth/session
   - Feature gating verified (no search/browse for free tier)
   - Logout flow tested (session cleared, UI updated)

### Version 1.0.6 (October 3, 2025)
**Product Image Display & Performance Optimization:**

1. **Product Images in Database Listing**
   - Products sheet now displays 48x48px thumbnails next to product names
   - Products without images show Pill icon placeholder for visual consistency
   - Click product image in AnalysisModal to open full-size zoom view
   - ImageZoomModal component with backdrop click and Escape key support

2. **Bulk Image Retrieval Performance**
   - Added `getBestProductImages(productIds[])` method for efficient batch queries
   - Uses Drizzle ORM's `inArray()` for optimized PostgreSQL queries
   - Reduced from O(n) sequential queries to 2 total queries (products + images)
   - Returns Map<productId, ProductImage> for O(1) lookup on frontend

3. **Enhanced API Endpoints**
   - `/api/products` now includes `bestImage` data alongside product information
   - Graceful handling of products with and without images (null fallback)
   - Proper error logging for debugging bulk image retrieval issues

### Version 1.0.5 (October 2, 2025)
**Gemini API Reliability Improvements:**

1. **Automatic Retry Logic for 503 Errors**
   - Added exponential backoff retry mechanism (3 attempts: 1s, 2s, 4s delays)
   - Handles Google Gemini API overload (503 Service Unavailable) gracefully
   - Frontend displays user-friendly message: "AI е временно претоварен. Изчакайте 30 секунди..."
   - Backend logs retry attempts with timestamps for debugging

2. **Enhanced Error Messages**
   - Differentiated error handling for: API key issues, quota exceeded, overload (503), network failures
   - Bulgarian error messages guide users on next steps (retry timing, manual search alternative)
   - Status code 503 properly propagated for temporary failures vs 500 for permanent errors

### Version 1.0.4 (October 2, 2025)
**Critical Bug Fixes & Improvements:**

1. **Enhanced Duplicate Detection (≥0.92 threshold)**
   - Tightened similarity thresholds from 0.75/0.5 to 0.92/0.92 for both product names and compositions
   - Prevents near-duplicate products from polluting the database
   - Composition-aware fingerprinting with ingredient tokenization and unit normalization

2. **Modal Race Condition Fix (Finite-State Machine)**
   - Refactored scanState to discriminated union pattern with embedded data
   - Eliminated stale modal display issues by using stable nanoid() IDs instead of Date.now()
   - Added explicit 150ms cleanup delays between state transitions
   - Ensures only ONE modal is visible at a time (confirm OR analysis, never both)

3. **Robust Error Handling**
   - Fixed "helium" stale data bug by clearing recognizedName, selectedFile, and scanState on errors
   - Added differentiated error toast messages for Gemini API failures, network issues, and parsing errors
   - POST /api/products now uses Zod validation with detailed field-level error messages
   - Manual search (handleManualSearch) now checks response.ok before parsing JSON

4. **E2E Test Coverage**
   - All critical flows validated with Playwright tests
   - Verified: duplicate prevention, modal sequencing, stale data prevention, error toast display
   - API validation returns structured { error, details, received } for debugging

5. **iOS Accessibility Compliance (iPhone 16)**
   - Fixed touch target sizes to meet iOS ≥44px guideline
   - Manual search input: Added min-h-11 (44px minimum height)
   - Show products button: Upgraded from size="sm" to default with min-h-11
   - Validated with Playwright on 393x852 portrait and 852x393 landscape viewports

6. **Duplicate Product Prevention (≥0.85 threshold + Multilingual Fallback)**
   - Blocks duplicate creation across all product ingestion paths
   - POST /api/products: Returns existing product with isDuplicate flag instead of creating new
   - Vision search (Gemini): Checks for duplicates before creating from AI-extracted data
   - External search: Checks for duplicates before adding products from online APIs
   - **Multilingual Fallback**: Names matching ≥95% treated as duplicates regardless of composition conflicts
     - Handles "Ginger" vs "Ingwer", "Collagen" vs "Kollagen" multilingual extraction
     - Prevents false negatives from bilingual product labels
   - Database cleanup script (server/cleanup-duplicates.ts) merges existing duplicates
   - Final result: 72 → 67 products (-5 duplicates removed)

## User Preferences

Preferred communication style: Simple, everyday language.

## System Architecture

### Frontend Architecture

The frontend is built with React and TypeScript using Vite, featuring Shadcn/ui (New York variant) with Radix UI primitives and Tailwind CSS. It adheres to a medical-grade design with a clinical color palette and Cyrillic-optimized typography. TanStack Query manages server state, React hooks handle component state, and Wouter provides lightweight client-side routing for a single-page application with modal overlays for results.

### Backend Architecture

The backend uses Express.js on Node.js with TypeScript, providing RESTful APIs for OCR processing, product search, and analysis retrieval. It employs a multi-layer search strategy with translation and transliteration support, and includes in-memory caching.

**API Endpoints:**
- `GET /api/products/:id`: Returns product with embedded analysis data.
- `GET /api/analysis/:productId`: Fetches analysis only.
- `GET /api/products/search?q=`: Searches products by name.

### Data Storage

PostgreSQL with Drizzle ORM is used for data storage, defining typed schemas for products and analysis results. The system features a 4-layer search architecture: Local Database (PostgreSQL with fuzzy search and transliteration), External APIs (Open Food Facts with translated queries), Deep Search Prompt (user-triggered with Claude Vision AI), and Claude Vision API for visual recognition. External findings are saved to PostgreSQL, creating a self-enriching database.

**Product Database Features:**
- Filters out pharmaceutical medicines, providing information only for dietary supplements.
- Tracks product creation time and supports locale-aware, case-insensitive alphabetical sorting.
- Implements SQL-based and automatic duplicate prevention using a hybrid similarity algorithm (Levenshtein distance + token-based Jaccard similarity for name and composition).

### OCR and Recognition Pipeline

The system uses a simplified approach with native camera integration and direct Gemini Vision AI recognition. Users capture images via the HTML5 `capture="environment"` attribute, and Gemini Vision directly recognizes product names. A 4-layer search then retrieves product details. A new manual search input allows users to type product names, triggering the same 4-layer search. The previous Tesseract OCR approach has been removed due to inaccuracy. Images are compressed, stored in Replit Object Storage, and upgraded based on user contributions.

### Product Image Management System

A `product_images` table stores uploaded images with metadata. The system automatically selects the "best image" based on OCR match score, upgrading it when a higher quality image is uploaded (deleting and replacing older images in Object Storage). Images are processed to 200x200px, JPEG quality 80%. API endpoints are provided for image upload and retrieval, and the frontend displays these images in modals and cards.

### Analysis Engine

The analysis engine uses a 9-category rating system to assess supplements: Active Ingredients, Therapeutic Dose, Contraindications, Synergistic Components, Form Efficiency, Scientific Evidence, Manufacturer Quality, Drug Interactions, and Value for Money. Each category is weighted, contributing to an overall rating. The `analysis_results` table stores scores and detailed reasoning in Bulgarian, including safety warnings and consultation recommendations.

### Design System Integration

A custom CSS architecture with design tokens defines the visual style. The design is mobile-first, responsive, and prioritizes accessibility through Radix UI primitives, semantic HTML, and WCAG guidelines.

### Cache Management & Version Control

HTTP Cache Headers are used for efficient caching of static assets and preventing caching of dynamic content. A `/api/version` endpoint returns the current application version. A `UpdateBanner` component polls this endpoint, notifying users of new versions and allowing a seamless one-click reload to update the application, preventing stale frontend issues.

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

### OCR & Text Processing
-   **@google/generative-ai (Gemini 2.5 Flash)**: Primary vision recognition system.
-   **MyMemory Translation API**: Bulgarian→English translation.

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