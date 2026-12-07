# Review DESIGN+PLAN r1 — item master data guards

Reviewed commit: `82751169a` · Reviewer: Codex CLI `codex exec -s read-only`, model gpt-6-luna, effort high · Author: Claude Code claude-opus-5-5

```text
Verdict: REVISE  
Summary: Ada celah desain pada penanganan jawaban simpan yang hilang, dan rencana track tidak mengikuti aturan worktree. Beberapa keputusan juga perlu diluruskan sebelum plan disetujui.

Findings:
- id: F1
  severity: medium
  rule: DS-M07, FS12
  path: docs/modules/master/unit/ui.md:26
  evidence: UI menyatakan DS-M07 di luar scope, padahal backlog DS-M07 di `docs/DESIGN.md:938` mewajibkan adopsi saat dialog tersebut disentuh. Plan di `docs/plans/2026-12-07-item-master-data-guards.md:12` juga mengecualikan adopsi; `ui.md:24` mengarahkan error jaringan ke toast, sementara DS-M07 mensyaratkan status simpan yang belum pasti.
  fix: Tambahkan penanganan outcome yang belum pasti dan syarat retry aman pada desain, AC, serta task plan; atau selesaikan konflik ini lewat keputusan yang sesuai dengan aturan DS-M07.

- id: F2
  severity: medium
  rule: `docs/ai-development-flow.md` §6.3
  path: docs/plans/2026-12-07-item-master-data-guards.md:61
  evidence: Track BE dan FE sama-sama memakai `feature/item-master-data-guards`; T6 dan T9 dapat berjalan setelah T5. Flow §6.3 mewajibkan worktree dan branch terpisah untuk tiap track pada Full.
  fix: Tetapkan worktree dan branch terpisah untuk BE dan FE, lalu perbarui dependensi, fork SHA, serta hand-off dan merge track.

- id: F3
  severity: low
  rule: D14
  path: docs/modules/master/unit/README.md:134
  evidence: Keputusan menyebut unique key `units.slug` sebagai “lock”. D14 mengatur check-then-act dengan row lock atau advisory lock; desain ini mengandalkan constraint unik secara atomik dan tidak melakukan check-then-act.
  fix: Hapus label D14 dari keputusan dan task terkait; rujuk D13 untuk constraint, sambil mempertahankan uji konkurensi AC6.

- id: F4
  severity: low
  rule: BR7
  path: docs/modules/master/unit/README.md:98
  evidence: BR7 mensyaratkan query duplikat production sebelum release. Plan tidak memiliki langkah atau verification untuk mencatat hasil query tersebut sebelum proses rilis.
  fix: Tambahkan pemeriksaan rollout dan tempat pencatatan hasilnya, atau nyatakan secara eksplisit bahwa pemeriksaan tersebut menjadi gate proses rilis di luar plan ini.

Coverage: Saya membaca AGENTS.md dan vocabulary `docs/product-context.md`; delta README/API/UI, plan, slices-todo, PRD; sumber backend, frontend, schema, helper, serta test yang disebutkan; rule catalogs backend/frontend; dan DS-M01–DS-M07. Saya mencocokkan slug AC3–AC8 dengan `normalizeSlug`.
Limitations: Saya tidak menjalankan tes atau gate. Saya tidak memeriksa data production atau membuktikan hasil query rollout BR7.```

## Dispositions

- F1 (medium, DS-M07): accepted. User decision 2026-12-07: adopt DS-M07 without an `idempotency_key`. Added BR9, AC10, AC11, ui.md rows, SOP row DS-M07/FS12, plan T19 and T10 (c)(d), N4, N5.
- F2 (medium, flow §6.1): accepted. The rule is in §6.1 ("One feature, both tracks (Full)"), not §6.3. Tracks now run on `-be` and `-fe` worktrees from the Fork SHA (N6, T8, T12, Ownership).
- F3 (low, D14): accepted. SOP row relabeled D13 (race), D14 n/a; T6 Rules drop D14.
- F4 (low, BR7): accepted. README `## Rollout` holds the read-only query; T18 puts it in the PR body. The user owns the deploy.

Candidate lessons: F1 — a design that touches a write dialog checks the DESIGN.md adoption table (DS-M07 row) before it marks DS-M07 out of scope.
