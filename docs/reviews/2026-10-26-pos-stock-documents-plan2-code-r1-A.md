# CODE review r1 — POS stock documents plan 2, slice A (branch feature/pos-stock-documents-plan2)

Reviewer: Codex CLI `gpt-6.1-sol`, effort medium, `codex exec -s read-only` (user roster choice). Builder: Claude Code (claude-opus-5-5). Reviewed commit: `5e556610` (base `79e860fe`). Slice A: 26 files (`/tmp/pos-stock-documents-plan2/sliceA.txt`).

Verdict: REVISE
Summary: [Certain] Slice A memiliki satu temuan medium dan tiga temuan low. Replay, pemeriksaan tanda, batas periode, dan urutan lock utama sesuai desain.

Findings:
- id: F1
  severity: medium
  rule: D14, E03, BR5
  path: apps/api/src/modules/application/integration-client/integration-client.service.ts:116
  evidence: Lookup awal memasukkan outlet di trash. Jika clean menghapus outlet sebelum query lock selesai, `locked` kosong. Pemeriksaan pada baris 120 melewatkannya, lalu `createMany` memakai ID yang sudah hilang. P2003 tidak dipetakan sehingga respons menjadi 500, padahal BR5 menetapkan 404. Penghapusan tersebut tersedia melalui apps/api/src/modules/application/outlet/outlet.service.ts:251.
  fix: Setelah lock, pastikan seluruh addedIds masih ditemukan. Kembalikan NotFoundError untuk ID yang hilang. Tambahkan tes race penghapusan outlet saat save menunggu lock.

- id: F2
  severity: low
  rule: S02, BR18
  path: apps/api/src/modules/application/integration-client/integration-client.controller.ts:17
  evidence: Ringkasan menempatkan lima kode tambahan sebelum jumlah outlet yang dihapus. Lima kode sepanjang 50 karakter sudah melebihi batas deskripsi. Pemotongan di apps/api/src/lib/activity-logger.ts:6 menghilangkan jumlah penghapusan, sehingga ringkasan tidak lagi memuat kedua hitungan.
  fix: Tempatkan kedua hitungan sebelum daftar kode. Batasi panjang cuplikan berdasarkan sisa ruang 255 karakter. Uji penggantian outlet dengan kode sepanjang batas.

- id: F3
  severity: low
  rule: T02, backend-auth checklist C
  path: apps/api/src/test/integration-client/integration-client.routes.test.ts:135
  evidence: Tes PUT assignment hanya memakai token manage. Tidak ada pengujian PUT tanpa token atau dengan token read-only. Menghapus requirePerm pada PUT tidak menggagalkan tes ini. Pengujian otorisasi sebelumnya pada baris 32 hanya mencakup GET collection dan POST create.
  fix: Tambahkan PUT tanpa token → 401 dan PUT dengan token read-only → 403. Pastikan assignment tetap sama setelah keduanya.

- id: F4
  severity: low
  rule: D02, S22
  path: apps/api/src/modules/application/integration-client/integration-client.service.ts:248
  evidence: Pencarian baru memakai contains insensitive pada code dan name, termasuk dalam count. Model Outlet tidak memiliki indeks trigram. Indeks sebelumnya dihapus oleh migration 20260715044510_remove_account_deleted_at. Dengan demikian, batas take tidak membatasi pemindaian pencarian.
  fix: Tambahkan indeks GIN trigram untuk kedua kolom melalui migration baru. Deklarasikan indeks dalam schema.prisma sesuai D02.

Coverage: Membuka seluruh 26 file dalam sliceA.txt, termasuk semua tes. Memeriksa bagian perubahan Prisma dan OpenAPI generated. Membaca AGENTS.md, CLAUDE.md, product context, kelima module docs, seluruh plan, N1–N10, requirement map, ledger, dan kedua security record. Mencocokkan SOP decisions dengan katalog backend dan testing policy. Memeriksa implementasi serta tes T1–T6 dan T10; T7–T9 hanya diperiksa pada batas primitive dan lock terkait.

### Coverage (owasp.md)

- Idempotency: not found: replay, conflict, scope per client, unique constraints, transaksi efek, dan tes paralel diperiksa.
- Race conditions: found: F1. Lock client, outlet, FG, dan pembacaan assignment setelah lock diperiksa.
- N+1: not found: assignment memakai operasi batch; detail dan options tidak menjalankan query per outlet.
- A01 Access control / API1 / API5 / API7: not found pada implementasi permission dan scope; kekurangan tes dicatat sebagai F3. Tenant isolation n/a menurut S09; tidak ada URL outbound baru.
- A02 Misconfiguration / API8: not found: tidak ada perubahan CORS atau headers; batas body stock-document tetap terpasang.
- A03 Supply chain: n/a: tidak ada perubahan dependency.
- A04 Cryptography: n/a: tidak ada perubahan algoritma atau penyimpanan credential.
- A05 Injection: not found: SQL memakai parameter dan tagged template; pencarian memakai Prisma.
- A06 Insecure design / API6: not found: partial unique membatasi kepemilikan outlet; tanda dan periode dihitung server; limiter integrasi tetap terpasang.
- A07 Authentication / API2: not found: pemisahan identitas tetap berlaku; tes stock-document mencakup credential salah, revoked, dan suspended.
- A08 Data integrity: not found: assignment berakhir melalui removed_at; FK Restrict menjaga sejarah; posting tetap atomik.
- A09 Logging and alerting: found: F2. Tidak ada perubahan alerting atau pencatatan secret.
- A10 Exceptional conditions: found: F1 menghasilkan error FK yang tidak dipetakan.
- API3 Object properties: not found: kontrak kanonis di @erp/shared, backend melakukan re-export, respons memakai proyeksi DTO.
- API4 Resource consumption: found: F4. Batas 500 outlet, take 100, panjang search, dan 200 baris dokumen diperiksa.
- API9 Inventory: not found: teks OpenAPI generated sesuai perubahan generator; route options mendahului /:code.
- API10 Third-party APIs: n/a: tidak ada konsumsi API eksternal baru.

Limitations: Tidak menjalankan tes, gate, git, atau perubahan file. Temuan race berasal dari penelusuran statis. Bukti eksekusi berasal dari ledger builder. Slice B dan frontend tidak ditinjau penuh. Keputusan serta risiko yang sudah diterima tidak dilaporkan ulang.

## Dispositions

The user accepted the proposed dispositions on 2026-10-26. Fixes in `ea328331`; each test failed first, then passed.

- F1: accept. Confirmed by reading: `applyStockOutlets` reads the desired outlets without `deleted_at`, then locks them; a clean that hard-deletes a trashed outlet in between leaves it out of `locked`, and `createMany` fails with P2003 (500). Fix: after the lock, answer 404 for every added id that the lock did not return; a held-lock test (holder locks the trashed outlet, the save waits, the holder deletes it) fails first with P2003.
- F2: accept. `outletSummary` puts the codes of the added side before the removed count; the 255-character truncation can cut the removed count. Fix: write both counts first, then the codes; a route test with 50-character codes.
- F3: accept. Add PUT 401 and PUT 403 (read-only token) with `stock_outlet_slugs`, and check that the assignment does not change.
- F4: reject for this branch, with evidence. The outlet list runs the same `contains` search on `code` and `name` (`apps/api/src/modules/application/outlet/outlet.service.ts:104-105`). The trigram indexes `outlets_code_trgm` and `outlets_name_trgm` (created in `20260708062748_outlet_crud`) were dropped by schema drift in `20260715044510_remove_account_deleted_at`, together with `warehouses_name_trgm`. That is a pre-existing defect of the outlet and warehouse modules; its fix is a migration outside this change. Proposed as a separate task.
