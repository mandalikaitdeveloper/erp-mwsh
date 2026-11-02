# CODE review whole branch, slice w6-fe-src — wo-single-approval

Reviewed commit: 2b5da2cb (main checkout, branch feature/wo-single-approval) · Reviewer: codex-cli `exec -s read-only` · Model: gpt-6.1-sol · Effort: medium · Mode: read-only · Scope: 19 frontend source files, diff `69ababa8..2b5da2cb`

Earlier attempts of this slice, kept as history and not counted: `gpt-6-luna` medium BLOCKED (partial reads, context unread); `gpt-6.1-sol` BLOCKED once because the spec forbade reading the /tmp manifest (author error, rule C fixed).

## Reviewer reply (verbatim)

Verdict: APPROVED
Summary: [Certain] Tidak ditemukan temuan baru pada slice w6-fe-src untuk `2b5da2cb`. Seluruh 19 file dibaca penuh; hash blob semuanya cocok dengan target saved diff. Fix seleksi bulk terdahulu tetap berlaku.

Findings:
- Tidak ada.

Coverage:

File slice, seluruhnya dibaca sampai akhir:

- apps/web/src/components/layout/sidebar-nav.tsx: 271 lines
- apps/web/src/components/layout/sidebar.config.ts: 772 lines
- apps/web/src/features/forecast/rm/components/index.tsx: 390 lines
- apps/web/src/features/forecast/rm/components/recommendation-columns.tsx: 232 lines
- apps/web/src/features/forecast/rm/recommendation-state.ts: 80 lines
- apps/web/src/features/forecast/rm/use.recommendation-bulk.ts: 21 lines
- apps/web/src/features/purchase/po/candidates/candidates.bulk.ts: 149 lines
- apps/web/src/features/purchase/po/candidates/candidates.service.ts: 105 lines
- apps/web/src/features/purchase/po/candidates/components/bulk-approve.tsx: 90 lines
- apps/web/src/features/purchase/po/candidates/components/candidates-card.tsx: 83 lines
- apps/web/src/features/purchase/po/candidates/components/candidates-list.tsx: 244 lines
- apps/web/src/features/purchase/po/candidates/components/table/columns.tsx: 152 lines
- apps/web/src/features/purchase/po/candidates/use.candidates.ts: 202 lines
- apps/web/src/features/purchase/po/components/actions/amend-charges.tsx: 63 lines
- apps/web/src/features/purchase/po/components/actions/amend-drawer.tsx: 182 lines
- apps/web/src/features/purchase/po/components/actions/amend-form.ts: 80 lines
- apps/web/src/features/purchase/po/components/actions/approve-dialog.tsx: 160 lines
- apps/web/src/features/purchase/po/components/actions/submit-dialog.tsx: 150 lines
- apps/web/src/features/purchase/po/components/charge-flag-switches.tsx: 46 lines

Input dan konteks:

- `/tmp/wosa-review/w6-fe-src.txt`; seluruh saved diff, 1.107 baris.
- `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`, `.agents/prompt-review.md`.
- Seluruh `docs/modules/purchase/wo-single-approval/{README,data,flow,api,ui}.md`.
- Seluruh `docs/plans/2026-10-28-wo-single-approval.md`: tasks, acceptance map, ownership, Execution Context, ledger.
- `docs/DESIGN.md` dan `docs/conventions/testing-policy.md`.
- Katalog frontend: FA, FT, FD, FF, FU, FS, FQ.
- Katalog backend dan seluruh detail: `api.md`, `architecture.md`, `data.md`, `jobs.md`, `owasp.md`, `security.md`, `testing.md`, `typescript-code.md`.
- Keenam checklist: backend-code-review, backend-security-review, backend-auth, frontend-code-review, frontend-security-review, frontend-auth.
- Record FE r1 slice services/bulk/layout dan PO components; FE r2–r4 beserta dispositions.
- Security evidence BE `2026-10-29` dan FE `2026-10-28`.

Konfirmasi terkait:

- Route backend candidates, approval, settings, amend: method, path, validation, permission sesuai pemakaian frontend.
- Shared approval schema: kedua dialog mengirim `idempotency_key` wajib T18.
- Shared PO schema: enam field baru tersedia; nullable mengikuti kontrak.
- `use.po.ts:1–150`, `po-permissions.ts`, `po-flags.ts`, dan `candidates.queries.ts`.
- Tes bulk service, selection helper, selection hook, Recommendation flow, submit/approve dialog, serta amend flags dibaca.
- Assertion 401/403 bulk dan settings diperiksa pada sumber tes; tidak dijalankan.

OWASP (`owasp.md`):

- Idempotency: not found — retry submit/approve dengan payload sama memakai key sama; perubahan versi, sukses, dan buka ulang memperbarui key. Bulk memakai kontrak versi per baris.
- Race conditions: not found — respons bulk terlambat setelah perubahan view ditolak melalui generation guard. Seleksi membeku saat pending; perubahan versi memerlukan pemilihan ulang.
- N+1: not found — memilih 100 WO menghasilkan satu request bulk. Loop seleksi berjalan dalam memori; tes service mengassert daftar panggilan persis.
- A01 Access control / API1 / API5 / API7: not found pada perubahan slice — kontrol bulk memakai permission kategori; route backend memakai key sesuai. Tidak ada URL tujuan bebas. Tenant n/a, S09.
- A02 Misconfiguration / API8: n/a — slice tidak mengubah CORS, header, autentikasi transport, atau konfigurasi server.
- A03 Supply chain: n/a — slice tidak mengubah dependensi.
- A04 Cryptography: not found — UUID memakai `crypto.randomUUID()`; tidak ada penyimpanan token atau secret baru.
- A05 Injection: not found — pesan kegagalan dan label dirender sebagai teks React; tidak ada HTML mentah baru.
- A06 Insecure design / API6: not found — batas satu kategori dan 100 baris berlaku. Self-publish AB6 merupakan keputusan desain yang diterima.
- A07 Authentication / API2: n/a — slice tidak mengubah login, refresh, atau identitas credential.
- A08 Data integrity: not found pada frontend — bulk mengirim ID dan versi terpilih; amend merekonsiliasi flags dengan charges. Transaksi backend bukan scope review ini.
- A09 Logging and alerting: n/a — slice tidak menambah logging atau alerting; truncation activity log merupakan risiko low yang diterima.
- A10 Exceptional conditions: not found — bulk mempertahankan seleksi saat request gagal; settings memiliki blocking, pesan error, dan retry.
- API3 Object properties: not found — DTO berasal dari shared; bulk tidak mengirim actor, status, atau computed totals sebagai otoritas.
- API4 Resource consumption: not found — seleksi maksimal 100; schema menolak jumlah berlebih dan ID duplikat; tanpa pemecahan batch otomatis.
- API9 Inventory: not found pada pemakaian endpoint — path dan method sesuai module API docs serta route terintegrasi. Pembaruan Postman berada pada T16.
- API10 Third-party APIs: n/a — slice tidak menambah konsumsi API pihak ketiga.

Limitations: Review statis khusus slice ini. Tidak menjalankan git, tes, gates, browser, atau perubahan file. Identitas commit mengikuti input author; kecocokan file dibuktikan melalui hash target saved diff. `RTK.md` dan `docs/reviews/2026-10-29-wo-single-approval-fe-security.md` tidak tersedia; evidence FE tanggal 28 dibaca sebagai pengganti. Approval ini tidak mencakup slice lain, T16/T17, atau kesiapan merge.
## Dispositions (author)

No findings. APPROVED.
