# PLAN review r1: fg-import-revive-paired-rm

Reviewed commit: `6838052289846cd65efffc361e7f8cd1173b5495`
Reviewer: Codex CLI 0.167.0, model `gpt-6-luna`, effort `medium`, `codex exec -s read-only`
Author: Claude Code (claude-opus-5.5)

Note: the reviewer ran on the working tree, which also held the uncommitted T1 test draft. The verdict covers the plan only.

## Reviewer reply

Verdict: REVISE  
Summary: [Certain] Plan mengunci urutan FG → RM dan mencakup tes utama untuk revive, skip, dan guard unit. Dua hal masih perlu diperjelas: pemulihan RM per baris melanggar aturan N+1, dan risiko deadlock dengan submit/approve PO belum memiliki verifikasi khusus.

Findings:
- id: F1
  severity: medium
  rule: D09
  path: docs/plans/2026-11-12-fg-import-revive-paired-rm.md: Notes N1
  evidence: N1 meminta memilih RM lalu memanggil `restoreRawMaterial` per RM. Helper itu menjalankan query lock dan satu update untuk setiap RM (`apps/api/src/modules/application/inventory/shared/rm-trash.shared.ts:54-65`). Dalam chunk hingga 500 baris, ini menghasilkan query berulang per RM.
  fix: Pulihkan RM yang terkunci dengan operasi batch dalam transaksi, atau batasi dan jelaskan jumlah query per chunk tanpa query per baris. Tambahkan verifikasi untuk beberapa pasangan dalam satu chunk.

- id: F2
  severity: medium
  rule: D14, T07
  path: docs/plans/2026-11-12-fg-import-revive-paired-rm.md: T1 Verification
  evidence: Verifikasi T1 mencakup revive, RM tetap di trash, skip, dan guard unit, tetapi tidak mencakup konkurensi dengan PO submit/approve. `README.md` menyebut PO mengunci RM → FG (`docs/modules/inventory/fg/README.md`, temuan “Affected” tentang PO submit dan approve), sedangkan import mengunci FG → RM melalui `splitOpenProdevMembers` dan `lockPairsForImport` (`bulk.upsert.ts:38-41, 83-96`). Urutan berlawanan dapat menyebabkan deadlock saat pemulihan.
  fix: Tambahkan tes race yang menahan lock submit/approve PO saat import revive berjalan. Tetapkan hasil yang diharapkan untuk deadlock atau serialization failure, dan verifikasi tidak ada perubahan parsial serta retry atau kegagalan job yang sesuai.

Coverage:  
`AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`; `docs/modules/inventory/fg/README.md` dan `flow.md`; seluruh `docs/plans/2026-11-12-fg-import-revive-paired-rm.md`; `rules.md` dan seluruh `rules/owasp.md`; `docs/conventions/testing-policy.md`; kode yang diminta: `bulk.upsert.ts`, `import.worker.ts`, `rm-trash.shared.ts`, `pair-invariant.shared.ts`, `fg.service.ts` bagian restore, dan `import.worker.test.ts`.

- Idempotency: n/a; perubahan memulihkan state master data, bukan POST stok, uang, atau dokumen.
- Race conditions: ditemukan risiko urutan lock PO; lock FG → RM sudah dinyatakan dalam plan.
- N+1: ditemukan pada pemulihan RM per baris dalam N1.
- A01 Access control / API1 / API5 / API7: n/a; tidak ada perubahan route, scope, identity, atau URL fetch.
- A02 Misconfiguration / API8: n/a; tidak ada konfigurasi, route publik, atau perubahan body limit.
- A03 Supply chain: n/a; tidak ada perubahan dependency.
- A04 Cryptography: n/a; tidak ada perubahan secret atau autentikasi.
- A05 Injection: tidak ditemukan pada cakupan ini; query SQL yang dibaca memakai tagged template.
- A06 Insecure design / API6: temuan race PO tercantum di F2; tidak ada alur bisnis sensitif baru.
- A07 Authentication / API2: n/a; tidak ada perubahan autentikasi atau rate limit.
- A08 Data integrity: RM dipulihkan di transaksi yang sama; enqueue sheet direncanakan setelah commit. Tidak ada outbox, sehingga risiko kehilangan job pascacommit tetap berlaku menurut J02.
- A09 Logging and alerting: warning hasil import direncanakan; tidak ada perubahan logging keamanan atau alerting.
- A10 Exceptional conditions: penanganan deadlock pada alur import belum ditetapkan atau diverifikasi; F2.
- API3 Object properties: n/a; tidak ada perubahan schema atau DTO.
- API4 Resource consumption: N+1 query per RM ditemukan; F1.
- API9 Inventory: n/a; tidak ada perubahan route atau OpenAPI.
- API10 Third-party APIs: n/a; tidak ada perubahan pemakaian API pihak ketiga.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Review memakai berkas yang tersedia di workspace; tidak memeriksa histori perubahan commit selain cakupan plan dan kode yang diminta.

## Dispositions

- F1 (D09, medium): **accepted.** N1 now restores the RM with one `findMany` and one `updateMany` per chunk, not `restoreRawMaterial` per RM. T1 Verification adds case (e): two revived FG in one chunk.
- F2 (D14, T07, medium): **rejected.** The `update` mode import already locks FG → RM before this change: `splitOpenProdevMembers` locks the FG rows (`bulk.upsert.ts:49`), then `lockPairsForImport` locks every paired RM row, live or trashed (`pair-invariant.shared.ts:104-105`). The new restore writes only RM rows that the same transaction already holds. It adds no lock and no new deadlock path against PO submit and approve (RM → FG, README D14). The existing behavior on a deadlock (the chunk fails) is unchanged. Recorded as plan N3.
