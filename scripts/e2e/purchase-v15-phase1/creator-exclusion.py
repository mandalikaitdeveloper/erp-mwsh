"""Live E2E-4: creator/submitter cannot approve or see their own inbox item."""

import os
import time
from playwright.sync_api import sync_playwright

BASE = "http://localhost:3001"
EMAIL = os.environ.get("E2E_STAFF_EMAIL", "staff-purchasing@flamboyan.local")
PASSWORD = os.environ["E2E_PASSWORD"]
FIXTURE = "k6-purchase-v15-race"

with sync_playwright() as playwright:
    browser = playwright.chromium.launch(channel="chrome", headless=False, slow_mo=250)
    page = browser.new_page(viewport={"width": 1440, "height": 1000})
    page.context.clear_cookies()
    page.goto(f"{BASE}/login", wait_until="domcontentloaded")
    page.wait_for_timeout(1500)
    page.locator("input#email").fill(EMAIL)
    page.locator("input#password").fill(PASSWORD)
    page.get_by_role("button", name="Masuk").click()
    page.wait_for_timeout(2200)
    page.goto(f"{BASE}/purchase/po/approvals", wait_until="domcontentloaded")
    page.wait_for_timeout(2500)
    inbox = page.locator("body").inner_text()
    assert FIXTURE not in inbox
    page.goto(f"{BASE}/purchase/po/{FIXTURE}", wait_until="domcontentloaded")
    page.wait_for_timeout(2200)
    detail = page.locator("body").inner_text()
    assert "Setujui PO" not in detail
    print("E2E-4 PASS: creator is absent from inbox and has no approve control", flush=True)
    print("LIVE_BROWSER_URL", page.url, flush=True)
    time.sleep(20)
    browser.close()
