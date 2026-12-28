# 3D Model Toolkit

A collection of browser-based 3D model generators built with Vite and Three.js. All generation and exports run locally in the browser.

## Apps

- **Flip Text 3D** — dual-view (ambidirectional) 3D text blocks on a rounded base with an optional keychain hole. Exports STL, faceted STEP, and animated GIF.

## Run

```bash
npm install
npm run dev
```

Production build (written to `dist/`):

```bash
npm run build
```

## Adding another tool

1. Export a `mount()` function from a module in `src/` that builds its UI (or clones a `<template>` from `index.html` into `#toolView`) and returns a cleanup callback (stop animation loops, dispose Three.js resources, abort listeners, clear `#toolView`).
2. Add an entry to `TOOLS` in `src/tools.js` with `id`, `title`, `description`, `tags`, `mount`, and optionally `artSVG` / `mountArt` for its home-page illustration.

The home page lives at `#/` and tools are routed at `#/tool/<id>`.

## Deploy (GitHub Pages)

`.github/workflows/deploy-pages.yml` builds and deploys `dist/` on every push to `main` (or via manual workflow dispatch). In the repo on GitHub, set **Settings → Pages → Source** to **GitHub Actions** if it is not already selected. `base: './'` and hash routing keep asset and font URLs working under `/3D-Model-Toolkit/`.
