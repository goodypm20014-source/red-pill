# Design Guidelines: ХАПЧЕ - Mobile Supplement Analyzer

## Design Approach: Medical-Grade Utility Design System

**Rationale**: Health and medical applications prioritize trust, clarity, and accessibility over visual flair. Using a modified Material Design 3 approach with pharmaceutical industry color conventions ensures users feel confident in the AI-powered analysis results.

---

## Core Design Principles

1. **Trust Through Clarity**: Medical-grade information hierarchy
2. **Camera-First Interaction**: Large, unmistakable primary action
3. **Offline Confidence**: Visual indicators of local processing
4. **Bulgarian-Optimized Typography**: Cyrillic-friendly font selection
5. **Pharmaceutical Color Psychology**: Clean whites, clinical blues, trust-building greens

---

## Color Palette

### Light Mode (Primary)
- **Background**: 0 0% 98% (clinical white)
- **Surface**: 0 0% 100% (pure white cards)
- **Primary**: 210 100% 45% (medical blue - trust/clarity)
- **Primary Variant**: 210 90% 35% (darker blue for contrast)
- **Success/Confirmation**: 145 65% 45% (pharmaceutical green)
- **Warning/Secondary Scan**: 35 100% 50% (amber for state change)
- **Error/Contraindication**: 0 75% 55% (clinical red)
- **Text Primary**: 220 15% 15% (near black)
- **Text Secondary**: 220 10% 45% (medium gray)

### Dark Mode (Optional)
- **Background**: 220 20% 10%
- **Surface**: 220 15% 15%
- Maintain same hue families with inverted lightness

---

## Typography

**Primary Font**: Inter or Roboto (excellent Cyrillic support)
- **Headline 1**: 32px, Bold (App title, product names)
- **Headline 2**: 24px, Semibold (Modal headers, sections)
- **Body Large**: 18px, Regular (Primary scan button text)
- **Body**: 16px, Regular (Ingredient lists, descriptions)
- **Caption**: 14px, Regular (Metadata, dosages)
- **Label**: 12px, Medium (Tags, badges, ratings)

**Line Height**: 1.5 for body text, 1.2 for headlines

---

## Layout System

**Spacing Units**: Tailwind scale with focus on 4, 8, 16, 24, 32px
- Screen padding: `px-6` (24px horizontal)
- Component spacing: `space-y-6` (24px vertical rhythm)
- Card padding: `p-6`
- Tight groupings: `gap-2` (8px)
- Section separation: `gap-8` (32px)

**Safe Areas**: Account for notch/gesture areas on iOS/Android
- Top: `pt-safe` (status bar + 16px)
- Bottom: `pb-safe` (gesture bar + 24px)

---

## Component Library

### 1. Hero Camera Button (Primary Action)
- **Size**: 200x200px circular button
- **Position**: Vertical center of screen
- **Style**: Elevated shadow (8px blur), gradient from Primary to Primary Variant
- **Icon**: Camera icon (48px) centered in white
- **Text**: Below button, 18px Semibold
- **States**:
  - Default: Blue gradient "Снимай името"
  - Loading: Pulsing animation
  - Secondary State: Amber "Снимай състава"

### 2. Logo (Top Header)
- **Shape**: 64x64px circular pill icon
- **Position**: Top center, 24px from safe area
- **Design**: White pill silhouette on Primary background, subtle shadow
- **Text**: "ХАПЧЕ" below in 14px Medium

### 3. Product Recognition Card
- **Container**: Rounded (16px), white background, 4px shadow
- **Image**: Product photo 80x80px, rounded corners
- **Layout**: Horizontal flex - image left, text right
- **Content**: Product name (18px Bold), composition summary (14px Regular)
- **Confidence**: Badge showing % match (top right corner)

### 4. Modal Overlay ("Това ли е?")
- **Backdrop**: 220 20% 10% at 60% opacity
- **Modal**: Full-width, bottom sheet style, rounded top corners (24px)
- **Header**: "Това ли е?" - 24px Semibold, centered
- **Content**: Scrollable product details with 16px padding
- **Actions**: Two full-width buttons (Да/Не) with 12px gap

### 5. Rating Display
- **Visual**: 5-star or 0-100 scale with color gradient (red → amber → green)
- **Criteria Cards**: Each criterion in separate card:
  - Icon (24px) + Label (16px Medium) + Score (24px Bold)
  - Color-coded background based on score
- **Layout**: Vertical stack, 8px gap

### 6. Comparison Table
- **Header**: "Топ 3 Алтернативи" - 20px Semibold
- **Cards**: Stacked vertically, 12px gap
- **Each Card**: Product name, key ingredients, price, rating badge
- **CTA**: "Виж повече" link in Primary color

### 7. Ingredient List
- **Format**: Chips/pills for each ingredient
- **Style**: Rounded full, 8px padding, light gray background
- **Dosage**: Semibold, suffix with daily % in smaller text
- **Warning**: Yellow/red background for contraindications

### 8. Offline Indicator
- **Position**: Top right corner (opposite logo)
- **Visual**: Small green dot + "Офлайн" text (12px)
- **State**: Green when offline DB loaded, gray when syncing

---

## Interaction Patterns

### Camera Flow
1. **Initial State**: Large blue button, pulsing glow animation (subtle)
2. **Tap**: Camera launches with overlay guides (2-3 line focus area)
3. **Capture**: Flash effect → Loading spinner (2s max)
4. **Processing**: Button morphs into progress indicator

### Modal Transitions
- **Entry**: Slide up from bottom (300ms ease-out)
- **Exit**: Slide down (200ms ease-in)
- **Backdrop**: Fade in/out (200ms)

### Button States
- **Default**: Solid fill, no border
- **Pressed**: Scale 0.96, brightness 90%
- **Disabled**: 40% opacity
- **Loading**: Rotating spinner inside button

---

## Images & Visual Assets

**Product Images**: 
- User-captured photos displayed at 1:1 aspect ratio
- Automatically cropped to focus on label area
- Placeholder: Gray rounded square with camera icon

**Iconography**:
- Use Heroicons (outline style) for consistency
- 24px default size for UI icons
- 48px for primary camera button
- All icons in current text color for flexibility

**Illustrations**: None - maintain clinical, data-focused aesthetic

---

## Accessibility

- **Minimum Touch Targets**: 44x44px (iOS standard)
- **Contrast Ratios**: AAA compliance (7:1 for text)
- **Focus Indicators**: 3px Primary color outline
- **Screen Reader**: All buttons/cards properly labeled in Bulgarian
- **Haptic Feedback**: Vibration on successful scan, button press

---

## Key Screen Layouts

### Main Screen
- Logo (top center)
- Offline indicator (top right)
- Hero camera button (vertical center)
- Recent scans (bottom sheet preview, swipe up)

### Results Modal
- Header with "Това ли е?" 
- Product card (scrollable)
- Rating breakdown (5 criteria cards)
- Comparison alternatives (3 cards)
- Action buttons (Да leads to detailed view, Не returns to scan)

### Detailed Analysis
- Full-screen scroll view
- Product hero (name + image)
- Ingredient chips (scrollable horizontal)
- Dosage breakdown (table)
- AI evaluation (accordion sections)
- Alternative recommendations

---

## Animation Guidelines

**Principle**: Use sparingly - only to provide feedback and guide attention

- **Button Press**: 100ms scale + brightness
- **Camera Capture**: 200ms flash overlay
- **Modal Entry**: 300ms slide-up with backdrop fade
- **Loading**: Indeterminate circular spinner, 1s rotation
- **Success**: 500ms checkmark animation (green)
- **Error**: 300ms shake + red flash

**No**: Decorative animations, parallax, complex transitions