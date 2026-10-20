# Review — rust-turbo-flow, DESIGN (workflow docs), round 7 (extra round, user approved)

- Reviewed commit: 5f40ed59 (base 1594b5d5)
- Reviewer: Codex CLI 0.163.0, model gpt-6-luna, reasoning effort high, `codex exec -s read-only`
- Author: Claude Code (claude-opus-5-5)

## Reviewer reply

```text
Verdict: REVISE  
Summary: [Certain] Perbaikan round 6 selaras dengan O7 dan batas review: review track dan review branch adalah tahap terpisah, tanpa loop tambahan. Tersisa tiga temuan medium pada template ekspor, instruksi menjalankan gate oleh reviewer, dan penggunaan typed Hono client sebelum route tersedia.

Findings:
- id: F1
  severity: medium
  rule: -
  path: [.agents/skills/export-csv/references/plan-rows.md:4,13](/Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN-flow/.agents/skills/export-csv/references/plan-rows.md:4)
  evidence: Instruksi backend-only menyuruh mempertahankan T1–T3 dan T6. Namun T6 bergantung pada T5, task FE yang dihapus, dan mencantumkan dokumen UIT FE. Mengikuti template ini menghasilkan dependensi yang tidak ada.
  fix: Buat baris T6 backend-only tanpa dependensi T5 dan tanpa UIT FE, atau instruksikan planner menghapus T6 bila tidak ada pekerjaan dokumentasi yang relevan.
- id: F2
  severity: medium
  rule: -
  path: [.agents/skills/feature-execute/SKILL.md:122-126](/Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN-flow/.agents/skills/feature-execute/SKILL.md:122)
  evidence: Review seluruh branch menyatakan review “runs `bun scripts/check-parity.ts --strict`”. `.agents/prompt-review.md:116` melarang reviewer menjalankan tes atau gate dan menyatakan author menyediakan hasil verifikasi. O7 juga menjalankan parity sebelum review branch.
  fix: Jalankan parity sebagai langkah author/integrasi, lalu sertakan hasilnya untuk reviewer. Pertahankan pemeriksaan route oleh reviewer tanpa memerintahkannya menjalankan gate.
- id: F3
  severity: medium
  rule: -
  path: [docs/ai-development-flow.md:200-203](/Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN-flow/docs/ai-development-flow.md:200)
  evidence: §6.2 menyebut FE dapat memakai `hc<AppType>` saat contract lock selesai. Sebelum route didaftarkan, `AppType` yang diekspor di `apps/api/src/rpc.ts:1-3` belum memuat endpoint baru; pemanggilan endpoint itu melalui typed client tidak dapat diketik. `frontend-api-client` menyatakan `apiFetch` adalah transport standar dan route mungkin belum ada sebelum merge BE.
  fix: Tegaskan FE memakai DTO `@erp/shared` bersama `apiFetch` selama route belum tersedia. Izinkan typed Hono client untuk endpoint baru setelah route nyata masuk ke `AppType`.

Coverage: Membaca `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`, `docs/ai-development-flow.md`, `.agents/prompt-review.md`, delta round 7 penuh, catatan round 6, `docs/team.md`, `.claude/settings.json`, seluruh lima skill lintas-track baru beserta referensinya, `docs/conventions/discovery.md`, `rules/owasp.md`, aturan S20–S26, dan skill `SKILL.md` yang berubah. Memeriksa referensi contract lock, route yang belum tersedia, review per track/O7, batas review, branch-finish, serta kode RPC dan pola API client terkait.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Izin perintah diperiksa dari `.claude/settings.json`, bukan diuji saat runtime.```

## Author dispositions

- F1 (medium) — accepted, fixed. `export-csv/references/plan-rows.md`: a backend-only export keeps T6 with a dependency on T3 only and without the FE UIT document.
- F2 (medium) — accepted, fixed. `feature-execute` §4 whole-branch review: the author runs `check-parity.ts --strict` on the merged branch and gives the output to the reviewer; the reviewer runs no gate (prompt-review rule 6).
- F3 (medium) — accepted, fixed. Flow §6.2: `apiFetch` with `@erp/shared` DTOs is the standard transport; the typed Hono client can call a new endpoint only after its route merges into `AppType`. The frontend skills already say `apiFetch` is standard and no feature uses `hc<AppType>`.
