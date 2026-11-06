# PLAN review r3 — Prodev New Launching

- Reviewed commit: 8c5d587e
- Reviewer: Codex CLI (codex-cli 0.163.0), model `gpt-6.1-sol`, effort medium, `codex exec -s read-only`
- Author: Claude Code (`claude-opus-5-5`)

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Perbaikan r1–r2 telah ditugaskan, tetapi masih ada dua celah medium pada integrasi endpoint PO dan hasil import FG. Ada pula satu penyimpangan prosedur contract lock.

Findings:

- id: F1
  severity: medium
  rule: H01, FA02, BR11
  path: docs/plans/2026-11-05-prodev-new-launching.md:39
  evidence: T15 meminta `po_item_ids`, dan T22 mengirim “page's item ids”. Namun, DTO detail hanya menyediakan `items[].slug` (`packages/shared/src/purchase/po/po.schema.ts:312`). DTO lines juga hanya menyediakan `line.slug` (`:627`). `PurchaseOrderItem.id` dan `slug` merupakan kolom berbeda (`apps/api/prisma/schema.prisma:1275`). Frontend tidak memiliki ID internal untuk memanggil endpoint tersebut.
  fix: Tetapkan endpoint batch berdasarkan `po_item_slugs`, termasuk format query dan identitas respons. Selaraskan T2, T15, T22, dan dokumen API. Verifikasi menggunakan respons detail serta lines yang sebenarnya.

- id: F2
  severity: medium
  rule: BR12, L007, feature-plan ownership rules
  path: docs/plans/2026-11-05-prodev-new-launching.md:38
  evidence: T14 menjanjikan “import row error”, tetapi hanya memiliki folder `inventory/fg/import/bulk/`. `bulkUpsertFG` mengembalikan array baris berhasil (`bulk/bulk.upsert.ts:30`). Worker mengonsumsi array itu pada `queue/import.worker.ts:137`. Worker melempar ulang selain P2002 (`:164–168`) dan membangun hasil tanpa error per baris (`:192–199`). Guard yang melempar akan menggagalkan job; guard yang hanya menyaring akan kehilangan alasan penolakan.
  fix: Tambahkan `inventory/fg/import/queue/import.worker.ts` ke T14 dan ownership BE. Tetapkan cara membawa alasan baris ditolak ke hasil import. Uji satu batch campuran: baris terlarang dilewati dengan alasan, sedangkan baris valid tetap tersimpan.

- id: F3
  severity: low
  rule: H07, docs/ai-development-flow.md §6.2
  path: docs/plans/2026-11-05-prodev-new-launching.md:85
  evidence: N9 menyatakan frontend “does not pause” saat T15 mengubah kontrak setelah lock. Flow §6.2, baris 242–244, mewajibkan SHA kontrak baru, pause frontend, rebase, dan typecheck. Tidak adanya consumer enum langsung menjelaskan dampak kecil, tetapi tidak memenuhi prosedur tersebut.
  fix: Catat SHA kontrak baru setelah perubahan T15. Jadwalkan pause, rebase frontend, dan typecheck sesuai flow.

Coverage: Review terikat pada `8c5d587e70bac88695b63bc4df1d3400cff81518`.

Diperiksa: AGENTS.md, CLAUDE.md, product context, lifecycle §2/§5/§6/§7, `feature-plan`, katalog aturan backend/frontend beserta detail terkait, checklist auth/review/security, testing policy, dan DESIGN.md. Kelima dokumen Prodev, seluruh plan, serta temuan dan dispositions r1–r2 diperiksa.

BR1–BR22, AC1–AC19, dan AB1–AB14 dicocokkan dengan Verification. Ownership, dependensi, ukuran tugas, dan pemeriksaan sebelum/sesudah refactor diperiksa. Importer T3 dicari, termasuk tes dan seed. Jalur terkait Forecast RM, settings, FG run, Recipe/import, Inventory FG/import, Purchase Candidate, serta frontend T18–T22 diperiksa.

Perbaikan r1 dan r2 telah tercantum pada tingkat plan; F1 di atas menjelaskan celah kontrak yang masih tersisa. N1 mempertahankan baris lama melalui kolom nullable dan mengikuti pola partial unique `where: raw(...)` lokal. N2 menyelaraskan grup sebelum FG pada jalur grouping dan PERCENTAGE. N3 menggunakan atribusi per alokasi; pembacaan Open PO saat ini tidak memiliki filter periode.

### Coverage (owasp.md)

- Idempotency: not found: T1/T2/T8, N4, replay, konflik payload, scope actor, dan lifecycle key T16 diperiksa.
- Race conditions: not found: constraint, version, urutan lock N2, serta pengujian paralel dan held-lock direncanakan.
- N+1: not found: batching T4/T7/T11/T15 dan exact calls T16/T22 diperiksa. N10 mencatat ketiadaan helper penghitung statement.
- A01 Access control / API1 / API5 / API7: not found: permission, scope PO, dan self-approval single/bulk tercakup. Tenant n/a menurut S09; tidak ada URL input baru.
- A02 Misconfiguration / API8: not found: body limits tercantum; CORS dan transport tidak diubah. Gap CSP frontend tetap ada.
- A03 Supply chain: n/a: tidak ada perubahan dependency.
- A04 Cryptography: n/a: tidak ada perubahan credential atau kriptografi.
- A05 Injection: not found: aturan SQL bertag, whitelist sort, dan rendering teks berlaku pada tugas terkait.
- A06 Insecure design / API6: found: F2; hasil penolakan import belum memiliki jalur lengkap. Abuse cases dan separation of duties lainnya tercakup.
- A07 Authentication / API2: not found: endpoint memakai application router dan merencanakan pengujian 401/403.
- A08 Data integrity: not found: preservasi migrasi, larangan perubahan setelah finish, serta history discard tercakup.
- A09 Logging and alerting: not found: activity log mutation dan history discard direncanakan. Alerting tidak diubah.
- A10 Exceptional conditions: found: F2; penolakan satu baris dapat berubah menjadi kegagalan job atau kehilangan alasan.
- API3 Object properties: not found: strict bodies, DTO bersama, dan field otoritatif dari server tercakup.
- API4 Resource consumption: not found: cap member, BOM, batch, paging, dan body tercantum. Gap timeout database tetap ada.
- API9 Inventory: not found: mount route dan pembaruan Postman direncanakan.
- API10 Third-party APIs: n/a: tidak ada konsumsi API eksternal baru; Sheets tetap mirror keluar.

Limitations: Tidak ada file yang diubah. Tes, gate, migrasi, generate Prisma, dan browser tidak dijalankan. Implementasi baru belum tersedia untuk diperiksa. HEAD berubah selama review; perubahan sesudah commit target dikecualikan dari verdict ini.
## Dispositions (author)

- F1 — accepted. Confirmed `po.schema.ts:312` (`items[].slug`) and `:627` (`line.slug`); the batch
  endpoint takes `po_item_slugs` (T15, T22, api.md, ui.md).
- F2 — accepted. Confirmed `import.worker.ts:164-168` rethrows. T14 owns the worker; the guard
  filters and reports a reason per row (N11); mixed-batch test.
- F3 (low) — accepted. N9 follows flow §6.2: a second contract SHA, `fe` pause, rebase, typecheck.

Also in the next round's target: commit e0c806af (user request 2026-11-05) adds the own sidebar
group "Prodev" after PPIC (DS-L06 in `docs/DESIGN.md` and `docs/design.rules.json`) and the RBAC
scope and levels for `prodev:*` (AC20, AC21, T2, T18).
