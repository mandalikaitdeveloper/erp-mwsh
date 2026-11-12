# PLAN review r2: fg-import-revive-paired-rm

Reviewed commit: `415774e7c34c0788162cda8578798c452d69f205`
Reviewer: Codex CLI 0.167.0, model `gpt-6-luna`, effort `medium`, `codex exec -s read-only`
Author: Claude Code (claude-opus-5.5)

Review cap 2 reached for the PLAN stage. No round 3; the user decides on the dispositions below.

## Reviewer reply

Verdict: REVISE  
Summary: [Certain] Perbaikan query batch dan keputusan lock race dari r1 sudah memadai. Namun, penghitung dan peringatan restore FG masih bergantung pada pembacaan sebelum lock, sehingga hasil job dapat keliru saat ada restore atau delete bersamaan.

Findings:
- id: F1
  severity: medium
  rule: D14, T07
  path: docs/plans/2026-11-12-fg-import-revive-paired-rm.md:45-46, 66-67
  evidence: Plan mengakui `preExisting` dibaca sebelum lock dan memakai hasil pembacaan terkunci untuk menentukan RM yang dipulihkan. Namun worker tetap menghitung `restored` dan menambahkan peringatan FG dari `preExisting`. Jika restore FG lain terjadi setelah pembacaan itu tetapi sebelum lock import, hasil job dapat melaporkan FG dipulihkan oleh import padahal FG sudah live saat import mengambil lock. Jika delete terjadi dalam jeda yang sama, import dapat benar-benar memulihkan FG tetapi tidak menghitungnya.
  fix: Kembalikan FG yang benar-benar berubah dari Trash berdasarkan pembacaan di bawah lock, lalu gunakan hasil itu untuk penghitung dan peringatan worker. Tambahkan verifikasi race terkontrol untuk kedua urutan.
- id: F2
  severity: low
  rule: -
  path: docs/plans/2026-11-12-fg-import-revive-paired-rm.md:17-18, 53
  evidence: Change brief menyebut aturan baru sebagai T6, dan T2 meminta penambahan aturan T6. README saat ini memakai T6 untuk risiko RM berstok atau PO yang masuk Trash, sedangkan aturan import revive tercatat sebagai T7.
  fix: Samakan referensi aturan dan verifikasi T2 dengan nomor T7.

Coverage: Membaca `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`, `docs/modules/inventory/fg/README.md`, `flow.md`, plan lengkap, dan review r1 beserta disposisinya. Memeriksa codebase findings terhadap `bulk.upsert.ts`, `import.worker.ts`, `rm-trash.shared.ts`, `pair-invariant.shared.ts`, bagian restore `fg.service.ts`, serta `import.worker.test.ts`. Memeriksa `rules.md`, `rules/data.md` khusus D03, D04, D09, D11–D14, `rules/jobs.md`, `rules/security.md`, dan `docs/conventions/testing-policy.md`. Tidak menjalankan tes atau gate.

### Coverage (owasp.md)
- Idempotency: n/a; perubahan tidak mem-posting stok, uang, atau dokumen.
- Race conditions: found: pemulihan RM memakai state di bawah lock, tetapi penghitung dan peringatan FG memakai pembacaan sebelum lock; F1.
- N+1: not found: r1 F1 diterima; N1 menggunakan satu `findMany` dan satu `updateMany` per chunk, dengan kasus banyak pasangan di T1.
- A01 Access control / API1 / API5 / API7: n/a: tidak ada perubahan route, scope, identity, atau URL fetch.
- A02 Misconfiguration / API8: n/a: tidak ada perubahan konfigurasi, route publik, atau body limit.
- A03 Supply chain: n/a: tidak ada perubahan dependency.
- A04 Cryptography: n/a: tidak ada perubahan kredensial atau autentikasi.
- A05 Injection: not found: query dan update batch direncanakan memakai API Prisma dan SQL bertag; tidak ada URL atau input log baru.
- A06 Insecure design / API6: found: race pada hasil job, F1; aturan bisnis T7 dan kasus mode update/skip/unit guard tercakup.
- A07 Authentication / API2: n/a: tidak ada perubahan autentikasi atau rate limit.
- A08 Data integrity: found: perubahan DB dan enqueue sheet dipisahkan sesuai J02; risiko kehilangan enqueue pascacommit tetap ada karena belum ada outbox.
- A09 Logging and alerting: n/a: tidak ada perubahan activity log, kredensial log, atau alerting.
- A10 Exceptional conditions: not found: tidak ada jalur error baru yang direncanakan; deadlock tetap menggagalkan chunk sebagaimana sebelumnya.
- API3 Object properties: n/a: tidak ada perubahan schema atau DTO.
- API4 Resource consumption: not found: pemulihan RM dibatch per chunk; tidak ada endpoint atau input baru.
- API9 Inventory: n/a: tidak ada perubahan route atau OpenAPI.
- API10 Third-party APIs: n/a: tidak ada perubahan pemakaian API pihak ketiga.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. `git status` menunjukkan perubahan working tree di berkas implementasi dan docs; review ini berfokus pada commit plan `415774e7c34c0788162cda8578798c452d69f205` dan menggunakan berkas yang diminta untuk pemeriksaan rencana.

## Dispositions

- F1 (D14, T07, medium): **accepted.** `bulkUpsertFG` now returns `revived`, the FG rows that were in trash under the FG row lock and that the upsert saved. The worker counts `restored` and writes `FG <code> dipulihkan dari trash` from it. The worker read before the lock now serves only the created and updated counters. This also fixes an older miscount: a trashed row that a guard skipped counted as restored. Test case (f) failed first (`restored` 1, expected 0), then passed. The held-lock race test is not added: the revive set is read from rows the transaction already holds `FOR UPDATE` (plan N2).
- F2 (low): **accepted.** The plan uses T7.
