# Design System

Natch has a single visual identity shared across the iOS app and the admin dashboard: **premium, minimal, clear** — inspired by the quality bar of Airbnb/Uber/Apple/Linear without copying them. Original Natch identity: a deep indigo primary with a warm amber accent.

> Status: the design tokens and component library are defined and used by the **admin dashboard** (fully implemented). The **iOS** design-system Swift files exist, but the iOS app requires a data-layer rewrite before it runs (see [README](../README.md#ios-application-status)).

## Brand

| Token | Value | Use |
|-------|-------|-----|
| `brand-600` | `#4f46e5` (indigo) | Primary actions, links, active states |
| `brand-500` | `#6366f1` | Hover/secondary primary |
| `brand-50…950` | indigo scale | Tints, backgrounds, text |
| `accent-500` | `#f59e0b` (amber) | Highlights, ratings, badges |
| Success | emerald `#22c55e` | Confirmations, verified, paid |
| Warning | amber `#f59e0b` | Pending, attention |
| Danger | red `#ef4444` | Errors, cancellations, disputes |
| Info | sky `#0ea5e9` | Neutral information |

Surfaces: light `#ffffff`, dark `#0f172a` / `#020617`. Text: near-black on light, near-white on dark.

## Typography

- iOS: a `Font` extension scale (`nLargeTitle`, `nTitle1-3`, `nHeadline`, `nBody`, `nCallout`, `nSubheadline`, `nFootnote`, `nCaption1/2`) with Dynamic Type support.
- Dashboard: system sans stack (`-apple-system, BlinkMacSystemFont, Segoe UI, Roboto…`), semantic weights (bold titles, semibold labels, regular body).
- French is the default language throughout; all user-facing strings are localized to French.

## Spacing, radius, elevation

- **4-pt spacing scale**: `xs(4) sm(8) md(12) lg(16) xl(24) xxl(32) huge(48)`, plus `screenPadding` / `cardPadding`.
- **Corner radius**: `sm(6) md(10) lg(14) xl(20) full(999)`.
- **Elevation**: subtle `card` shadow; `card-hover` on interactive cards. No excessive gradients or glass effects.

## Components

### Admin dashboard (implemented)
Located in `admin-dashboard/src/components/`:

- **`ui.tsx`** — `Button` (primary/secondary/danger/ghost, loading state), `Spinner`, `Card`, `CardHeader`, `Badge` (6 semantic tones), `Input`, `Select`, `Modal`, `PageHeader`.
- **`StatCard`** — metric tile with label/value/hint/tone.
- **`DataTable`** — generic typed table with column renderers and built-in states.
- **`StateViews`** — `LoadingState`, `ErrorState` (with retry), `EmptyState`, and a `DataBoundary` that composes them. **Every data screen uses these**, so no screen is ever a blank rectangle.
- **`StatusBadge`** set — booking / verification / payment / payout / moderation / dispute statuses with consistent color semantics.
- **`Layout`** — responsive sidebar + top bar, role-gated navigation, mobile drawer.

### iOS (defined in `ios/Natch/Sources/Shared/DesignSystem/`)
`Colors`, `Typography`, `Spacing`, `CornerRadius`, `Shadows`, `Icons`, `Buttons` (primary/secondary/tertiary/destructive styles), `Inputs`, `Cards` (ServiceCard, ProviderCard, BookingCard), `Badges`, `EmptyState`, `Skeleton` (shimmer), `Modals` (bottom sheet, full-screen, alert, confirmation), `Notifications`. Extensions add Senegalese phone formatting, XOF formatting and French date displays.

## Required UI states

Every important screen supports: **loading** (skeleton/spinner), **success**, **empty** (illustration + guidance), **error** (message + retry), and offline/unavailable handling where relevant. This is enforced in the dashboard via `DataBoundary` and in the API by consistent error envelopes.

## Accessibility

- **VoiceOver**: semantic labels, badge/button accessibility labels.
- **Dynamic Type** (iOS) and readable type scale (dashboard).
- **Focus management**: visible focus rings (`:focus-visible`), keyboard-navigable modals and tables.
- **Color contrast**: semantic tones chosen for contrast on light and dark surfaces; dark mode supported via the `dark` class / iOS environment.
- **Motion**: subtle, restrained transitions; no decorative animation that impedes use.

## Iconography

Consistent SF Symbols (iOS) and inline SVG (dashboard). Category/service icons use a named icon set (`AppIcon`) mapped to SF Symbols; the dashboard uses lightweight inline SVGs to avoid an icon dependency.

## Coherence rules

- One product feel: shared palette, spacing and component semantics across surfaces.
- No placeholder content presented as real data; no buttons without actions; no decorative components without functionality.
- French copy reviewed for tone (clear, professional, local to Senegal).