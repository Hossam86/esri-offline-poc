# Offline Mapping POC: Current Evidence and Next Steps

## Purpose

Test whether a Flutter Web app can keep an ArcGIS map usable when the network drops and reopen a downloaded area while still offline. The Flutter Web shell is the acceptance entry point; the standalone map is useful for diagnosing failures. Native Android and iOS are out of scope. The downtown Phoenix demo uses real public ArcGIS data; production suitability is a separate question.

## What the current project implements

- **`/map/`** serves a JavaScript application using the ArcGIS Maps SDK for JavaScript 4.34.
- **`/flutter/`** serves a Flutter **Web** shell. It embeds the same JavaScript map from `/map/` in an iframe. It is not a native Android/iOS Flutter application and does not use a native Flutter map renderer.
- The map supports synthetic raster tiles, vector tiles, and client-side inspection-point features for East and West test areas.
- The downtown Phoenix package (revision 2) contains 405 street segments and four park boundaries from the City of Phoenix. The app renders these as a local basemap with street names and selectable streets.
- Downloads verify file sizes and SHA-256 hashes and save the files in browser Cache Storage. IndexedDB stores package metadata and the selected area; it does not store the Phoenix map files.
- A service worker precaches the Flutter shell, map app, and SDK assets. On offline reload, the Phoenix map reads its downloaded street and park files directly from Cache Storage instead of requesting their URLs. Online preview alone does not prepare an area for offline use.
- The project includes unit tests and Playwright acceptance tests for rendering, offline use, reloads, package verification, and revision updates.

Implementation details and setup instructions are in [README.md](./README.md).

## What the current evidence does—and does not—prove

- **Passed:** The Flutter Web shell and ArcGIS JavaScript app built successfully. All nine unit tests passed.
- **Passed:** The focused Playwright Chromium test loaded the real Phoenix data in `/flutter/`, downloaded and verified revision 2, then emulated network loss while the map was open. Streets and labels remained visible, a move to higher zoom worked, and tapping a street showed its name.
- **Passed:** A normal refresh while still offline restored the Flutter shell, the selected Phoenix area, and street labels. The test confirmed no requests for the Phoenix streets or parks files during reload. The user also confirmed that offline refresh worked after the fix.
- **Passed:** A focused Playwright test downloaded Phoenix revision 2 through `/flutter/`, closed Chromium, stopped the source server, and verified the source endpoint was unreachable. A new Chromium process using the same profile opened `/flutter/` with network access disabled. The downloaded map reopened with the same feature count, zoomed into a new view, displayed street labels, and identified a selected street. No Phoenix streets or parks file requests were made during the cold session. The test attaches a screenshot and network log.
- **Not established:** Physical network disconnection, the full synthetic browser regression suite, Esri-hosted offline basemap tiles, or production data and requirements. The focused result is not evidence of a current full-suite pass.

## Main gaps to close

1. **Broader browser validation:** Repeat with a physical disconnect and the source server stopped, and run the full browser regression suite.
2. **Real map data:** Test a representative dataset from the ArcGIS services the application will use, exported or packaged through an authorized workflow.
3. **Real-data dependencies and constraints:** Validate tile scheme/coverage, zoom range, vector styles and their fonts/sprites/icons, feature data, authentication, attribution, storage requirements, and applicable licensing.
4. **Application requirements:** Confirm whether offline editing, synchronization, attachments, multiple areas, package updates, or data protection are required. These are outside the focused cold-restart check.

## Roadmap

### Gate 0 — Define the Flutter Web pilot

Record:

- Confirmed target: Flutter Web with the embedded ArcGIS Maps SDK for JavaScript.
- Initial scope: view-only offline use for one representative area from a real ArcGIS service; start with one required layer. Editing and synchronization are not part of the first pass.
- Demo area: downtown Phoenix, Arizona. Start with a small extent around the downtown street grid (west -112.083, south 33.443, east -112.062, north 33.459; WGS84) and test a move from zoom level 16 to 17.
- First layer: [City of Phoenix Street Centerline](https://maps.phoenix.gov/pub/rest/services/Public/STR_StreetCenterline/MapServer/0), a real ArcGIS line feature layer. Use a bounded extract with City of Phoenix / STR-GIS attribution after confirming offline reuse terms. The local street basemap adds street-name labels and City of Phoenix park boundaries. It does not use satellite imagery or Esri-hosted basemap tiles.

### Gate 1 — Validate real ArcGIS integration (Phoenix demo passed)

1. Select one real ArcGIS item or REST service and confirm it renders online inside `/flutter/`. Identify the actual map layers/services, source tile scheme, required area and zoom range, credentials/authentication needs, attribution, and export permissions.
2. Export a small representative area through an approved ArcGIS workflow. Do not bulk-cache data without permission.
3. Convert/package it into the local formats expected by the app, including all required vector style dependencies and feature data.
4. Download the package, verify it, then disable networking and verify the source is unreachable.
5. For the live-disconnect demo, use `/flutter/` and take the network offline while the downloaded map is open. Pan or zoom to a different part of the downloaded area and select a named street without reloading. Check the network log for source requests. Treat cold restart as a separate acceptance check.
6. Record limitations and measurements: supported map/layer types, coverage and zoom limits, package size/download time, storage behavior, update behavior, and unsupported features.

### Supporting check — Synthetic regression baseline

On a machine with Node.js 22+, npm, Chrome/Chromium, and (for the shell test) Flutter Web support:

1. Run `npm install`.
2. Run `npm run build`.
3. Run `npm run build:flutter` to include the Flutter Web output.
4. Install the Playwright browser with `npx playwright install chromium`.
5. Run `npm run test:browser`.
6. Resolve failures; do not treat a skipped Flutter test as a pass.
7. Download an area from `/flutter/`, stop the source server, disconnect networking, close Chromium completely, and reopen `/flutter/` directly in the same browser profile. Verify the shell and embedded map render, pan and zoom to a downloaded location not previously viewed, switch between raster and vector, and open a feature. Confirm no external or source requests succeed.

Keep the test report, screenshots, network evidence, and browser version. Count this check as passed only if the Flutter Web shell and its embedded map work on cold restart with the source unavailable. This proves the integration with synthetic packages, not production map suitability.

### Gate 2 — Decide whether the approach meets the application requirement

Compare observed behavior to the requirements from Gate 0. Explicitly record any unsupported cases, such as unavailable layers, missing style assets, online-only authentication, offline edits/sync, storage eviction, or platform-specific restrictions. The POC is complete only when the target platform and representative data have passed the agreed acceptance criteria.

## Current conclusion

The view-only Downtown Phoenix demo passed live network loss, offline refresh, and a cold Chromium restart through Flutter Web with the source server stopped and browser networking disabled. This validates a locally styled map built from City ArcGIS data, not offline use of Esri-hosted basemap tiles.
