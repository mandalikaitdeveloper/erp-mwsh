# CODE review confirmation 1 — mutation-outcome-states (docs-only delta after round 6)

- scope: confirmation (docs only), `POLICY.md` → Manual merge rule item 3
- Reviewed SHA: 126b3edd3 (delta 901326d00..126b3edd3, 15 files whose PR diff changed, plus the plan text)
- Code check: the PR code diff (`apps/`, `packages/`) has the same patch-id as at round 6
- Reviewer: Codex CLI 0.172.0, model `gpt-6.2-sol`, effort `xhigh`, `codex exec -s read-only`
- Verdict: REVISE; 0 high, 2 medium, 6 low (all in docs written by the orchestrator)

## Reply

Verdict: REVISE
Summary: [Certain] L305 dan L306 perlu diperjelas agar aturan yang ditulis sesuai dengan FS12 dan BR9. Keputusan ronde 4–6, teks R5-M4, dan status PRD untuk mode solo sesuai dengan catatan yang diperiksa.

Findings:
- id: C-F1
  severity: medium
  rule: FS12
  path: docs/lessons/L305-resend-unlock-post-replay-codes.md:16
  evidence: Aturan mengizinkan kode yang muncul setelah pemeriksaan replay tanpa mensyaratkan bahwa kode itu eksklusif. Plan review r2 F1 menunjukkan `VALIDATION_ERROR` bisa muncul sebelum dan sesudah pemeriksaan replay.
  fix: Wajibkan daftar per command yang hanya memuat kode yang dapat muncul setelah pemeriksaan replay. Terapkan rumusan yang sama pada indeks lesson baris 326.

- id: C-F2
  severity: medium
  rule: BR9
  path: docs/lessons/L306-refresh-fresh-per-started-fetch.md:16
  evidence: Frasa `each fetch it started settled` mencakup fetch yang berakhir dengan galat dan mengabaikan target yang tidak sempat dimulai. BR9 dan `query-refresh.ts:30–35` mensyaratkan data baru dari fetch milik refresh itu sendiri untuk setiap target.
  fix: Nyatakan bahwa setiap target wajib berhasil menghasilkan data baru melalui fetch yang dimulai oleh refresh tersebut. Selaraskan indeks lesson baris 327.

- id: C-F3
  severity: low
  rule: "-"
  path: docs/plans/2026-11-25-mutation-outcome-states.md:247
  evidence: Keputusan tentang varian `warning` pada `Alert` merujuk ke ADR 0015 butir 7. Butir 7 membahas penolakan resend. Varian `warning` ada di butir 10.
  fix: Ubah rujukan menjadi ADR 0015 butir 10.

- id: C-F4
  severity: low
  rule: "-"
  path: docs/plans/2026-11-25-mutation-outcome-states.md:340
  evidence: Verifikasi T15 masih menyebut `qa` dan `Next: QA`. `docs/prd/README.md:67` mencatat `implemented` dan `Next: -`, sesuai aturan mode solo di `branch-finish` §3.
  fix: Selaraskan target verifikasi T15 dengan status akhir. Pertahankan status checkpoint sebelumnya pada baris Ledger.

- id: C-F5
  severity: low
  rule: BR15
  path: docs/lessons/L307-pending-write-one-keyed-slot.md:8
  evidence: Contoh r1 membahas callback pemeriksaan data yang melaporkan keberhasilan simpan. Temuan r1 `s2-F1` langsung membahas hilangnya slot. R3-H2 membahas klaim setelah antrean offline, sedangkan stale continuation adalah R3-H1. Guard di baris 20 menunjuk reducer untuk urutan klaim, padahal urutan itu ada di `use-command-outcome.ts:171–182` dan diuji di `use.command-outcome.test.tsx:495`.
  fix: Gunakan `s2-F1` sebagai bukti r1. Jelaskan H1 dan H2 secara terpisah. Tambahkan hook dan tes yang membuktikan klaim sebelum antrean.

- id: C-F6
  severity: low
  rule: "-"
  path: docs/lessons/L289-orca-new-child-base-main.md:20
  evidence: Bagian Guard masih diawali `None yet in the skill`, lalu menunjuk ke guard yang sudah ada di `transports.md:244–246`.
  fix: Hapus pernyataan lama dan sebutkan langsung guard aktif beserta verifikasi SHA.

- id: C-F7
  severity: low
  rule: "-"
  path: .agents/skills/orchestrator/references/transports.md:244
  evidence: Sisipan dua butir Orca membuat catatan L175 tentang `selector_not_found` pada baris 249–251 terbaca sebagai lanjutan L310. Instruksi penggunaan ulang di baris 256 dan 264 juga belum menyebut bahwa worktree harus masih tersedia.
  fix: Tempatkan catatan L175 kembali di bawah butir tentang path. Sebutkan syarat keberadaan worktree pada instruksi penggunaan ulang. Gunakan `path:<real path>` dan jelaskan bahwa default branch berlaku jika `--base-branch` tidak diberikan.

- id: C-F8
  severity: low
  rule: "-"
  path: docs/lessons/L310-orca-settled-worker-worktree-removed.md:16
  evidence: Judul dan aturan menyatakan penghapusan worktree sebagai akibat pasti setelah worker selesai. Ledger mencatat satu insiden penghapusan pada peluncuran fix r5. `transports.md:247` menyatakan Orca dapat menghapus worktree, dan lesson sendiri mencatat penggunaan ulang yang sebelumnya berhasil.
  fix: Jadikan aturan bersyarat. Mulai worker baru jika Orca sudah menghapus worktree. Selaraskan judul dan indeks lesson baris 331.

Coverage: Kedua diff untuk `126b3edd3f518bc076c9dd95655715ea9c964143`, 15 berkas perubahan, dan plan di atas `## Ledger`. Saya memeriksa rujukan ADR 0013/0014, baris indeks hasil merge, L289 dan L296–L301 beserta buktinya, petunjuk Orca, status PRD, teks R5-M4, serta pencatatan AB5/AB6 dan B8/B9 terhadap FS10, FS12, FQ08, DS-M07, dan BR1–BR15.

Limitations: Identitas SHA, asal perubahan dari `main`, kesetaraan patch-id, dan hasil verifikasi memakai bukti penulis. Pemeriksaan dilakukan secara statis dan baca-saja, tanpa menjalankan Git, tes, atau Orca. Kode dan risiko yang telah diterima tidak ditinjau ulang.
## Dispositions (author)

| Finding | Severity | Disposition | Fix |
|---|---|---|---|
| C-F1 | medium | Accepted | L305 rule and index row: codes raised exclusively after the replay check |
| C-F2 | medium | Accepted | L306 rule and index row: every target got new data from a fetch this refresh started |
| C-F3 | low | Accepted | Plan design decision cites ADR 0015 item 10 |
| C-F4 | low | Accepted | T15 Verification names `qa` at the records step and `implemented` at branch-finish (solo) |
| C-F5 | low | Accepted | L307 symptom names r1 s2-F1, r3 H1 and H2 apart; guard names the claim in `use-command-outcome.ts:171-182` and its test |
| C-F6 | low | Accepted | L289 guard points to the active transports.md line |
| C-F7 | low | Accepted | transports.md: the L175 note is whole again; the two lines follow it; reuse needs an existing worktree |
| C-F8 | low | Accepted | L310 title and rule are conditional ("may remove") |
