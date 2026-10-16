# Spec review r5 — integration outlet stock

- Reviewed commit: `ee18da2a`
- Reviewer CLI: `codex exec -s read-only` (codex-cli 0.162.1)
- Model: `gpt-6-luna`
- Author: Claude Code (coordinator)

## Reviewer reply (verbatim)

Verdict: REVISE  
Ringkasan: **[Certain]** Paging dengan `fg_codes` tidak memenuhi jaminan bahwa semua FG yang diminta akan dikembalikan. Cursor hanya menyimpan `fg_slug` terakhir, lalu query menerapkan cursor itu ke daftar FG yang sudah difilter.

Findings:
- id: F1
  severity: high
  path: docs/superpowers/specs/2026-10-16-integration-outlet-stock-design.md:130-131, 175-178, 193
  evidence: §6.3 menjamin semua FG yang diminta kembali setelah consumer mengikuti cursor sampai `null`. Namun, §7.2 menerapkan `f.slug > cursor.slug` pada query berfilter dan membuat cursor dari slug item terakhir. Dengan `fg_codes=A,Z`, `take=1`, dan slug A lebih dahulu, halaman pertama mengembalikan A; halaman kedua memakai cursor A dan tidak mengembalikan Z karena Z memang tidak diminta. `next_cursor` menjadi `null`, sehingga Z hilang. Jika urutan slug berlawanan dengan urutan code, filter set yang sama dapat membuat cursor berhenti sebelum seluruh code terambil.
  fix: Definisikan paging untuk `fg_codes` secara eksplisit. Contohnya, tolak `cursor` saat filter digunakan dan kembalikan seluruh hasil filter dalam satu respons; atau tetapkan mekanisme cursor yang menjaga daftar filter dan menjamin semua item kembali. Selaraskan schema, query, tes, dan acceptance criteria.

Coverage: Instruksi `AGENTS.md`, `CLAUDE.md`, `docs/ai-development-flow.md`, `docs/product-context.md`, `.claude/CLAUDE.md`, `.agents/prompt-review.md`; spec penuh dan disposisi review ronde 1–4; spec dasar Integration API dan spec outlet inventory; SOP backend/frontend, testing policy, serta `docs/DESIGN.md`; sumber terkait router, katalog, scope, sanitizer, query stok outlet/FG, skema shared, parser dan halaman dokumentasi FE, README, OpenAPI, serta checklist skill backend/frontend review, security, type safety, dan RBAC.

Limitations: Implementasi endpoint belum tersedia, sehingga perilaku runtime dan keamanan implementasi belum dapat diperiksa. Tidak menjalankan test atau gate sesuai instruksi.
## Disposition (coordinator, `receiving-code-review`)

- **F1 — rejected (same claim as r1 F1).** With `fg_codes=A,Z` and `take=1`, page 2 runs `f.id IN (id_A, id_Z) AND f.slug > slug_A ORDER BY f.slug LIMIT 2`. The filter set does not change between pages, so the query returns Z, and `next_cursor` is null only after Z. The claim "Z is not requested" contradicts the input. Review cap (5) reached with this high finding disputed. The pipeline stops for the user decision (stop rule: high/medium open after the cap). Option offered to the user: remove paging when `fg_codes` is present (reject `cursor`/`take` with 422 and return all requested items in one response; `fg_codes` has a maximum of 100 items).

## User decision (2026-10-16)

The user chose "Hapus paging fg_codes". Spec U7: with `fg_codes`, `cursor` and `take` are rejected (422), and one response returns all requested FG with `next_cursor: null`. The user authorized one extra review round (r6) after the cap.
