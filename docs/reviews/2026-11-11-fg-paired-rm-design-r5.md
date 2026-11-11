# FG paired RM link — DESIGN review r5

- Reviewed commit: b8871deb
- Reviewer: Codex CLI 0.167.0, gpt-6-luna, effort high, `codex exec -s read-only`
- Author: Claude Code (claude-opus-5-5)

## Reviewer reply

Verdict: APPROVED  
Summary: [Certain] Perbaikan r1–r4 sudah lengkap untuk unit, izin, sanitasi log, race, bulk Others, dan data pasangan lama. Saya menemukan satu kesalahan format tabel berseverity rendah; tidak ada temuan high atau medium yang terbuka.

Findings:
- id: F1
  severity: low
  rule: -
  path: docs/modules/inventory/fg/api.md:69
  evidence: Baris aksi RM Others memiliki empat sel, sedangkan tabel hanya memiliki tiga kolom: `| Endpoint | Change | Status |`.
  fix: Hapus satu sel `planned (plan TBD)` yang berulang.

Coverage: Membaca `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`, seluruh dokumen target FG, diff r5, dan review r1–r4 beserta disposisinya. Memeriksa aturan backend/frontend, `docs/DESIGN.md`, checklist backend-code-review, backend-security-review, backend-auth, frontend-code-review, frontend-security-review, dan frontend-auth. Memeriksa model Prisma, builder, helper RM dan Prodev, recipe service, FG/RM service dan route, shared schema, Edit FG, RmPicker, anchor group BR5/BR8, QC handover, PO, serta jalur import. Menilai keputusan SOP, izin, acceptance criteria, idempotency, race, N+1, dan dampak caller.

### Coverage (owasp.md)
- Idempotency: n/a — aksi memasangkan master data, bukan posting stok, uang, atau dokumen; replay dan race tercakup di AB12–AB13.
- Race conditions: not found — memeriksa P10, P13–P15, AB15, AB20–AB22, termasuk urutan lock dan trigger.
- N+1: not found — satu FG per aksi, picker berpaginasi, dan tidak ada query per baris yang ditetapkan.
- A01 Access control / API1 / API5 / API7: not found — izin endpoint dan gate UI ditetapkan; tidak ada URL dari pengguna. Tenant n/a karena S09.
- A02 Misconfiguration / API8: n/a — tidak ada perubahan konfigurasi, CORS, atau security headers.
- A03 Supply chain: n/a — tidak ada perubahan dependency.
- A04 Cryptography: n/a — tidak ada perubahan token, secret, atau kriptografi.
- A05 Injection: not found — request ketat, filter barcode tepat, dan log membersihkan karakter kontrol.
- A06 Insecure design / API6: not found — memeriksa aturan pasangan, PO/QC, Prodev, import, serta kasus abuse.
- A07 Authentication / API2: n/a — memakai autentikasi aplikasi yang ada; login dan refresh tidak berubah.
- A08 Data integrity: not found — pasangan ditulis dalam transaksi; sinkronisasi RM dijadwalkan setelah commit.
- A09 Logging and alerting: not found — activity log dan sanitasi nilainya ditetapkan; tidak ada perubahan alerting.
- A10 Exceptional conditions: not found — error Prodev, konflik pasangan, serta deadlock dan serialization dipetakan.
- API3 Object properties: not found — request strict; detail RM pada `RM_BARCODE_TAKEN` dibatasi oleh `inventory:rm:read`.
- API4 Resource consumption: not found — aksi dibatasi satu FG; daftar RM memakai pagination dengan batas `take`.
- API9 Inventory: n/a — tidak ada route publik atau integration route baru.
- API10 Third-party APIs: n/a — memakai sinkronisasi Sheets yang sudah ada.

Limitations: Saya tidak memeriksa jumlah pasangan pada database produksi. Saya tidak menjalankan tes, gate, atau git sesuai instruksi. CodeGraph tidak tersedia karena repo belum memiliki indeks; saya menelusuri sumber dengan pembacaan file dan pencarian teks.
## Dispositions

- F1 (low): accepted. Removed the duplicate status cell in api.md.

## After the approval

The branch merged `main` (`c6a2c33d`, supplier currency and Fiori list PRs). The follow-up docs commit changes only the F1 cell and the `path:line` references in the README codebase findings that the merge shifted (`rm-write.shared.ts:175`, `rm.service.ts:192`, `:208`, `:264`, `rm/import/bulk/bulk.upsert.ts:147`, `rm.schema.ts:45`, `:93`). No rule, criterion, or decision changed. The PLAN review reads the module docs again.
