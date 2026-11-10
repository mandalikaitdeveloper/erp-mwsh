# Prodev FG from reference — CODE review be r2

Date: 2026-11-09
Stage: CODE, track be (Full)
Reviewed commit: b25dea20 (branch `feature/prodev-fg-from-reference-be`, fork `92edca04`; diff `92edca04..b25dea20 -- apps/api packages/shared`, 34 files)
Builder: claude:sonnet (worker)
Reviewer: Codex CLI 0.167.0, `gpt-6-luna`, effort high, `codex exec -s read-only` (user choice)
Previous round: [r1](2026-11-09-prodev-fg-from-reference-code-be-r1.md) (BLOCKED on the ledger path)

## Slice A reply (verbatim)

```text
Verdict: APPROVED  
Summary: [Certain] Saya tidak menemukan temuan kode high atau medium pada slice A. Ledger mencatat gate API, 821 tes, pemeriksaan keamanan PASS, dan verifikasi sinkronisasi sheet lulus.

Findings:
- none

Coverage: Berkas: 20 file produksi dan kontrak yang ditentukan, diff slice A, `fg.utils.ts` yang dihapus, route Projection sebagai konteks, `AGENTS.md`, `CLAUDE.md`, README Prodev, plan pada path absolut, review r1, bukti keamanan, aturan backend, checklist CODE/security, dan testing policy. Persyaratan: BR1, BR2, BR15, BR17, BR19, BR23–BR27; AC1, AC2, AC22–AC32; AB1, AB15–AB19; SOP decisions; T3–T6 dan N1–N10; otorisasi, activity log, kontrak, regresi FG Inventory/builder/bulk import/sheet sync, serta skenario tes dan 401/403 menurut ledger. Integritas: S11 tidak berlaku pada operasi ini; race kode, slug N3, adopsi AB18, lock FG, dan konflik versi diperiksa; N+1 diperiksa untuk slug batch, penulisan FG, `fg-options`, dan `adoptable-groups`. OWASP: Idempotency—n/a, tidak ada operasi posting stok, uang, atau dokumen; Race—lock, constraint, retry slug, dan skenario ledger diperiksa; N+1—query dibatch atau dibatasi; A01/API1/API5/API7—route memakai permission, tidak ada URL dari input, tenant n/a; A02/API8—body limit dan konfigurasi route diperiksa; A03—tidak ada perubahan dependensi; A04/API2—tidak ada perubahan autentikasi atau kriptografi; A05—SQL bertag dan escaping sheet diperiksa, SEC-01 tertutup; A06/API6—aturan bisnis dan abuse cases diperiksa; A07—tidak ada perubahan autentikasi; A08—mutasi, log, soft delete, enqueue pascakomit diperiksa, risiko outbox tercatat; A09—activity dan error log diperiksa, tidak ada aturan alerting; A10—pemetaan error dan kegagalan enqueue diperiksa; API3—schema strict dan DTO diperiksa; API4—batas input/query diperiksa, SEC-02–05 diterima sebagai risiko rendah; API9—route baru memakai permission; API10—tidak ada konsumsi API pihak ketiga baru.

Limitations: Saya tidak menjalankan tes, gate, atau git sesuai instruksi. Saya memakai ringkasan ledger sebagai bukti eksekusi dan tidak membaca isi tes slice B baris demi baris.```

## Slice B reply (verbatim)

```text
Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan high atau medium yang terbuka pada Slice B. Ledger mencatat backend gate hijau, 821 tes lulus, dan security PASS; SEC-02–05 tetap diterima sebagai risiko low oleh pengguna.

Findings:
- none

Coverage: File Slice B dibaca penuh dan hunks diff-nya diperiksa. Saya juga memeriksa `fg.utils.ts` hanya melalui diff. Cakupan spesifikasi meliputi BR1–BR2, BR15, BR17, BR19, BR23–BR27, AC1–AC2, AC22–AC32, AB1, AB15–AB19, SOP decisions, plan T3–T6 dan N1–N10, serta ledger yang diminta. Pemeriksaan mencakup authorization, 401/403, activity log, contract drift, regresi FG create/builder/import/sheet sync, dan skema bersama.

- Idempotency: Ditemukan pada tes Work Order: replay mengembalikan hasil pertama, payload berbeda memberi 409, dan efek tetap satu (`prodev.routes.test.ts:521–535`).
- Race conditions: Ditemukan tes code race, slug race/retry, adoption lock AB18, status-change race AB12, serta konflik versi pada edit, finish, dan forecast.
- N+1: Tidak ditemukan pada jalur yang diperiksa. Slug batch membaca sekali; tulis FG memakai batch; `fg-options` mempertahankan jumlah query untuk grup kecil dan besar; `adoptable-groups` memakai dua query agregat.
- A01 Access control / API1 / API5 / API7: Tidak ditemukan. Route lookup memakai `requirePerm`; matriks menguji 401/403 dengan token `is_system: false`. Tenant dan SSRF tidak berlaku pada perubahan ini.
- A02 Misconfiguration / API8: Tidak ditemukan. Body dan input dibatasi; CORS serta secure headers tidak berubah.
- A03 Supply chain: Tidak ditemukan. Diff tidak mengubah dependency.
- A04 Cryptography: N/A. Perubahan tidak menyentuh rahasia atau kredensial.
- A05 Injection: Tidak ditemukan setelah SEC-01 diperbaiki di sink. Tes memeriksa escape formula sheet; SQL memakai parameter bertag.
- A06 Insecure design / API6: Tidak ditemukan. Tes memeriksa atribut FG yang dihitung server, validasi adopsi, dan kasus abuse yang tercakup.
- A07 Authentication / API2: N/A. Mekanisme autentikasi tidak berubah.
- A08 Data integrity: Tidak ditemukan. Tes memeriksa activity log, status, FG created/adopted, dan enqueue setelah commit.
- A09 Logging and alerting: Tidak ditemukan. Tes memeriksa pencatatan kegagalan enqueue; aturan alerting tidak berubah.
- A10 Exceptional conditions: Tidak ditemukan. Tes mencakup konflik, validasi, kegagalan enqueue, dan batas retry slug.
- API3 Object properties: Tidak ditemukan. Shared schema menguji strict body dan field response.
- API4 Resource consumption: Tidak ditemukan temuan baru. Batas halaman, anggota, BOM, dan ukuran body diuji; SEC-04 dan SEC-05 diterima sebagai low.
- API9 Inventory: Ditemukan route `adoptable-groups` baru, dengan permission dan tes 401/403. Pembaruan dokumentasi API/Postman berada di tugas docs plan.
- API10 Third-party APIs: N/A. Tidak ada perubahan integrasi pihak ketiga.

Limitations: Saya tidak menjalankan tes, gate, atau git sesuai instruksi. Laporan mentah hilang saat restart; saya memakai ringkasan ledger plan yang ditentukan.```

## Disposition

Both slices APPROVED with no finding. The code review gate of track be is closed at `b25dea20`.

| Slice | Round | Reviewed commit | Later changes |
|---|---|---|---|
| A (20 production files) | r2 | b25dea20 | none |
| B (13 test files) | r2 | b25dea20 | none |
