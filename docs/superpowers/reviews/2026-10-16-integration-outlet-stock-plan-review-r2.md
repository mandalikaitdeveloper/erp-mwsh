# Plan review r2 — integration outlet stock

- Reviewed commit: `5200f300`
- Reviewer CLI: `codex exec -s read-only` (codex-cli 0.162.1)
- Model: `gpt-6-luna`
- Author: Claude Code (coordinator)

## Reviewer reply (verbatim)

Verdict: REVISE  
Ringkasan: Plan memperbaiki temuan r1 tentang konsistensi snapshot, urutan middleware, dan penempatan FE RED. Namun, perubahan parser FE akan menolak parameter header pada OpenAPI katalog, dan query stok tanpa filter membatasi hasil sebelum filter FG aktif diterapkan.

Findings:
- id: F1
  severity: high
  path: docs/superpowers/plans/2026-10-16-integration-outlet-stock.md:1310-1312
  evidence: Plan membatasi `parameters[].in` ke `"query"` atau `"path"`. OpenAPI dasar memiliki parameter bearer di tingkat dokumen (`docs/superpowers/specs/2026-10-15-internal-integration-api-design.md`, §4–6), dan perluasan parser harus terus membaca dokumen katalog yang ada. `OperationSchema` saat ini (`apps/web/src/features/integration-client/integration-docs.openapi.ts:41-50`) belum membatasi lokasi parameter. Perubahan yang direncanakan membuat `.parse()` gagal jika operasi katalog memiliki parameter `"header"`.
  fix: Izinkan `"header"` pada schema parser, atau ubah cakupan validasi secara eksplisit agar parameter header yang sudah ada tetap dapat diparse. Tambahkan assertion parser untuk memastikan operasi katalog tetap terbaca.

- id: F2
  severity: medium
  path: docs/superpowers/plans/2026-10-16-integration-outlet-stock.md:951-962
  evidence: Query `latest` memilih baris stok tanpa join FG aktif. Query luar lalu memfilter `finish_goods.deleted_at IS NULL` dan `l.qty > 0`; jika FG dengan qty positif menempati `LIMIT take + 1`, tetapi FG aktif berikutnya memiliki qty 0 atau negatif, halaman dapat kosong atau melewatkan FG aktif. Spec §6.3 menjanjikan keyset atas FG aktif dengan qty positif, dan §7.2 menyebut `latest JOIN finish_goods` sebelum filter serta paging.
  fix: Terapkan filter FG aktif sebelum `LIMIT` dan keyset, misalnya dengan join FG aktif di CTE `latest` atau subquery yang memfilter FG sebelum pengurutan dan pembatasan.

Coverage: AGENTS.md, CLAUDE.md, .claude/CLAUDE.md, docs/ai-development-flow.md, docs/product-context.md; spec stok penuh, plan penuh, review r1 dan disposisi; SOP backend/frontend, testing-policy, DESIGN.md; skill checklist backend/frontend review, security review, type safety, RBAC; parser FE, generator OpenAPI, router/middleware integrasi, schema cursor shared, query stok outlet, model FGStock, serta file target yang disebut plan. Saya memeriksa gap spec, urutan tugas, anotasi skill, query contoh, dan kontrak parser.

Limitations: Tidak menjalankan test, gate, atau perintah yang menulis ke repository sesuai instruksi. Tidak memeriksa perilaku runtime PostgreSQL atau browser.
## Disposition (coordinator, `receiving-code-review`)

- **F1 — rejected.** `docs/integration/openapi.v1.json` has no parameter with `"in": "header"` (`grep -c '"in": "header"'` → 0). All 10 parameters are `"in": "query"`. Bearer auth is declared in `components.securitySchemes` and the top-level `security` array, not in `parameters`. The new endpoint adds only `path` and `query` parameters. So `z.enum(["query", "path"])` parses the catalog operations, and Task 9 already asserts that the catalog params parse with `in === "query"`.
- **F2 — rejected.** In SQL, `LIMIT` is applied after `FROM … JOIN … WHERE … ORDER BY`. The planned query is `FROM latest l JOIN finish_goods f ON f.id = l.fg_id AND f.deleted_at IS NULL WHERE l.qty > 0 [AND f.slug > cursor] ORDER BY f.slug ASC LIMIT take + 1`. The CTE `latest` has no `LIMIT`. So `LIMIT` counts only active FG with qty > 0, and no active FG is skipped. Task 6 tests this: FG `d` (deleted, qty 3) and `c`/`g` (qty ≤ 0) are absent, and the `take=1` walk returns `a, b, h` without a gap.

No plan change in this round.
