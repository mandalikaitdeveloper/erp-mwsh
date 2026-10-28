# Design review r26 — wo-single-approval

Reviewed commit: 16c0f259 · Reviewer: codex-cli 0.163.0 · Model: gpt-6.1-sol · Effort: high · Mode: read-only

Verdict: REVISE
Summary: [Certain] Dua temuan medium dan enam low tersisa pada `16c0f259`. Perbaikan r25 sudah tercantum, tetapi pelestarian alasan melalui editor dan verifikasi konkurensi bulk belum lengkap. Keputusan pengguna dan penolakan r6 tetap dihormati.

Findings:

- id: F1
  severity: medium
  rule: H04, FD01, FQ01
  path: docs/modules/purchase/wo-single-approval/README.md:133
  evidence: AC30 melindungi alasan melalui candidate rebuild, tetapi melewatkan editor biasa. API:103 menempatkan alasan dalam `item_extras`. Editor membaca `item.manual_reason` (`apps/web/src/features/purchase/po/components/form/po-editor-defaults.ts:42`), lalu mengirim null jika kosong (`po-form-payload.ts:55`). Tanpa penyesuaian consumer, buka editor → ubah catatan → simpan dapat menghapus alasan tersimpan.
  fix: Masukkan pemuatan alasan dari `item_extras` ke default form dalam scope. Tambahkan AC buka ulang → edit field lain → simpan → alasan tetap tersimpan.

- id: F2
  severity: medium
  rule: T07, D12, D14
  path: docs/modules/purchase/wo-single-approval/README.md:109
  evidence: AC bulk menguji sukses, versi stale, scope, dan klasifikasi error. Tidak ada kriteria konkurensi bulk. AC14–AC16 menguji konflik charge dan keputusan PO, bukan bulk WO. Padahal flow:158–159 menjamin keamanan bulk melawan single-row dan bulk lain.
  fix: Tambahkan kriteria race untuk dua bulk dengan WO beririsan, single-row melawan bulk, dan finalisasi periode melawan bulk. Pastikan satu transisi serta satu history APPROVED per WO.

- id: F3
  severity: low
  rule: H01, E01
  path: docs/modules/purchase/wo-single-approval/api.md:61
  evidence: Tabel error masih tidak cocok sepenuhnya. Perubahan kurs saja tidak mencari snapshot (`amend.service.ts:75–80`), sehingga kondisi baris 61 terlalu luas. Replace juga menghasilkan 404 supplier (`po.service.ts:1742–1743`); create/replace menghasilkan 404 WO (`purchase-order.shared.ts:551–552`). Keduanya belum dicantumkan sesuai kondisi tersebut. Submit juga mempertahankan guard bulan tertutup (`approval.service.ts:34`), yang belum masuk urutan error flow:77–80.
  fix: Batasi error snapshot amend pada perubahan mata uang tanpa kurs kesepakatan. Lengkapi kondisi 404 dan urutan guard existing yang dipertahankan.

- id: F4
  severity: low
  rule: T01
  path: docs/modules/purchase/wo-single-approval/README.md:136
  evidence: AC33 mewajibkan amend `vat_exempt=true` berhasil, tetapi tidak menetapkan nilai awal flag. PO tanpa INPUT_VAT dapat sudah memiliki `vat_exempt=true`. Request tersebut tidak mengubah apa pun, sedangkan guard no-change tetap berlaku (`amend.service.ts:178–179`).
  fix: Tetapkan nilai awal flag false pada skenario sukses. Pisahkan skenario pengiriman ulang nilai yang sama dan pertahankan aturan no-change.

- id: F5
  severity: low
  rule: "-"
  path: docs/modules/purchase/wo-single-approval/flow.md:10
  evidence: Panah DRAFT → DRAFT menyatakan “extra manual qty needs reason”. BR6 dan AC7 menetapkan alasan diperiksa saat submit/approve; penyimpanan draft tanpa alasan tetap berhasil. Diagram masih menyiratkan validasi saat edit/save.
  fix: Ubah label menjadi edit quantity. Letakkan kewajiban alasan pada completeness gate.

- id: F6
  severity: low
  rule: "-"
  path: docs/modules/purchase/wo-single-approval/README.md:59
  evidence: Status aktor Approver menyatakan “hidden when off” tanpa pengecualian. BR4, AC21, dan ui.md:56–58 mempertahankan kontrol keputusan untuk PO PENDING_APPROVAL ketika flag off.
  fix: Nyatakan kontrol disembunyikan ketika flag off dan tidak ada PO pending yang relevan.

- id: F7
  severity: low
  rule: "-"
  path: docs/modules/purchase/wo-single-approval/api.md:111
  evidence: Baris `amend_choice_changes` terpisah dari tabel oleh paragraf pada baris 105–109, sehingga bukan lagi baris tabel Markdown. Selain itu, `data.md:12` memakai pipe tanpa escape dalam `<submit|approve>`, yang memecah kolom definisi model.
  fix: Pindahkan `amend_choice_changes` ke tabel response. Escape pipe pada format scope atau tulis alternatif tanpa pipe.

- id: F8
  severity: low
  rule: H06, S24
  path: docs/modules/purchase/wo-single-approval/api.md:144
  evidence: Scope Postman hanya menambah bulk dan settings. Request existing “Approve PO” belum mempunyai `idempotency_key` (`apps/api/docs/postman/erp-flamboyan.postman_collection.json:11734`), sehingga contoh tersebut akan menghasilkan 400 setelah perubahan. Permission amend dan contoh flag juga berubah.
  fix: Sertakan pembaruan request existing, permission descriptions, contoh flags, serta error submit/approve dalam scope Postman.

Coverage: Kelima dokumen target dibaca penuh. Diperiksa: AGENTS.md, CLAUDE.md, product context, purchase approval hierarchy, legacy business-flow §§2/4/5/6, seluruh laporan dan disposisi r1–r25, katalog BE/FE, checklist review/security/auth, serta aturan UI relevan. Semua klaim Codebase findings dicocokkan dengan source yang dirujuk. Seluruh endpoint API dicocokkan dengan AC20 dan tabel error. Flag, permission, status, error, serta rollout dicari lintas lima dokumen.

- Idempotency: not found; scope actor, unique constraint, hash, respons tersimpan, replay, dan siklus key diperiksa.
- Race conditions: found F2; lock order, trigger, dan AC14–AC16 diperiksa.
- N+1: not found; bulk set-based dan reservasi batch diperiksa secara manual.
- A01 Access control / API1 / API5 / API7: not found; permission, scope, dan pengecualian SoD diperiksa; tanpa URL outbound baru.
- A02 Misconfiguration / API8: not found; env flag dan rollout stop-start konsisten.
- A03 Supply chain: n/a; tanpa perubahan dependency.
- A04 Cryptography: n/a; tanpa perubahan kriptografi.
- A05 Injection: not found pada rancangan; pola SQL dan escaping print existing diperiksa.
- A06 Insecure design / API6: found F1–F2; self-publish tetap risiko yang diterima pengguna.
- A07 Authentication / API2: n/a; autentikasi tidak berubah.
- A08 Data integrity: found F1; transaksi dan history diperiksa.
- A09 Logging and alerting: not found; audit amend dan pengecualian log replay diperiksa; alerting tidak berubah.
- A10 Exceptional conditions: found F3–F4.
- API3 Object properties: found F1; kompatibilitas response strict diperiksa.
- API4 Resource consumption: not found; batas 100 dan query batch diperiksa.
- API9 Inventory: found F8.
- API10 Third-party APIs: n/a; tanpa integrasi eksternal baru.

Limitations: Implementasi rancangan dan topologi deployment belum diverifikasi. RTK.md dan CodeGraph MCP tidak tersedia; bukti kode diperiksa langsung. Tidak mengubah file atau menjalankan tes/gate. HEAD cocok dengan target; worktree bersih.


## Dispositions

All 8 checked against the code; all accepted.
- F1: the web editor defaults read `item_extras` (today `po-editor-defaults.ts:42` reads an absent field and `po-form-payload.ts:55` sends null); scope and AC36.
- F2 (T07): AC37 bulk race tests (bulk vs bulk, single vs bulk, finalize vs bulk).
- F3: amend snapshot row narrowed (rate-only change reads no snapshot, `amend.service.ts:75-80`); replace supplier 404, WO 404, closed-month 422 added; closed month in the flow error order.
- F4: AC33 starts from `vat_exempt = false`; the same-value amend stays "Tidak ada perubahan".
- F5: the flow edge says "edit quantity"; the reason sits on the gate edge.
- F6: Approver status names the pending exception.
- F7: `amend_choice_changes` moved into the response table; the pipe in data.md removed.
- F8: Postman scope covers existing submit/approve requests, flag examples, new error examples, and keys.
Self-check: grep for the replaced phrases and a table-row closure check over the five files.
