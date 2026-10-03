# FG grouping and toolbar browser verification

Scope: real React/shadcn FG components in isolated Vite fixture harness on :3017. Mocked Settings data and mutation transport; no database writes. This verifies interaction/layout, not authenticated end-to-end deployment. Existing authenticated live E2E remains unavailable (no supplied E2E credentials).

Actor: staff with FG read/write, forecast read/settings, RM read/write, recipe write and supplier read/create. Fixture groups: Parfum Family v1 (source FG_SRC), Body Care v3. Clean browser/harness only.

Prepared cases, each at 1440x1000 and 390x844:
- Toolbar: create primary invokes dialog callback; dropdown links to builder; Print/Export keep column pickers; Alat data shows Sheet/Sync/Import; Sync invokes callback; toolbar contained inside Card.
- Create: optional group; select Parfum Family, Mirror, source; change Independent clears source; change Body Care resets role; clear assignment. Search filters options; no horizontal clipping.
- Builder: product fields -> Forecast -> Review. Select group/Mirror/source; return retains assignment; explicit reload preserves source/version; review displays group and role. Fixed footer remains at viewport bottom and all controls within viewport. Back-to-list points to index.

Capture screenshots and console/page errors; stop on failure with current URL and screenshot. Bounded readiness is visible heading/combobox. Check document/dialog horizontal overflow and button bounds. Reuse one server and browser for entire run. Clean only harness cache afterward; retain evidence screenshots.

Result: 14 prepared captures passed, no console/page errors. The subsequent single-panel toolbar/Trash revision was not rerun in the browser: user explicitly requested skipping additional UIT.
