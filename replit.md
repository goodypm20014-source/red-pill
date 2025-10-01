# ХАПЧЕ - Mobile Supplement Analyzer

## Overview

ХАПЧЕ (Bulgarian for "pill") is a mobile-first web application designed to analyze nutritional supplements through camera-based OCR recognition. Users photograph supplement labels to receive AI-powered quality assessments. The app provides ratings on active ingredients, therapeutic dosages, contraindications, synergistic components, and ingredient form efficiency.

The application emphasizes trust and clarity through a medical-grade design system, supports both Bulgarian and English text recognition with transliteration, and is optimized for offline-first usage with local processing capabilities.

## User Preferences

Preferred communication style: Simple, everyday language.

## System Architecture

### Frontend Architecture

**Framework**: React with TypeScript, using Vite as the build tool and development server.

**UI Component System**: Shadcn/ui (New York variant) with Radix UI primitives for accessible, composable components. Tailwind CSS provides utility-first styling with custom design tokens aligned to medical/pharmaceutical industry standards.

**Design Philosophy**: Medical-grade utility design prioritizing trust through clarity. The color palette uses clinical whites, medical blues, and pharmaceutical greens. Typography is optimized for Cyrillic (Bulgarian) with Inter/Roboto fonts. The design emphasizes camera-first interaction with large, unmistakable primary actions.

**State Management**: TanStack Query (React Query) handles server state, caching, and data synchronization. Component-level state uses React hooks for UI interactions and scanning workflows.

**Routing**: Wouter provides lightweight client-side routing. The application is primarily single-page with modal overlays for analysis results and confirmations.

### Backend Architecture

**Server Framework**: Express.js running on Node.js with TypeScript. The server handles API routes, static file serving, and development-mode Vite integration.

**API Design**: RESTful endpoints for product search, OCR processing, and analysis retrieval:
- `POST /api/analyze`: OCR-based product recognition and analysis
- `GET /api/products/search?q={query}`: Server-side database search with fuzzy matching
- `POST /api/search-online`: External API search with automatic database save
- `POST /api/products`: Manual product creation endpoint

The API uses PostgreStorage (PostgreSQL database) with a defined IStorage interface for flexibility.

**OCR Processing**: Server-side text recognition using Tesseract.js with dual-language support (Bulgarian and English). The OCR worker initializes on startup and processes uploaded images to extract product names and composition details.

**Search & Matching**: Intelligent multi-layer search strategy with translation and transliteration support:
1. **Translation-First Approach**: Bulgarian (Cyrillic) queries are automatically translated to English using MyMemory Translation API before external searches. This handles semantic translation (e.g., "бял трън" → "milk thistle", "силимарин" → "silymarin") rather than just character substitution.
2. **Transliteration Fallback**: If translation fails, the system falls back to character-by-character Cyrillic ↔ Latin transliteration for basic compatibility.
3. **In-Memory Caching**: Translations are cached to reduce API calls (MyMemory free tier: 1000 words/day) and improve response times by 4x for repeated queries.
4. **Comprehensive SearchTerms**: Products store all search variants (original Bulgarian, translated English, transliteration fallbacks) for maximum discoverability.

### Data Storage

**Schema Design**: Drizzle ORM defines typed schemas for products and analysis results. The schema uses PostgreSQL dialect with JSONB fields for flexible data like search terms and alternatives.

**Current Implementation**: PostgreSQL database (PostgreStorage class) replaces the previous in-memory storage. The database is seeded with 28 verified products and grows dynamically through external API discoveries.

**3-Layer Search Architecture**:
1. **Local Database (PostgreSQL)**: Primary search layer with 28+ products. Fast, offline-capable fuzzy search with transliteration support.
2. **External APIs (Open Food Facts)**: Fallback layer when local search fails. Uses intelligent Bulgarian→English translation (MyMemory API) before searching, enabling semantic queries like "бял трън" to find "milk thistle" products.
3. **Auto-Save Mechanism**: External findings are permanently stored in PostgreSQL with all search variants (Bulgarian original, English translation, transliteration fallbacks), creating a crowd-sourced, self-enriching database. Each successful external search benefits all future users.

**Product Database**: Currently contains 28 verified Bulgarian supplements with both Cyrillic and Latin transliterations. Special handling for multi-component product names with "&" symbol (e.g., "Echinacea & Vitamin C"). Notable products: Nature's Way Echinacea & Vitamin C, Cellucor C4 Sport Pre-Workout, Optimum Nutrition Gold Standard Whey (added via external API).

**Translation & Transliteration System**: 
- **MyMemory Translation API Integration**: Provides semantic Bulgarian→English translation for external searches (e.g., "бял трън" → "milk thistle", not just "byal tran"). Includes in-memory caching to optimize API usage (1000 words/day free tier).
- **Custom Bulgarian ↔ Latin Transliteration**: Fallback character-by-character mapping engine (server/utils/transliteration.ts) for basic compatibility when translation unavailable.
- **Cyrillic Detection**: Automatic detection of Cyrillic characters triggers translation before external API calls.
- **Graceful Degradation**: If translation API fails, system automatically falls back to transliteration to ensure search continuity.

### OCR and Recognition Pipeline

**Image Capture**: Browser-native file input with camera capture mode for mobile devices.

**Text Extraction**: Two-stage scanning process with intelligent fallback workflow:
1. **Name scan (first)**: Identifies product name from front label using font size/weight analysis
   - If product found → show confirmation modal
   - If product NOT found → show modal with "Second scan" / "Manual input" buttons
2. **Composition scan (second)**: Extracts ingredient lists, quantities, and daily percentages from back label
   - If product found → show confirmation modal
   - If product NOT found → show manual input modal (both scans failed)
   - If product found but user rejects → show manual input modal (both scans failed to yield accepted match)

**Image Quality Scoring & Storage**: Implemented OCR match scoring system (0-100%) that determines when visual confirmation is needed:
- **Match Score Algorithm**: 60% name similarity + 25% composition match + 15% keyword presence
- **High Confidence Threshold**: Scores ≥70% proceed directly to analysis
- **Low Confidence Flow**: Scores <70% trigger visual confirmation modal showing compressed product image
- **Cloud Storage**: Images compressed to 200x200px square thumbnails (JPEG 80%, Sharp server-side) optimized for mobile verification screens, uploaded directly to Replit Object Storage (Google Cloud Storage backend) for shared access across all users
- **Automatic Image Upgrade**: When user uploads image with higher matchScore, system automatically deletes old image from cloud storage and updates database with new best image (crowd-sourced quality improvement)
- **Database**: `product_images` table stores productId, ocrText, matchScore, imageUrl (Object Storage path: `/objects/product-images/{uuid}`); products table tracks `bestImageId` for highest-scoring image per product
- **Security**: MIME validation (JPEG/PNG/WebP only), 10MB file size limit, public ACL for verification images, guaranteed temp file cleanup via try/finally blocks
- **Offline-First Sync**: TanStack Query configured with `networkMode: 'offlineFirst'`, 5-minute staleTime, automatic refetch on mount, smart retry logic for network errors; sync endpoints (`/api/sync/products`, `/api/sync/images`) enable timestamp-based incremental sync when internet available

**Product Matching**: Multi-stage matching with confidence scoring:
- Exact match on normalized text (with "&" → "and" normalization)
- Fuzzy match with Levenshtein distance
- Transliteration variants (Bulgarian ↔ Latin)
- Token-based reverse verification with strict numeric matching
- Fallback to composition-based identification

**Reverse Verification**: Enhanced token-based validation with cross-language support ensures accurate matches:
- **Cross-Language Matching**: Checks both product name AND searchTerms to enable Bulgarian/English recognition (e.g., OCR "Рутин" matches product "bioherba RUTIN" via searchTerms)
- **Numeric Precision**: Extracts numeric tokens ONLY from product name (not searchTerms) with strict 100% matching requirement (prevents variant confusion like 200mg vs 500mg)
- **Non-Numeric Flexibility**: Combines tokens from product name + searchTerms for 40% threshold matching (tolerates OCR errors and language variations)
- **Precision Guard**: Requires at least 1 non-numeric token from product name to match (prevents false positives from generic searchTerms)
- **Normalization**: Handles "&" → "and" conversion for multi-component products, splits number+unit combos ("500mg" → ["500", "mg"])
- **Brand Filtering**: Rejects brand-only matches as too generic

**Manual Input Fallback**: When OCR fails (empty text from dark backgrounds, noisy text from graphical logos, or no product match), the app shows a confirmation modal with two options:
- **"Втора снимка" (Second Scan)**: User can photograph the ingredient list for better identification
- **"Ръчно въвеждане" (Manual Input)**: Opens manual input modal where users enter manufacturer + product name

Manual search uses **direct fuzzy search** (`/api/products/search`) bypassing OCR token verification. This ensures clean user input (e.g., "Scitec ZMB", "Cellucor C4 Sport") successfully finds products even when OCR completely fails. Successfully tested with:
- Scitec Nutrition ZMB (white text on black background → empty OCR)
- Cellucor C4 Sport Pre-Workout (graphical logo → noisy OCR like "CELLUCOR eke PREZWORKOUT")

### Analysis Engine

**Rating System**: Five-category evaluation scoring products 0-100:
- Active ingredients vs. fillers ratio
- Therapeutic dose adequacy
- Contraindication assessment
- Synergistic ingredient presence
- Ingredient form bioavailability

**Alternative Recommendations**: Products with similar active ingredients but higher ratings are suggested based on stored product database relationships.

### Design System Integration

**CSS Architecture**: Custom CSS variables define a comprehensive design token system including colors, shadows, borders, and interactive states (hover-elevate, active-elevate-2).

**Responsive Design**: Mobile-first approach with viewport-fit=cover for full-screen mobile web app experience. Component sizes use min-height to accommodate variable content while maintaining consistent appearance.

**Accessibility**: Radix UI primitives ensure keyboard navigation, screen reader support, and ARIA attributes. Focus management and semantic HTML structure follow WCAG guidelines.

## External Dependencies

### Core Framework Dependencies
- **React 18**: UI library with hooks and concurrent features
- **TypeScript**: Type safety across client and server
- **Vite**: Build tool and dev server with HMR
- **Express**: Node.js web server framework

### UI Component Libraries
- **Radix UI**: Headless accessible component primitives (accordion, dialog, dropdown, toast, etc.)
- **Shadcn/ui**: Pre-styled component collection built on Radix
- **Tailwind CSS**: Utility-first CSS framework
- **Lucide React**: Icon library for consistent iconography

### Data & State Management
- **TanStack Query**: Server state management with caching and synchronization
- **Drizzle ORM**: Type-safe SQL toolkit and query builder
- **Zod**: TypeScript-first schema validation
- **React Hook Form**: Form state and validation

### Database & Storage
- **@neondatabase/serverless**: PostgreSQL driver for Neon serverless database (ACTIVE in production)
- **Drizzle Kit**: Database migrations and introspection tool
- **PostgreSQL**: Production database with 28+ products (actively used via PostgreStorage class)
- **Open Food Facts API**: External supplement database for crowd-sourced data enrichment
- **MyMemory Translation API**: Free Bulgarian→English translation service (1000 words/day) with in-memory caching

### OCR & Text Processing
- **Tesseract.js**: Pure JavaScript OCR with Bulgarian and English language support
- **Multer**: Middleware for handling multipart/form-data (file uploads)

### Build & Development Tools
- **esbuild**: Fast JavaScript bundler for production server code
- **tsx**: TypeScript execution for Node.js development
- **PostCSS**: CSS transformation with Autoprefixer

### Replit-Specific Integrations
- **@replit/vite-plugin-runtime-error-modal**: Development error overlay
- **@replit/vite-plugin-cartographer**: Code mapping for debugging
- **@replit/vite-plugin-dev-banner**: Development environment indicator

### Session & Middleware
- **connect-pg-simple**: PostgreSQL session store for Express (configured for future use)
- **nanoid**: Unique ID generation

### Additional Libraries
- **wouter**: Lightweight routing library
- **date-fns**: Date manipulation and formatting
- **cmdk**: Command palette component
- **embla-carousel-react**: Carousel/slider component
- **class-variance-authority**: CSS variant management utility
- **clsx & tailwind-merge**: Class name utility functions