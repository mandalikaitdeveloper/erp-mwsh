# PLAN review r2 — Prodev New Launching

- Reviewed commit: 39f55802
- Reviewer: Codex CLI (codex-cli 0.163.0), model `gpt-6.1-sol`, effort medium, `codex exec -s read-only`
- Author: Claude Code (`claude-opus-5-5`)

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Plan masih memiliki tiga celah medium: contract lock, penghubung data supply, dan pembacaan sumber Prodev pada tabel lintas PO. R1-F6 baru tertutup sebagian; perbaikan temuan r1 lainnya sudah tercakup.

Findings:

- id: F1
  severity: medium
  rule: H07, G13, flow §6.2
  path: docs/plans/2026-11-05-prodev-new-launching.md:26
  evidence: T2 menambah enum `SELF_APPROVAL`, tetapi consumer baru diperbaiki di T15. `apps/api/src/modules/application/purchase/po/candidates/candidates.service.ts:147` memakai `Record<PurchaseRmCandidateBulkApproveCodeEnumDTO, string>` tanpa key tersebut. Penambahan enum membuat typecheck API gagal pada contract SHA, sebelum T15. Gate T3 juga bergantung pada typecheck tersebut.
  fix: Jadwalkan kompatibilitas consumer sebelum contract lock. Pastikan SHA lock melewati typecheck API dan web, tanpa menunggu T15.

- id: F2
  severity: medium
  rule: BR8, BR16, feature-plan task rules
  path: docs/plans/2026-11-05-prodev-new-launching.md:35
  evidence: T11 tidak mencantumkan `rm-forecast.read.shared.ts`. File tersebut menyusun batch read dan argumen mapper pada baris 520–600 dan 721–764. `applyRmPlanning` bersifat sinkron; konteksnya belum menerima reservation atau finished supply. Perubahan helper dan mapper saja belum menghubungkan data baru ke respons list dan detail. T10 memiliki file tersebut, tetapi berjalan sebelum T11 dan hanya menangani source Work Order.
  fix: Tambahkan kedua jalur pada `rm-forecast.read.shared.ts` ke T11. Verifikasi reservation dan finished supply melalui respons list, detail, dan report.

- id: F3
  severity: medium
  rule: FD06, FQ07, BR11
  path: docs/plans/2026-11-05-prodev-new-launching.md:46
  evidence: T22 memberi label pada `po-item-view-table.tsx`, tetapi T15 hanya menyediakan endpoint satu PO: `/:slug/prodev-sources`. `apps/web/src/features/purchase/po/components/index.tsx:328–349` mengirim hasil `/purchase/po/lines` dari banyak PO ke tabel tersebut. Menampilkan seluruh label melalui kontrak yang direncanakan memerlukan panggilan tambahan per PO. R1-F6 karena itu belum tertutup untuk tampilan ini.
  fix: Sediakan pembacaan sumber secara batch untuk line pada halaman. Tetapkan kontraknya di T2, implementasinya di T15, dan uji jumlah panggilan tetap di T22.

- id: F4
  severity: low
  rule: feature-plan REQUIRED SKILL
  path: docs/plans/2026-11-05-prodev-new-launching.md:39
  evidence: T15 menambah schema re-export, service, controller, route, dan mount endpoint. Namun, REQUIRED SKILL hanya mencantumkan `backend-database` dan `backend-testing`. Skill endpoint dan pemeriksaan akses yang diperlukan tidak tercantum.
  fix: Tambahkan `backend-endpoint` dan `backend-auth` pada task yang menangani endpoint serta aksesnya.

- id: F5
  severity: low
  rule: T09
  path: docs/plans/2026-11-05-prodev-new-launching.md:31
  evidence: T4, T7, dan T11 menempatkan klaim batching dalam Verification, tetapi plan tidak menjelaskan pembuktiannya. `rules/testing.md:143–144` mewajibkan pemeriksaan manual dan pencatatan “T09 helper missing”, karena penghitung statement belum tersedia.
  fix: Catat keterbatasan helper tersebut. Tetapkan pemeriksaan manual query dan bukti rencana eksekusi untuk query baru pada task terkait.

Coverage: Commit `39f55802f30fdaea757226e991d49186863fa75d`; AGENTS.md, CLAUDE.md, product context, lifecycle §2/§5/§6/§7, feature-plan, katalog aturan backend/frontend beserta referensi terkait, testing policy, dan DESIGN.md. Seluruh plan dan lima dokumen Prodev dibaca. BR1–BR22, AC1–AC19, dan AB1–AB14 dicocokkan dengan Verification. Ownership, dependency, caller helper T3, tes, seed, jalur Forecast RM, settings, FG run, Recipe/import, Inventory FG/import/sheet, Purchase Candidate, dan frontend terkait diperiksa.

R1-F1–F5 dan F7–F10 tertutup pada tingkat plan. R1-F6 tertutup sebagian melalui endpoint baru; celah tabel lintas PO tercatat sebagai F3. N1 mempertahankan baris lama melalui kolom nullable dan mengikuti pola `where: raw(...)` lokal. N2 menyelaraskan lock grup sebelum FG. N3 mengganti pengurangan berulang dengan atribusi per alokasi; pembacaan Open PO saat ini tidak memiliki filter periode.

### Coverage (owasp.md)

- Idempotency: not found: T1/T2/T8, N4, replay, konflik payload, scope actor, dan lifecycle key frontend diperiksa.
- Race conditions: not found: constraint, version, lock N2, serta skenario paralel dan held-lock tercakup.
- N+1: found: F3 dan F5; pembacaan sumber PO serta pembuktian batching belum lengkap.
- A01 Access control / API1 / API5 / API7: not found: permission, source scope, dan self-approval single/bulk tercakup. Tenant n/a menurut S09; tidak ada URL input baru.
- A02 Misconfiguration / API8: not found: body limit tercantum; transport, CORS, dan security headers tidak diubah.
- A03 Supply chain: n/a: tidak ada perubahan dependency.
- A04 Cryptography: n/a: tidak ada perubahan credential atau kriptografi.
- A05 Injection: not found: aturan SQL bertag, whitelist sort, dan rendering teks berlaku pada task terkait.
- A06 Insecure design / API6: not found: seluruh abuse case dipetakan; batas batch dan pemisahan creator/approver tercakup.
- A07 Authentication / API2: not found: endpoint memakai application router; pengujian 401/403 tercantum.
- A08 Data integrity: found: F2 untuk penghubung supply. Preservasi migrasi, immutability, dan history tercakup.
- A09 Logging and alerting: not found: activity log mutation dan history discard tercantum. Alerting tidak diubah.
- A10 Exceptional conditions: not found: respons konflik, validasi, ukuran body, dan penanganan frontend tercakup.
- API3 Object properties: not found: strict request, DTO bersama, dan field yang dihitung server tercakup.
- API4 Resource consumption: found: F3 berpotensi menambah panggilan per PO. Cap member, BOM, batch, dan paging tercantum; gap timeout database tetap ada.
- API9 Inventory: not found: mount route dan pembaruan Postman direncanakan.
- API10 Third-party APIs: n/a: tidak ada konsumsi API eksternal baru; Sheets tetap mirror keluar.

Limitations: Tidak ada file yang diubah. Tes, gate, migrasi, generate Prisma, dan browser tidak dijalankan. Perilaku client Prisma setelah perubahan schema perlu dibuktikan saat eksekusi N1. Review ini menilai kelengkapan plan, bukan implementasi yang belum tersedia.
## Dispositions (author)

- F1 — accepted. Confirmed `candidates.service.ts:147` exhaustive `Record`; no web file reads the
  enum. `SELF_APPROVAL` moves to T15 (N9); T2 must pass the API gate and the web typecheck.
- F2 — accepted. T11 owns `rm-forecast.read.shared.ts` list and detail wiring; verified through
  list, detail, and report responses.
- F3 — accepted. Batch endpoint `GET /purchase/po/prodev-sources?po_item_ids=` (≤ 100); one call
  per page in T22 (api.md, ui.md, T15, T22).
- F4 (low) — accepted. T15 adds `backend-endpoint` and `backend-auth`.
- F5 (low) — accepted. N10 batching evidence: code-read query count and one `EXPLAIN` per new list
  query; "T09 helper missing".
