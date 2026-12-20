# DESIGN.md: Jadwalin ("Kertas & Tinta Jakarta")

## 1. Identity & Design Read

- **Product:** Jadwalin, a Bahasa Indonesia local-service discovery and appointment scheduling web application for Jakarta.
- **Aesthetic Direction:** **Kertas & Tinta Jakarta** (Warm Editorial Craft). Grounded, legible, local, and calm for everyday neighborhood transactions without generic blue-purple SaaS templates.
- **Design Read:** Reading this as a Jakarta local-service discovery and appointment-booking web app for everyday consumers and neighborhood business owners, in a Warm Editorial Craft style, dial **ENERGY 2 / RHYTHM 2 / MOTION 2**.
- **Differentiation Anchor:** Editorial variable serif display headlines (`Fraunces`) paired with `Plus Jakarta Sans` UI prose and `IBM Plex Mono` tabular pricing, booking codes, and WIB timestamps, structured by `1px` architectural hairlines and one deliberate Jakarta terracotta accent (`#B0442B` light / `#E47A5E` dark).
- **DFII Score:** `(Impact 4 + Fit 5 + Feasibility 4 + Performance 4) - Consistency Risk 2 = 15` (Excellent).

## 2. Typography System

| Role | Token | Typeface | Rationale |
| :--- | :--- | :--- | :--- |
| Display / Headings | `--font-display` | `"Fraunces", Georgia, serif` (`400`, `600`, optical size) | Warm editorial voice with crisp weight contrast for local-service titles and section anchors. |
| Body & Controls | `--font-sans` | `"Plus Jakarta Sans", system-ui, sans-serif` (`400` to `700`) | Rooted in Jakarta's typographic identity; crisp Bahasa Indonesia readability at `16px` base, `1.6` line-height, and `65ch` max prose measure. |
| Tabular Data | `--font-mono` | `"IBM Plex Mono", ui-monospace, monospace` (`500`, `600`) | Strict `font-variant-numeric: tabular-nums` alignment for IDR prices, WIB slot times, countdown timers, ledger summaries, and booking codes. |

## 3. Verified Dual-Theme Color Architecture

Palette constraint: **2 core tones** (Deep Botanical Ink + Warm Cotton Paper / Tropical Slate) + **1 deliberate accent** (Jakarta Terracotta) + semantic status pairs. Every token pairing below was mathematically verified with `antislop-human/contrast-check.py` for WCAG 2.2 AA/AAA compliance (normal text `>= 4.5:1`, non-text UI control edges `>= 3.0:1`).

| Semantic Token | Light Mode ("Pagi") | Dark Mode ("Senja") | Measured Contrast |
| :--- | :---: | :---: | :--- |
| `--bg-canvas` | `#f7f3eb` | `#111a16` | Page ground surface |
| `--bg-surface` | `#fffdf9` | `#18241f` | Card, modal, and form surface |
| `--bg-subtle` | `#efe8da` | `#202f29` | Hero band, footer, and quiet containers |
| `--text-primary` | `#183128` | `#f3efe6` | Light **12.58:1** / Dark **15.47:1** (AAA) |
| `--text-secondary` | `#33483f` | `#cdd6d0` | Light **8.87:1** / Dark **10.77:1** (AAA) |
| `--text-muted` | `#4e5e56` | `#a0aea6` | Light **5.63:1+** / Dark **6.07:1+** (AA+) |
| `--brand-primary` / `--brand-ink` | `#183128` / `#fffdf9` | `#e8e1d3` / `#111a16` | Light **13.70:1** / Dark **13.64:1** (AAA) |
| `--accent-primary` | `#b0442b` | `#e47a5e` | Light **4.65:1+** / Dark **4.83:1+** (AA) |
| `--border-subtle` | `#d8cebc` | `#2c3d35` | Structural `1px` dividers |
| `--border-control` | `#7d7262` | `#74877d` | Light **4.26:1+** / Dark **3.67:1+** (WCAG 1.4.11 PASS) |
| `--status-success` (fg / bg) | `#1b5e3f` / `#e4f2ea` | `#7ad9a8` / `#153325` | Light **6.69:1** / Dark **8.04:1** (AA+) |
| `--status-warning` (fg / bg) | `#7c4808` / `#fdf2df` | `#f2be6b` / `#342611` | Light **6.80:1** / Dark **8.63:1** (AA+) |
| `--status-danger` (fg / bg) | `#9b2418` / `#fceae6` | `#f59184` / `#3b1a16` | Light **6.79:1** / Dark **6.89:1** (AA+) |

Source of truth in code: [frontend/src/styles/tokens.css](frontend/src/styles/tokens.css).

## 4. Layout, Radii, Elevation & Motion Rules

- **Radii:** Deliberate hierarchy (`2px` inputs/slots, `4px` cards/buttons, `999px` reserved strictly for status badges and category chips).
- **Elevation:** Flat surfaces separated by `1px solid var(--border-subtle)`. Soft shadow (`--shadow-card`) reserved for raised interactive panels (search bar, sticky slot picker, mobile drawer). Zero glassmorphism or decorative glows.
- **Iconography:** Custom cohesive `1.75px`-stroke inline SVG icons ([Icons.tsx](frontend/src/components/ui/Icons.tsx)) marked `aria-hidden="true"`. Zero emoji UI markers.
- **Motion (`MOTION 2`):** `150ms` to `220ms` transitions on `transform`, `opacity`, `background-color`, and `border-color` only. Zero layout-thrashing animations (`padding`/`width`/`height`). One restrained `rise-in` (`340ms`) on hero entrance; all motion disabled under `@media (prefers-reduced-motion: reduce)`.
- **Responsive Reflow & Accessibility:** Mobile-first reflow across `375px` (single column + Escape-closable drawer), `768px` (intermediate 2-column grid), and `1440px` (editorial split). Minimum `44x44px` tap targets, base-layer `cursor: pointer`, skip-to-main link (`#main-content`), strict CSP with zero inline `style={{}}` attributes, and dedicated `@media print` styling for `/pesanan` receipts.
