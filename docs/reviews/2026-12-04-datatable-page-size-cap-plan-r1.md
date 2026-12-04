# PLAN review r1 — paged list take 500 (#694)

Reviewed commit: c677aa0ee
Reviewer: Codex CLI 0.172.0, gpt-6-luna, effort high, `codex exec -s read-only`

Verdict: REVISE
Summary: [Certain] Ada empat celah pada verifikasi, default frontend, cakupan UI, dan struktur hand-off plan.

Findings:
- id: F1
  severity: medium
  rule: -
  path: docs/plans/2026-12-04-datatable-page-size-cap.md:39-42
  evidence: T3 memakai placeholder `<files>`. T4–T6 memberi path `apps/api/src/test/...`, tetapi script API menjalankan tes dari direktori `apps/api` (`apps/api/scripts/test-parallel.ts:281-284`), sehingga path tersebut tidak menunjuk tes yang dimaksud.
  fix: Ganti placeholder dengan daftar file tes yang pasti, lalu gunakan path relatif `src/test/...` pada semua perintah tes API terskop.

- id: F2
  severity: medium
  rule: ADR 0026 §2
  path: docs/plans/2026-12-04-datatable-page-size-cap.md:37,46
  evidence: ADR menetapkan default `/user` menjadi 25 karena tabel act-as memakai `take` URL yang sama (`docs/architecture/0026-paged-list-take-500.md:49-50`). Namun `useUserTableState` tetap mengirim default 20 (`apps/web/src/features/user/use.user.ts:149-155`), dan T9–T10 tidak mencakup file tersebut.
  fix: Tambahkan `use.user.ts` dan tes terkait ke task FE, lalu ubah default frontend menjadi 25.

- id: F3
  severity: medium
  rule: L007, L217
  path: docs/plans/2026-12-04-datatable-page-size-cap.md:45-46
  evidence: Verifikasi T10 hanya memetakan tes UI ke AC2 dan AC9. Tes T9 menjalankan helper umum dan tes warehouse, tetapi tidak menetapkan tes route/UI untuk AC6 pada Prodev; AC1 juga tidak memiliki verifikasi UI yang disebutkan.
  fix: Cantumkan tes Prodev yang memeriksa pilihan 500 dan pemuatan daftar, serta tes route yang memeriksa fallback `take` sambil mempertahankan `search`; hubungkan keduanya ke AC1 dan AC6.

- id: F4
  severity: medium
  rule: Feature Plan Checklist
  path: docs/plans/2026-12-04-datatable-page-size-cap.md:38,44,47
  evidence: Checklist mensyaratkan baris `self-review` dan `hand-off` terpisah untuk tiap grup posisi. T2 hanya mencatat self-review di verifikasi, sedangkan T8 dan T11 menggabungkan self-review dengan hand-off.
  fix: Tambahkan baris self-review ARC sebelum hand-off kontrak, lalu pisahkan baris self-review dan hand-off BE serta FE.

Coverage: Membaca AGENTS.md, feature-plan SKILL.md, ADR 0026, dan seluruh plan; memeriksa pemanggil `loadSupplierCoverageForItems`, daftar tes API terkait, kode frontend yang memakai default `take`, serta script API dan konfigurasi Vitest.
Limitations: Tidak menjalankan tes atau perintah git, sesuai instruksi.

## Dispositions

- F1: accepted. T3 lists the 12 route test files; every scoped API command uses `src/test/...`.
- F2: accepted. T9 adds `user/index.tsx`; T10 adds `user/use.user.ts` default 25 and `use.user.test.tsx`.
- F3: accepted. T9 adds the Prodev route test (AC6); T10 adds `prodev/ui/list.test.tsx` (AC1).
- F4: accepted. Separate self-review rows T2a, T8a, T11a and hand-off rows T2, T8, T11.

Candidate lessons: none new (L120 already covers the test path rule).
