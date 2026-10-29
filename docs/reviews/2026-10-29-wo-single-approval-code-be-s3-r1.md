# CODE review be r1 — wo-single-approval, slice s3-tests

Reviewed commit: c2ededc3 (worktree ERP-FLAMBOYAN-wosa-be) · Reviewer: codex-cli 0.165.0 `exec -s read-only` · Model: gpt-6.1-sol · Effort: medium · Mode: read-only

## Reviewer reply (verbatim)

Verdict: REVISE
Summary: [Certain] Review CODE `c2ededc3`, slice be s3: tiga temuan medium dan dua low. Tes mencakup auth dan idempotensi, tetapi sebagian tes race dapat lolos tanpa membuktikan jaminan concurrency.

Findings:

- id: F1
  severity: medium
  rule: T07, AC37
  path: apps/api/src/test/purchase/po/candidates/candidates.bulk-approve.test.ts:161
  evidence: Tes single approve melawan bulk hanya menghitung satu keberhasilan dan satu change row. Alasan kegagalan tidak diperiksa. Jika PostgreSQL membatalkan single approve karena deadlock sementara bulk berhasil, seluruh assertion tetap lolos. Jika bulk melempar error internal sementara single berhasil, tes juga lolos.
  fix: Periksa setiap hasil gagal. Izinkan hanya konflik versi/status yang didokumentasikan; tolak deadlock dan error internal.

- id: F2
  severity: medium
  rule: D14, T07, BR18, AC41
  path: apps/api/src/test/purchase/po/candidates/candidates.bulk-approve.test.ts:224
  evidence: Writer-first memakai transaksi SQL buatan yang mengambil lock sendiri, bukan empat writer nyata AC41. Bulk-first pada baris 247 selesai sebelum writer dimulai. Helper `supplier-category-lock.fixture.ts:16` menahan lock exclusive, sehingga writer shared yang salah tetap terlihat menunggu dan lolos. Tes “two bulk calls hold the shared lock together” hanya memeriksa jumlah keberhasilan; serialisasi exclusive juga lolos.
  fix: Jalankan bulk melawan supplier update, deactivation, import chunk, dan preferred-link writer nyata. Tahan transaksi pada kedua urutan. Buktikan writer exclusive, bulk shared, serta hasil kategori setelah commit.

- id: F3
  severity: medium
  rule: T03, T07, AC43
  path: apps/api/src/test/purchase/po/candidates/candidates.bulk-approve.test.ts:301
  evidence: Kedua skenario AC43 hanya memakai `Promise.allSettled`, tanpa barrier atau held-lock. `submitCompleteDraft` juga menjalankan beberapa query fixture sebelum submit dimulai. Create/replace dapat selesai sebelum submit mencapai lock terkait. Regresi urutan lock yang diperbaiki `d76404e3` dapat lolos karena jadwal eksekusi tersebut. Tes advisory lock pada baris 331 hanya membuktikan lock diambil sebelum row lock.
  fix: Lengkapi fixture sebelum race. Paksa interleaving yang membentuk siklus lama melalui held-lock/barrier. Buktikan tes gagal pada urutan lama dan lolos pada perbaikan.

- id: F4
  severity: low
  rule: T06
  path: apps/api/src/test/inventory/supplier-category-lock.test.ts:35
  evidence: `cleanup()` memanggil `resetDatabase()` sebelum setiap tes dan setelah suite. Helper tersebut menghapus seluruh PO, inventory, account, dan fixture lain tanpa scope (`setup.ts:23–99`). Fixture yang bukan milik suite ikut terhapus.
  fix: Bersihkan hanya supplier, RM, FG, recipe, dan referensi milik prefix suite. Serahkan reset global kepada preload.

- id: F5
  severity: low
  rule: T06
  path: apps/api/src/test/purchase/po/settings/settings.routes.test.ts:43
  evidence: Tes default mengharuskan `process.env.PURCHASE_PO_APPROVAL_ENABLED` undefined. Konfigurasi valid `PURCHASE_PO_APPROVAL_ENABLED=true`, seperti `.env.example:100`, langsung menggagalkan tes meskipun perilaku aplikasi benar.
  fix: Uji default melalui konfigurasi terisolasi dengan variabel sengaja dihilangkan. Jangan bergantung pada environment runner.

Coverage: Seluruh 24 file dalam `/tmp/wosa-review/be-s3.txt` dibaca, satu file per command, maksimal 150 baris. Hash blob semuanya cocok dengan indeks target diff tersimpan. Dibaca: AGENTS.md, CLAUDE.md, product context, lima module docs, seluruh plan, katalog G/C/A/E/D/H/S/J/T, checklist review/security/auth, dan testing policy. SOP decisions diperiksa, termasuk pengecualian SoD yang disetujui dan kontrak bertahap N7.

### Coverage (owasp.md)

- Idempotency: not found: tes submit/approve mencakup replay, konflik payload, paralel, scope actor, dan tanpa log kedua.
- Race conditions: found: F1–F3. Tes WO reservation, publish, FG delete, dan trigger juga diperiksa.
- N+1: not found: tes jumlah query detail 1/3 baris dan approval 1/30 baris diperiksa. Audit produksi penuh berada di slice lain.
- A01 Access control / API1 / API5 / API7: not found: tes 401/403, kategori asing, bulk `NOT_FOUND`, dan SoD diperiksa. Tenant isolation n/a, S09.
- A02 Misconfiguration / API8: found: F5 pada konfigurasi tes. CORS/header produksi di luar slice.
- A03 Supply chain: n/a: slice tidak mengubah dependency.
- A04 Cryptography: not found: fixture memakai `encryptAccess`; tidak ditemukan kredensial nyata. Implementasi kriptografi di luar slice.
- A05 Injection: not found: SQL fixture memakai parameter atau konstanta. Tidak ada input eksternal pada SQL dinamis migration test.
- A06 Insecure design / API6: found: celah pembuktian race F1–F3. AB1–AB7 diperiksa; self-publish merupakan risiko diterima.
- A07 Authentication / API2: not found: tes tanpa token dan token non-system tersedia. Login/refresh tidak diubah dalam slice.
- A08 Data integrity: found: F1–F3; assertion status, version, numbering, dan change rows diperiksa.
- A09 Logging and alerting: not found: assertion log mutation dan suppression replay diperiksa. Truncation bulk log merupakan accepted low dari security review.
- A10 Exceptional conditions: found: F1 menerima kegagalan yang tidak diklasifikasikan.
- API3 Object properties: not found: parsing response canonical, flags, `item_extras`, dan amend audit diperiksa.
- API4 Resource consumption: not found: tes bulk 101 baris, array kosong, duplicate ID, dan batas pagination diperiksa.
- API9 Inventory: not found: path tes dicocokkan dengan api.md. Pembaruan Postman merupakan T16, di luar scope.
- API10 Third-party APIs: n/a: slice tidak menambah konsumsi API pihak ketiga.

Limitations: Tes, gate, dan git tidak dijalankan sesuai instruksi. Temuan berdasarkan pembacaan statis; skenario regresi tidak dieksekusi. `RTK.md` tidak tersedia. Review ini tidak menyetujui slice produksi, T11–T18, CI, atau kesiapan merge.


## Dispositions (author; the user asked to fix every finding, 2026-10-29)

- F1 (medium, T07, AC37) — **accepted.** `candidates.bulk-approve.test.ts` "single-row approve against bulk on one WO" now
  requires bulk to resolve (a row conflict is a FAILED row, never a throw) and classifies the loser: bulk lost →
  `STALE_RM_WORK_ORDER` or `NOT_DRAFT`; single lost → its documented version or status error, never a deadlock. 5 of 5 runs pass.
- F2 (medium, D14, T07, BR18, AC41) — **accepted.** New tests with the real writers (`SupplierService.update` of `source`,
  `SupplierService.softDelete`, `rmService.update` of the preferred link), each in both orders (writer queued first →
  `NOT_FOUND`; bulk queued first → `APPROVED`, writer commits after). New test "bulk runs while another transaction holds
  SUPPLIER_CATEGORY shared": RED with an exclusive lock in bulk (`Received: "waited"`), GREEN with the shared lock; the
  service file was restored and its diff is empty. The supplier import worker kind is covered by
  `src/test/suppliers/supplier-category-lock.test.ts` (waits for the lock first); not repeated here.
- F3 (medium, T03, T07, AC43) — **accepted.** New deterministic test "draft replace of one supplier does not wait on another
  supplier's row that sells the same RM" (held supplier row lock, no `Promise.allSettled` timing). RED with the old
  `lockDraftResources` from before `d76404e3` (`Received: "waited"`), GREEN with the fix; the service file was restored.
  The two `allSettled` scenarios stay as smoke tests.
- F4 (low, T06) — **accepted.** `src/test/inventory/supplier-category-lock.test.ts` no longer calls `resetDatabase()`; it deletes
  only rows with its `prefix` or `runId` in FK order (supplier materials, recipe items, recipes, RMs, FG, suppliers, RM
  categories, units). Shared lookups the builder reuses (unit PCS, size 100) stay. 4/4 twice.
- F5 (low, T06) — **accepted.** `settings.routes.test.ts` checks the default on an isolated `cleanEnv({}, …)` spec with the
  same validator; it passes with and without `PURCHASE_PO_APPROVAL_ENABLED=true` in the runner environment.

Verification after all fixes: `typecheck:heap` clean; `check:conventions` 0/0; `check:arch` 23/23;
`src/test/{purchase,suppliers,inventory}` 2105/2105.
