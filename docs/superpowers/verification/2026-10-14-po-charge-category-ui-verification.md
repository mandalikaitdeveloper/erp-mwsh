# UI verification — PO Jenis Biaya & Scope Perhitungan

- Branch: `feature/po-charge-category` @ `c473c0c9`
- Date: 2026-10-14
- Executor: Claude Code (Opus 5.5), inline, FULL EXECUTION
- Environment: API `bun src/server.ts` with `NODE_ENV=test` (database `flamboyan_test`, Redis DB 2 — confirmed by logging in with an account that exists only in the test DB); web `vite dev --port 3001`; Playwright (Python) driving system Google Chrome, headless.
- Fixture: superadmin account + profile, 5 seeded charge categories + legacy, CNY supplier (rate 2.250), PO ORDERED (goods ¥1.000, PPN Lokal 11% supplier ¥110, Bea Masuk third party ¥50), a PO after a 50% remainder cancel, and a draft PO.
- Not touched: local dev database `flamboyan` (migration only authorized for the test target).

## Results (Playwright, 11/11 pass)

| # | Check | Result |
|---|---|---|
| 1 | Login | PASS |
| 2 | `/master/charge-category` desktop: list, treatment labels, "Pihak ketiga"/"Supplier" pills, default "Persen 11%", legacy row with "Sistem" badge | PASS |
| 3 | Legacy row delete button disabled | PASS |
| 4 | Create "Asuransi Impor": choose Persentase, type 5, switch to Nominal → percent input disappears, submit succeeds, row shows "Nominal" (Codex F9 path) | PASS |
| 5 | Dialog opens with keyboard (Enter on trigger), Tab moves focus, Escape closes | PASS |
| 6 | PO detail: footer Subtotal ¥1.000 → PPN ¥110 → **Tagihan supplier ¥1.110 (Rp2.497.500)** → Bea Masuk ¥50 "Pihak ketiga" → **Total kas keluar ¥1.160 (Rp2.610.000)**; "Rincian Akuntansi" card | PASS |
| 7 | PO after remainder cancel: warning "Jumlah termin (…) berbeda dari tagihan supplier" | PASS |
| 8 | Draft "Kelola Biaya" drawer: category picker per row + scope summary (Tagihan supplier / Pihak ketiga / Total kas keluar) | PASS |
| 9 | Amend drawer: add charge, pick "Freight" → label/type auto-filled, "Pihak ketiga" badge; summary Tagihan supplier ¥1.110 → ¥1.110, Pihak ketiga ¥50 → ¥70, Total ¥1.160 → ¥1.180 (Rp2.655.000); submit succeeds without resending terms | PASS |
| 10 | Print: "TOTAL TAGIHAN SUPPLIER" row and separate "Biaya Impor / Pihak Ketiga" section after the payment terms | PASS |
| 11 | Mobile 390px: master page has no page-level horizontal scroll; PO detail renders with the breakdown card | PASS |

Console errors: one `401` from `POST /api/auth/refresh` when the login page loads without a refresh cookie (expected).

## Observations

- Amend drawer: the "Tipe biaya" select (130px column) truncated "Persentase" at 1440px. Fixed after code review (column 160px); see the re-verification below.
- Missed in this first pass and found while re-verifying: in the draft "Kelola Biaya" drawer the five-column row squeezed "Label biaya" to almost zero width (screenshot 07). Fixed after code review (two rows); see below.
- PO header KPI still reads "TOTAL PO" for the cash-out total; spec §8.5 only renames the lines-table footer. Recorded as a deferred minor.
- Screenshots were captured locally (`.superpowers/sdd/2026-10-14-po-charge-category/browser/*.png`, git-ignored workspace).

## Re-verification after code review fixes (2026-10-14)

Same setup (API on `flamboyan_test`, vite dev, fresh fixture). Script `verify-fixes.py`, then the original 11 checks again.

| # | Check | Result |
|---|---|---|
| R1 | Draft drawer: type 75 on the "Bea Masuk" FIXED row, switch to "Freight" (FIXED default) → amount stays 75, label unchanged; switch to "PPN Lokal 11%" → type Persentase, value 11 | PASS |
| R2 | Amend drawer: type 75 on charge 2, switch to "Freight" → value stays 75 | PASS |
| R3 | Picker list request answered 403 (route interception) → inline alert "Daftar jenis biaya gagal dimuat…" under each picker | PASS |
| R4 | Master edit with the detail request held: button reads "Memuat..." and is disabled, name field empty; after release → "Simpan" enabled, name "Freight" | PASS |
| R5 | Draft drawer layout: Jenis biaya + Label on row 1, Tipe + Nilai + amount on row 2; "Persentase" not truncated (screenshot 07) | PASS (visual) |
| — | Original checks 1–11 | 11/11 PASS |

Console errors: the expected login `401` and the two intercepted `403`s from R3.

The fixture inserts an `exchange_rate_histories` row that `resetDatabase()` does not remove; it made one API test fail
(`missing master rate`) until removed. After each browser run the test DB is reset and that row deleted.

## Not verified in a browser

- 403 behaviour for a real role without `master:charge_category:read` (R3 simulates the response; also covered by API route tests and the web capability/route tests).
- Dark mode (not implemented in the product; light-only per DESIGN.md).
