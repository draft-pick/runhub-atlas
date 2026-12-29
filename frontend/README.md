# React + Vite

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the ESLint configuration

If you are developing a production application, we recommend using TypeScript with type-aware lint rules enabled. Check out the [TS template](https://github.com/vitejs/vite/tree/main/packages/create-vite/template-react-ts) for information on how to integrate TypeScript and [`typescript-eslint`](https://typescript-eslint.io) in your project.

## Atlas Recap

Open **Records → Create Atlas Recap** (`/recap`). Select a calendar month/year,
preview the loop and export animated WebP or silent H.264 MP4. Defaults:
1080 × 1920, 30 fps, 8 seconds / 240 frames. Duration is adjustable (6–12 s).
The finished poster can also be exported as a full-resolution PNG, independently of the current playback position.

### Modules and extension contract

| Concern | Implementation |
| --- | --- |
| Preparation | `backend/records/services/recap.py`; authenticated `GET /api/records/recap/?period=year&year=2026`, or `period=month&month=12` |
| Template registry/config | `src/recap/index.js`, `templates.js` |
| Timeline and actual chronological metrics | `src/recap/timeline.js` |
| GPS paths and pulses | `src/recap/routes.js` |
| Composition | `src/recap/renderer.js` |
| Independent Voronoi Shatter & Rebuild | `src/recap/shatter.js`; accepts initial/final canvas snapshots |
| Preview | `src/pages/RecapPage.jsx` |
| Background decoding and local 9:16 raster | `src/recap/background.js` |
| Final PNG snapshot | `src/recap/export/png.js` |
| WebP frames, WASM fallback, animation container | `src/recap/export/webp.js`, `webp.worker.js`, `webp-mux.js` |
| H.264 | `src/recap/export/mp4.js` |

Register a new configuration/renderer with `registerRecapTemplate`. A renderer returns
`{ template, render(canvas, time), renderFinal(canvas), dispose(), isInitial?(time) }`. Preview and exporters
use this contract. Single activities, races and records can be supported by adapters to
the activity/metric input. All animation state is computed from time and seeded geometry;
there is no physics simulation or unseeded randomness. Metrics include runs without GPS.
Routes retain shape/orientation and are arranged independently around the period label.
The first/last interval uses the same initial composition; WebP reuses the initial
encoded image at the seam rather than introducing different lossy compression pixels.

### Technology selection

| Technology | Decision |
| --- | --- |
| Canvas 2D | Selected: shared frame renderer, cached paths/layers, no DOM node per GPS point |
| SVG | Considered; requires another raster/export path and management of many paths/clip paths |
| WebGL | Possible future renderer for more complex 3D/particles; the current 13-piece effect fits Canvas |
| Remotion | Considered for React composition/player tooling; a custom Canvas contract keeps the stack smaller and memory directly controlled |
| WebCodecs | Selected for native H.264 through Mediabunny; frame-driven encoding rather than real-time recording |
| Animated WebP | Native WebP frames or bundled libwebp WASM worker, with a client RIFF animation muxer |

References: [WebP specification](https://developers.google.com/speed/webp/docs/riff_container),
[Canvas format fallback](https://developer.mozilla.org/en-US/docs/Web/API/HTMLCanvasElement/toBlob),
[Mediabunny output](https://mediabunny.dev/guide/writing-media-files).

### Resource use and privacy

The VPS prepares small outlines, never video frames. Work on dense routes is bounded
by sampling and iterative Douglas–Peucker simplification (192 points per activity).
Database records are iterated in small batches. Responses contain centred, normalised
route shapes instead of original coordinates, are owner-only, and use
`Cache-Control: private, no-store`.

Preview uses a 540 × 960 backing canvas capped at 30 fps, cached route prefixes, half-resolution preview layers and
bounded pulse counts. Export layers retain full resolution. Export pauses preview, processes frames sequentially and retains
compressed frames with a bounded set of raw buffers. WebP stores sparse changed-pixel
rectangles; RGB changes below 4/255 accumulate against the last transmitted pixel.
Quality targets 5 MB; complex/longer loops may exceed it, so actual size is displayed.
MP4 applies encoder backpressure. Cancellation terminates the worker/encoding and
releases canvas buffers. Blob URLs are revoked when replaced or leaving the page.
No generated file is stored on the server or sent to external export services.

The PWA precaches local codec JS/WASM, not private API responses or generated files.
No SharedArrayBuffer/COOP/COEP requirement is introduced. H.264 is disabled with an
explanation where unsupported. Physical iPhone memory/thermal checks remain necessary:
desktop WebKit with a mobile viewport is a compatibility prototype, not a hardware
performance guarantee.

### Verification

Use Node 22.12+ or another Vite-supported version:

```sh
npm run test:recap
npm run test:recap:browser
npm run build
```

Browser tests create an ignored production-like `dist-recap-test/` build. The harness
is absent from ordinary production builds. Install WebKit with
`npx playwright install webkit`; on macOS the Chrome project uses installed Chrome.
`RECAP_REAL_DATA=/absolute/path/to/private-recap.json` optionally verifies an actual
Recap response locally; no private fixture is committed. Mocked UI requests block
service workers to prevent mocks being bypassed. Tests verify endpoints, seeking,
1080p WebP/MP4, WASM fallback, cancellation and mobile/desktop period controls.
Preview readback tests keep a consistent raster backend; both seek comparisons and
loop endpoints must be exact. All used font weights are explicitly loaded first.

Backend: `python manage.py test records.test_recap` covers auth, validation, period
boundaries, chronology, totals, GPS privacy and simplification bounds.

### Local prototype measurements

Verified with a private 2026 response: 291 runs, 265 route outlines, approximately
879 KB of prepared JSON. Preparation took about 2.1 s with a 73 MB peak RSS for the
local Django process; this is a development Mac measurement, not a VPS benchmark.

At 1080 × 1920 / 30 fps / 8 s, native WebP files measured 4,441,532 bytes in Chrome
and 4,803,332 bytes in desktop WebKit's mobile viewport. They decoded as 240 frames,
8,000 ms total, infinite loop; first and last decoded RGB frames were identical.
H.264 output measured approximately 3.30 / 3.57 MB and was independently checked with
ffprobe for codec, dimensions, 30 fps, 240 frames and 8 s duration. Local export took
about 10–13 s for WebP and 1–2 s for MP4. These values depend on browser, period and
device and are not guarantees for iPhone hardware.

The forced WASM fallback was also run through the entire 240-frame real-data export
in Chrome and WebKit and independently decoded to verify duration, infinite loop and
identical endpoint pixels. Native Canvas/WebCodecs availability is not assumed.


### Background images and final stills

Users can choose a local background image (JPEG/PNG/WebP/AVIF, or HEIC/HEIF where
browser decoding is available). It is centre-cropped to 9:16 once and retained as
one 1080 × 1920 raster; the original object URL is released. Limits are 20 MB and
40 megapixels. The raster is frozen even for an animated source, so exports remain
deterministic. Dimming is adjustable. The image is never uploaded, and both preview
and all three export formats use the same background options.

`renderFinal(canvas)` renders the completed composition rather than the current
animation frame. PNG therefore always includes final mileage, count and every route,
even when playback is paused at zero. Changing/removing the background invalidates
previous downloads. Starting/repeating a loop now has about 0.1 s of combined idle
time at the default 8 s, versus about 0.52 s before; the first/last frames still match.
