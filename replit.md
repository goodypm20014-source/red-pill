# ХАПЧЕ - Mobile Supplement Analyzer

## Overview

ХАПЧЕ (Pill) is a mobile-first web application designed to analyze nutritional supplements using camera-based OCR and AI. It provides users with transparent, medical-grade quality assessments of supplements, including ratings on active ingredients, dosages, contraindications, and ingredient efficiency. The application supports Bulgarian and English text recognition with transliteration, is optimized for offline-first usage, and aims to empower users with reliable health and wellness information.

## User Preferences

Preferred communication style: Simple, everyday language.

## System Architecture

### Frontend Architecture

The frontend is built with React and TypeScript using Vite, featuring Shadcn/ui (New York variant) with Radix UI primitives and Tailwind CSS. It employs a medical-grade design with a clinical color palette and Cyrillic-optimized typography. TanStack Query manages server state, React hooks handle component state, and Wouter provides lightweight client-side routing, utilizing modal overlays for results. Authentication state is managed via an AuthContext, providing user session and subscription status.

### Backend Architecture

The backend uses Express.js on Node.js with TypeScript, providing RESTful APIs for OCR processing, product search, and analysis retrieval. It employs a multi-layer search strategy with translation and transliteration support and includes in-memory caching. Recent improvements include asynchronous image processing via an in-memory queue, enhancing responsiveness during uploads. User authentication is handled with SMS verification, cookie-based sessions, and subscription tier management for feature gating.

**API Endpoints:**
- `GET /api/products/:id`: Retrieves product with analysis.
- `GET /api/analysis/:productId`: Fetches analysis data.
- `GET /api/products/search?q=`: Searches products by name.
- `POST /api/images/upload`: Uploads product images for background processing.
- `POST /api/auth/register`: User registration with SMS verification.
- `POST /api/auth/verify`: Verifies SMS PIN and activates account.
- `GET /api/auth/session`: Retrieves current user session status.
- `POST /api/auth/logout`: Logs out the user.

### Data Storage

PostgreSQL with Drizzle ORM is used for data storage, defining typed schemas for products, analysis results, users, user sessions, SMS verifications, and product images. The system features a 4-layer search architecture: Local Database (PostgreSQL with fuzzy search and transliteration), External APIs (Open Food Facts), Deep Search Prompt (Claude Vision AI), and Claude Vision API for visual recognition. External findings are saved to PostgreSQL, creating a self-enriching database. It filters out pharmaceutical medicines, tracks product creation time, and implements SQL-based and automatic duplicate prevention using a hybrid similarity algorithm.

### OCR and Recognition Pipeline

The system uses native camera integration and direct Google Gemini Vision AI (Gemini 2.5 Flash) for product name recognition. After recognition, a 4-layer search retrieves product details. A manual search input also triggers the same 4-layer search. Images are compressed, stored in Replit Object Storage, and processed asynchronously. The system manages product images, selecting the "best image" based on OCR match scores and upgrading them as higher-quality contributions are made.

### Analysis Engine

The analysis engine uses a 9-category rating system: Active Ingredients, Therapeutic Dose, Contraindications, Synergistic Components, Form Efficiency, Scientific Evidence, Manufacturer Quality, Drug Interactions, and Value for Money. Each category contributes to an overall rating, with scores and detailed reasoning stored in Bulgarian, including safety warnings.

### Design System Integration

A custom CSS architecture with design tokens defines the visual style. The design is mobile-first, responsive, and prioritizes accessibility through Radix UI primitives, semantic HTML, and WCAG guidelines.

### Cache Management & Version Control

HTTP Cache Headers are used for efficient caching. A `/api/version` endpoint returns the current application version, and an `UpdateBanner` component notifies users of new versions for seamless updates.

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
-   **PostgreSQL**: Production database.
-   **Open Food Facts API**: External supplement database.
-   **Replit Object Storage**: For image storage.

### AI & Text Processing
-   **@google/generative-ai (Gemini 2.5 Flash)**: Primary vision recognition system.
-   **Twilio**: SMS verification service.
-   **MyMemory Translation API**: Bulgarian↔English translation.

### Build & Development Tools
-   **esbuild**: JavaScript bundler.
-   **tsx**: TypeScript execution for Node.js.
-   **PostCSS**: CSS transformation.

### Additional Libraries
-   **wouter**: Lightweight routing.
-   **nanoid**: Unique ID generation.