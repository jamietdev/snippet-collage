# Snippet

A free photo collage maker for gifts, live at
[snippetcollage.com](https://snippetcollage.com). Add photos and Snippet cuts
everyone out, gives them a sticker outline and arranges them into a collage to
move around, decorate and export for print.

Everything runs in the browser: no backend, accounts or paid API, and photos
never leave the device. The live site sends anonymous usage counts to PostHog
(`src/lib/analytics.ts`).

## Setup

```bash
npm install
npm run dev      # http://localhost:5183
```

| Script | Does |
| --- | --- |
| `npm run build` | Type check, production build, and pre-rendered public pages |
| `npm run preview` | Serve the build |
| `npm run lint` | oxlint |
| `npm run deploy` | Build and publish to Cloudflare (needs `wrangler login`) |

Needs Node 20.19+ or 22.12+. `dev` and `build` first copy the cutout model
(about 100 MB, from IMG.LY's file server, checked by SHA-256) into
`public/model/` (`tools/fetch-model.mjs`), so the site serves it itself. Every
file is under Cloudflare's 25 MiB limit. The browser caches it after the first
photo.

## Hosting

Cloudflare Workers static assets (`wrangler.jsonc`, `public/_headers`).
Cloudflare builds and deploys every push to `main` (build command
`npm run build`, deploy command `npx wrangler deploy`).

The build writes each public page (home, about, privacy, terms, credits) as real
HTML for search engines, plus `robots.txt` and `sitemap.xml`
(`tools/prerender.mjs`). Canonical links use `https://snippetcollage.com`; set
`SITE_URL` to build for another address, or `SITE_URL=` to leave them out.
Titles, descriptions and the homepage FAQ are in `src/site/seo.ts`.

Any other host must send these headers. They make the page cross-origin
isolated so the model can use several threads; without them it still works,
but slower.

```
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Embedder-Policy: require-corp
```

To load the model from somewhere else, build with `VITE_BG_ASSET_PATH` set to
that URL (trailing slash included).

## Architecture

```
photos ─▶ queue (1 per worker) ─▶ worker: decode, downscale to ≤2048 px,
                                  model, trim, PNG + preview, distance field
                                        │
          assets (cutouts) ◀────────────┘
             ├─▶ automatic layout ─▶ document (layers, undo history)
             │                          │
             │            Konva editor ─┤  outline = distance field threshold
             └─▶ export renderer ◀──────┘  (plain 2D canvas, full resolution)
```

| Path | Role |
| --- | --- |
| `src/lib/segmentation/` | Model behind the `BackgroundRemover` interface (`imglyRemover.ts` is the only file that imports IMG.LY), HEIC decoding, the cutout pipeline, worker pool |
| `src/lib/layout.ts`, `taste.ts` | Seeded automatic layout; learning a person's layout style from collages they arrange by hand |
| `src/lib/distance.ts`, `outline.ts` | Distance transform; sticker outlines |
| `src/lib/exportImage.ts` | Export renderer |
| `src/lib/persistence.ts`, `collages.ts`, `collageFile.ts` | Saving each collage in IndexedDB, the collage list, `.snippet` files (older `.posy` files still open) |
| `src/lib/backgrounds.ts`, `leaves.ts`, `text.ts` | Backgrounds, painted designs, text layers |
| `src/lib/analytics.ts`, `collageStats.ts` | Anonymous usage counts, live site only; never photos, names or typed text |
| `src/state/` | Reducer, undo history, processing queue |
| `src/App.tsx`, `src/Editor.tsx`, `src/components/` | Collage drawer, editor, canvas, panels, Touch up, export |
| `src/site/` | Homepage and text pages |
| `src/paint/` | Watercolour backgrounds and designs, made by `tools/paint.py` |
| `src/styles/` | One stylesheet per area, loaded by `index.css`; `phone.css` last |

Design choices worth knowing:

- **The model runs once per photo.** Moving, resizing, undo and export reuse
  the cached cutout. Touch up repaints the mask and reuses the same finishing
  step, without the model.
- **Worker pool.** 4 workers on machines with at least 8 cores and 8 GB,
  otherwise 1 (`src/config.ts`; `?workers=N` overrides).
- **Outlines** come from a distance field computed once per cutout, so any
  thickness is a cheap threshold, the same width on every sticker.
- **Hand edits are kept.** Until the first manual edit, new photos re-flow the
  layout; after it, they are added without moving anything.
- **Swapping the model** means writing another `BackgroundRemover` and
  returning it from `createRemover.ts`.

## Licence

Snippet is **AGPL-3.0-or-later** (`LICENSE.md`), to match
`@imgly/background-removal` (AGPL-3.0), which runs the ISNet model with
`onnxruntime-web` (MIT). Everyone using the hosted site must be able to get
the source: set `SOURCE_URL` in `src/site/seo.ts` to show the "Source code"
links in the footer, collage drawer and Credits page.

`libheif-js` (HEIC decoding) is LGPL-3.0, loaded unmodified as a separate
chunk. React, Konva and react-konva are MIT; the fonts are SIL OFL, self-hosted
via `@fontsource`. Full list on the Credits page.

## Known limitations

- Cutout quality depends on ISNet, a general model: it may keep a held object
  or miss someone at the edge. Touch up fixes it by hand, but has no zoom.
- Photos are cut out at up to 2048 px, so the largest exports enlarge big
  cutouts (`WORK_MAX_EDGE` in `pipeline.ts`).
- Saving is per browser: no sync, none in private windows, and the browser
  may clear it when space runs low. Undo history is not saved, and two tabs
  on the same collage overwrite each other.
- The learned layout style can only change size, size variety and tilt.
