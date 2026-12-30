# Liquid Background — Report

- **Repository:** `aranvvyo/rainycart-hosting`
- **Base branch:** `main` (`origin/main` at `635c551`)
- **Branch:** `feat/liquid-background`
- **Feature commit:** `40174bf` (`feat: add WebGL liquid background to public pages`)
- **Preview URL:** https://rainycart-hosting-eiwpxftel-kimu3.vercel.app (Vercel Preview only; production was not promoted)
- **Report file commit:** this file and the audit update are in the next commit on the same branch. See the final chat message for the branch HEAD hash.

## Technique

One full-screen WebGL 1 fragment shader in `src/components/liquid-background-canvas.tsx`. It draws 5 dark-theme ribbons and 3 light-theme ribbons, fbm/vnoise flow, smooth curve centerlines, gloss highlights, halo, and 5 glass spheres in dark theme. No model files, no images, no `three`, no `@react-three/fiber`, no `@react-three/drei`.

**New dependency: none.** The shader is a single lazy chunk: 11,463 bytes raw, **4,313 bytes gzip**, loaded on demand. The wrapper and static fallback are in `src/components/liquid-background.tsx`, imported once from `src/app/layout.tsx` and gated by an explicit public-path allowlist.

Why this technique: the existing project has no 3D library. A single fragment shader needs no new package, stays out of the first HTML, and gives full control over the ribbon, sphere, theme, motion and pause rules.

## Check table

| Check | Status | Evidence |
| --- | --- | --- |
| 1.1 Package versions and 3D libraries | done | `docs/liquid-background-audit.md` §1.1: Next `15.5.31`, React `19.3.1`, Tailwind `3.4.19`; no `three` / R3F / drei |
| 1.2 Layout, theme, background tokens | done | `docs/liquid-background-audit.md` §1.2; `src/app/layout.tsx`, `src/components/providers.tsx`, `src/app/globals.css` |
| 1.3 Public pages list | done | `docs/liquid-background-audit.md` §1.3; `/dashboard`, `/admin`, `/staff-login`, `/login`, `/register`, `/checkout` excluded |
| 1.4 Existing background audit | done | `docs/liquid-background-audit.md` §1.4; removed homepage hero grid and top gradient only |
| 1.5 Baseline Lighthouse mobile | done | Before: performance **63**, CLS **0**, LCP **3204 ms** (baseline `origin/main` build, local Lighthouse 12.6.1 mobile) |
| 2 Technique: single full-screen WebGL shader | done | `src/components/liquid-background-canvas.tsx`; no model/image/3D dependency |
| 3 Visual target: dark | done | Base `#050B08`; emerald `#00E875` edges with forest `#073D26` body; 5 wide ribbons; 5 glass spheres; dark readability scrim. Pure-background check: only **0.39 %** of pixels above luminance 90/255, max 124/255. Screenshots `home-dark-*.png`, `products-dark-*.png`, `pricing-dark-*.png` |
| 3 Visual target: light | done | Base `#F3F6F3` from the light token; pale emerald ribbons, 3 layers, spheres removed, no bright glow. `home-light-*.png`, `products-light-*.png`, `pricing-light-*.png` |
| 3 Contrast / readability | partial | Token contrast: light ink `17.09:1`, light muted `5.49:1`, dark ink on base `18.43:1`, dark muted on base `6.94:1`. After the dark scrim, mean muted-text contrast in the hero paragraph background region is **5.73:1**; 92.7 % of that region is >=4.5:1. Thin specular edges can dip below 4.5:1 (min 2.45:1 in that region). Existing light-theme `.text-gradient-brand` headline is unchanged and was already low-contrast on light backgrounds; not changed because text/styles are out of scope |
| 4.1 Slow seamless loop | done | Shader time `u_time * TAU / 48.0`; every motion term uses integer multiples of this phase; full period 48 s. No reset/jump term |
| 4.2 Desktop mouse parallax | done | Capped in shader: `u_pointer.x * 0.025 * aspect`, `u_pointer.y * 0.015`; eased at rate 4/s. Max 2.5 % horizontal, 1.5 % vertical. No exact cursor follow |
| 4.3 Mobile / touch | done | Phones get static CSS (no canvas). In the canvas path, touch target is clamped to 0.8 (max 2 %), eased; `pointerup` / `pointercancel` reset to rest. Verified mobile 390/360 has no canvas |
| 4.4 Scroll parallax | done | `scrollTarget = scrollY * 0.2 / innerHeight`, eased at 6/s; 0.2× scroll distance |
| 4.5 No flashing / strobing | done | Continuous sine/cos motion only; theme blend eased at 7/s; reduced-motion shows static CSS |
| 5.1 DPR cap | done | `getPixelRatio()`: `min(devicePixelRatio, 1.5)` desktop, `1.0` on mobile. Test at 1280 CSS width with DPR 2: canvas `1920 × 1200` (1280×1.5), CSS `1280 × 800` |
| 5.2 FPS cap | done | `requestAnimationFrame` throttle: 60 fps desktop, 30 fps on mobile/coarse. Headless SwiftShader ran slower than the cap; cap logic is in code |
| 5.3 Pause hidden / off-screen | done | `visibilitychange` + `IntersectionObserver` with `start/stop`; verified with temporary counter (see 8.9) |
| 5.4 Lazy-load shader | done | `next/dynamic(..., { ssr:false, loading: () => null })` in `liquid-background.tsx`; shader chunk not in initial HTML (`shader_in_html=0`) |
| 5.5 Fixed size, no layout shift | done | `.liquid-bg { position:fixed; inset:0; z-index:-1; contain:strict; pointer-events:none }`; canvas absolute `inset:0` with width/height 100 %. Lighthouse CLS **0** |
| 5.6 Mobile / low-core fallback | done | Static CSS radial gradient + 2 blurred emerald shapes. Test: 390 px with 8 cores → `canvas:false`, `shapes:2`; 1280 px with `hardwareConcurrency=4` → `canvas:false` |
| 5.7 Cleanup on unmount | done | Removes rAF, all window/document/canvas listeners, theme and intersection observers, deletes buffer/program, calls `WEBGL_lose_context` |
| 5.8 First-load JS growth ≤40 kB gzip | done | Build report: **122 kB → 122 kB** for `/`. Exact manifest sum: **131.9 kB → 133.4 kB gzip (+1.5 kB)**. Lazy shader chunk: 4,313 B gzip, not in first HTML |
| 6.1 prefers-reduced-motion | done | Wrapper checks `prefers-reduced-motion: reduce`; CSS hides canvas; static background only. All `*-reduced.png` tests have `canvas:false`; 12 reduced screenshots captured |
| 6.2 Canvas aria-hidden / not focusable | done | Wrapper and canvas `aria-hidden="true"`; no `tabindex` (all screenshots `canvasTabIndex=null`) |
| 6.3 No text in canvas | done | Canvas and wrapper have no text nodes |
| 6.4 No WebGL fallback | done | `supportsWebGL()` probe before mounting canvas; if context/shader fails, canvas stays hidden and static CSS remains, no error shown |
| 7 Pages applied | done | Allowlist: `/`, `/products`, `/products/*`, `/pricing`, `/partners`, `/partners/docs`, `/legal/*`. Preview HTML check: `/`, `/pricing`, `/products`, `/partners`, `/partners/docs`, `/legal/terms` have `liquid-bg`; `/login`, `/dashboard`, `/checkout` do not |
| 7 Old background conflict | done | Removed homepage hero `grid-pattern` and top brand gradient only. Other sections, cards, nav, text and buttons unchanged. `.card-base` gets `rgb(var(--card)/0.86)` + blur 10 px only while `.liquid-bg` is mounted |
| 8.1 `npx tsc --noEmit` | done | Exit 0 |
| 8.2 `npm run lint` | blocked | **no lint config** in repo (no `.eslintrc*` / `eslint.config.*`); `next lint` prompts to create ESLint config and exits 1 non-interactively. No config was added (out of scope) |
| 8.3 `npm test` | done | 89 tests, 89 pass, 0 fail |
| 8.4 `npm run build` | done | Exit 0; `/` 9.23 kB route, 122 kB first-load; shared 103 kB |
| 8.5 Screenshots | partial | 42 PNGs in `docs/screenshots/liquid-background/`: homepage, `/pricing`, `/products` × dark/light × 360/390/768/1280/1920 + reduced-motion 1280/390. Full product detail `/products/[slug]` is **not implemented** in this repo (`/products/linux-vps` = 404; empty `[slug]` directory), so `/products` listing screenshots are provided |
| 8.6 Screenshot checks | partial | All screenshots: text readable, nav visible, no console errors, background z-index -1, pointer-events none. No horizontal overflow at 360 for homepage and products. `/pricing` at 360/390 has **pre-existing** horizontal overflow (`scrollWidth 478` vs viewport 360/390) caused by wide pricing cards; it remains after removing `.liquid-bg`, so it is not caused by this change and was not touched (layout is out of scope) |
| 8.7 Lighthouse mobile | done | After: performance **69**, CLS **0**, LCP **2883 ms**, FCP **1513 ms**, TBT **1492 ms**. Before: 63 / 0 / 3204 ms / 1813 ms / 2254 ms. Local Lighthouse 12.6.1 mobile, headless Chromium 131 with SwiftShader on a 2-core runner; CLS is under 0.1 |
| 8.8 Browser console | done | Playwright runs collected page errors and console messages from the background code: **0**. Headless SwiftShader may print “GPU stall due to ReadPixels” during screenshot capture; that is a headless GPU driver message, not from the background code |
| 8.9 Hidden-tab draw check | done | Temporary `window.__liquidFrames` counter: visible delta **3**, hidden (`visibilityState='hidden'` + event) delta **0**, after return delta **5**. Counter removed; `grep __liquidFrames` returns nothing |
| 9.1 Commit | done | `40174bf` feature commit; report/audit in next commit |
| 9.2 Push and Vercel Preview | done | Branch pushed to origin; Preview https://rainycart-hosting-eiwpxftel-kimu3.vercel.app built and verified through `vercel curl`: public pages 200 with `liquid-bg` in HTML, `/login`, `/checkout`, `/dashboard` without it |
| 9.3 Do not merge to main | done | Not merged, not pushed to `main`, no production deploy |

## Before and after homepage first-load JavaScript

| Measure | Before (`origin/main`) | After (`feat/liquid-background`) | Change |
| --- | --- | --- | --- |
| `npm run build` First Load JS for `/` | 122 kB | 122 kB | 0 kB at printed precision |
| Exact homepage first-load JS from build manifest, gzip -9 | 131.9 kB | 133.4 kB | **+1.5 kB** |
| Lazy shader chunk (not first load) | 0 | 4.3 kB gzip | loaded only on public pages after hydration |

Limit was 40 kB gzip; actual growth is 1.5 kB gzip.

## Lighthouse mobile scores

Local production server (`next start`), Lighthouse 12.6.1, mobile default preset, headless Chromium 131 with SwiftShader, 2-core runner:

| Run | Performance | CLS | LCP | FCP | TBT |
| --- | --- | --- | --- | --- | --- |
| Before (`origin/main`) | 63 | 0 | 3204 ms | 1813 ms | 2254 ms |
| After (`feat/liquid-background`) | **69** | **0** | **2883 ms** | 1513 ms | 1492 ms |

CLS target is under 0.1; measured CLS is 0. Scores are from a weak headless software-rendering runner and are not a real-device benchmark.

## Screenshots

Folder: `docs/screenshots/liquid-background/` (42 PNGs, viewport screenshots of the top of each page)

- `home-{dark,light}-{360,390,768,1280,1920}.png`
- `pricing-{dark,light}-{360,390,768,1280,1920}.png`
- `products-{dark,light}-{360,390,768,1280,1920}.png`
- `home-reduced` / `pricing-reduced` / `products-reduced` at `{dark,light}-{1280,390}` — filenames use `-reduced` before width, e.g. `home-dark-1280-reduced.png`

Notes on screenshots:

- 360/390 use the CSS static fallback (phone/large fallback rule); 768/1280/1920 use the WebGL canvas in the test because `hardwareConcurrency` was set to 8 to simulate a desktop/tablet with >4 cores. The real default in the 2-core headless VM is 2 cores, which correctly shows the static fallback.
- Light theme at 360 shows the pre-existing gradient headline (`text-gradient-brand`); text styling was not changed.
- Pricing at 360/390 clips the right side of wide plan cards because of pre-existing overflow (see 8.6).

## What was not tested and why

- **Real phone / touch hardware and real GPU:** no physical devices. Tests used Chromium emulation; touch parallax code exists but phones get static CSS, so touch movement was not visually observed.
- **Safari / Firefox:** shader uses standard WebGL 1 / GLSL ES 1.0 and plain DOM APIs, but only Chromium 131 was run.
- **Full 48 s loop smoothness by recording:** period is mathematical (all terms use integer multiples of `TAU/48`), but no 48 s video was recorded.
- **Desktop pointer and scroll parallax measured as pixels:** logic is coded and eased; no precise pixel-shift test was run. The visual screenshots show the background in its settled state.
- **`/products/[slug]` product detail page:** no page exists in the repo (empty directory, 404); `/products` listing screenshots are used instead.
- **Real Lighthouse on a fast device / real network:** local headless 2-core SwiftShader run only.
- **Preview browser interaction:** Vercel Deployment Protection blocks anonymous browser access; Preview was checked with `vercel curl` HTML and status codes, and all visual checks ran on the local production server.

## Open questions for the owner

1. Should the pre-existing `/pricing` horizontal overflow at 360/390 px be fixed in a separate layout task? It is not caused by the background; the screenshots show it.
2. Should a product detail route `/products/[slug]` be implemented? The route currently returns 404, so screenshots use `/products`.
3. Should the light-theme `.text-gradient-brand` headline gradient be darkened for contrast? It is unchanged and was already low-contrast on light themes; changing it would touch text styling, which this task excludes.
4. Should `/partners/docs` keep the background? It is treated as a public information page and included in the allowlist; `/partners/dashboard` is excluded.
5. On desktop devices with `hardwareConcurrency <= 4`, the background is static by requirement. If those users should get the animated canvas instead, the threshold needs to change.
