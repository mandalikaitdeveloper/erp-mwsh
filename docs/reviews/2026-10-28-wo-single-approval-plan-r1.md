# Plan review r1 — wo-single-approval

Reviewed commit: c3cc8517 · Reviewer: codex-cli 0.163.0 · Model: gpt-6.1-sol · Effort: high · Mode: read-only

Verdict: REVISE
Summary: [Certain] Rencana memiliki celah kepemilikan transaksi, urutan kontrak, dan verifikasi parsial. Keputusan pengguna serta desain yang disetujui tidak dibuka kembali.

Findings:
- id: F1
  severity: high
  rule: D14, T07
  path: docs/plans/2026-10-28-wo-single-approval.md:26
  evidence: T4 membatasi perubahan inventory pada helper dan bulk upsert. Namun, `inventory/rm/rm.service.ts:197` mengunci RM sebelum memanggil `syncSuppliers` pada baris 224. FG builder juga memanggil helper setelah operasi database (`inventory/fg/builder/builder.service.ts:49–118`). Kedua file pemilik transaksi tidak masuk May write BE. Lock eksklusif dalam helper menghasilkan urutan RM → advisory, berlawanan dengan bulk advisory → RM; deadlock dapat terjadi.
  fix: Tambahkan kedua pemilik transaksi ke T4 dan May write BE. Ambil advisory lock sebagai statement pertama transaksi. Uji melalui pemanggil sebenarnya.

- id: F2
  severity: high
  rule: H06, H07, G13
  path: docs/plans/2026-10-28-wo-single-approval.md:24
  evidence: T2 langsung mewajibkan `idempotency_key`, tetapi Verification menghilangkan typecheck API dan web yang diwajibkan flow §6.2:238–240. Konsumen masih mengirim `{ expected_version }`, misalnya `submit-dialog.tsx:33`, `approve-dialog.tsx:52`, dan `po.service.test.ts:256`. Perbaikannya baru dijadwalkan setelah contract lock, sementara FE bergantung pada T2.
  fix: Rancang tahapan kontrak dan pembaruan konsumen yang memungkinkan contract SHA lolos kedua typecheck. Nyatakan ownership serta dependensinya. Pertahankan pemeriksaan flow §6.2.

- id: F3
  severity: medium
  rule: H04, H06
  path: docs/plans/2026-10-28-wo-single-approval.md:31
  evidence: Mapper response baru diperbarui T9, setelah T5–T8 menjalankan suite PO. T2 sudah menambah field response wajib. Mapper sekarang membangun payload tanpa field tersebut lalu memanggil `ResponsePurchaseOrderSchema.parse(raw)` (`purchase-order.mapper.shared.ts:179–323`). Suite yang membutuhkan response sukses akan gagal sebelum mencapai T9.
  fix: Jadwalkan dukungan awal mapper/detail/list sebelum Verification PO pertama. Pisahkan pengayaan yang membutuhkan gate atau publish ke tugas berikutnya.

- id: F4
  severity: medium
  rule: S11, D03, D14
  path: docs/plans/2026-10-28-wo-single-approval.md:29
  evidence: `data.md:22–25` mewajibkan detail dibangun melalui transaction client sebelum commit. T7 hanya mencantumkan folder approval dan tes. Tidak ada tugas yang secara eksplisit mengubah transaction client `resolveDetail`; fungsi sekarang membaca melalui global `prisma` (`po.service.ts:97–102,176,187,282`). T9 hanya menyebut pemetaan response.
  fix: Jadwalkan perubahan `resolveDetail` beserta seluruh query turunannya sebelum T7. Tambahkan file tersebut dan tes penyimpanan response sebelum commit ke tugas terkait.

- id: F5
  severity: medium
  rule: FA06, FS01
  path: docs/plans/2026-10-28-wo-single-approval.md:37
  evidence: T15 hanya mencantumkan `sidebar.config.ts` untuk inbox gating. Pemilik data dinamis adalah `sidebar-nav.tsx:231–239`; sekarang hanya memasok permission dan pengaturan forecast. File ini tidak masuk tugas maupun May write. Mengubah konfigurasi statis saja tidak memasok flag PO dan keberadaan pending PO untuk BR9/AC21.
  fix: Tambahkan `sidebar-nav.tsx` ke T15 dan ownership FE. Nyatakan sumber query, pembaruan cache, dan tes perubahan visibilitas inbox.

- id: F6
  severity: medium
  rule: T07
  path: docs/plans/2026-10-28-wo-single-approval.md:27
  evidence: AC15 mewajibkan satu held-lock race test untuk enam writer, termasuk draft create (`README.md:120`). T5 hanya menyebut replace/delete/cancel; T6 hanya submit/approve. Tabel pemetaan tidak memiliki pemilik tes draft create. AC43 menguji skenario deadlock berbeda.
  fix: Tambahkan tes draft-create-versus-submit ke Verification tugas BE. Perbarui pemetaan AC15 untuk keenam writer.

- id: F7
  severity: medium
  rule: T02, T03
  path: docs/plans/2026-10-28-wo-single-approval.md:35
  evidence: AC36 hanya dipetakan ke T13 pada track FE. README:141 mewajibkan UI test dan route test untuk notes-only save yang mempertahankan `manual_reason`. Tidak ada Verification BE untuk skenario tersebut; AC30 pada T9 menguji candidate rebuild.
  fix: Tambahkan route regression AC36 ke tugas BE yang menangani read/save reason. Pertahankan UI regression T13 dan perbarui tabel pemetaan.

- id: F8
  severity: medium
  rule: FQ01, FQ03
  path: docs/plans/2026-10-28-wo-single-approval.md:34
  evidence: AC25 mewajibkan logic test shared hook selain tes kedua layar (`README.md:130`). T12 hanya menjalankan `test:ui`; konfigurasi UI mengecualikan hook tests (`vitest.ui.config.ts:10`). Verification T11 menyebut service calls dan lifecycle key, tanpa perilaku hasil parsial shared hook AC25.
  fix: Tambahkan failing-first hook test AC25 ke T11. Jalankan melalui `test:logic`; uji hasil parsial, pesan gagal, dan pembaruan data kedua layar.

- id: F9
  severity: medium
  rule: FS03, FQ01
  path: docs/plans/2026-10-28-wo-single-approval.md:37
  evidence: Bagian print AC30 dipetakan ke T9 BE. T15 mengubah `po-print.ts`, tetapi hanya menjalankan UI tests dan logic test permission-scopes. Renderer test berada di `src/test/purchase/po/components/po-print.test.ts`, yang tidak masuk UI partition. Tidak ada Verification untuk escaping `manual_reason` baru.
  fix: Petakan print AC30 ke T15. Tambahkan failing-first renderer test melalui `test:logic`, termasuk reason berisi HTML berbahaya dan pencocokan item berdasarkan slug.

- id: F10
  severity: medium
  rule: FQ01
  path: docs/plans/2026-10-28-wo-single-approval.md:35
  evidence: T13 mengubah default editor dan payload reason dari `item_extras`, tetapi Verification hanya `test:ui`. Perubahan ini menyentuh pure logic `po-editor-defaults.ts` dan `po-form-payload.ts`, yang disebut README:75. Verification T11 hanya menyebut converter flag, bukan round trip reason.
  fix: Tambahkan failing-first logic tests untuk default reason dan notes-only payload. Cantumkan file tes serta perintah `test:logic` pada T13.

- id: F11
  severity: medium
  rule: A01
  path: docs/plans/2026-10-28-wo-single-approval.md:28
  evidence: T6 merencanakan `completeness.ts`; T7 merencanakan `decision-request.ts`. Keduanya berada dalam `src/modules/**` tanpa suffix yang diizinkan. Regex pada `apps/api/src/test/arch/naming.arch.test.ts:10–20` menolak kedua nama.
  fix: Gunakan suffix sesuai tanggung jawab, misalnya `completeness.utils.ts` dan `decision-request.shared.ts`. Perbarui seluruh referensi rencana.

- id: F12
  severity: low
  rule: -
  path: docs/plans/2026-10-28-wo-single-approval.md:34
  evidence: Kolom Rules T12/T15 menggunakan `FU` dan `FS`; T13/T14 menggunakan `FF`. Itu nama kelompok, bukan rule ID katalog, bertentangan dengan persyaratan review.
  fix: Ganti dengan ID spesifik, misalnya FU01, FU04, FS01, FF01, dan FF02 sesuai lingkup tugas.

- id: F13
  severity: low
  rule: -
  path: docs/plans/2026-10-28-wo-single-approval.md:34
  evidence: Files T12 menyebut seluruh `apps/web/src/test/`, sementara May write FE hanya mengizinkan beberapa subfolder. T13–T15 hanya menulis “tests”, tanpa path. Kepemilikan setiap file tes tidak dapat dicocokkan secara pasti.
  fix: Sebutkan path file atau folder tes yang tepat pada setiap tugas. Selaraskan semuanya dengan May write FE.

Coverage: Lima module docs dibaca penuh; desain dipakai sebagai baseline yang disetujui. Seluruh plan, T1–T17, BR1–BR18, AC1–AC45, AB1–AB7, ownership, dan flow §2/§6/§7 diperiksa. Katalog BE/FE, feature-plan, kebijakan tes, checklist review/security/auth, serta sumber terkait approval, mapper, inventory, sidebar, permission, dan Vitest diperiksa. Tidak ditemukan siklus Depends atau overlap antartrack pada path konkret yang tercantum. Semua tugas FE bergantung secara transitif pada T2. Tidak ada pasted code. Module docs tidak berubah dari `1b5187c3`.

- Idempotency: found — F2/F4; kontrak, penyimpanan response, replay, dan lifecycle key diperiksa.
- Race conditions: found — F1/F6; urutan lock dan cakupan held-lock tests diperiksa.
- N+1: not found — rencana menetapkan bulk set-based, reserved query batched, dan exact API calls.
- A01 Access control / API1 / API5 / API7: not found — category scope, permission baru, dan respons bulk diperiksa; tenant isolation n/a.
- A02 Misconfiguration / API8: not found — env server dan rollout diperiksa.
- A03 Supply chain: n/a — tidak ada perubahan dependency.
- A04 Cryptography: n/a — tidak ada perubahan mekanisme kriptografi.
- A05 Injection: found — F9; verifikasi escaping teks print belum dijadwalkan.
- A06 Insecure design / API6: not found — AB1–AB7 dipetakan; risiko self-publish AB6 diterima pengguna.
- A07 Authentication / API2: not found — rencana mencakup 401/403 seluruh 13 path.
- A08 Data integrity: found — F1/F4/F6; transaksi, history, trigger, dan replay diperiksa.
- A09 Logging and alerting: not found — activity log baru, amend audit, dan replay tanpa log ditetapkan; alerting tidak berubah.
- A10 Exceptional conditions: not found — error order, status, dan kode API dipetakan.
- API3 Object properties: not found — shared schemas, strict nested responses, dan field PO-level diperiksa.
- API4 Resource consumption: not found — batas 100, duplicate rejection, dan operasi batched ditetapkan.
- API9 Inventory: not found — T16 mencakup pembaruan Postman.
- API10 Third-party APIs: n/a — tidak ada perubahan konsumsi API pihak ketiga.

Limitations: Review statis pada `c3cc8517721463f627b7be9923a51ba5ff11de72`. Tidak ada perubahan file, tes, atau gate yang dijalankan. Runtime, database, browser, CI, dan deployment tidak diverifikasi. `RTK.md` yang dirujuk tidak tersedia.


## Dispositions

All 13 checked against the code; all accepted. No business rule changes.
- F1 (high): T4 takes the advisory lock in the transaction owners (`rm.service.ts:197,224`, FG builder `:49-118`, supplier services, both supplier import upserts, RM import upsert), not in the helpers; ownership updated.
- F2 (high): two-step contract (N7). T2 adds `idempotency_key` and the response fields as optional and runs both typechecks (flow §6.2 step 4); T11 makes both dialogs send the key; new T18 makes them required after the `fe` merge.
- F3: T5 first adds the PO-level fields with simple values to the mapper and the detail, list, and approvals mapping; T9 fills computed values.
- F4: T6 gives `resolveDetail` and its queries a transaction client, with a test.
- F5: T15 adds `sidebar-nav.tsx` (data owner) with the settings and approvals-count query.
- F6: T5 adds the draft-create-against-submit race (AC15).
- F7: T9 adds the AC36 route regression.
- F8: T11 tests the shared bulk hook (AC25 logic) with `test:logic`.
- F9: T15 adds `po-print.test.ts` with slug match and HTML escaping; AC30 print maps to T15.
- F10: T13 adds `test:logic` for editor defaults and the notes-only payload.
- F11: file names use approved suffixes: `completeness.utils.ts`, `decision-request.shared.ts`.
- F12: Rules columns use catalog ids.
- F13: every fe task lists exact test folders inside the fe May write paths.
Self-check: grep for the old file names, group-only rule ids, and "tests" without paths; table-row closure check.
