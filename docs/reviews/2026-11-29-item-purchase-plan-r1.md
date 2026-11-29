# Item purchase data (S2) — PLAN review r1

Reviewed commit: ede32ac0e
Reviewer: Codex CLI 0.172.0 on Orca 1.4.279, model gpt-6-luna, effort high
Author: Claude Code (claude-opus-5-5), ARC = Mikael
Slices: P (contract and backend) dispatch ctx_c10c4d3ca95e; Q (frontend, records, QA) dispatch ctx_f963e23350d3; run run_803c9d2c6f34
Note: both reviewers first ended their turn without `worker_done`; one nudge each delivered the full reply (no file change; `git status --short` empty before and after).

## Slice P reply

Verdict: REVISE
Summary: [Certain] Kontrak dan task backend mencakup sebagian besar kebutuhan slice. T4 memiliki urutan dependensi terbalik, dan verifikasi T7–T10 menyebut perintah tes yang tidak sesuai dengan skrip paket API.

Findings:
- id: P1
  severity: high
  rule: feature-plan Task rules 2
  path: docs/plans/2026-11-29-item-purchase-data.md: T4, Depends
  evidence: T4 bergantung pada T5, sedangkan T5 bergantung pada T3; T5 adalah self-review kontrak dan menyatakan verifikasi T4. Dengan demikian, task kontrak tidak dapat dimulai sebelum self-review yang bergantung pada hasil T4, dan T6 juga mensyaratkan T5.
  fix: Jadikan T4 bergantung pada T3. Jadikan T5 bergantung pada T4, lalu pertahankan T6 bergantung pada T4 dan T5.

- id: P2
  severity: high
  rule: feature-plan Task rules 7
  path: docs/plans/2026-11-29-item-purchase-data.md: T7 Verification
  evidence: T7–T10 menjalankan bun run --cwd apps/api test <path>, tetapi apps/api/package.json tidak mendefinisikan skrip test yang menerima argumen path. Skrip test menjalankan scripts/test-parallel.ts; runner itu memakai argumen path untuk memilih tes, tetapi perintah yang ditulis tidak meneruskan argumen tersebut melalui pemisah --.
  fix: Gunakan bentuk yang didukung runner, misalnya bun run --cwd apps/api test -- src/test/item/purchase/item-supplier.write.test.ts, dan sesuaikan pola yang sama pada T8–T10.

Coverage: [Certain] Saya memeriksa Change brief, ownership contract/BE, Execution Context, T4–T11, N1–N7, dependensi dan pemetaan kebutuhan backend, kontrak API/data/flow, serta skrip tes API. Saya meninjau risiko idempotensi, race D12–D14, dan N+1 berdasarkan skenario BR6, AB2–AB3, dan pola kueri daftar.
Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi. Saya tidak memeriksa slice frontend dan QA di luar kebutuhan dependensi lintas track.
### Dispositions (slice P)

- P1 (high): **rejected with evidence.** The order is intended. `feature-plan` step 8 runs the `self-review ARC` before the start bundle, so before the contract task; the template gives T4 `Depends: T5` and T5 the text "Runs before T4; T4's own Verification checks the contract" (`.agents/skills/feature-plan/templates/plan.md`, rows T4 and T5). T5 does not depend on T4's result. Clarified: T5 now says "Runs before T4 (before the start bundle …)".
- P2 (high): **rejected with evidence.** `bun run` forwards trailing arguments to the script, and the API runner documents this form: "A path argument selects one scoped serial run (`bun run test src/test/<module>/`)" (`apps/api/scripts/test-parallel.ts:5`, usage at line 16). Earlier plans use the same command and their ledgers show the scoped run (`docs/plans/2026-11-20-outlet-stock-code-nul.md:28,47`). No `--` is needed.

## Slice Q reply

Verdict: REVISE
Summary: [Certain] Ada satu celah cakupan UI: verifikasi T13 tidak menjalankan tes komponen RM yang disebutkan, sehingga pemindahan picker tidak benar-benar diverifikasi pada jalur script tersebut. Saya tidak menemukan temuan lain dalam slice Q.

Findings:
- id: Q1
  severity: medium
  rule: L102, L120
  path: docs/plans/2026-11-29-item-purchase-data.md:114
  evidence: T13 menyebut , tetapi hanya mencantumkan  sebagai file yang boleh ditulis dan tidak mencantumkan file tes RM. Script  menggunakan glob komponen ; folder  berisi tes yang seharusnya memverifikasi komponen RM setelah picker dipindahkan.
  fix: Cantumkan file tes RM yang relevan dalam Files dan jalankan nama file  secara eksplisit pada Verification T13.

Coverage: [Certain] Saya memeriksa T12–T22, N8, baris ownership , , dan , elemen serta permission matrix , konfigurasi Vitest dan script web. Saya juga memeriksa aturan workflow, tim, dan feature-plan yang relevan.
Limitations: [Certain] Saya tidak menjalankan tes atau gate sesuai instruksi. Pemetaan seluruh BR/AC dan detail backend di luar slice Q tidak dinilai.
### Dispositions (slice Q)

- Q1 (medium): **accepted.** T13 now lists `apps/web/src/test/inventory/rm/rm-supplier-table.test.tsx` and runs it by name with `test:ui`. While fixing it, the author found that the moved `supplier-picker.tsx` has three importers, not two: `rm-supplier-table.tsx:6-7`, `form/edit.tsx:15`, `form/rm-form-fields.tsx:12` (type `SupplierOption`). T13 Files, N8, and the fe ownership row now name all three.

## Candidate lessons

- Orca codex reviewers that answer in Indonesian (the AGENTS language rule) ended the turn without `worker_done` twice in one round; the spec already asked for it. Candidate: put the `worker_done` instruction as the last line of the spec and say "in English". Record only if it repeats.
