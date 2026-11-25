# CODE review confirmation 2 — mutation-outcome-states (fix check of confirmation 1)

- scope: confirmation (docs only), `POLICY.md` → Manual merge rule item 3
- Reviewed SHA: b076f88c5 (delta 126b3edd3..b076f88c5, without `docs/reviews/`)
- Reviewer: Codex CLI 0.172.0, model `gpt-6.2-sol`, effort `xhigh`, `codex exec -s read-only`
- Verdict: REVISE with only low findings → counts as APPROVED (`orchestrator/references/review-loop.md` step 6)

## Reply

Verdict: REVISE  
Summary: [Certain] Enam temuan diperbaiki. C-F4 dan C-F7 masih sebagian. Delta juga memuat argumen Orca yang tidak lengkap, instruksi yang melebihi 20 kata, dan aturan L310 yang perlu diringkas menjadi satu perintah.

Confirmation 1 status:  
C-F1 → fixed  
C-F2 → fixed  
C-F3 → fixed  
C-F4 → partly fixed  
C-F5 → fixed  
C-F6 → fixed  
C-F7 → partly fixed  
C-F8 → fixed

Findings:

- id: C2-F1  
  severity: low  
  rule: -  
  path: docs/plans/2026-11-25-mutation-outcome-states.md:340  
  evidence: T15 masih menetapkan `qa` / `Next: QA` saat records, lalu `implemented` saat `branch-finish`. `.agents/skills/branch-finish/SKILL.md:98` menetapkan perubahan status sebelum review CODE terakhir. Baris 102 menetapkan `implemented` / `Next: -` untuk mode solo.  
  fix: Jadikan `implemented` / `Next: -` target verifikasi T15. Pertahankan checkpoint historis pada Ledger baris 451.

- id: C2-F2  
  severity: low  
  rule: -  
  path: .agents/skills/orchestrator/references/transports.md:256  
  evidence: Baris 264 sudah mensyaratkan worktree yang masih ada. Prosedur reviewer masih mengatakan “Create the review worktree once”, lalu menyuruh checkout sebelum setiap review tanpa memeriksa keberadaannya.  
  fix: Periksa keberadaan worktree reviewer sebelum checkout. Buat worktree pengganti jika sudah dihapus.

- id: C2-F3  
  severity: low  
  rule: -  
  path: .agents/skills/orchestrator/references/transports.md:248  
  evidence: Kalimat prosedural pada baris 248–249 dan 264–265 masing-masing berisi 29 kata berdasarkan pemisahan spasi. `docs/conventions/writing-standard.md:47` membatasi kalimat prosedural hingga 20 kata.  
  fix: Pisahkan pilihan worktree, pemeriksaan SHA, dan peluncuran worker menjadi instruksi pendek.

- id: C2-F4  
  severity: low  
  rule: -  
  path: docs/lessons/L289-orca-new-child-base-main.md:20  
  evidence: Ringkasan guard menyuruh meneruskan `--worktree path:` atau `--base-branch`. Rujukannya di `.agents/skills/orchestrator/references/transports.md:248` menyertakan nilai untuk kedua opsi.  
  fix: Tulis `--worktree path:<real path>` dan `--base-branch <branch>`.

- id: C2-F5  
  severity: low  
  rule: -  
  path: docs/lessons/L310-orca-settled-worker-worktree-removed.md:16  
  evidence: Aturan bersyarat ini berisi 17 kata, tetapi menggabungkan dua tindakan berurutan dan klausa “send fails”. `.agents/skills/lessons-learned/SKILL.md:51` meminta satu kalimat perintah. Teks yang sama muncul di `docs/lessons/README.md:331`.  
  fix: Gunakan “Start a new worker for the next dispatch if Orca removed the settled worker’s worktree.” Pindahkan urutan merge dan alasan kegagalan `send` ke Guard. Samakan teks aturan di indeks.

Coverage: Seluruh delta delapan berkas untuk `b076f88c5ba740418d65df4bf1fe5ba1aa2556cd`, seluruh disposisi C-F1–C-F8, dan rujukan terkait. Saya mencocokkan perubahan dengan ADR 0015, FS10, FS12, FQ08, BR9, BR15, catatan review, dan sumber kode serta tes yang dirujuk. Semua aturan lesson yang diubah memenuhi batas 20 kata.

Limitations: Identitas commit dan kelengkapan delta mengikuti berkas yang diberikan. Saya tidak menjalankan Git, tes, atau Orca sesuai batas akses baca saja.
## Dispositions (author)

Only low findings remain. They start no new round and are listed in the PR as accepted risks (`POLICY.md` item 4).

| Finding | Severity | Status |
|---|---|---|
| C2-F1 | low | accepted risk: T15 Verification text still names `qa` as the records-step target |
| C2-F2 | low | accepted risk: the reviewer-worktree procedure in transports.md does not repeat the existence check |
| C2-F3 | low | accepted risk: two procedural sentences in transports.md exceed 20 words |
| C2-F4 | low | accepted risk: L289 guard names the options without their values |
| C2-F5 | low | accepted risk: L310 rule joins two actions in one sentence |

Approved head for `POLICY.md` item 3: b076f88c5 (code patch-id equal to round 6 at 901326d00).
