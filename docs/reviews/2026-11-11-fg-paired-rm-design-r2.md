# FG paired RM link — DESIGN review r2

- Reviewed commit: f73220d9
- Reviewer: Codex CLI 0.167.0, gpt-6-luna, effort high, `codex exec -s read-only`
- Author: Claude Code (claude-opus-5-5)

## Reviewer reply

Verdict: REVISE  
Summary: [Certain] Perbaikan r1 sudah tercermin dalam desain, tetapi aturan kesamaan unit hanya berlaku saat pairing dan dapat gugur lewat edit atau import berikutnya. Desain juga membuka detail RM tanpa izin baca dan memasukkan kode pengguna ke pesan activity log tanpa sanitasi.

Findings:
- id: F1
  severity: high
  rule: D13
  path: docs/modules/inventory/fg/README.md:74
  evidence: P2 memeriksa unit dan `is_others` saat link. Namun edit FG masih dapat mengubah unit (`apps/api/src/modules/application/inventory/fg/fg.service.ts:380-396`), edit RM dapat mengubah unit atau `is_others` (`apps/api/src/modules/application/inventory/rm/rm.service.ts:206-224`), dan import RM dapat mengubah keduanya (`apps/api/src/modules/application/inventory/rm/import/bulk/bulk.upsert.ts:143-149`). Skenario: pasangkan FG dan RM berunit pcs, lalu ubah salah satu unit menjadi kg; QC handover tetap memindahkan RM dan FG dengan rasio 1:1.
  fix: Tetapkan aturan yang mempertahankan pasangan setelah dibuat. Tolak perubahan unit yang membuat pasangan berbeda dan perubahan RM menjadi `is_others`, termasuk lewat edit dan import. Tambahkan skenario acceptance dan abuse untuk perubahan setelah pairing.

- id: F2
  severity: medium
  rule: H04
  path: docs/modules/inventory/fg/api.md:43-54
  evidence: API mengizinkan mode `NEW` tanpa `inventory:rm:read`, dan UI tetap menampilkan **Buat RM dari FG** tanpa izin itu (`ui.md:75`). Jika barcode sudah dipakai, respons `RM_BARCODE_TAKEN` mengungkap slug, nama, dan status Trash RM (`api.md:54`). Skenario: pengguna tanpa izin baca mengirim mode `NEW` dan menerima identitas RM yang sudah ada.
  fix: Pertahankan aksi create tanpa izin baca, tetapi hilangkan identitas RM dari detail error untuk pemanggil tanpa `inventory:rm:read`; atau wajibkan izin baca sebelum mengirim detail tersebut.

- id: F3
  severity: medium
  rule: S26
  path: docs/modules/inventory/fg/api.md:60
  evidence: Pesan activity log menginterpolasi FG code dan RM barcode. Skema FG hanya melarang karakter tertentu di awal kode (`packages/shared/src/inventory/fg/fg.schema.ts:7-10`), sedangkan barcode RM mengizinkan karakter kontrol internal (`packages/shared/src/inventory/rm/rm.schema.ts:43`). Skenario: kode berisi CR/LF internal membuat isi activity log tampak seperti beberapa entri atau memalsukan batas pesan.
  fix: Jangan interpolasi kode atau barcode mentah ke pesan log. Hilangkan karakter kontrol sebelum mencatat, atau gunakan metadata terstruktur bila helper mendukungnya.

- id: F4
  severity: low
  rule: -
  path: docs/modules/inventory/fg/ui.md:70
  evidence: AC8 mengharuskan RM dengan barcode yang sama selalu diusulkan. Namun picker hanya meminta halaman pertama dengan `take: 50` (`apps/web/src/features/inventory/rm/components/rm-picker.tsx:66-69`); pencarian RM memakai `contains` pada barcode serta nama, unit, kategori, dan supplier (`apps/api/src/modules/application/inventory/rm/rm.service.ts:88-94`). Skenario: lebih dari 50 RM cocok dengan pencarian dan RM barcode tepat berada setelah 50 hasil yang diurutkan berdasarkan nama; proposal tidak muncul.
  fix: Sediakan filter barcode tepat dengan `paired=false` untuk proposal, atau pastikan pencarian mengambil hasil tepat tanpa bergantung pada halaman pertama.

Coverage: Membaca `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`, diff dan review r1, kelima dokumen FG, kode serta skema yang disebutkan dalam permintaan, dokumen anchor group dan QC handover, `docs/DESIGN.md`, katalog backend/frontend, dan checklist review serta auth. Fokus desain mencakup unit, permission, idempotency, race, N+1, cache/sync, acceptance criteria, SOP decisions, dan caller edit/import. Detail OWASP:

### Coverage (owasp.md)
- Idempotency: n/a — pairing mengubah master data; replay yang dijelaskan mengembalikan 409 dan constraint unik mencegah pasangan kedua.
- Race conditions: found — F1; invariant unit dan `is_others` dapat berubah melalui writer lain setelah pairing.
- N+1: not found — pairing satu FG dan picker memakai satu query daftar RM berpaginasi; tidak ada pekerjaan per baris.
- A01 Access control / API1 / API5 / API7: found — F2; error create tanpa izin baca membocorkan identitas RM. Tenant n/a karena ERP tidak memiliki tenant; tidak ada URL yang diambil.
- A02 Misconfiguration / API8: n/a — tidak ada konfigurasi, CORS, atau security headers yang diubah.
- A03 Supply chain: n/a — tidak ada dependency baru.
- A04 Cryptography: n/a — tidak ada token, secret, atau kriptografi baru.
- A05 Injection: found — F3; nilai kode/barcode yang dapat memuat karakter kontrol masuk ke pesan activity log.
- A06 Insecure design / API6: found — F1; pairing dapat menjadi tidak valid setelah edit/import.
- A07 Authentication / API2: not found — desain memakai route aplikasi dan permission; tidak mengubah autentikasi atau token.
- A08 Data integrity: found — F1; mutasi setelah pairing dapat membuat satuan konversi QC salah.
- A09 Logging and alerting: found — F3; pesan log menginterpolasi nilai pengguna tanpa sanitasi.
- A10 Exceptional conditions: not found — deadlock dan serialization failure ditetapkan menjadi 409 tanpa perubahan parsial.
- API3 Object properties: found — F2; detail RM masuk ke error response tanpa izin baca.
- API4 Resource consumption: not found — query RM tetap memakai batas pagination; tidak ada komputasi atau array tak terbatas yang ditambahkan.
- API9 Inventory: n/a — tidak ada route publik atau integration route baru.
- API10 Third-party APIs: n/a — desain memakai sinkronisasi Sheets yang sudah ada; tidak menambah konsumsi API baru.

Limitations: Review hanya mencakup tahap DESIGN dan bukti pada diff serta potongan kode relevan. Saya tidak menjalankan tes, gate, atau perintah git sesuai instruksi.
## Dispositions

- F1 (high): accepted after a user decision (2026-11-11: "Guard di fitur ini"). Verified the unit writers: `fg.service.ts:380-396`, `rm.service.ts:206-224`, `rm/import/bulk/bulk.upsert.ts:143-149`, and also `fg/import/bulk/bulk.upsert.ts:100`. Added P11 (pair invariant for every pair, also builder pairs) and P12 (422 `PAIR_UNIT_LOCKED` on FG and RM edit; a row error in both import previews, checked again at execute), AC14, AC15, AB17, the D13 SOP row, the api.md and ui.md sections, and the data.md note.
- F2 (medium): accepted. `RM_BARCODE_TAKEN` names the RM only for a caller with `inventory:rm:read` (api.md, H04 SOP row, AB18).
- F3 (medium): accepted. Verified `activity-logger.ts:6-9` only truncates. The pair log removes control characters from the code and the barcode (api.md, S26 SOP row, AB19).
- F4 (low): accepted. Verified `rm-picker.tsx:66-69` and the `contains` search. `QueryRMSchema` adds an exact `barcode` filter; the proposal uses it (api.md, ui.md).
