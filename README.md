# Esri JavaScript SDK — offline web mapping proof of concept (v2)

**Goal:** establish whether a custom offline data layer can keep the actual Esri ArcGIS Maps SDK for JavaScript working in a web browser (including a Flutter Web shell) after all network access and the source server are removed. This is a source implementation and test harness, **not a completed browser-validated proof**.

## 1. What's changed from v1

- Removes the v1 custom geographic renderer. Esri `MapView` renders everything; there is no alternative renderer or screenshot fallback.
- Uses `@arcgis/core` 4.34.0, deliberately pinned because that release introduced TileJSON support for vector layers. The package is downloaded during setup; it is not bundled in this ZIP.
- Implements an actual Esri `BaseTileLayer` subclass for raster images, an Esri `VectorTileLayer` with a local style and Mapbox Vector Tile (MVT) tiles, and an Esri `FeatureLayer` with client-side features. Each map opens online before download, then loads from the local offline package after download.
- Generates two synthetic test areas near Giza, two revisions, zoom levels 12–15, with one-tile coverage padding at each level. The synthetic parks, roads and inspection points are **not real Giza geography, not an Esri-hosted basemap and not real ArcGIS service exports**. They are permission-free test inputs in standard data formats for testing the actual Esri rendering engine.
- Downloads every resource for an area, not just the tiles previously viewed. Checks sizes and SHA-256 (Secure Hash Algorithm 256-bit) hashes, and commits a package marker only after successful download.
- Stores tiles, styles, metadata, and feature data in browser Cache Storage; IndexedDB stores the selected area, map mode and package metadata. A root-scoped service worker precaches the application and the locally hosted SDK, and serves downloaded map resources without contacting the source server. Missing downloaded tiles fail closed. The custom raster layer returns a transparent tile for missing out-of-area requests and logs the miss.
- The Flutter Web shell embeds the same-origin module and is included in the root service worker's offline application manifest. There is no Flutter-specific map renderer.
- Removes the secondary v1 business editing/synchronization backend from the primary POC. Revision updates are full package refreshes, not synchronization of user edits. ASP.NET Core is not required to test the offline mapping question.

## 2. Requirements and setup

- Node.js 22 or later, npm, internet access for the initial dependency installation and browser installation.
- Chrome/Chromium with working WebGL (Web Graphics Library). Playwright tests use Chromium's software WebGL path.
- A browser that supports Service Workers, Cache Storage, and IndexedDB. Run on `localhost` or an HTTPS (Hypertext Transfer Protocol Secure) origin.
- Optional for the Flutter acceptance test: current Flutter stable with Web support. The Flutter toolchain must be installed separately.

Extract the ZIP. From its root (where `package.json` is located):

```bash
npm install
npm run build
npm start
```

Open **http://localhost:8080/map/**. The first startup precaches the full SDK asset tree and application build, which may be substantial. Keep the network connected until the application starts and the download button is enabled. `npm run build` generates the data fixtures, builds the Esri application with Vite, copies the SDK assets locally, and generates the service worker cache manifest. No CDN (Content Delivery Network) dependency is intended. If the SDK still tries to fetch resources from the internet, the browser tests will reveal whether the offline path actually works.

For Flutter Web, before starting the server (or after stopping it):

```bash
npm run build:flutter
npm start
```

Open **http://localhost:8080/flutter/**. The script builds Flutter with `--base-href /flutter/`, no separate Flutter service worker, and local web resources, then regenerates the root worker manifest. If your Flutter release changes these CLI (Command-Line Interface) options, check `flutter build web --help`; do not use a CDN-dependent build for acceptance. If testing a rebuilt shell, use a new browser profile or clear site data and complete the initial online preparation again.

## 3. Manual acceptance procedure

| ID | Action | Required evidence |
|---|---|---|
| A01 | Open `/map/` online. | Status shows actual SDK 4.34; raster layer renders, inspection point visible. |
| A02 | Choose West district, select Download area + application. | Package reports verified; all files downloaded, not merely browser history. |
| A03 | Disable networking in the browser and disconnect device from network; also stop the Node source server. | No reachable source server; browser status offline. |
| A04 | Select **Go to unvisited high zoom**. | Map pans and zooms to level 15; raster cache hits increase and a visible map appears. |
| A05 | Click remote inspection point. | Its name and revision appear, without a network connection. |
| A06 | Switch to **Vector tiles** and go to unvisited high zoom. | Actual Esri vector layer renders green parks/roads; local `.pbf` data reads appear in diagnostics. |
| A07 | Use Verify downloaded files. | Zero invalid files. |
| A08 | Refresh the browser, still disconnected and server stopped. | The application, last selected area and mode reopen; both maps are usable. |
| A09 | Close every browser process, reopen the same browser profile offline and navigate directly to the same origin. | Application and map appear from persisted storage. Do not clear site data. |
| A10 | Repeat using `/flutter/` with Flutter built before initial preparation. | Flutter shell and embedded Esri map both reopen offline. |
| A11 | Reconnect; start server; publish a new package revision; download again. | Package revision and feature attributes update. |
| A12 | Try an undownloaded area while offline. | Explicit error; no invented map or silent network fallback. |

For A11 with the test server, stop the normal server and start with `POC_TEST=1` (PowerShell: `$env:POC_TEST='1'; npm start`; Bash: `POC_TEST=1 npm start`). Publish revision 2 with `curl -X POST 'http://localhost:8080/test/revision?value=2'` (PowerShell: `Invoke-RestMethod -Method Post -Uri 'http://localhost:8080/test/revision?value=2'`). Test-only endpoint is disabled by default. Revisions 1 and 2 are generated fixtures. Record actual screenshots and browser network logs; a green map is not sufficient by itself without evidence of source unavailability.

## 4. Automated evidence

Dependency-free fixture and routing checks:

```bash
npm test
```

Real browser tests (install dependencies first):

```bash
npx playwright install chromium
npm run build
# Optional but mandatory for overall acceptance: npm run build:flutter
npm run test:browser
npx playwright show-report
```

Stop any manually started server on port 8080 before running Playwright. Tests use ports 8080 and 8081. They assert actual SDK version and layer type, verify screenshots contain map-colored pixels rather than only a blank background, exercise unseen tile requests, click an inspection point, query a feature layer, inspect network responses and cache reads, reload, and update to revision 2. The cold restart test kills a dedicated source server, checks that it cannot be reached, closes Chromium, launches the same persistent browser profile offline, and checks raster and vector screenshots. The Flutter test is skipped if Flutter output has not been built; a skip **does not meet the overall success criterion**. The Playwright report includes screenshot evidence and network logs on passing tests; failure traces are retained. Browser offline emulation alone is not the same as physical device disconnection, so A03–A09 also require a manual confirmation.

### Results in the creation environment

| Check | Result |
|---|---|
| Fixture coordinate enumeration, resource hashes and size, two revisions | Passed |
| Source HTTP delivery and revision update | Passed |
| Service worker cache-only behavior and local metadata URL rewriting (simulated unit test) | Passed |
| JavaScript syntax | Passed |
| Official Esri SDK package install / Vite build | Blocked: npm registry DNS lookup failed (EAI_AGAIN) |
| Real browser rendering, cold restart and network evidence | Not run; SDK and Playwright dependencies unavailable |
| Flutter compilation / Flutter offline integration | Not run; Flutter is unavailable |
| Real ArcGIS service export/download, fonts/sprites and licensing | Not validated; no authorized service/dataset was supplied |

See `tests/unit-results.txt` for the executed test log. Do not treat these checks as an offline Esri rendering pass. Only a real SDK execution with the source server unavailable can close the POC.

## 5. Technical implementation map

```
Flutter Web shell (optional for isolated renderer test)
    └─ same-origin HTML map module
        └─ Official Esri SDK MapView
            ├─ BaseTileLayer subclass → local PNG tile URL
            ├─ VectorTileLayer → local style / TileJSON / PBF tile URLs
            └─ FeatureLayer → client-side feature collection
                          ↓
                Root service worker
                 ├─ Application/SDK shell Cache Storage
                 ├─ Downloaded package Cache Storage
                 └─ Network only for undownloaded online preview
                IndexedDB (package metadata and selected area)
                          ↑
       Download manager ← versioned controlled data server
```

| File | Purpose |
|---|---|
| `src/main.js` | Esri layers, map view, diagnostics and interactions |
| `src/storage.js` | Download, hash verification, package commit and persistence |
| `src/areas.mjs` | Geographic extent and tile enumeration |
| `tools/sw-template.js` | Cache-only map routing and application precaching |
| `tools/fixtures.mjs` | Generates synthetic raster, binary vector, and feature datasets |
| `tools/finish-build.mjs` | Copies SDK resources and creates versioned shell manifest |
| `tools/server.mjs` | Minimal local source and static app server |
| `flutter/` | Flutter integration source |
| `tests/offline.spec.js` | Real browser acceptance test suite |
| `tests/unit.test.mjs` | Executable dependency-free checks |

## 6. Production-data validation (second gate)

The initial test isolates the browser/SDK question. After passing it, run a separate test against an authorized actual ArcGIS dataset. This is necessary before claiming compatibility with the user's existing ArcGIS maps.

1. Obtain the service URLs, export permission, licensing, source tile scheme, actual map coverage and required zoom levels. Never bulk-cache a third-party basemap simply because the service is reachable.
2. Export raster and vector tiles through approved ArcGIS REST (Representational State Transfer) export workflows where supported; convert the resulting tile packages into the browser-readable tile layout. The converter and secured ArcGIS export automation are **not** in this POC.
3. Normalize a raster tile set to PNGs with Web Mercator XYZ addressing, and vector tiles to TileJSON plus `.pbf` with the same addressing. Retain all style dependencies: glyphs/fonts, sprites, and icons. The controlled vector style deliberately omits these dependencies, so their end-to-end offline handling is not demonstrated. The map adapter accepts package-local glyph/sprite path strings, but these paths still need validation with real exported assets.
4. Export the authorized point feature data into the feature JSON format used here. Validate pagination, field types, spatial reference and attachments for production; this POC only demonstrates two simple point features per area.
5. Adapt `tools/fixtures.mjs`/the source adapter and `src/areas.mjs` to the actual data and geometry. Generate manifests with hashes, update attribution, rerun all browser tests and measure realistic storage, download time and rendering performance. Do not use production tokens embedded in JavaScript or persistent cache URLs.

Other limitations: single browser origin/profile, Chromium only in automated tests, no multi-tab coordination, no production authentication, no offline editing or conflict resolution, no cache encryption, no automatic cleanup of older revisions (Remove downloaded area clears them), no guarantee of persistence against browser eviction or user deletion. The SHA-256 manifests detect inconsistent/corrupt data, not malicious tampering with the source. Persistent storage is requested but the browser can decline. The POC uses a fixed synthetic area selector rather than a drawn polygon. No promise of native Esri offline feature parity is made.

## 7. Official references

- [Esri: working with local SDK assets](https://developers.arcgis.com/javascript/latest/working-with-assets/)
- [Esri: custom BaseTileLayer sample](https://developers.arcgis.com/javascript/latest/sample-code/layers-custom-tilelayer/)
- [Esri: VectorTileLayer, including TileJSON support since 4.34](https://developers.arcgis.com/javascript/latest/references/core/layers/VectorTileLayer/)
- [Esri: client-side FeatureLayer](https://developers.arcgis.com/javascript/latest/sample-code/layers-featurelayer-collection/)
- [Esri: raster tile export and permissions](https://developers.arcgis.com/rest/services-reference/enterprise/export-tiles-map-service/)
- [Esri: vector tile export and permissions](https://developers.arcgis.com/rest/services-reference/enterprise/export-tiles-vector-tile-service/)

## Downtown Phoenix live-disconnect demo

Prepare the bounded City of Phoenix street and park extracts with
`node tools/prepare-phoenix.mjs`. This contacts the public ArcGIS service and
writes a local package under the ignored fixtures directory; it does not ship
the dataset with the repository. Retain the City of Phoenix / STR-GIS credit
and check the dataset terms before distributing the extract.

Build the map with `npm run build` and build the Flutter Web shell with
`npm run build:flutter` if it is not already built. Start the server with
`npm start` and open http://localhost:8080/flutter/. Select **Downtown Phoenix
(real streets)**, download the area, and wait for verification. While the map
is open, disconnect the network, then use **Go to unvisited high zoom** or
pan and zoom manually. Click a street to see its name without reloading.
The package includes a local street basemap with street names and park boundaries.
It is styled from City of Phoenix data, not Esri-hosted basemap tiles. If you
previously downloaded Phoenix revision 1, download again for the park layer.

The focused automated check is `npm run test:browser -- --grep "Phoenix streets"`
after installing Playwright Chromium. It tests a live disconnect in the same
document, not a cold browser restart.

### If the map disappears on offline refresh

First reconnect and confirm **Downloaded revision 2 — verified** in the
embedded map. Keep the same browser profile and origin, for example
`http://localhost:8080/flutter/`; `127.0.0.1` is a different origin. In Chrome
DevTools, use **Network → Offline** and leave **Application → Service Workers
→ Bypass for network** unchecked. Use a normal reload (Ctrl+R), not a hard
reload or **Empty Cache and Hard Reload**. A normal offline reload is covered
by the Phoenix browser test; a hard reload can bypass the service worker.
