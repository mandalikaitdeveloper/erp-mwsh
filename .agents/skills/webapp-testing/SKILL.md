---
name: webapp-testing
description: Toolkit for interacting with and testing local web applications using Playwright. Supports verifying frontend functionality, debugging UI behavior, capturing browser screenshots, and viewing browser logs.
license: Complete terms in LICENSE.txt
---

# Web Application Testing

To test local web applications, write native Python Playwright scripts.

**Helper Scripts Available**:
- `scripts/with_server.py` - Manages server lifecycle (supports multiple servers)

## Plan Before Browser (Required)

Before starting/restarting a server or opening a browser, read the relevant
approved spec, execution plan, and test/UIT documents. Write the complete case
matrix and Playwright script first; do not start with an exploratory smoke run
when acceptance criteria already exist. Each case records its actor and
permissions, exact preconditions/fixture, read-vs-write scope, actions,
observable UI/API assertions, viewport/accessibility checks, error capture, and
cleanup. Group cases into one ordered run and one server/browser lifecycle.

Separate read-only checks from mutations. Use only the agreed fixture; if a
required record, role, or permission is unavailable, mark that case blocked and
ask before creating/changing data. Never make data edits merely to discover
selectors. Include stable semantic selectors and bounded readiness/stop
conditions in the script before running it.

Reuse a healthy server/browser session across cases. Do not close/relaunch after
each scenario or timeout. On failure, capture URL, visible state/screenshot,
page errors, console errors, and relevant request status; stop, diagnose, fix
the script or root cause, and rerun only affected cases unless shared setup
changed. Report partial runs as partial, not as an E2E pass.

**Always run scripts with `--help` first** to see usage. DO NOT read the source until you try running the script first and find that a customized solution is abslutely necessary. These scripts can be very large and thus pollute your context window. They exist to be called directly as black-box scripts rather than ingested into your context window.

## Decision Tree: Choosing Your Approach

```
User task → Is it static HTML?
    ├─ Yes → Read HTML file directly to identify selectors
    │         ├─ Success → Write Playwright script using selectors
    │         └─ Fails/Incomplete → Treat as dynamic (below)
    │
    └─ No (dynamic webapp) → Is the server already running?
        ├─ No → Run: python scripts/with_server.py --help
        │        Then use the helper + run the already-prepared full script
        │
        └─ Yes → Reuse session:
            1. Navigate and wait for the page/app readiness condition
            2. Inspect rendered state within the planned case
            3. Execute its predetermined actions and assertions
```

## Example: Using with_server.py

To start a server, run `--help` first, then use the helper:

**Single server:**
```bash
python scripts/with_server.py --server "npm run dev" --port 5173 -- python your_automation.py
```

**Multiple servers (e.g., backend + frontend):**
```bash
python scripts/with_server.py \
  --server "cd backend && python server.py" --port 3000 \
  --server "cd frontend && npm run dev" --port 5173 \
  -- python your_automation.py
```

To create an automation script, include only Playwright logic (servers are managed automatically):
```python
from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    browser = p.chromium.launch(headless=True) # Headless by default for unattended runs
    page = browser.new_page()
    page.goto('http://localhost:5173') # Server already running and ready
    page.wait_for_load_state('networkidle') # Use when this app/page can settle
    # ... your automation logic
    browser.close()
```

## Planned DOM Inspection

DOM inspection is a bounded step inside a prepared case, not a separate
exploratory run. Prefer selectors identified from the approved UI and stable
semantic roles/labels; if a selector is wrong, capture the rendered state and
stop to correct the script before continuing.

1. **Inspect rendered DOM**:
   ```python
   page.screenshot(path='/tmp/inspect.png', full_page=True)
   content = page.content()
   page.locator('button').all()
   ```

2. **Identify selectors** from inspection results

3. **Execute actions** using discovered selectors

For an explicitly requested live preview, use a visible (`headless=False`) local
browser only when the environment supports a GUI; keep the same window open for
the planned cases. Do not trade a visible preview for screenshots alone when
the user asked to watch the browser.

## Readiness and Common Pitfall

❌ **Don't** inspect the DOM before the app has rendered
❌ **Don't** wait forever for `networkidle` on apps with polling/continuous requests
✅ Prefer `networkidle` when the page can become idle; otherwise wait for
   `domcontentloaded` plus a bounded, app-specific visible readiness condition
✅ Do not replace readiness assertions with arbitrary long sleeps

## Stop Signs Under Pressure

| Rationalization | Required response |
|---|---|
| “The browser is already open, so I can click around first.” | Preserve the session; prepare the case matrix before navigation. |
| “A quick smoke test is enough for E2E.” | Run the full approved matrix or report the exact subset as partial. |
| “`networkidle` timed out, so restart everything.” | Capture state and errors; use the planned app-specific readiness condition and diagnose without blind restart. |
| “I can find or create data while the browser is open.” | Use only the agreed fixture; stop and ask before any unapproved write. |

## Best Practices

- **Use bundled scripts as black boxes** - To accomplish a task, consider whether one of the scripts available in `scripts/` can help. These scripts handle common, complex workflows reliably without cluttering the context window. Use `--help` to see usage, then invoke directly.
- **Cache Cleanup**: Setelah semua issues terselesaikan dengan baik dan Anda memastikan segalanya aman, bersihkan cache/artifacts yang dihasilkan (contoh: `rm -rf /tmp/playwright* /tmp/inspect.png`) agar tidak terjadi penumpukan di disk.
- Use `sync_playwright()` for synchronous scripts
- Close the browser after evidence is captured unless the user explicitly asks
  to keep a visible live preview; in that case leave the session open and tell
  the user how it can be closed
- Use descriptive selectors: `text=`, `role=`, CSS selectors, or IDs
- Add appropriate waits: `page.wait_for_selector()` or `page.wait_for_timeout()`

## Reference Files

- **examples/** - Examples showing common patterns:
  - `element_discovery.py` - Discovering buttons, links, and inputs on a page
  - `static_html_automation.py` - Using file:// URLs for local HTML
  - `console_logging.py` - Capturing console logs during automation
