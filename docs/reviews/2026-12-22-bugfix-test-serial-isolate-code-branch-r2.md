# Bugfix test serial isolate — CODE review branch r2

- Reviewed SHA: `99d30d089` (branch `bugfix/qc-back-merge-s3-spy-restore`), delta `5b54e2309..99d30d089` without `docs/plans` (22 files, 409 diff lines).
- Reviewer: `codex:gpt-6-luna` high, `cli` read-only (`codex exec -s read-only`), account `CODEX_HOME=$HOME/.codex` (user answer, 2026-12-22).
- Round: 2. Earlier round: `2026-12-21-bugfix-test-serial-isolate-code-branch-r1.md` (APPROVED on `5b54e2309`, T1 only).
- Scope: T2 restores (13 test files, `term-document.fixture.ts`, own `presignUrl` spy in `sign-off.item-key.test.ts`), T3 guard `conventions/s3-spy-restore.test.ts`, T4 (`backend-integration` limit 45 → 75 minutes, `docs/testing/ci.md`).
- Result: **APPROVED**, no findings. Limitation noted by the reviewer: the text-based guard matches direct `spyOn(s3Lib, …)` and `spyOn(S3Client.prototype, …)` calls only, not an alias.

## Reviewer reply

Verdict: APPROVED  
Summary: [Certain] Delta tidak menambah defect yang saya temukan. Guard mendeteksi pemanggilan langsung `spyOn(s3Lib, ...)` dan `spyOn(S3Client.prototype, ...)`; file helper ikut dipindai jika memuat pemanggilan tersebut.

Findings:
- none

Coverage: Seluruh delta, plan lengkap termasuk Design, Revision 2, Revision 3, dan Record; `s3-spy-restore.test.ts`; `incoming.fixture.ts` baris 80–110; serta `testing-policy.md`. T2 memulihkan spy setelah file selesai, sehingga tidak mengakhiri fake di tengah 41 kasus tracking. Spy milik `sign-off.item-key.test.ts` mengisolasi presign behavior yang sebelumnya bergantung pada kebocoran antarfile. Batas 75 menit memberi sekitar 28 menit margin: pada batas 45 menit, 771 dari 809 file telah selesai.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Guard berbasis teks dapat melewatkan pola spy tidak langsung atau alias; pemeriksaan ini tidak menunjukkan pola tersebut pada delta, dan klaim guard dibatasi pada pemanggilan langsung yang disebutkan.