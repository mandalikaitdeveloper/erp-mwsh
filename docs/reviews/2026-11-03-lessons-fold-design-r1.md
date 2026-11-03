# DESIGN review — lessons fold 2026-11-03 — round 1

Reviewed commit: a9496589 (range `main..a9496589`, 30 files: 12 edited, 18 lesson files deleted)
Reviewer: AGY CLI (`agy --mode plan`), model `gemini-3.8-flash-high` (user choice)
Author: Claude Code (claude-opus-5-5)
Stage: DESIGN (workflow-docs review, flow §2.0), `docs` job, no module docs, no plan
Spec: `/private/tmp/stock-import-wide/fold/spec-r1.md` (`.agents/prompt-review.md` + no-shell rule, L068)

Earlier attempt (not counted): the first launch used `/tmp/lessons-fold/`. That folder was gone when AGY started, so the
output redirect failed (exit 1) and no review ran. The cause is not known. The relaunch used `/private/tmp/stock-import-wide/fold/`.

## Reviewer reply (verbatim)

Verdict: REVISE
Summary: [Certain] Fold 18 lesson (L052–L069) secara umum memetakan aturan ke file pemilik yang tepat dan membersihkan file entry, namun terdapat dua baris aturan yang tidak diakhiri dengan ID lesson (L063 dan L059) serta satu kalimat instruksi yang melebihi batas 20 kata (L053). Perbaikan diperlukan sebelum branch ini di-merge.

Findings:
- id: F1
  severity: medium
  rule: Fold step 6
  path: .agents/skills/backend-testing/SKILL.md:93
  evidence: Baris 93 tidak diakhiri dengan ID lesson `(L063)`. Teks penutup kalimat berikutnya `Never `.skip`,` tertempel di ujung baris yang sama: `While the full suite runs, start no other `bun test`: the preload wipes the shared test database (L063). Never `.skip`,` yang membuat baris 93 tidak berakhir pada ID dan kalimat berikutnya terpotong ganjil di baris 94 (`.only`, `.todo`, or weaken a test to get green (T05).).
  fix: Pisahkan baris 93 agar berakhir tepat pada `(L063).` dan letakkan kalimat berikutnya utuh di baris baru:
    ```markdown
    While the full suite runs, start no other `bun test`: the preload wipes the shared test database (L063).
    Never `.skip`, `.only`, `.todo`, or weaken a test to get green (T05).
    ```

- id: F2
  severity: medium
  rule: AGENTS.md Writing standard / Fold step 4
  path: .agents/skills/frontend-testing/SKILL.md:143-144
  evidence: Kalimat instruksi prosedural untuk L053 terdiri dari 24 kata, melebihi batas 20 kata untuk kalimat prosedural (ASD-STE100 / Fold step 4): `Set `VITE_API_URL` to the API origin and serve the web on a `CORS_ORIGINS` port: the Vite `/api` proxy does not serve browser calls (L053).`
  fix: Ganti tanda titik dua (`:`) menjadi titik (`.`) untuk memisahkan instruksi prosedural (14 kata) dari penjelasan deskriptif (10 kata):
    ```markdown
    Set `VITE_API_URL` to the API origin and serve the web on a `CORS_ORIGINS` port. The Vite `/api` proxy does not serve browser calls (L053).
    ```

- id: F3
  severity: medium
  rule: Fold step 6
  path: .agents/skills/print-report/references/frontend.md:89
  evidence: Token `(L059)` disisipkan di tengah baris 89 dan di tengah kalimat majemuk berpemisah titik-koma: `report with `received` before it writes it. Only `received` resolves the print (L059); `expired`, or no`. Baik baris 89 maupun baris 90 tidak berakhir dengan `(L059)`.
  fix: Pecah kalimat menjadi dua sehingga kalimat aturan selesai dan baris diakhiri dengan `(L059).`:
    ```markdown
    The host answers a report with `received` before it writes it. Only `received` resolves the print (L059).
    An `expired` message, or no `received` within 10 s, rejects with "Waktu menyiapkan laporan habis. Persempit filter atau coba lagi."
    ```

- id: F4
  severity: low
  rule: Fold step 4
  path: .agents/skills/backend-testing/SKILL.md:93
  evidence: Pengecualian `except an ARCH_ONLY=1 run` dari teks aturan asli L063 (`While a full API suite runs, start no other bun test in apps/api except an ARCH_ONLY=1 run.`) dihilangkan pada baris hasil fold. Meskipun penghilangan ini memperketat larangan (sejalan dengan temuan L069 bahwa N1 timeout di bawah beban paralel), penghilangan klausa ini merupakan kondisi yang di-drop dari rule awal.
  fix: Pertahankan jika penghilangan exception memang disengaja karena efek L069, atau kembalikan klausa jika `ARCH_ONLY=1` tetap diizinkan saat suite penuh berjalan.

- id: F5
  severity: low
  rule: -
  path: .agents/skills/backend-verify/SKILL.md:57
  evidence: Aturan L069 diletakkan pada baris 57 di bawah sub-bagian `Also run when they apply:`, padahal step 8 (`bun run test` di `apps/api`) adalah gate wajib dan tabel fold yang disetujui menyebut `backend-verify → step 8`.
  fix: Pindahkan catatan baris 57 ke catatan Step 8 di bawah tabel verifikasi agar posisinya tidak rancu dengan langkah opsional seperti `bun audit` atau `migration-test`.

Coverage:
- 12 file hasil edit pada commit `a9496589` (`.agents/prompt-review.md`, `.agents/skills/backend-database/SKILL.md`, `.agents/skills/backend-testing/SKILL.md`, `.agents/skills/backend-verify/SKILL.md`, `.agents/skills/branch-finish/SKILL.md`, `.agents/skills/feature-design/SKILL.md`, `.agents/skills/frontend-testing/SKILL.md`, `.agents/skills/frontend-verify/SKILL.md`, `.agents/skills/orchestrator/references/transports.md`, `.agents/skills/print-report/references/frontend.md`, `AGENTS.md`, `docs/lessons/README.md`).
- 5 file target yang sudah memuat aturan sebelumnya (`docs/ai-development-flow.md`, `.agents/skills/feature-plan/SKILL.md`, `.agents/skills/orchestrator/references/worker-spec.md`, `.agents/skills/print-report/SKILL.md`, `.agents/skills/frontend-ui/SKILL.md`).
- 18 file lesson yang dihapus (`docs/lessons/L052` sampai `L069`) beserta perbandingan word-by-word antara `## Rule`/`## Guard` dan baris target.
- Verifikasi keberadaan dan sitasi ID pada seluruh baris tabel index `docs/lessons/README.md`.
- Persyaratan headless review dan workflow-docs DESIGN stage.

Limitations:
- Tidak menjalankan shell command atau eksekusi script validasi (`bun test`, `lessons.ts check`, `git diff`) karena batasan ketat headless plan mode tanpa akses shell. Seluruh verifikasi dilakukan murni berbasis pembacaan file repository.

## Dispositions

- F1 (medium) ACCEPTED. `backend-testing` Run: the L063 line now ends on its id; the T05 sentence moved to its own line.
- F2 (medium) ACCEPTED. `frontend-testing` step 4: split into an instruction (14 words) and a reason sentence.
- F3 (medium) ACCEPTED. `print-report/references/frontend.md` Host flow step 3: the L059 sentence ends on its id; the expiry rule is its own sentence.
- F4 (low) ACCEPTED as intended, made explicit. L063 allowed an `ARCH_ONLY=1` run beside the full suite; L069 (same fold) proved
  that the arch run times out under that load. `backend-testing` now says: "An `ARCH_ONLY=1` run waits too: parallel load times out arch N1 (L069)."
- F5 (low) ACCEPTED. The L069 line moved from "Also run when they apply" into the step 8 row of the `backend-verify` table.

Fix commit: 8c7fa6c0. Round 2: `docs/reviews/2026-11-03-lessons-fold-design-r2.md` (APPROVED).
