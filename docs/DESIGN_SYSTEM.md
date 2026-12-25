# Design System - Natch

## Design Philosophy

**Modern, Minimal, Elegant, Confident**

Inspired by: Airbnb, Uber, Linear, Apple Apps, Premium Fintech

**Core Principles:**
1. **Clarity over cleverness** - Obvious affordances, clear hierarchy
2. **Trust through consistency** - Predictable patterns, reliable behavior
3. **Respect for users** - Accessible, performant, privacy-conscious
4. **Purposeful motion** - Meaningful transitions, not decoration
5. **Native feel** - Platform conventions, system materials

---

## Color System

### Semantic Colors (Light Mode)

| Token | Hex | Usage |
|-------|-----|-------|
| `primary` | `#0066CC` | Primary actions, links, active states |
| `primary-hover` | `#0052A3` | Hover/pressed primary |
| `primary-light` | `#E6F0FA` | Primary backgrounds, selected states |
| `secondary` | `#6B7280` | Secondary actions, muted text |
| `secondary-hover` | `#4B5563` | Hover secondary |
| `accent` | `#F59E0B` | Highlights, warnings, CTAs |
| `accent-hover` | `#D97706` | Hover accent |
| `success` | `#059669` | Success states, confirmed |
| `success-light` | `#ECFDF5` | Success backgrounds |
| `warning` | `#D97706` | Warning states |
| `warning-light` | `#FFFBEB` | Warning backgrounds |
| `error` | `#DC2626` | Errors, destructive actions |
| `error-light` | `#FEF2F2` | Error backgrounds |

### Surface Colors (Light)

| Token | Hex | Usage |
|-------|-----|-------|
| `background` | `#FAFAFA` | App background |
| `surface` | `#FFFFFF` | Cards, sheets, modals |
| `surface-elevated` | `#FFFFFF` | Elevated cards, dropdowns |
| `surface-hover` | `#F5F5F5` | Hover on interactive surfaces |
| `border` | `#E5E5E5` | Dividers, input borders |
| `border-strong` | `#D4D4D4` | Focused inputs, selected borders |

### Text Colors (Light)

| Token | Hex | Usage |
|-------|-----|-------|
| `text-primary` | `#111827` | Headings, primary content |
| `text-secondary` | `#4B5563` | Body text, descriptions |
| `text-tertiary` | `#9CA3AF` | Placeholders, metadata, disabled |
| `text-inverse` | `#FFFFFF` | Text on primary/dark backgrounds |
| `text-link` | `#0066CC` | Links |

### Dark Mode

| Token | Light | Dark |
|-------|-------|------|
| `background` | `#FAFAFA` | `#0F0F0F` |
| `surface` | `#FFFFFF` | `#1A1A1A` |
| `surface-elevated` | `#FFFFFF` | `#242424` |
| `surface-hover` | `#F5F5F5` | `#2A2A2A` |
| `border` | `#E5E5E5` | `#333333` |
| `border-strong` | `#D4D4D4` | `#444444` |
| `text-primary` | `#111827` | `#F5F5F5` |
| `text-secondary` | `#4B5563` | `#D1D5DB` |
| `text-tertiary` | `#9CA3AF` | `#9CA3AF` |
| `primary` | `#0066CC` | `#3B82F6` |
| `primary-hover` | `#0052A3` | `#60A5FA` |
| `primary-light` | `#E6F0FA` | `#1E3A5F` |

### Implementation (iOS)

```swift
// Color+DesignSystem.swift
extension Color {
    // Semantic
    static let primary = Color("Primary")
    static let primaryHover = Color("PrimaryHover")
    static let primaryLight = Color("PrimaryLight")
    static let secondary = Color("Secondary")
    static let accent = Color("Accent")
    static let success = Color("Success")
    static let warning = Color("Warning")
    static let error = Color("Error")
    
    // Surfaces
    static let background = Color("Background")
    static let surface = Color("Surface")
    static let surfaceElevated = Color("SurfaceElevated")
    static let surfaceHover = Color("SurfaceHover")
    static let border = Color("Border")
    static let borderStrong = Color("BorderStrong")
    
    // Text
    static let textPrimary = Color("TextPrimary")
    static let textSecondary = Color("TextSecondary")
    static let textTertiary = Color("TextTertiary")
    static let textInverse = Color("TextInverse")
}
```

Asset catalog with light/dark variants for each color.

---

## Typography

### Font Family

**Primary:** SF Pro (System Font)
- Respects Dynamic Type
- Supports all weights
- Native rendering

### Type Scale

| Style | Size | Weight | Line Height | Letter Spacing | Usage |
|-------|------|--------|-------------|----------------|-------|
| `largeTitle` | 34 | Bold | 41 | 0 | Screen titles |
| `title1` | 28 | Bold | 34 | 0 | Section headers |
| `title2` | 22 | Bold | 28 | 0 | Subsections |
| `title3` | 20 | Semibold | 25 | 0 | Card titles |
| `headline` | 17 | Semibold | 22 | -0.41 | Emphasized body |
| `body` | 17 | Regular | 22 | -0.41 | Primary body text |
| `callout` | 16 | Regular | 21 | -0.32 | Secondary body |
| `subheadline` | 15 | Regular | 20 | -0.24 | Tertiary body |
| `footnote` | 13 | Regular | 18 | -0.08 | Metadata, captions |
| `caption1` | 12 | Regular | 16 | 0 | Small metadata |
| `caption2` | 11 | Regular | 13 | 0.06 | Tiny labels |

### Dynamic Type Scaling

All styles scale with user's preferred text size.
Maximum scaling: 200% for accessibility sizes.

### Implementation

```swift
// Font+DesignSystem.swift
extension Font {
    static let largeTitle = Font.system(.largeTitle, design: .default).weight(.bold)
    static let title1 = Font.system(.title, design: .default).weight(.bold)
    static let title2 = Font.system(.title2, design: .default).weight(.bold)
    static let title3 = Font.system(.title3, design: .default).weight(.semibold)
    static let headline = Font.system(.headline, design: .default).weight(.semibold)
    static let body = Font.system(.body, design: .default)
    static let callout = Font.system(.callout, design: .default)
    static let subheadline = Font.system(.subheadline, design: .default)
    static let footnote = Font.system(.footnote, design: .default)
    static let caption1 = Font.system(.caption, design: .default)
    static let caption2 = Font.system(.caption2, design: .default)
}
```

---

## Spacing System

### Base Unit: 4pt

All spacing multiples of 4pt.

| Token | Value | Usage |
|-------|-------|-------|
| `space-0` | 0 | Reset |
| `space-1` | 4 | Tight spacing |
| `space-2` | 8 | Compact spacing |
| `space-3` | 12 | Default gap |
| `space-4` | 16 | Standard spacing |
| `space-5` | 20 | Medium spacing |
| `space-6` | 24 | Section spacing |
| `space-8` | 32 | Large section spacing |
| `space-10` | 40 | Screen padding |
| `space-12` | 48 | Major section spacing |
| `space-16` | 64 | Hero spacing |

### Screen Padding

- Mobile: 16pt (space-4) horizontal
- Comfortable: 20pt (space-5) for reading content

---

## Corner Radius

| Token | Value | Usage |
|-------|-------|-------|
| `radius-none` | 0 | Sharp |
| `radius-sm` | 4 | Small elements, badges |
| `radius-md` | 8 | Buttons, inputs, cards |
| `radius-lg` | 12 | Large cards, sheets |
| `radius-xl` | 16 | Modals, bottom sheets |
| `radius-full` | 9999 | Pills, avatars |

---

## Shadows & Elevation

### iOS (System Materials)

Prefer system materials over custom shadows:
- `.regularMaterial` - Standard cards
- `.thickMaterial` - Elevated sheets
- `.ultraThinMaterial` - Overlays

### Custom Shadows (when needed)

| Level | Shadow | Usage |
|-------|--------|-------|
| `elevation-1` | `0 1px 2px rgba(0,0,0,0.05)` | Subtle cards |
| `elevation-2` | `0 4px 6px rgba(0,0,0,0.07)` | Standard cards |
| `elevation-3` | `0 10px 15px rgba(0,0,0,0.1)` | Dropdowns, popovers |
| `elevation-4` | `0 20px 25px rgba(0,0,0,0.15)` | Modals, bottom sheets |

---

## Iconography

### System Icons

**SF Symbols** - Use exclusively for UI icons.
- Consistent weight: `.medium` (default), `.semibold` for emphasis
- Variable color support
- Automatic RTL support

### Custom Icons

- Service category icons: Custom illustrations (SVG)
- Brand logo: Custom mark
- Empty states: Custom illustrations

### Sizes

| Size | Value | Usage |
|------|-------|-------|
| `icon-xs` | 12 | Inline with caption |
| `icon-sm` | 16 | Inline with body, button icons |
| `icon-md` | 20 | Navigation bar, tab bar |
| `icon-lg` | 24 | Section headers, card actions |
| `icon-xl` | 32 | Empty states, hero sections |
| `icon-2xl` | 48 | Onboarding, splash |

---

## Components

### Buttons

#### Primary
```swift
Button("Réserver", systemImage: "checkmark.circle.fill") { }
    .buttonStyle(.primary)
```
- Background: `primary`
- Text: `text-inverse`
- Height: 48pt
- Corner: `radius-md`
- Pressed: `primary-hover` + scale 0.98

#### Secondary
```swift
Button("Annuler") { }
    .buttonStyle(.secondary)
```
- Background: `surface`
- Text: `primary`
- Border: `border-strong`
- Height: 48pt

#### Tertiary / Text Button
```swift
Button("Voir plus") { }
    .buttonStyle(.tertiary)
```
- No background
- Text: `primary`
- Height: 44pt (touch target)

#### Destructive
```swift
Button("Supprimer", role: .destructive) { }
```
- Background: `error-light`
- Text: `error`
- Pressed: `error`

#### Sizes
- `large`: 56pt height, `title3` text
- `regular`: 48pt height, `body` text
- `small`: 40pt height, `callout` text

#### States
- Default
- Hover (iPad/macOS)
- Pressed
- Disabled (opacity 0.5)
- Loading (spinner, disabled)

### Inputs

#### Text Field
```swift
TextField("Email", text: $email)
    .textFieldStyle(.standard)
```
- Height: 48pt
- Padding: 12pt horizontal, 8pt vertical
- Background: `surface`
- Border: `border` (default), `primary` (focus), `error` (error)
- Label: `caption1`, `text-secondary`
- Placeholder: `text-tertiary`
- Error text: `caption1`, `error`

#### Search Field
- Leading: magnifying glass icon
- Trailing: clear button (when typing)
- Background: `surface-hover`
- No border

#### Text Area
- Min height: 100pt
- Resizable

### Cards

#### Service Card
```swift
ServiceCard(service: service) { }
```
- Background: `surface`
- Corner: `radius-lg`
- Shadow: `elevation-1`
- Padding: `space-4`
- Image: 16:9 aspect, `radius-md` top corners
- Content: Title, provider, rating, price, location

#### Provider Card
- Avatar, name, verification badge, rating, review count, categories

#### Booking Card
- Status badge, service info, date/time, address, actions

### Badges

#### Status Badges
```swift
Badge("Vérifié", style: .verified)
Badge("En attente", style: .pending)
Badge("Suspendu", style: .suspended)
```

| Style | Background | Text | Icon |
|-------|------------|------|------|
| `verified` | `success-light` | `success` | checkmark.seal.fill |
| `pending` | `warning-light` | `warning` | clock.fill |
| `suspended` | `error-light` | `error` | xmark.seal.fill |
| `featured` | `primary-light` | `primary` | star.fill |
| `new` | `accent-light` | `accent` | sparkles |

#### Pill Badge
- `radius-full`
- Padding: 4pt horizontal, 2pt vertical
- `caption2` text

### Navigation

#### Tab Bar (Customer)
- 5 tabs: Accueil, Explorer, Réservations, Messages, Profil
- Icons: SF Symbols
- Active: `primary`, Inactive: `text-tertiary`
- Background: `surface` with `border` top

#### Tab Bar (Provider)
- 5 tabs: Tableau de bord, Services, Calendrier, Revenus, Profil

#### Navigation Bar
- Title: `title3` / `headline`
- Background: `surface` (scrolled) / transparent (top)
- Back button: System chevron.left

### Sheets & Modals

#### Bottom Sheet (Preferred)
- Drag indicator
- `radius-xl` top corners
- `thickMaterial` background
- Sizes: `medium` (50%), `large` (75%), `full`

#### Full Screen Modal
- For complex flows (booking, service creation)
- Navigation bar with close button

#### Alert
- System `UIAlertController` style
- Max 2 actions

### Lists & Tables

#### List Row
- Height: 56pt minimum
- Leading: icon/avatar (40pt)
- Trailing: chevron/badge
- Separator: `border`, inset 16pt

#### Swipe Actions
- Leading: Favorite (heart)
- Trailing: Delete (destructive), More (menu)

### Forms

#### Section
- Header: `footnote`, `text-tertiary`, uppercase
- Footer: `caption1`, `text-tertiary`
- Spacing: `space-6` between sections

#### Toggle
- System `UISwitch` tinted `primary`

#### Picker
- Menu style for < 5 options
- Sheet for > 5 options

#### Date/Time
- System `UIDatePicker` (compact inline)

### Loading States

#### Skeleton
- Pulse animation
- `surface-hover` background
- Match content structure

#### Spinner
- `ProgressView()` tinted `primary`
- Sizes: 20pt (inline), 32pt (centered)

#### Pull to Refresh
- System `refreshable` action

### Empty States

```swift
EmptyState(
    icon: "magnifyingglass",
    title: "Aucun service trouvé",
    message: "Essayez de modifier vos filtres",
    action: Button("Effacer les filtres") { }
)
```

---

## Motion & Animation

### Principles
- **Fast**: 150-300ms for micro-interactions
- **Natural**: Ease-out for entrances, ease-in for exits
- **Purposeful**: Communicate state changes
- **Respectful**: Honor Reduce Motion

### Durations
| Type | Duration | Easing |
|------|----------|--------|
| Micro (button press) | 100ms | easeOut |
| Transition (push) | 300ms | easeInOut |
| Sheet present | 250ms | easeOut |
| Sheet dismiss | 200ms | easeIn |
| Skeleton pulse | 1000ms | easeInOut (loop) |

### Spring (iOS 17+)
```swift
.animation(.spring(response: 0.3, dampingFraction: 0.8), value: isPresented)
```

### Reduce Motion
```swift
@Environment(\.accessibilityReduceMotion) var reduceMotion
```

---

## Accessibility

### VoiceOver
- All interactive elements labeled
- Images: `accessibilityLabel` with description
- Buttons: Role announced
- Dynamic content: `accessibilityLiveRegion`

### Dynamic Type
- All text scales
- Layout adapts (no truncation)
- Test at AX5 (largest)

### Contrast
- Minimum 4.5:1 for text
- 3:1 for large text (18pt+ bold, 24pt+ regular)
- 3:1 for UI components

### Touch Targets
- Minimum 44x44pt
- 48x48pt preferred

### Focus
- Visible focus ring (iPad/macOS)
- `accessibilityFocus` order logical

---

## Responsive Breakpoints (iOS)

| Size Class | Width | Layout |
|------------|-------|--------|
| Compact | < 592pt | Single column, bottom sheets |
| Regular | ≥ 592pt | Split view, sidebars, popovers |

### iPad Adaptations
- NavigationSplitView for master-detail
- Popovers instead of sheets
- Sidebar for primary navigation
- Multi-column grids

---

## Localization (French)

### Text Guidelines
- Formal but approachable (vous)
- Clear, concise
- No anglicisms where French exists
- Proper French typography:
  - Espace insécable avant `:` `;` `!` `?` `»`
  - Guillemets `« »` not `""`
  - Apostrophe typographique `’` not `'`

### Examples
| English | French |
|---------|--------|
| Book | Réserver |
| Provider | Prestataire |
| My Bookings | Mes réservations |
| Payment confirmed | Paiement confirmé |
| Cancel booking | Annuler la réservation |
| Available earnings | Revenus disponibles |
| Platform commission | Commission de la plateforme |
| Verified | Vérifié |
| Pending | En attente |

### Number Formatting
- Currency: `50 000 FCFA` (space separator)
- Decimal: `12,5` (comma)
- Thousands: `1 000 000` (space)

### Date Formatting
- Short: `23/12/2026`
- Medium: `23 déc. 2026`
- Long: `23 décembre 2026`
- Time: `10:00` (24h)

---

## Assets

### Images
- Service images: 16:9, WebP, max 1200px wide
- Avatars: 1:1, WebP, 400px
- Category icons: SF Symbols (preferred) or custom SVG

### Optimization
- Responsive sizes: 400w, 800w, 1200w
- Lazy loading
- Blur placeholder (LQIP)

---

## Implementation Checklist

### iOS
- [ ] Color asset catalog with light/dark
- [ ] Font extensions
- [ ] ButtonStyle implementations
- [ ] TextFieldStyle implementations
- [ ] Card ViewModifier
- [ ] Badge View
- [ ] EmptyState View
- [ ] Skeleton ViewModifier
- [ ] Haptic feedback utilities
- [ ] Accessibility modifiers
- [ ] Dynamic Type testing
- [ ] Reduce Motion testing
- [ ] iPad layout adaptations

### Admin Dashboard (Web)
- [ ] Tailwind config with design tokens
- [ ] Component library (Button, Input, Card, Badge, etc.)
- [ ] Dark mode support
- [ ] Responsive breakpoints
- [ ] RTL support (future)

---

## Version History

| Version | Date | Changes |
|---------|------|---------|
| 1.0 | 2026-12-22 | Initial design system |