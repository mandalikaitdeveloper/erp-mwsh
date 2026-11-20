# DESIGN review r1 — arrival-sj-document

Reviewed commit: 90f4a19f057ed1b48a3154a1ee01e5dd4d7977c3
Reviewer: Codex CLI 0.170.0, model gpt-6-luna, effort high, `codex exec -s read-only`
Author: claude:fable
Target: `docs/modules/qc/arrival-sj-document/`

## Reply

Verdict: REVISE  
Summary: **[Certain]** Lima temuan medium terbuka: permission tidak konsisten, batas ukuran multipart belum jelas, invariant tidak dijamin database, status CANCELLED bertentangan, dan status implementasi keliru.

Findings:
- id: F1
  severity: medium
  rule: S05, FS01
  path: `docs/modules/qc/arrival-sj-document/ui.md:108`
  evidence: Matriks menolak QC staff menambah file, tetapi README.md:81 mengizinkan tambah setelah receive. Matriks juga hanya mencantumkan `qc:incoming:read` untuk download, sedangkan `attachment.service.ts:72-76` memeriksa permission kategori Purchase.
  fix: Selaraskan izin QC setelah receive dan cantumkan syarat permission kategori Purchase untuk akses lampiran.
- id: F2
  severity: medium
  rule: S06, S22
  path: `docs/modules/qc/arrival-sj-document/api.md:19`
  evidence: API mengizinkan hingga lima file, masing-masing sampai 50 MB, tetapi `api.md:44` tidak menetapkan batas total body. Lima file valid dapat mencapai 250 MB sebelum overhead multipart.
  fix: Tetapkan batas total body yang mendukung batas file tersebut dan jelaskan penanganan resource untuk unggahan.
- id: F3
  severity: medium
  rule: D13
  path: `docs/modules/qc/arrival-sj-document/data.md:58`
  evidence: Dokumen menyebut keberadaan SJ aktif hanya sebagai aturan service, tanpa constraint database. Penulisan langsung ke database dapat membuat Incoming baru tanpa file SJ; asumsi data lama tetap valid perlu dipertahankan.
  fix: Rancang invariant database yang berlaku untuk Incoming baru dan tetap mengecualikan data lama.
- id: F4
  severity: medium
  rule: BR6, BR7
  path: `docs/modules/qc/arrival-sj-document/ui.md:84`
  evidence: UI menyembunyikan hapus untuk status CANCELLED, tetapi `flow.md:20` menyatakan tambah dan hapus tetap “as today”. Implementasi saat ini tidak memeriksa status pada `attachment.service.ts:207-224`.
  fix: Selaraskan aturan CANCELLED pada flow dan UI dengan aturan sebelum receive.
- id: F5
  severity: medium
  rule: -
  path: `docs/modules/qc/arrival-sj-document/api.md:43`
  evidence: Baris error menyebut idempotency file dan batas body multipart “implemented”, tetapi route Incoming saat ini masih memvalidasi JSON (`incoming.route.ts:31-38`) dan hash create belum mencakup file (`incoming.service.ts:553-566`). Tabel perubahan kontrak pada `api.md:52-54` masih berstatus PENDING.
  fix: Tandai perluasan tersebut sebagai planned sampai implementasi tersedia.

Coverage:
- Files: lima dokumen target dibaca; instruksi AGENTS.md, CLAUDE.md, `docs/product-context.md`, discovery, module-documentation, rule catalogs backend/frontend, UI design, testing policy, serta source yang disebut di temuan diperiksa.
- Idempotency: found — API menetapkan key, hash payload dan file, replay; siklus key per dialog belum dijelaskan (`api.md:23-24`, `flow.md:35-50`).
- Race conditions: found — flow menetapkan lock untuk delete dan receive; invariant tanpa constraint database menjadi F3 (`flow.md:54-62`, `data.md:58-60`).
- N+1: not found — detail memakai relasi attachment dalam satu query; coverage mengambil batch (`incoming.service.ts:144-180`, `330-346`).
- A01 Access control / API1 / API5 / API7: found — ketidaksesuaian izin dan scope Purchase menjadi F1; tidak ada URL dari input pengguna.
- A02 Misconfiguration / API8: found — batas total multipart belum ditentukan; F2.
- A03 Supply chain: n/a — tidak ada perubahan dependency.
- A04 Cryptography: not found — tidak ada perubahan token, secret, atau penyimpanan credential.
- A05 Injection: not found — dokumen tidak merencanakan SQL baru atau render HTML.
- A06 Insecure design / API6: found — status CANCELLED bertentangan dan invariant SJ perlu pengamanan; F3–F4.
- A07 Authentication / API2: n/a — autentikasi tidak berubah.
- A08 Data integrity: found — audit event dan transaksi direncanakan; invariant tanpa constraint database menjadi F3.
- A09 Logging and alerting: not found — audit event direncanakan; alerting tidak berubah.
- A10 Exceptional conditions: not found — alur error validasi dan kegagalan transaksi didokumentasikan.
- API3 Object properties: not found — owner berasal dari path; payload divalidasi.
- API4 Resource consumption: found — ukuran total multipart tidak ditetapkan; F2.
- API9 Inventory: not found — semua endpoint yang disentuh tercantum dan punya consumer.
- API10 Third-party APIs: n/a — tidak ada API pihak ketiga baru.

Limitations: `RTK.md` yang dirujuk AGENTS.md tidak tersedia. Tidak menjalankan test atau gate sesuai instruksi; review mencakup desain dan source terpilih saja.

## Dispositions

- F1: accepted. The Actors table and the permission matrix now agree: three columns, add after
  the receive needs `qc:incoming:create`, and every action needs the Purchase category read key
  (`attachment.service.ts:72-76`).
- F2: accepted. The create has a `bodyLimit` of 100 MiB plus overhead and a total file limit of
  100 MB (`api.md` → Create request). New ASSUMPTION A5 for the start bundle.
- F3: accepted. `qc_incomings.sj_document_required` plus a deferred constraint trigger back the
  rule (`data.md` → Data rules). Arrivals saved before the change keep `false`.
- F4: accepted. A cancelled arrival refuses upload and delete on the server, as the screen
  already does (`incoming-detail.tsx:73`). New ASSUMPTION A6 for the start bundle.
- F5: accepted. The extended error rows are `planned`.
- Coverage note (idempotency key per dialog): `ui.md` now states one key per dialog open (FS10).

Business rules touched: BR9 gained the per-save limits (5 files from user answer D2; 100 MB is
ASSUMPTION A5). BR6 and BR7 are unchanged; the cancelled status is ASSUMPTION A6.

## Candidate lessons

- L202: a design names the database constraint of each invariant (F3).
- L203: one permission or status rule reads the same in README, `ui.md`, and `flow.md`; changed
  behavior is `planned` (F1, F4, F5).
- L204: a multipart endpoint states its total body limit (F2).
