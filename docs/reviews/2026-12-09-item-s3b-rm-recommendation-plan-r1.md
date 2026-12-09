# PLAN review r1 — item S3b-1 RM Recommendation

- Reviewed commit: 9fab84ab8
- Reviewer: Codex CLI 0.172.0, model gpt-6-luna, effort medium, `codex exec -s read-only`

## Reply

Verdict: REVISE  
Summary: [Certain] Cakupan utama S3b-1 dan urutan kontrak sebelum frontend sudah jelas. Namun, T4 melanggar batas penulisan saat contract lock, dan verifikasi finalize/unfinalize belum memastikan operasi hanya menyentuh baris item.

Findings:
- id: F1
  severity: medium
  rule: Flow §6.2
  path: docs/plans/2026-12-09-item-s3b1-rm-recommendation.md:45
  evidence: T4 memasukkan `apps/api/src/test/migration/...` dan `apps/api/src/test/setup.ts` ke contract lock. Flow §6.2 menyatakan lock tidak menulis di bawah `apps/api/src/`.
  fix: Pindahkan perubahan test dan setup ke task pasca-lock milik ARC atau BE. Pertahankan T4 untuk skema, migrasi, dan kontrak bersama.
- id: F2
  severity: medium
  rule: BR3, BR20
  path: docs/plans/2026-12-09-item-s3b1-rm-recommendation.md:51-52
  evidence: T10 dan T11 mencantumkan endpoint serta tes terkait, tetapi verifikasi yang dirinci tidak membuktikan finalize/unfinalize hanya mengubah baris item. `api.md` menyatakan kedua endpoint harus menyentuh baris item saja; baris RM lama dapat tetap berada di tabel yang sama.
  fix: Tambahkan skenario verifikasi finalize dan unfinalize dengan baris RM lama serta baris item, lalu pastikan hanya baris item yang berubah.

Coverage: Saya membaca AGENTS.md, README dengan BR/AC, flow.md, data.md, api.md, seluruh plan, skill feature-plan, katalog aturan backend, §6.2–6.3 flow, setup.ts pada rentang yang diminta, serta daftar berkas migration, API RM, dan fitur frontend RM/settings.
Limitations: Saya tidak menjalankan Git, tes, atau gate sesuai instruksi. Saya tidak membuka isi implementasi sumber lain karena klaim plan yang diperiksa dapat dinilai dari dokumen kontrak dan daftar berkas.

## Dispositions

- F1 (medium): accepted. `docs/ai-development-flow.md` §6.2 step 2: "The lock writes nothing under `apps/api/src/`". The migration test, the N2 constraint-list fixes, and the `setup.ts` deletes move to the new first `be` task T30; T4 keeps the schema, the migration, and the shared contract. Ownership rows updated.
- F2 (medium): accepted. T11 now owns `rm-forecast.mutation.shared.ts` (finalize, unfinalize, period delete) and verifies with an old RM row and an item row that only the item row changes (BR3, BR20).

## Candidate lessons

- The S8 plan put `apps/api/src/test/migration/*` in the contract lock task too; the rule already exists (flow §6.2 step 2). Lesson candidate: a contract-lock task lists no path under `apps/api/src/`, tests included.
