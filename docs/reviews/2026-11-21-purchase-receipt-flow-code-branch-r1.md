# Purchase Receipt Flow — CODE branch review r1

- Reviewed commit: `c7e160f4c`; diffs `e85f90f9d..cd3eecc20 -- apps packages` and the main-merge resolution
- Reviewer: Codex CLI `gpt-6-luna`, effort `high`, `codex exec -s read-only`

## Reviewer reply

```text
Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan high atau medium. Ada dua temuan low tentang konsistensi dokumentasi dan status validasi request.

Findings:
- id: BR4-F1
  severity: low
  rule: -
  path: docs/modules/purchase/receipt-flow/README.md:6
  evidence: Dokumen menyatakan “Plans: not written yet”, tetapi menautkan plan yang sudah ada di `docs/plans/2026-11-21-purchase-receipt-flow.md`.
  fix: Hapus placeholder tersebut atau ubah agar menyatakan plan sudah tersedia.

- id: BR1-F1
  severity: low
  rule: -
  path: apps/api/src/modules/application/purchase/po/reject-followup/reject-followup.route.ts:19
  evidence: Validasi JSON menetapkan status `400`, sedangkan [ui.md](docs/modules/purchase/receipt-flow/ui.md:167) mendokumentasikan `422` untuk kesalahan field. Frontend saat ini menangani kedua status, jadi tidak ditemukan dampak langsung pada alur saat ini.
  fix: Gunakan status default `422` atau perbarui kontrak dan dokumentasi untuk menyatakan `400`.

Coverage: Membaca instruksi repo, konteks produk, DESIGN.md, katalog aturan backend/frontend, OWASP rules, module docs, plan, diff branch, dan diff merge. Memeriksa kontrak serta rute dan service arrival, reject follow-up, QC incoming, handover, serta proyeksi Tracking dan PO; UI yang terkait; migrasi dan tes migrasi; Postman; catatan penggantian aturan; dan resolusi test permission-scope.

- Idempotency: not found — key, hash, unique constraint, transaksi, replay, dan tes paralel diperiksa.
- Race conditions: not found — lock PO, shipment, incoming, dan lot serta guard kondisional diperiksa.
- N+1: not found — pembacaan grup/set-based dan pemanggilan API per baris diperiksa.
- A01 Access control / API1 / API5: not found — permission route dan scope kategori diperiksa; isolasi tenant n/a karena ERP tidak memiliki tenant.
- A01 API7 SSRF: n/a — perubahan tidak menambah fetch ke URL input pengguna.
- A02 Misconfiguration / API8: not found — body limit dan guard route diperiksa; konfigurasi keamanan aplikasi tidak berubah.
- A03 Supply chain: n/a — perubahan tidak mengubah dependency.
- A04 Cryptographic failures: n/a — perubahan tidak mengubah autentikasi atau pengelolaan secret.
- A05 Injection: not found — query SQL bertag dan parameter input diperiksa.
- A06 Insecure design / API6: not found — aturan bisnis, abuse cases, dan efek transaksi diperiksa.
- A07 Authentication / API2: n/a — perubahan tidak mengubah login atau refresh.
- A08 Data integrity: not found — activity log, transaksi lintas modul, constraint, dan backfill `LEGACY` diperiksa; outbox n/a karena tidak digunakan.
- A09 Logging and alerting: not found — log aktivitas diperiksa; aturan alerting tidak berubah.
- A10 Exceptional conditions: not found — penanganan error dan status konflik diperiksa.
- API3 Object properties: not found — validasi request dan DTO respons diperiksa.
- API4 Resource consumption: not found — batas request dan pagination diperiksa.
- API9 Inventory: not found — Postman memuat endpoint baru; perubahan tidak membuka route publik.
- API10 Third-party APIs: n/a — perubahan tidak menambah konsumsi API pihak ketiga.

Limitations: Tidak menjalankan tes atau gate, sesuai instruksi; mengandalkan hasil baseline yang diberikan. Checkout berada di `a6cbba0a0`, jadi review membaca kode pada SHA target `c7e160f4c` secara langsung.
```

## Dispositions

- BR4-F1 (low): Accepted. README `Plans:` line links the plan.
- BR1-F1 (low): Accepted as a docs fix. The follow-up route validates with status 400 (`reject-followup.route.ts:19`), as the sibling PO action routes do; the web maps both 400 and 422 details to fields. api.md and ui.md now say 400. No code change.
- The verdict is APPROVED; these docs fixes change module docs after the approved commit, so one delta round reviews them (flow §7).
