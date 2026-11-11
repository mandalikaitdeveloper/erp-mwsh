# PLAN review r4 — forecast discontinue

- Reviewed commit: `ad6a5915`
- Reviewer: Codex CLI 0.167.0, `gpt-6-luna`, effort high, `codex exec -s read-only`
- Author: Claude Code, `claude-opus-5-5`
- Previous rounds: r1-r3 (F1-F8 confirmed closed)

## Reply

Verdict: REVISE  
Summary: [Certain] F1–F8 tertutup. Saya menemukan tiga celah baru pada penguncian periode, kontrak CSV, dan audit replay idempoten.

Findings:
- id: F9
  severity: medium
  rule: S13
  path: docs/plans/2026-11-11-forecast-discontinue.md:93, 113–114, 127
  evidence: BR4 dan verifikasi T5 tidak menetapkan penolakan simpan atau reset anchor saat periode RM berstatus `FINALIZED`. BR9 menetapkan guard itu untuk Work Order. Implementasi legacy memanggil `assertPeriodUnlocked` sebelum simpan dan reset anchor (`/tmp/forecast-discontinue/legacy/discontinue.service.ts:105–106, 122–124`).
  fix: Tetapkan guard periode untuk simpan dan reset anchor, lalu verifikasi respons konflik saat periode sudah difinalisasi.

- id: F10
  severity: medium
  rule: S18
  path: docs/plans/2026-11-11-forecast-discontinue.md:115, 117
  evidence: API mendefinisikan query daftar material dengan `page` dan `take`, lalu menyebutnya sebagai query untuk scope `ALL` pada laporan. Pola `export-csv` mensyaratkan query laporan tanpa `page` atau `take`.
  fix: Definisikan query laporan tersendiri yang hanya berisi filter dan sort; nyatakan bahwa paging tidak termasuk dalam scope `ALL`.

- id: F11
  severity: medium
  rule: S11
  path: docs/plans/2026-11-11-forecast-discontinue.md:129–130
  evidence: Tes T7 memastikan replay tidak membuat versi atau baris perubahan baru, tetapi tidak memastikan replay menghindari activity log kedua. Verifikasi T8 hanya meminta activity log saat save. Checklist keamanan mensyaratkan replay tidak menulis activity log kedua (`.agents/skills/backend-security-review/SKILL.md:114–118`).
  fix: Tetapkan bahwa handler melewati activity log saat `replayed: true`, lalu uji tidak ada activity log tambahan pada replay.

Coverage: AGENTS.md, CLAUDE.md, product context, Forecast README, seluruh plan dan catatan N1–N7, review r1–r3 beserta disposisinya, katalog aturan backend/frontend, checklist auth/security, testing policy, DESIGN.md, discovery, export-csv, pencarian semua referensi `prodev_projection_id` di `apps`, `packages`, dan `scripts`, serta kode RM Work Order, stok Forecast, PO Candidate, schema Prisma, dan layanan legacy yang terkait.

Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi. File implementasi baru untuk tugas plan belum tersedia pada tahap ini.
## Dispositions

- F9 (medium): **rejected with evidence.** The legacy guard is `RecommendationPeriodLockService.assertPeriodUnlocked` (legacy `discontinue.service.ts:5,106,123`). It checks the Recommendation period lock snapshot (`erp-v0.1.1 recomendation-v2/period-lock/services.ts:219-220`, `findActiveLock`). That lock is a non-goal of this plan (user, change brief: "period lock snapshot of the Discontinue views (next release)"). This ERP has no equivalent month lock; its `FINALIZED` status is per RM and period, and an anchor is per FG. A per-RM guard on an FG anchor would be a new rule nobody asked for. BR4 now states the decision explicitly. The per-RM `FINALIZED` guard stays on the Work Order save (BR9).
- F10 (medium): **accepted.** The report ALL scope now uses `QueryDiscontinueMaterialReportSchema` without `page` and `take`.
- F11 (medium): **accepted.** A replay returns `replayed: true` and the controller skips `logActivity`; T7 and T8 verify one activity log only.
