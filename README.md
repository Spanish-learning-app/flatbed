# Flatbed

Scans paper, ID cards and photos to PDF in the browser, at full resolution, without logos, accounts or uploads. Works on Android, Windows, macOS and Linux, and offline once installed.

- `index.html`, `app.css`, `src/` are the app: plain JavaScript modules, no build step.
- `src/detect.js` finds the page, `src/tone.js` holds the filters, `src/pdfout.js` writes PDFs without recompressing photos.
- `nn/` holds the C sources of the two small WebAssembly modules in `src/wasm.js` and the script that converted the page-finding network.
- `sw.js` keeps the offline copy. Change its version string with every release, or phones keep the old files.

## Licence

GNU GPL version 3 (see `LICENSE`). The page-finding network is FairScan's segmentation model by Pierre-Yves Nicolas, GPL 3. Also included: PDF.js and Tesseract (Apache 2.0), pdf-lib and fflate (MIT), heic-to with libheif (LGPL 3), Barlow (OFL 1.1).
