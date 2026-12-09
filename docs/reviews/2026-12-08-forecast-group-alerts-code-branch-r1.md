# CODE review r1 — forecast-group-alerts

Reviewer: Codex CLI 0.170.0, `gpt-6-luna`, effort medium (user, 2026-12-08), `codex exec -s read-only`.
Reviewer probe (0.170.0): pass — write and `git log --output` refused, no file left.
Reviewed commit: 773982861 (base 4b7371613). Diff: `/tmp/forecast-group-alerts/review-773982861.diff`.
Slices: S1 contract and backend test (7 files); S2 frontend (8 files + 2 deleted).

## S1 — Verdict: APPROVED

Findings: none.

## S2 — Verdict: REVISE

| id | severity | rule | finding | disposition |
|---|---|---|---|---|
| F1 | medium | FF05, DS-O04 | `group-member-card.tsx:162`: ACUAN sends `Number(value)` without a bound check; ACUAN 1000 enters the draft, Simpan stays enabled, the API answers 400. | Accepted. Pre-existing gap (the 200 bound had the same hole), fixed here. ACUAN now reports validity like EDAR and SAFETY in the member card and the bootstrap row; blank stays valid (null). Tests: `group-member-card.test.tsx` → "marks ACUAN above 999.99 invalid…", `bootstrap-preview-dialog.test.tsx` → "keeps bootstrap ACUAN above 999.99 invalid…" (RED without the fix: `expected false to be true`). Commit 7843cf004. |

## Raw replies

### S1
Verdict: APPROVED  
Summary: **[Certain]** Akar bug cocok dengan diff: nilai `safety_percentage` di atas 200 ditolak kontrak shared. Tes route memeriksa baca pada 250 dan simpan pada 999.99; perubahan memperluas batas kontrak hingga 999.99.

Findings:
- none

Coverage: File slice: tiga schema shared, tes schema, tes route baru, dua keputusan `docs/modules/forecast/README.md`, dan laporan security. Konteks: `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`, plan mini beserta Record, service `validateMembers`/`persistGroup`/`responseMember`, mutation Forecast Others, dan kolom Prisma. Aturan: backend `rules.md` serta API, security, testing, OWASP; `docs/conventions/testing-policy.md`. OWASP:
  - Idempotency: n/a, perubahan bukan endpoint POST stok, uang, atau dokumen.
  - Race conditions: not found, perubahan tidak mengubah write atau concurrency guard; tes route menguji satu update.
  - N+1: not found, diff slice tidak menambah query atau loop database.
  - A01 Access control / API1 / API5 / API7: not found, cek permission route group dan field checks; tidak ada URL fetch atau perubahan scope.
  - A02 Misconfiguration / API8: not found, tidak ada perubahan konfigurasi, header, body limit, atau route.
  - A03 Supply chain: n/a, tidak ada perubahan dependency.
  - A04 Cryptography: n/a, tidak ada perubahan secret atau operasi kriptografi.
  - A05 Injection: not found, tidak ada query, log, header, atau render HTML baru di diff slice.
  - A06 Insecure design / API6: not found, perubahan batas sesuai `Decimal(5,2)` dan keputusan user; bukan alur bisnis abuse-prone.
  - A07 Authentication / API2: n/a, tidak ada perubahan auth, token, atau rate limit.
  - A08 Data integrity: not found, cek versi dan expected-value guard tetap; tidak ada perubahan riwayat atau mutasi produksi.
  - A09 Logging and alerting: n/a, diff slice tidak mengubah logging atau alerting.
  - A10 Exceptional conditions: not found, batas kontrak mencegah nilai melebihi kolom; tidak ada perubahan error handling.
  - API3 Object properties: not found, DTO tetap eksplisit; perubahan hanya batas persentase.
  - API4 Resource consumption: not found, tidak ada perubahan ukuran body, array, query, atau batas request.
  - API9 Inventory: n/a, tidak ada endpoint atau route baru.
  - API10 Third-party APIs: n/a, tidak ada konsumsi API pihak ketiga.

Limitations: **[Certain]** Tidak menjalankan tes atau gate sesuai instruksi. Bukti gate berasal dari author dan tidak diverifikasi ulang. Tidak meninjau hasil browser atau CI.

### S2
Verdict: REVISE
Summary: Temuan medium: ACUAN input accepts values above 999.99 and can submit them. Cakupan review sesuai; test dan gate tidak dijalankan sesuai instruksi.

Findings:
- id: F1
  severity: medium
  rule: FF05, DS-O04
  path: apps/web/src/features/forecast/settings/components/group-member-card.tsx:162
  evidence: `onChange` langsung mengirim `Number(value)` lewat `toNullableNumber`; `max={FORECAST_MEMBER_PERCENTAGE_MAX}` hanya atribut input. Tombol Simpan memakai `type="button"` di `group-workspace.tsx`, dan validasi `membersValid` hanya mencakup EDAR serta SAFETY. Skenario: pengguna mengetik ACUAN `1000`; nilai masuk draft dan Simpan tetap aktif, lalu API menolak request karena kontrak membatasi nilai sampai 999.99.
  fix: Validasi ACUAN terhadap `FORECAST_MEMBER_PERCENTAGE_MAX`; tandai input invalid dan cegah submit sampai nilainya valid.

Coverage: Baca AGENTS.md, CLAUDE.md, docs/product-context.md, plan mini dan Record, keputusan forecast di README, frontend rule catalog, DESIGN.md screen rules, testing-policy.md, shared percentage schema, serta seluruh file frontend slice dan file yang dihapus pada diff. RED test backend di diff menciptakan safety 250, membaca respons melalui `ResponseForecastGroupSchema`, lalu menyimpan 999.99; ini mereproduksi batas lama dan memeriksa jalur pemulihan. Fix menyelaraskan batas input dengan kontrak shared. Security plan menyebut izin/validasi field tetap, batas Decimal(5,2), penghapusan UI saja, dan `check:security PASS`; bukti tersebut berasal dari catatan author. Idempotency: n/a, slice tidak menambah mutation. Race conditions: n/a, alur mutation tidak berubah. N+1: n/a, tidak ada panggilan API baru. A01 Access control / API1 / API5 / API7: tidak ditemukan perubahan akses, objek, atau URL. A02 Misconfiguration / API8: n/a, tidak ada perubahan konfigurasi atau transport. A03 Supply chain: n/a, tidak ada perubahan dependency. A04 Cryptography: n/a, tidak ada perubahan kredensial atau kriptografi. A05 Injection: tidak ditemukan interpolasi, HTML mentah, atau panggilan eksternal baru. A06 Insecure design / API6: tidak ditemukan perubahan alur bisnis atau alur sensitif; penyembunyian alert mengikuti keputusan user. A07 Authentication / API2: n/a, autentikasi tidak berubah. A08 Data integrity: tidak ditemukan perubahan mutasi backend, histori, atau activity log. A09 Logging and alerting: n/a, tidak ada perubahan logging atau alerting sistem. A10 Exceptional conditions: tidak ditemukan perubahan penanganan error; detail error tetap dirender. API3 Object properties: tidak ditemukan perubahan otorisasi properti; kontrak persentase diperlebar ke batas kolom. API4 Resource consumption: n/a, tidak ada perubahan batas resource atau operasi mahal. API9 Inventory: n/a, tidak ada perubahan route atau inventaris API. API10 Third-party APIs: n/a, tidak ada konsumsi API pihak ketiga baru.

Limitations: Tidak menjalankan test, gate, browser, atau `check:security`, sesuai instruksi. Status PASS dan jumlah test hanya diverifikasi dari catatan author, bukan output sesi ini.

## Candidate lessons

- F1: a nullable field was skipped by the validity tracking of its siblings. One-off slip in a pre-existing component; no new lesson (covered by the new tests).
