# DESIGN.md: Jadwalin ("Kertas & Tinta Jakarta")

## 1. Identity & Design Read

**Product:** Jadwalin, a Bahasa Indonesia local-service discovery and appointment scheduling pilot in Jakarta.
**Aesthetic Direction:** Warm Editorial Craft ("Kertas & Tinta Jakarta"). Grounded, legible, local, and calm for everyday service booking without generic SaaS blue-purple gradients or template chrome.
**Design Read:** Reading this as a Jakarta local-service discovery and appointment-booking web app for everyday consumers and neighborhood business owners, in a Warm Editorial Craft style, dial **ENERGY 2 / RHYTHM 2 / MOTION 2**.

- **Dial:** `ENERGY 2 / RHYTHM 2 / MOTION 2`
- **Differentiation Anchor:** Editorial serif display titles (`Fraunces`) paired with `Plus Jakarta Sans` UI prose and `IBM Plex Mono` tabular pricing/WIB timestamps, separated by `1px` architectural hairlines and one deliberate terracotta accent (`#B0442B` light / `#E47A5E` dark) on warm cotton paper or deep botanical slate.
- **DFII Score:** `(Impact 4 + Fit 5 + Feasibility 4 + Performance 4) - Consistency Risk 2 = 15` (Excellent).

## 2. Typography Rationale (R-06, R-31)

- **Display (`--font-display`):** `"Fraunces", Georgia, serif` (optical-size variable serif, weights 400 and 600). Warm editorial character that gives neighborhood service titles clarity and authority.
- **Body (`--font-sans`):** `"Plus Jakarta Sans", system-ui, sans-serif` (weights 400, 500, 600, 700). Rooted in Jakarta's typographic identity with crisp Indonesian readability (`16px` base, `1.6` line-height, `65ch` max prose measure).
- **Tabular Data (`--font-mono`):** `"IBM Plex Mono", ui-monospace, monospace` (weights 500 and 600). Used strictly for IDR amounts, WIB slot times, hold countdown timers, and booking references (`font-variant-numeric: tabular-nums`).

## 3. Color Palette & Verified Contrast (R-25, R-29, R-34)

Palette cap: 2 core tones (Forest Ink + Warm Paper/Slate) + 1 deliberate accent (Jakarta Terracotta) + semantic status tokens. Both Light ("Pagi") and Dark ("Senja") modes are first-class and verified with `antislop-human/contrast-check.py`:

```css
:root,
[data-theme="light"] {
  color-scheme: light;
  --bg-canvas: #f7f3eb;
  --bg-surface: #fffdf9;
  --bg-subtle: #efe8da;
  --text-primary: #183128;      /* 12.58:1 on canvas */
  --text-secondary: #33483f;    /* 8.87:1 on canvas */
  --text-muted: #4e5e56;        /* 6.20:1 on canvas, 5.63:1 on subtle */
  --brand-primary: #183128;
  --brand-hover: #244a3c;
  --brand-ink: #fffdf9;         /* 13.70:1 on brand-primary */
  --accent-primary: #b0442b;    /* 5.57:1 on surface, 4.65:1 on subtle */
  --accent-hover: #8c321e;      /* 7.98:1 with white ink */
  --border-subtle: #d8cebc;
  --border-control: #7d7262;    /* 4.64:1 on surface, 4.26:1 on canvas (WCAG 1.4.11) */
  --status-success-fg: #1b5e3f;
  --status-success-bg: #e4f2ea; /* 6.69:1 */
  --status-warning-fg: #7c4808;
  --status-warning-bg: #fdf2df; /* 6.80:1 */
  --status-danger-fg: #9b2418;
  --status-danger-bg: #fceae6;  /* 6.79:1 */
}

[data-theme="dark"] {
  color-scheme: dark;
  --bg-canvas: #111a16;
  --bg-surface: #18241f;
  --bg-subtle: #202f29;
  --text-primary: #f3efe6;      /* 15.47:1 on canvas */
  --text-secondary: #cdd6d0;    /* 10.77:1 on surface */
  --text-muted: #a0aea6;        /* 6.94:1 on surface, 6.07:1 on subtle */
  --brand-primary: #e8e1d3;
  --brand-hover: #f7f3eb;
  --brand-ink: #111a16;         /* 13.64:1 on brand-primary */
  --accent-primary: #e47a5e;    /* 5.53:1 on surface, 4.83:1 on subtle */
  --accent-hover: #f0947a;
  --border-subtle: #2c3d35;
  --border-control: #74877d;    /* 4.20:1 on surface, 3.67:1 on subtle (WCAG 1.4.11) */
  --status-success-fg: #7ad9a8;
  --status-success-bg: #153325; /* 8.04:1 */
  --status-warning-fg: #f2be6b;
  --status-warning-bg: #342611; /* 8.63:1 */
  --status-danger-fg: #f59184;
  --status-danger-bg: #3b1a16;  /* 6.89:1 */
}
```

## 4. Spacing, Radii, Elevation & Motion

- **Radii (R-11):** Crisp architectural hierarchy: `2px` for inputs and slot buttons, `4px` for primary buttons and cards, `999px` reserved strictly for semantic status badges and category filter chips.
- **Elevation (R-12):** Flat surfaces separated by `1px solid var(--border-subtle)` by default. Soft elevation shadow (`--shadow-card`) reserved only for sticky/raised interactive panels (search bar, booking panel, mobile navigation drawer).
- **Motion (R-19, MOTION 2):** Purposeful `150ms-240ms` transitions on `transform`, `opacity`, `background-color`, and `border-color` only (zero layout-thrashing animations on `padding`/`width`/`height`). One restrained entrance (`rise-in` 360ms) on primary page surface; all motion disabled under `prefers-reduced-motion: reduce`.
- **Responsive Breakpoints (R-03):** Content-driven reflow across `<640px` (mobile single column + drawer nav), `640px-900px` (tablet intermediate grid), and `>900px` (desktop editorial split). Minimum `44x44px` tap targets with `>= 8px` gap on every interactive control.
