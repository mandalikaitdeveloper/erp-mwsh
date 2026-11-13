# Workflow DESIGN review r8 — final security workflow

Reviewed commit: 7cc6b16b (main merge `fb1a179f`; evidence-only commit followed)
Reviewer: Claude Code 2.1.311, Claude Opus, high; read-only tool allowlist.
Verdict: APPROVED

## Dispositions

F1 updated the L147 guard to cite the merge-base scan steps and linked L147 from L158. F2 made the frontend evidence update conditional on a changed scan output. F3 replaced an invalid skipped-security example with a PASS example. F4: Main merge `fb1a179f` renumbered this branch's security lesson from L157 to L158; review records r1–r7 cite the historical ID.

The full reviewer reply follows.

Verdict: APPROVED
Summary: r7 F1 dan F2 sudah diperbaiki dengan benar. Aturan reuse di `bug-fix` §7 sekarang bersyarat, sesuai testing-policy. Kalimat skip di `frontend-verify` sekarang sama dengan teks di backend. Renumbering saat merge menyimpan L157 (frontend, dari main) dan L158 (security, dari branch), dan semua sitasi aktif sudah memakai L158. Tidak ada temuan high atau medium. Ada empat temuan low.

Findings:
- id: F1
  severity: low
  rule: - (lessons-learned §New step 1 "On a hit, improve that lesson or its guard. Do not add a twin.")
  path: docs/lessons/L147-check-security-moved-main.md:16-20
  evidence: [Pasti] Rule L147 adalah "run check:security with --base set to the merge-base". Guard-nya masih "none yet". Bagian "scan the branch range" di Rule L158 (`L158:17`) dan Guard L158 (`:21-24`) sekarang menjalankan aturan L147 lewat `backend-verify`, `frontend-verify`, dan `branch-finish`. [Kemungkinan Besar] L158 bukan duplikat penuh, karena gejalanya berbeda (scan sebelum commit, bukan main yang bergerak). Tetapi Guard L147 sekarang sudah usang, dan L158 tidak menyebut L147.
  fix: Ubah Guard L147 menjadi: "`backend-verify`, `frontend-verify`, and `branch-finish` pass `--base "$(git merge-base origin/main HEAD)"` (L158)." Tambahkan "(L147)" pada kalimat merge-base di Guard L158.

- id: F2
  severity: low
  rule: - (consistency: L158; bug-fix §7 "Do not edit the evidence for an identical PASS line")
  path: .agents/skills/frontend-verify/SKILL.md:63-64
  evidence: [Pasti] Komentar di step 7 menyuruh "Put the output in Re-review:, commit the evidence update, then rerun the scan" tanpa syarat. `bug-fix/SKILL.md:114` dan `frontend-security-review/SKILL.md:205-206` melarang edit jika PASS line sama. [Kemungkinan Besar] Saat `branch-finish` §2 menjalankan `frontend-verify` pada commit yang sudah di-approve, agen bisa membuat commit evidence yang tidak perlu. Menurut `branch-finish/SKILL.md:82`, commit itu memicu review ulang. `backend-verify` tidak punya masalah ini, karena perekaman diserahkan ke skill security-review (`backend-verify/SKILL.md:54-55`).
  fix: Tambahkan di awal baris 63: "#    If Re-review: already holds the same PASS line, stop. Otherwise put the output in Re-review:, ..."

- id: F3
  severity: low
  rule: - (L158; backend-verify skip rule)
  path: .agents/skills/backend-verify/SKILL.md:104
  evidence: [Pasti] Contoh report berisi "security ⏭️ skipped — work not committed yet". Alasan itu tidak ada di daftar skip yang sah (`:51-53`), dan bukan pengecualian `bug-fix` §7 (`:55-56`). Skip karena belum commit adalah kesalahan yang dicatat L158. Baris ini tidak ada di diff, jadi masalahnya sudah ada sebelumnya. Tetapi diff mengubah aturan di sebelahnya.
  fix: Ganti contoh menjadi "security ✅ PASS (merge-base origin/main, evidence docs/reviews/…-security.md)". Pilihan lain: "security ⏭️ skipped — bug-fix §7 first run, evidence not written yet".

- id: F4
  severity: low
  rule: - (L118, folded into branch-finish:81 "Update every citation"; precedent: docs/lessons/README.md:16-25 identifier migration table)
  path: docs/reviews/2026-11-13-rm-supplier-row-error-workflow-design-r2.md:55; r3.md:46; r4.md:50; r5.md:33; r6.md:45; r7.md:57
  evidence: [Pasti] Record r1–r7 menyebut "L157" dan `L157-scan-committed-security-diff.md` untuk lesson security. File itu sekarang adalah L158, dan L157 sekarang adalah lesson dialog quantity (`L157-select-dialog-quantity-on-open.md`). Record historis memang tidak ditulis ulang. Tetapi branch ini tidak punya plan ledger yang mencatat renumbering, padahal merge lain mencatatnya (misalnya `docs/plans/2026-11-13-supplier-currency-guard.md:218`). Pembaca record lama akan membuka lesson yang salah.
  fix: Tulis satu baris di bagian Dispositions record r8: "Main merge fb1a179f renumbered this branch's security lesson L157 → L158; r1–r7 cite the old ID." Jangan ubah r1–r7.

r7 check:
- [Pasti] F1 sudah diperbaiki. `bug-fix/SKILL.md:115-117` hanya memakai ulang hasil verify pertama jika tidak ada file source atau test yang berubah. Jika ada yang berubah, langkah yang terdampak dijalankan ulang, dan hasil lama dan baru dilaporkan terpisah. Ini sesuai dengan `testing-policy.md:93-98` dan `backend-verify/SKILL.md:16-17`. §8 (`:137`, `:144`) sekarang menyebut verify pertama, rerun setelah perbaikan security, dan output scan terakhir.
- [Pasti] F2 sudah diperbaiki. Teks di `frontend-verify/SKILL.md:115-117` sama persis dengan fix yang diminta, dan sejajar dengan `backend-verify/SKILL.md:51-56`.

Renumbering check:
- [Pasti] Kedua entri index ada: `docs/lessons/README.md:186` (L157 frontend) dan `:187` (L158 security). Kedua file lesson ada (Glob).
- [Pasti] Sitasi L158 ada di `bug-fix:109`, `backend-security-review:245`, `frontend-security-review:200`, `frontend-verify:60`, `backend-code-review:49`, `check-conventions.md:86`, dan judul L158. Satu-satunya sitasi L157 di luar `docs/reviews/` adalah `frontend-design/references/object-and-form.md:31`, dan isinya benar (dialog quantity).

Coverage:
- Seluruh target diff `design-7cc6b16b.diff`, baris 1–367, dibaca dalam tiga potongan.
- `design-review-r7.out` dan record r7, seluruh file. Grep L157/L158 di semua record `docs/reviews/`.
- AGENTS.md dari konteks: Workflow, Testing policy, dan kedua DoD.
- `docs/ai-development-flow.md:100-119` (§2.1). Grep bug-fix/scan/evidence (`:18`, `:65-76`, `:110`, `:142`, `:176`, `:351`, `:392`).
- `docs/conventions/testing-policy.md:80-108`.
- `bug-fix/SKILL.md:60-160`, `backend-verify/SKILL.md:1-110`, `frontend-verify/SKILL.md:1-150`, `orchestrator/SKILL.md:175-214`, `backend-security-review/SKILL.md:1-40` dan `:215-256`, `frontend-security-review/SKILL.md:170-213`, `branch-finish/SKILL.md:30-59` dan grep L118, `feature-execute/SKILL.md:100-139`.
- Isi file L157, L158 (dari diff), dan L147. README lessons `:1-40` dan baris L118, L147, L154, L157, L158.
- `lessons-learned/SKILL.md`: grep untuk aturan duplikat.
- Grep `check:security` di `.agents/**`, `docs/conventions/**`, `docs/testing/**`, dan flow. Sisa penyebutan tanpa `--base` hanya menyebut nama script atau CI, bukan perintah lokal.
- Grep ledger renumbering di `docs/plans/`.

Limitations:
- Sesuai instruksi, saya tidak memakai shell atau git. Saya tidak bisa memastikan bahwa worktree sama dengan `7cc6b16b`, dan bahwa diff dibuat dari base yang benar.
- Saya tidak menjalankan `backend-verify.ts`, `check:security`, `lessons.ts check`, atau `check:workflow`. Saya membaca perubahan script `backend-verify.ts` hanya dari diff.
- File untracked `docs/reviews/…-workflow-design-r7.md` tidak ada di commit yang di-review. Saya membacanya hanya sebagai input disposisi.
- [Menebak] Saya menganggap baris PASS dari `check:security` tetap sama setelah commit evidence, karena file evidence sudah ada di range diff. Saya tidak memastikan format output script.
