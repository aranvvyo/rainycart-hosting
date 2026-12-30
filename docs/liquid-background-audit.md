# Liquid Background — Step 1 Audit

Date: 30 December 2026
Base branch: `main` (`origin/main` at `635c551`)
New branch: `feat/liquid-background`

## 1.1 Package versions and 3D libraries

Read from `package.json` and `node_modules`:

| Package | Declared | Installed |
| --- | --- | --- |
| Next.js | `^15.5.7` | `15.5.31` |
| React | `^19.1.1` | `19.3.1` |
| React DOM | `^19.1.1` | not separately checked (same major) |
| Tailwind CSS | `^3.4.17` | `3.4.19` |

Not installed: `three`, `@react-three/fiber`, `@react-three/drei`. There is no 3D library in the repo.

## 1.2 Global layout, theme provider and background tokens

- Global layout: `src/app/layout.tsx`.
  - Sets `dynamic = 'force-dynamic'`.
  - Loads Manrope and Sora via `next/font/google`.
  - Injects an inline `themeScript` in `<head>` that reads `localStorage.rc_theme` and toggles class `dark` and `data-theme` on `<html>`. Default is dark unless the system prefers light.
  - Wraps children in `ThemeProvider` and `CurrencyProvider` (`src/components/providers.tsx`).
- Public layout: `src/app/(public)/layout.tsx`. Renders `PublicNav`, `<main id="main-content">`, and `Footer`.
- Theme provider: `src/components/providers.tsx` (`ThemeProvider`, `useTheme`).
  - State is `'dark' | 'light'`.
  - `applyTheme` toggles `dark` class and `data-theme` on `<html>`, writes `localStorage.rc_theme`, and updates the `theme-color` meta tag. It adds `theme-transition` for 400 ms unless reduced motion is on.
  - Toggle UI: `ThemeToggle` in `src/components/nav-controls.tsx`.
- Tokens are RGB triples in CSS variables in `src/app/globals.css`, exposed to Tailwind in `tailwind.config.ts`:

| Token | CSS variable | Light value (RGB / hex) | Dark value (RGB / hex) |
| --- | --- | --- | --- |
| `bg` | `--bg` | `243 246 243` / `#F3F6F3` | `8 11 13` / `#080B0D` |
| `surface` | `--surface` | `255 255 255` / `#FFFFFF` | `16 21 19` / `#101513` |
| `card` | `--card` | `255 255 255` / `#FFFFFF` | `21 28 24` / `#151C18` |
| `elevated` | `--elevated` | `248 250 248` / `#F8FAF8` | `27 36 31` / `#1B241F` |
| `ink` | `--ink` | `11 21 15` / `#0B150F` | `245 247 244` / `#F5F7F4` |
| `muted` | `--muted` | `88 103 93` / `#58675D` | `146 155 148` / `#929B94` |
| `line` | `--line` | `216 226 218` / `#D8E2DA` | `36 48 41` / `#243029` |
| `brand` | `--brand` | `25 124 54` / `#197C36` | `100 232 61` / `#64E83D` |
| `brand-soft` | `--brand-soft` | `226 246 226` / `#E2F6E2` | `20 43 25` / `#142B19` |
| `brand-ink` | `--brand-ink` | `255 255 255` / `#FFFFFF` | `6 19 9` / `#061309` |

Body background is `rgb(var(--bg))` (`src/app/globals.css`, `body`). The light theme token is `#F3F6F3`; the new light background uses a pale mint derived from it. The dark token is `#080B0D`; the new dark base uses the requested `#050B08` on public pages.

Theme meta colors in `src/app/layout.tsx`: dark `#080B0D`, light `#F3F6F3`.

## 1.3 Public pages

| Route | File | Public? | Background applies? |
| --- | --- | --- | --- |
| `/` | `src/app/(public)/page.tsx` | Yes | Yes |
| `/products` | `src/app/(public)/products/page.tsx` | Yes | Yes |
| `/products/[slug]` | Directory `src/app/(public)/products/[slug]` exists but has no `page.tsx` in this repo; no product detail route is implemented | Public route (if added) | Yes, allow under `/products/*` |
| `/pricing` | `src/app/(public)/pricing/page.tsx` | Yes | Yes |
| `/legal/terms`, `/legal/privacy`, `/legal/refunds`, `/legal/acceptable-use` | `src/app/(public)/legal/[slug]/page.tsx` | Yes | Yes |
| `/partners` | `src/app/partners/page.tsx` | Yes | Yes |
| `/partners/docs` | `src/app/partners/docs/page.tsx` | Yes (information page) | Yes |
| `/checkout` | `src/app/(public)/checkout/page.tsx` | Public route but transactional | No — not in the task list |
| `/checkout/success` | `src/app/(public)/checkout/success/page.tsx` | Public route but transactional | No — not in the task list |
| `/dashboard`, `/dashboard/*` | `src/app/dashboard/*` | No | No |
| `/admin`, `/admin/*` | `src/app/admin/*` | No | No |
| `/staff-login` | `src/app/(auth)/staff-login/page.tsx` | No | No |
| `/login`, `/register`, other `/auth` pages | `src/app/(auth)/*` | No | No |
| `/partners/dashboard` | `src/app/partners/dashboard/page.tsx` | No (partner account area) | No |

Note: the route group `(public)` also contains `/checkout` and `/checkout/success`. Therefore the background component uses a path allowlist and does not render on checkout pages.

## 1.4 Existing background and hard-coded colors

- Global body: `background-color: rgb(var(--bg))` — light `#F3F6F3`, dark `#080B0D` (`src/app/globals.css`). No global background image.
- Homepage hero (`src/app/(public)/page.tsx`):
  - `grid-pattern absolute inset-0 opacity-60` grid overlay (`--line` at 0.45 alpha, 56 px grid).
  - `bg-gradient-to-b from-brand-soft/50 to-transparent` top gradient, height `h-72`.
  - Alternating sections use `bg-surface/50` (`bg` + 50% surface) for trust strip, `#why`, `#pricing`, `#testimonials`.
  - CTA card has a `from-brand/10 via-transparent to-brand/5` gradient inside the opaque `bg-card`.
- Pricing hero (`src/app/(public)/pricing/page.tsx`): inside an opaque `bg-card` card, a `grid-pattern opacity-50` and a blurred `bg-brand/20` circle. It does not cover the page background.
- Products, legal and partners pages: no page-level background gradient or image; they use the global body background and opaque or semi-transparent cards (`bg-card`).
- Footer: `bg-surface/60` and `border-t border-line` (`src/components/footer.tsx`).
- `globals.css` also has unused `.hero-aurora`, `.hero-particle`, `.hero-scan` rules and auth-only `.auth-*` backgrounds. Those stay unchanged.
- Other hard-coded values: `context` / `themeColor` only; auth shell has its own `--bg` values (`241 247 244` light, `10 17 21` dark) and is not a public page for this task.

Plan: remove the homepage hero grid and top gradient overlays where they conflict, and keep card backgrounds intact. Optional readable card treatment uses the existing `.card-base` token with a small translucency and `backdrop-filter: blur(10px)` on public pages.

## 1.5 Baseline Lighthouse mobile performance

Measured locally on the baseline production build (`origin/main` worktree, `next start`, Lighthouse 12.6.1 mobile, headless Chromium 131 with SwiftShader on a 2-core runner):

- Performance score: **63**
- CLS: **0**
- LCP: **3204 ms**
- FCP: **1813 ms**
- TBT: **2254 ms**

Baseline build result: `/` route size 9.23 kB, first-load JS 122 kB; shared JS 103 kB (`npm run build`, before any change). Exact manifest sum for the homepage first-load JS: 131.9 kB gzip.

## Technique decision

Use one full-screen WebGL fragment shader on a `<canvas>` with `getContext('webgl')` (WebGL 1, GLSL ES 1.0). Draw all ribbons, glass spheres, noise and smooth curves in the shader. No 3D model files, no images, no `three` / `@react-three/fiber` / `@react-three/drei`. The canvas module is loaded with `next/dynamic` and `ssr: false`. This avoids a new dependency and keeps the shader out of the first HTML and first-load JS.

Fallback: static CSS background (radial gradient + two blurred emerald shapes) on phones, on devices with `navigator.hardwareConcurrency <= 4`, on `prefers-reduced-motion: reduce`, and when WebGL is unavailable.
