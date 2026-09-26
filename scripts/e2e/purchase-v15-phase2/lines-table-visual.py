import os
from playwright.sync_api import sync_playwright, expect

BASE = "http://localhost:3001"
SLUG = "k6-purchase-v15-idempotency"
with sync_playwright() as p:
    browser = p.chromium.launch(channel="chrome", headless=False, slow_mo=80)
    page = browser.new_page(viewport={"width": 1440, "height": 1000})
    page.goto(f"{BASE}/login", wait_until="domcontentloaded")
    page.locator("input#email").fill("mikaeladityan.99@gmail.com")
    page.locator("input#password").fill("@Laborare11")
    page.get_by_role("button", name="Masuk").click()
    expect(page).not_to_have_url("**/login", timeout=10000)
    page.goto(f"{BASE}/purchase/po/{SLUG}", wait_until="domcontentloaded")
    expect(page.get_by_text("Baris PO", exact=True)).to_be_visible(timeout=15000)
    expect(page.locator("table").filter(has_text="Total PO")).to_be_visible()
    page.screenshot(path="/tmp/erp-browser-evidence/po-lines-table-polished.png", full_page=True)
    print("VISUAL_PASS", page.url, flush=True)
    page.wait_for_timeout(2000)
    browser.close()
