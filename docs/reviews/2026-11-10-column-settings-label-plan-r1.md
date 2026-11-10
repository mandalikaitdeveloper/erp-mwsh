# PLAN review r1 — column settings label

Reviewed commit: `a5a50f0a8929305550a86c6e4f9a19ce2e0e3fc7` (rebased later onto `origin/main` as `3f87372c`; plan text identical)
Reviewer: Codex CLI 0.167.0 · Model: `gpt-6.1-sol` · Effort: `high` · Sandbox: `read-only`
Plan: `docs/plans/2026-11-10-column-settings-label.md`

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Ada dua temuan medium pada integrasi dan definisi F008. Ada satu temuan low pada cakupan pembaruan dokumentasi aturan.

Findings:
- id: F1
  severity: medium
  rule: F008 (usulan), feature-plan task rules
  path: docs/plans/2026-11-10-column-settings-label.md:55
  evidence: T5 tidak mencantumkan `apps/web/scripts/conventions/index.ts`. Runner mengimpor `rules` dari registry tersebut (`check-conventions.ts:3`), yang memakai daftar eksplisit (`conventions/index.ts:11`). Menambahkan file F008 saja tidak mengaktifkannya. Gate tetap dapat menghasilkan nol pelanggaran tanpa menjalankan F008.
  fix: Tambahkan registry ke T5. Daftarkan F008 dan verifikasi bahwa daftar aturan yang dipakai runner benar-benar memuatnya.

- id: F2
  severity: medium
  rule: F008 (usulan)
  path: docs/plans/2026-11-10-column-settings-label.md:60
  evidence: N1 menandai header yang bukan string literal. Namun, `inventory/fg/stock/components/table/columns.tsx:22` memakai `header: name`, dengan `name` bertipe string dari `locationKeys: [string, string][]`. Pola sama terdapat pada kolom stok RM (`columns.tsx:21`). Backfill hanya menjanjikan label untuk header non-string. Akibatnya, F008 menolak kolom lokasi yang sudah memiliki label valid.
  fix: Bedakan ekspresi bertipe string dari renderer header. Izinkan identifier dan template yang menghasilkan string. Tambahkan kasus verifikasi untuk header dinamis, label dinamis, factory dengan shorthand `id`, serta pengecualian group dan `select`.

- id: F3
  severity: low
  rule: FU09/F008 (usulan)
  path: docs/plans/2026-11-10-column-settings-label.md:56
  evidence: T6 dan ownership belum mencakup beberapa panduan aktif. Checklist `.agents/skills/frontend-ui/SKILL.md:186` belum mendapat FU09. `.agents/skills/frontend-verify/SKILL.md:74` mencantumkan aturan error secara eksplisit. `docs/conventions/frontend-check-conventions.md:12` juga memiliki tabel aturan. Pembaruan yang direncanakan meninggalkan panduan tersebut tidak lengkap.
  fix: Tambahkan pembaruan checklist dan panduan checker ke T6 beserta ownership-nya. Periksa referensi aktif lain yang membatasi daftar pada F001–F007.

Coverage: Membaca penuh AGENTS.md, CLAUDE.md, product context, dan plan. Memeriksa tiga primitive tabel; runner, registry, helper, F007, dan tes F007; kedua file Forecast RM yang diwajibkan. Memeriksa factory kolom, loop dinamis, grouped columns, penyimpanan preferensi, dan spread `meta`. Menerapkan katalog frontend, referensi data-table, DESIGN.md, discovery §5, testing policy, serta aturan task, dependency, dan ownership feature-plan.

Limitations: Tidak menjalankan tes, gate, atau browser, serta tidak mengubah berkas. Tidak membaca seluruh 35 file backfill secara penuh. Review mencakup plan pada commit `a5a50f0a8929305550a86c6e4f9a19ce2e0e3fc7`; implementasi belum dinilai.

## Dispositions

- F1: accepted. `apps/web/scripts/conventions/index.ts:11` holds the explicit `rules` array. T5 now
  lists the registry, runs `--rule F008`, and proves exit 1 with a probe (N6).
- F2: accepted. `inventory/fg/stock/components/table/columns.tsx:22` uses `header: name`. N1 now
  flags only renderer headers (arrow function or function expression) and lists the test cases.
- F3: accepted. T6 and the docs ownership row now list `frontend-ui/SKILL.md`,
  `frontend-verify/SKILL.md`, `frontend-code-review/SKILL.md`, `frontend-dev-flow/references/`
  (`architecture.md`, `setup.md`), and `docs/conventions/frontend-check-conventions.md`, with an
  L005 grep as verification.
- Author change outside the findings: the lesson id moves from `L096` to `L097`; `origin/main`
  added `L096-migration-grant-copied-table.md`.
