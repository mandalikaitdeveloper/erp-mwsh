"""Live E2E-2/E2E-3: correction, resubmit, approve.

Run with the API/web dev servers on :3000/:3001 and a seeded
`k6-purchase-v15-race` pending fixture. Uses Google Chrome headed so every
step remains visible during the run.
"""

import re
import os
import time
from playwright.sync_api import sync_playwright

BASE = "http://localhost:3001"
FIXTURE = "k6-purchase-v15-race"
STAFF_EMAIL = os.environ.get("E2E_STAFF_EMAIL", "staff-purchasing@flamboyan.local")
STAFF_PASSWORD = os.environ.get("E2E_STAFF_PASSWORD", os.environ["E2E_PASSWORD"])
APPROVER_EMAIL = os.environ.get("E2E_APPROVER_EMAIL", "kepala-purchasing@flamboyan.local")
APPROVER_PASSWORD = os.environ.get("E2E_APPROVER_PASSWORD", STAFF_PASSWORD)


def login(page, email: str, password: str) -> None:
    page.context.clear_cookies()
    page.goto(f"{BASE}/login", wait_until="domcontentloaded")
    page.wait_for_timeout(1500)
    page.locator("input#email").fill(email)
    page.locator("input#password").fill(password)
    page.get_by_role("button", name="Masuk").click()
    page.wait_for_timeout(2200)


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(channel="chrome", headless=False, slow_mo=300)
    page = browser.new_page(viewport={"width": 1440, "height": 1000})

    # E2E-2: approver requests correction with a structured suggestion.
    login(page, APPROVER_EMAIL, APPROVER_PASSWORD)
    page.goto(f"{BASE}/purchase/po/{FIXTURE}", wait_until="domcontentloaded")
    page.wait_for_timeout(2500)
    page.get_by_role("button", name="Minta Koreksi").click()
    page.locator("textarea[name='reason']").fill("Perbaiki dokumen supplier")
    page.get_by_role("button", name="Tambah Saran").click()
    page.locator("input[name='corrections.0.reason']").fill("Lengkapi catatan supplier")
    page.get_by_role("button", name="Minta Koreksi", exact=True).last.click()
    page.wait_for_timeout(2500)
    assert "DRAFT" in page.locator("body").inner_text()
    assert "Perbaiki dokumen supplier" in page.locator("body").inner_text()
    print("E2E-2 PASS: correction returned PO to DRAFT with history", flush=True)

    # E2E-3: creator resubmits, then a different approver approves.
    login(page, STAFF_EMAIL, STAFF_PASSWORD)
    page.goto(f"{BASE}/purchase/po/{FIXTURE}", wait_until="domcontentloaded")
    page.wait_for_timeout(2200)
    page.get_by_role("button", name=re.compile("Ajukan Approval", re.I)).first.click()
    page.wait_for_timeout(600)
    page.get_by_role("button", name="Ajukan approval", exact=True).last.click()
    page.wait_for_timeout(2200)
    assert "MENUNGGU APPROVAL" in page.locator("body").inner_text()
    print("E2E-3 SUBMIT PASS: second submission is pending", flush=True)

    login(page, APPROVER_EMAIL, APPROVER_PASSWORD)
    page.goto(f"{BASE}/purchase/po/{FIXTURE}", wait_until="domcontentloaded")
    page.wait_for_timeout(2200)
    page.get_by_role("button", name="Setujui PO").click()
    page.wait_for_timeout(600)
    page.get_by_role("button", name="Setujui", exact=True).last.click()
    page.wait_for_timeout(2800)
    text = page.locator("body").inner_text()
    assert "ORDERED" in text
    assert re.search(r"PO-\d{6}-\d{4,}", text)
    assert "APPROVED" in text
    assert "ADDRESSED" in text or "Sudah ditindaklanjuti" in text
    print("E2E-3 PASS: approved, number issued, correction addressed", flush=True)
    print("LIVE_BROWSER_URL", page.url, flush=True)
    time.sleep(30)
    browser.close()
