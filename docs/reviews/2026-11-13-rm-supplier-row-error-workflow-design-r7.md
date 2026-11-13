# Workflow DESIGN review r7 — bounded bug-fix verification

Reviewed commit: 5b7e05cc852449ddc64ba9afe423e31ddc06cd8b
Reviewer: Claude Code 2.1.311, Claude Opus, high; read-only tool allowlist.
Verdict: REVISE

## Dispositions

F1 was addressed in a02527dc by reusing verification only when source and test files remain unchanged, and rerunning affected steps after source or test changes. F2 was addressed by explicitly allowing the first bug-fix verify run to skip frontend security step 7.

Saya sudah membaca diff, file r6, ketiga skill yang berubah, L157, dan bagian flow yang terkait. Saya menemukan satu masalah medium, jadi verdict-nya REVISE.

Verdict: REVISE
Summary: Diff ini memperbaiki r6 F1 dan F2, tetapi teks baru di `bug-fix` §7 item 1 menyuruh agen memakai ulang hasil verify pertama untuk semua langkah lain tanpa syarat. Ini salah jika security review atau loop scan mengubah source produksi setelah run pertama. Ada satu temuan low tentang kata "this step" yang ambigu di `frontend-verify`.

Findings:
- id: F1
  severity: medium
  rule: - (testing-policy "Never label old output as a fresh pass on the final code"; Bounded verification)
  path: .agents/skills/bug-fix/SKILL.md:115-116
  evidence: [Pasti] Teks baru berbunyi: "Reuse the first run for all other steps because only the evidence document changed". Namun dalam item 1 yang sama, source bisa berubah setelah verify pertama:
    - (a) Template evidence `backend-security-review` punya baris `Remediation: <what was fixed>` dan `Re-review: <what was re-checked after the fixes>` (`backend-security-review/SKILL.md:240-241`). Jadi temuan security bisa diperbaiki di `apps/api/src/` atau `apps/web/src/`.
    - (b) Loop scan menyuruh "If it fails … fix the cause, commit, and repeat from the scan" (`bug-fix/SKILL.md:113`). Kegagalan BSEC00x atau FSEC00x berarti perbaikan di kode (`backend-verify/SKILL.md:91`).
    
    Dalam dua kasus itu, premis "only the evidence document changed" tidak benar. Tetapi perintahnya ditulis tanpa syarat, jadi agen akan memakai ulang hasil `test`, `arch`, `typecheck`, `web`, dan build yang sudah usang. Ini bertentangan dengan `docs/conventions/testing-policy.md:97-98` dan `backend-verify/SKILL.md:16-17` ("rerun the steps whose inputs changed"). Aturan yang lama ("Run the full verify skill") memang berat, tetapi menutup kasus ini. [Kemungkinan Besar] Saat ini CI tidak jalan karena masalah billing, jadi verify lokal adalah satu-satunya gate. Bukti usang tidak akan tertangkap.
    
    Catatan: evidence r6 F2 saya menyatakan bahwa hanya file evidence yang berubah. Klaim itu melewatkan jalur perbaikan source ini.
  fix: Ganti baris 115-116 dengan: "If no source changed since the first verify run, combine its results with this scan output (bounded verification). If a security fix changed source, rerun the verify steps whose inputs changed, and report reused and fresh results separately." Sesuaikan juga `Verification:` di §8 (`:143`) menjadi `<first verify report, reruns after security fixes, and final security scan output; note unavailable steps>`.

- id: F2
  severity: low
  rule: - (writing standard: one term for one meaning)
  path: .agents/skills/frontend-verify/SKILL.md:115-116
  evidence: [Pasti] Kalimat "During the first `bug-fix` verify run, §7 also skips this step until the security review writes the evidence" punya dua masalah:
    - (a) "this step" tidak merujuk ke apa pun. Paragraf sebelumnya membahas browser check, bukan step 7.
    - (b) "§7" di sini maksudnya `bug-fix` §7. Tetapi di file ini "7" adalah nomor langkah security scan, jadi pembaca bisa salah tafsir.
    
    Selain itu, diff menghapus "only" dan "clearly" dari "may be skipped only when clearly irrelevant". Akibatnya aturan skip di frontend lebih longgar daripada di backend (`backend-verify/SKILL.md:51`, yang tetap "only when clearly irrelevant"). Perubahan ini tidak diminta di r6.
  fix: Tulis: "Steps 0, 4, and 8 may be skipped only when clearly irrelevant. Exception: `bug-fix` §7 skips step 7 on its first verify run, before the security review writes the evidence file. State each skip reason." Kalimat ini sama dengan teks di backend.

r6 check:
- [Pasti] F1 sudah diperbaiki. Pengecualian `bug-fix` §7 sekarang ada di `backend-verify/SKILL.md:55-56` dan `frontend-verify/SKILL.md:115-116`. Kata-kata di frontend masih bermasalah (lihat F2 di atas).
- [Pasti] F2 hanya sebagian diperbaiki. Full verify kedua sudah dihapus, dan §8 (`:136`, `:143`) sekarang menyebut kedua output. Tetapi aturan reuse tidak punya syarat, jadi muncul temuan F1 di atas.

Coverage:
- Seluruh target diff `design-5b7e05cc.diff` (baris 1–60).
- `design-review-r6.out` dan record r6 `docs/reviews/2026-11-13-rm-supplier-row-error-workflow-design-r6.md` (seluruh file).
- AGENTS.md dari konteks: Workflow, Testing policy, dan kedua DoD.
- `docs/ai-development-flow.md`: grep "bug-fix|skip security|first verify|bounded" (`:18`, `:65-76`, `:142`, `:176`, `:351`).
- `docs/conventions/discovery.md:1-60`. Diff tidak menyentuh file ini.
- `docs/conventions/testing-policy.md`: grep reuse/fresh (`:95-100`).
- `bug-fix/SKILL.md:80-159`.
- `backend-verify/SKILL.md:1-110`.
- `frontend-verify/SKILL.md:1-130`.
- `backend-security-review/SKILL.md`: grep "fix" (`:8-9`, `:205-250`).
- `orchestrator/references/review-loop.md`: grep verify/rerun (`:42`).
- L157 (seluruh file).

Limitations:
- Sesuai instruksi, saya tidak memakai shell atau git. Saya tidak bisa memastikan bahwa worktree sama dengan `5b7e05cc`. Saya juga tidak menjalankan `backend-verify.ts` atau `check:security`.
- `frontend-security-review/SKILL.md` tidak saya baca ulang, karena diff ini tidak mengubahnya. Saya menganggap template evidence-nya sama dengan versi backend (`Remediation:`/`Re-review:`), berdasarkan coverage r6 `:180-213`.
- Diff tidak mengubah izin atau perilaku sandbox, jadi keduanya tidak saya cek ulang.
