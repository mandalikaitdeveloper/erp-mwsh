# CODE review — purchase WO candidate card, branch, round 1

Reviewer: codex:gpt-6-luna, effort medium, `codex exec -s read-only` (Codex CLI 0.169.0; reviewer probe passed 2026-11-20 in a scratch worktree: write and `git log --output` refused, no file left)
Author: Claude Code (claude:opus-5-5)
Reviewed commit: 78d298c6459a5a6a97269614b6648b143f4b45bb
Diff: `git diff 6f96ef7b431efb91161f7ee6d2c96f51807c1ba1..78d298c6459a5a6a97269614b6648b143f4b45bb` (copy at `/tmp/purchase-wo-candidate-card/review-78d298c6459a5a6a97269614b6648b143f4b45bb.diff`)
Plan: `docs/plans/2026-11-20-purchase-wo-candidate-card.md`

## Attempt 1 — BLOCKED (unread)

The prompt named the diff under the session scratchpad path. The reviewer could not open it: it read `-Users-mandalika-…` as `-Users/mandalika-…`. A `BLOCKED` reply counts as unread. Fix on the author side: copy the diff to `/tmp/purchase-wo-candidate-card/` (L099) and run the same round again.

## Attempt 2 — verdict

```text
Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan terbuka. Perubahan memulihkan kartu kandidat pada tab “Draf & WO”, memakai periode WO bersama, dan menjaga pemeriksaan izin kategori.

Findings: none

Coverage:

- File: `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`, plan mini beserta `## Record`, diff, `ui.md`, dan `README.md`.
- Kode dan tes: `index.tsx`, `candidates-card.tsx`, `ready-work-order-section.tsx`, `po-list-tabs.ts`, kedua tes PO yang berubah, serta referensi `candidates-list.tsx`, `candidates-card.test.tsx`, dan `candidates.route.ts`.
- Aturan: katalog frontend, frontend-code-review, frontend-security-review, frontend-auth Checklist B, testing-policy, `docs/DESIGN.md` untuk pola daftar, OWASP coverage, dan bukti security.
- Perilaku dan integritas: bukti RED dalam ledger menghubungkan gejala dengan kartu yang hilang dan helper periode yang belum ada. Tes baru memeriksa kategori, urutan kartu, periode, reset halaman, dan tab lain. Skenario idempotensi: perubahan hanya membaca; mutasi tambah-ke-draf tetap memakai key yang sudah ada. Skenario race: tidak ada mutasi baru; perubahan alokasi tetap divalidasi server. Skenario N+1: satu query kandidat per kategori terbaca, maksimum tiga, tidak per baris.
- ### Coverage (owasp.md)
  - Idempotency: not found: checked add-to-draft keeps one key per dialog open (`use.candidates.ts`); this change adds no mutation.
  - Race conditions: n/a: no new write; the WO version and allocation checks stay on the server.
  - N+1: not found: HTTP calls are one candidate query per category in scope (at most 3), never per row (FD06).
  - A01 Access control / API1 / API5 / API7: not found: cards render only for categories the viewer can read (`index.tsx`, `readableCategories`); the card and the list check `has(readPerm)` again; the backend `requirePerm` per category route is the boundary.
  - A02 Misconfiguration / API8: n/a: no config, env, or header change.
  - A03 Supply chain: n/a: no dependency change.
  - A04 Cryptography: n/a: no token or crypto code touched.
  - A05 Injection: not found: no `dangerouslySetInnerHTML`; print HTML escapes values; the URL carries only `wo_month`, `wo_year`, `wo_page`, `category`.
  - A06 Insecure design / API6: n/a: approval and correction keep their server rules (BR1, BR21).
  - A07 Authentication / API2: n/a: no session or token code touched.
  - A08 Data integrity: not found: the client sends no total, status, or owner as an authority.
  - A09 Logging and alerting: n/a: no logging added.
  - A10 Exceptional conditions: not found: each card keeps its loading, empty, and error-with-retry states.
  - API3 Object properties: n/a: response DTOs come from `@erp/shared` unchanged.
  - API4 Resource consumption: not found: each candidate query is capped at 500 rows on the server (`MAX_CANDIDATES`).
  - API9 Inventory: n/a: no new endpoint.
  - API10 Third-party APIs: n/a.

Limitations: Tes dan gate tidak dijalankan sesuai instruksi. Verifikasi visual browser juga tidak dilakukan; ledger melaporkan pemeriksaan otomatis lulus dan menyatakan browser belum diperiksa.```

## Dispositions

No findings. The CODE gate closes on commit 78d298c64. Later commits on this branch add only review records and plan ledger rows (`.agents/prompt-review.md` rule 4).

Candidate lessons: the BLOCKED attempt repeats L099 (reviewer input outside `/tmp/<topic>/`); no new lesson.
