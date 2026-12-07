# PLAN review r1 — list search loading

- Stage: PLAN (Standard: combined DESIGN+PLAN)
- Reviewed commit: `b950ecdc9`
- Reviewer: Codex CLI via Orca (dispatch `ctx_bfb4a0299bde`), model `gpt-6-luna`, effort `medium`
- Worktree: detached `/private/tmp/list-search-loading/review-wt`; `git status` clean before and after
- Author: claude:opus-5-5 (discovery), claude:sonnet (design and plan)

## Reviewer reply (verbatim; the reviewer listed F1 twice)

Verdict: REVISE
Summary: [Certain] Rencana cukup rinci, tetapi helper yang diusulkan menerapkan staleTime "static" secara luas dan berisiko mencegah penyegaran data pada navigasi berikutnya. Saya tidak dapat menyetujui sebelum semantik cache dan pengujian kegagalan diperjelas.

Findings:
- id: F1
  severity: high
  rule: FD05
  path: docs/plans/2026-12-07-list-search-loading.md
  evidence: D1 mengubah semua loader menjadi query dengan staleTime: "static"; ini membuat data hasil prefetch tidak stale dan dapat terus dipakai sesudah cache ada, walau factory normal punya staleTime berbeda. Pola commit c98ee282c memakai query(options) tanpa memaksa static.
  fix: Jangan override staleTime secara default; gunakan opsi yang mempertahankan kebijakan staleTime pabrik dan pastikan hover preload tetap memulai request.

Coverage: Membaca instruksi repo, product context, rencana, rule catalog, errors-and-pending, precedent commit, dan scratch FG fix. Tidak selesai mengaudit seluruh path dan tes yang diwajibkan.
Limitations: Tidak memeriksa flow §§2/5/6/7, DESIGN, vitest config, semua rute dan komponen, atau menjalankan tes sesuai permintaan baca-saja.

## Dispositions

- F1 — **Rejected.** Evidence:
  1. `queryClient.query` uses the passed `staleTime` only for its own fetch decision:
     `query.isStaleByTime(resolveQueryValue(defaultedOptions.staleTime, query)) ? await query.fetch(...) : query.state.data`
     (`node_modules/.bun/@tanstack+query-core@5.104.0/.../queryClient.js:374-378`). It does not set the staleness that
     the table hook sees. The hook's `QueryObserver` reads its own `this.options.staleTime`
     (`queryObserver.js:256`), that is the factory value or the global 15 minutes (`apps/web/src/lib/query.ts:15`).
     So the cache does not become "never stale"; the hook refetches by its own rules.
  2. The repo rule mandates the form: FD05 "New or changed loaders prefetch with
     `context.queryClient.query({ ...opts, staleTime: "static" })`" (`.agents/skills/frontend-dev-flow/references/rules.md:78`);
     `frontend-route/SKILL.md:79`: "`staleTime: "static"` fetches only when the cache has no data. The hook keeps the global `staleTime`".
  3. The two places where a factory needs a re-read on every load (`staleTime: 0`: outlet grids, Forecast settings) use
     `revalidate: true` in D1, which keeps the factory `staleTime`.
  4. Hover preload (`defaultPreload: "intent"`) still starts the request when the cache has no data; with data, the
     component's observer decides the refetch.

## Round note

The reviewer states it did not finish the required audit (Coverage, Limitations). r1 is a partial review. r2 is a full
review of the same commit content plus this record, not a delta review.

Candidate lessons: a large plan review at effort medium stopped early; give the reviewer the claim list in slices.
