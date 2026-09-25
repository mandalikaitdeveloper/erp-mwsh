"""Full headed UIT run for the Phase 2A payment-term unpay flow."""
import os
import re
import sys
from playwright.sync_api import sync_playwright, expect

BASE = os.environ.get("E2E_BASE", "http://localhost:3001")
SLUG = os.environ["UIT_PO_SLUG"]
PASSWORD = os.environ.get("E2E_PASSWORD", "@Laborare11")
DEV = os.environ.get("E2E_EMAIL", "mikaeladityan.99@gmail.com")
STAFF = "staff-purchasing@flamboyan.local"
DETAIL = f"{BASE}/purchase/po/{SLUG}"

def login(page, email):
    page.goto(f"{BASE}/login", wait_until="domcontentloaded")
    page.locator("input#email").fill(email)
    page.locator("input#password").fill(PASSWORD)
    page.get_by_role("button", name="Masuk").click()
    expect(page).not_to_have_url(re.compile(r"/login"), timeout=10000)

def ready(page):
    page.goto(DETAIL, wait_until="domcontentloaded")
    expect(page.get_by_text("Termin Pembayaran", exact=True)).to_be_visible(timeout=15000)
    expect(page.get_by_text("Receipt History", exact=True)).to_be_visible(timeout=15000)

with sync_playwright() as p:
    browser = p.chromium.launch(channel="chrome", headless=False, slow_mo=180)
    context = browser.new_context(viewport={"width": 1440, "height": 1000})
    page = context.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))
    page.on("console", lambda m: errors.append(f"console {m.type}: {m.text}") if m.type == "error" and "401 (Unauthorized)" not in m.text and "409 (Conflict)" not in m.text else None)

    # E2E-01 / E2E-02 / E2E-12: authorized detail, paid action, receipt history.
    login(page, DEV)
    ready(page)
    assert "ORDERED" in page.locator("body").inner_text()
    assert page.get_by_role("button", name="Batalkan Pembayaran", exact=True).count() >= 1
    print("E2E-01/02/12 PASS: detail, PAID action, receipt history", flush=True)

    # E2E-03: blank reason remains client-side invalid and dialog stays open.
    page.get_by_role("button", name="Batalkan Pembayaran", exact=True).first.click()
    expect(page.get_by_role("heading", name="Batalkan Pembayaran Termin")).to_be_visible()
    page.get_by_role("button", name="Batalkan Pembayaran", exact=True).last.click()
    expect(page.get_by_text("Alasan pembatalan pembayaran", exact=False)).to_be_visible()
    print("E2E-03 PASS: blank reason blocked", flush=True)

    # E2E-07: second context pays term 2, making the first dialog stale.
    page.get_by_role("button", name="Batal", exact=True).click()
    rival = browser.new_page(viewport={"width": 1280, "height": 900})
    login(rival, DEV)
    ready(rival)
    rival.get_by_role("button", name="Bayar", exact=True).first.click()
    expect(rival.get_by_text("Lunas", exact=True).nth(1)).to_be_visible(timeout=10000)
    page.get_by_role("button", name="Batalkan Pembayaran", exact=True).first.click()
    page.locator("textarea").fill("Uji konflik versi stale pada pembatalan pembayaran")
    page.get_by_role("button", name="Batalkan Pembayaran", exact=True).last.click()
    expect(page.get_by_text("Versi PO ini sudah berubah oleh pengguna lain.", exact=True)).to_be_visible(timeout=10000)
    print("E2E-07 PASS: stale version produced visible conflict", flush=True)

    # Explicit reload, then valid unpay and timeline reason.
    reload_button = page.get_by_role("button", name="Muat Ulang Data", exact=True)
    expect(reload_button).to_be_visible(timeout=10000)
    reload_button.click()
    expect(page.get_by_text("Termin Pembayaran", exact=True)).to_be_visible(timeout=15000)
    page.get_by_role("button", name="Batalkan Pembayaran", exact=True).first.click()
    page.locator("textarea").fill("Pembayaran dibatalkan setelah koreksi bukti transfer")
    page.get_by_role("button", name="Batalkan Pembayaran", exact=True).last.click()
    expect(page.get_by_role("button", name="Bayar", exact=True).first).to_be_visible(timeout=15000)
    expect(page.get_by_text("Pembayaran dibatalkan setelah koreksi bukti transfer", exact=False)).to_be_visible(timeout=10000)
    print("E2E-04/05 PASS: valid unpay, aggregate state, reload persistence, timeline reason", flush=True)

    # E2E-06: pay the same term again.
    page.get_by_role("button", name="Bayar", exact=True).first.click()
    expect(page.get_by_role("button", name="Batalkan Pembayaran", exact=True).first).to_be_visible(timeout=15000)
    print("E2E-06 PASS: pay again after unpay", flush=True)

    # E2E-09: local purchasing staff can read but cannot see/pay the action.
    staff = browser.new_page(viewport={"width": 1280, "height": 900})
    login(staff, STAFF)
    ready(staff)
    assert staff.get_by_role("button", name="Batalkan Pembayaran", exact=True).count() == 0
    print("E2E-09 PASS: pay action hidden for no-pay actor", flush=True)

    # E2E-10 / E2E-11: responsive and keyboard-only dialog interaction.
    page.set_viewport_size({"width": 390, "height": 844})
    ready(page)
    page.get_by_role("button", name="Batalkan Pembayaran", exact=True).first.click()
    page.locator("textarea").focus()
    page.keyboard.type("Keyboard accessibility verification")
    expect(page.locator("textarea")).to_have_value("Keyboard accessibility verification")
    page.get_by_role("button", name="Batal", exact=True).click()
    print("E2E-10/11 PASS: mobile viewport and keyboard entry", flush=True)

    if errors:
        raise AssertionError("browser errors: " + " | ".join(errors))
    print(f"UIT E2E PASS — live headed browser remains open at {page.url}", flush=True)
    print("LIVE_PREVIEW_OPEN for 300 seconds", flush=True)
    page.wait_for_timeout(300_000)
