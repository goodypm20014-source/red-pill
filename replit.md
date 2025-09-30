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

**API Design**: RESTful endpoints for product search, OCR processing, and analysis retrieval. The API uses in-memory storage during development with a defined interface (IStorage) that allows future database integration.

**OCR Processing**: Server-side text recognition using Tesseract.js with dual-language support (Bulgarian and English). The OCR worker initializes on startup and processes uploaded images to extract product names and composition details.

**Search & Matching**: Custom fuzzy matching algorithm with transliteration support. The system generates search variations in both Cyrillic and Latin scripts, enabling flexible product recognition regardless of text encoding or script mixing.

### Data Storage

**Schema Design**: Drizzle ORM defines typed schemas for products and analysis results. The schema uses PostgreSQL dialect with JSONB fields for flexible data like search terms and alternatives.

**Current Implementation**: In-memory storage (MemStorage class) loads products from JSON files. This approach enables rapid development and testing while maintaining the interface for future database migration.

**Product Database**: Structured JSON containing supplement information including name, dosage, composition, price, and pre-computed search terms. Products include common Bulgarian supplements with both Cyrillic and Latin transliterations. Currently includes 28 verified products. Special handling for multi-component product names with "&" symbol (e.g., "Echinacea & Vitamin C"). Notable products: Nature's Way Echinacea & Vitamin C, Cellucor C4 Sport Pre-Workout.

### OCR and Recognition Pipeline

**Image Capture**: Browser-native file input with camera capture mode for mobile devices.

**Text Extraction**: Two-stage scanning process:
1. Name scan: Identifies product name from front label using font size/weight analysis
2. Composition scan: Extracts ingredient lists, quantities, and daily percentages from back label

**Product Matching**: Multi-stage matching with confidence scoring:
- Exact match on normalized text (with "&" → "and" normalization)
- Fuzzy match with Levenshtein distance
- Transliteration variants (Bulgarian ↔ Latin)
- Token-based reverse verification with strict numeric matching
- Fallback to composition-based identification

**Reverse Verification**: Token-based validation ensures accurate matches:
- Normalizes "&" to "and" for multi-component products
- Splits number+unit combos ("500mg" → ["500", "mg"])
- Strict 100% matching for all numeric tokens (prevents variant confusion)
- Lenient 60% matching for non-numeric tokens (tolerates OCR errors)
- Rejects brand-only matches as too generic

**Manual Input Fallback**: When OCR fails to find a product match (common with graphical product designs, stylized fonts, or complex logos), the app automatically displays a manual input modal with humorous "AI needs natural intelligence help" messaging. Users enter manufacturer and product name for manual search using the same fuzzy matching engine. This ensures graceful degradation when OCR limitations are encountered (e.g., Cellucor C4 Sport with graphical logo design).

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
- **@neondatabase/serverless**: PostgreSQL driver for Neon serverless database (configured but not currently active)
- **Drizzle Kit**: Database migrations and introspection tool
- **PostgreSQL**: Target production database (schema defined, in-memory implementation active)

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