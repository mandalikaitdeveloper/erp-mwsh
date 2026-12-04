# CODE review r1 — item stock FG reject, track fe (S7b)

- Stage: CODE (Full tier), track fe, round 1.
- Reviewed commit: `b25522da6` (branch `feature/item-stock-fg-reject-fe`, base `fab9ca600`).
- Builder: Codex CLI (codex:gpt-6.1-terra, position FE).
- Reviewer: AGY (agy:gemini-4-neon-high), four parallel slices in the detached review worktree. The reviewer wrote no file (`git status` clean after each slice).
- Diff: `git diff fab9ca600..b25522da6 -- apps/web docs/reviews` (2048 lines).

| Slice | Files | Dispatch | Verdict |
|---|---|---|---|
| FA | routes, service, queries, hooks, search, view, files, and their tests | `ctx_8ec583b1ee42` | REVISE (2 high, 3 medium, 1 low) |
| FB | Reject side panel, form, file field, form schema, and their tests | `ctx_043b6a7bce2a` | REVISE (1 high, 7 medium, 1 low) |
| FC | stock columns, Daftar, stock screen, and their tests | `ctx_1d0844ce6576` | REVISE (3 medium, 2 low) |
| FD | Riwayat Reject, Dokumen reject, attachment list, Balik Dokumen, and their tests | `ctx_c876c58146c0` | REVISE (4 high, 3 medium, 2 low) |

## Findings and dispositions

The orchestrator read the cited lines of FA-F1, FA-F2, FB-F5, FC-F1, FD-F1, FD-F3, and FD-F9 before the dispositions. Every finding is accepted; the lows are fixed on this branch too.

| ID | Severity | Path | Finding (short) | Disposition |
|---|---|---|---|---|
| FA-F1 | high | `reject/use.reject.ts:46-56` | No `postReplayCodes` on the three action hooks: a rejection after "Kirim Ulang" is never shown and the form stays locked | accepted |
| FA-F2 | high | `fg/reject/$slug.tsx:18`, `use.reject.ts:50-56` | No `key={slug}` and no `ownsAttempt`: an uncertain reverse of one document resends on another document | accepted |
| FA-F3 | medium | `reject/reject-search.ts:4-6` | An invalid `search` survives into the query (no unset known keys) and gives 422 | accepted |
| FA-F4 | medium | `reject/reject-route.test.ts:9-29` | The route test reads source text; it never runs `beforeLoad` | accepted |
| FA-F5 | medium | `reject/use.reject.test.tsx` | No tests for the read hooks, the download, key reuse and renewal, post-replay rejection, slug change | accepted |
| FA-F6 | low | `reject/reject-search.ts:8-10`, `use.reject-search.ts:13` | Page not reset on sort or take change; search not trimmed | accepted |
| FB-F1 | high | `reject/components/reject-panel.tsx:24,51,85-92,106-113` | Resend errors swallowed; the uncertain notice text never follows `outcome.error` | accepted |
| FB-F2 | medium | `reject-panel.tsx:37-53,93,168-173` | The uncertain state of another row drives the close guard, the rejection effect, and the file of this row | accepted |
| FB-F3 | medium | `reject-panel.tsx:45,76-78`, `reject-file-field.tsx:15-38` | An invalid optional file blocks "Simpan" silently; duplicate file checks | accepted |
| FB-F4 | medium | `reject-panel.tsx:147-148` | "Kirim Ulang" not busy and not disabled while sending | accepted |
| FB-F5 | medium | `reject-panel.tsx:72-84` | No single-flight and no committed lock: a fast second click can post a second reject | accepted |
| FB-F6 | medium | `reject-panel.tsx:68,76-92` | Old Alert and root error not cleared before a retry; empty message fallback | accepted |
| FB-F7 | medium | `reject/reject-form.schema.ts:6-10` | "Slug wajib diisi" reaches the user; qty messages lost | accepted |
| FB-F8 | medium | `reject-panel.test.tsx`, `reject-file-field.test.tsx` | Missing tests for resend, errors, permission, restore, empty file, save after an invalid file | accepted |
| FB-F9 | low | `reject-form.tsx:23`, `reject-panel.tsx`, `reject-file-field.tsx:47` | Lokasi loading state, empty-lookup text placement, permission guard in save, leave dialog variant, long file name | accepted |
| FC-F1 | medium | `stock/components/stock-list-screen.tsx:119-124,149-151` | Success toast before the upload ends, then a second toast; 429 of the upload not mapped (ui.md:471) | accepted |
| FC-F2 | medium | `stock-list-screen.tsx:121-124,138-156` | Upload state never cleared; navigation after unmount | accepted |
| FC-F3 | medium | `stock/components/stock-columns.tsx:126-133` | The panel opens while the menu closes (focus fight); `row-actions.tsx:53-63` shows the pattern | accepted |
| FC-F4 | low | `stock-list-screen.tsx:109,118` | The file of another row shows in this row's panel | accepted |
| FC-F5 | low | `stock/stock-list.test.tsx:225-274`, `reject/reject-stock-entry.test.tsx` | Atoms not reset; upload happy path, save without file, 429, menu Adjust, no-key cases untested | accepted |
| FD-F1 | high | `reject/components/reject-detail-screen.tsx:29-30` | "Periksa Data" and "Muat Ulang" never discard a confirmed uncertain attempt | accepted |
| FD-F2 | high | `reject-detail-screen.tsx:17-30` | Same root cause as FA-F2 on the page | accepted (fixed with FA-F2) |
| FD-F3 | high | `reject/components/reverse-reject-dialog.tsx:29-37` | 429 shows the English limiter text inline, not the ui.md:471 toast | accepted |
| FD-F4 | high | `reverse-reject-dialog.tsx:28-37` | Resend rejections never shown (same root cause as FA-F1) | accepted |
| FD-F5 | medium | `reverse-reject-dialog.tsx:35,47-56` | Unmapped 400/422 details lost; a blocked send closes the dialog; Escape closes it mid-flight | accepted |
| FD-F6 | medium | `reject/components/reject-history-columns.tsx:18-21` | "Jumlah" header aligned left, cells right (DS-G03) | accepted |
| FD-F7 | medium | `reject-detail-screen.tsx:25`, `reject-history-screen.tsx:27` | Load error without "Coba Lagi", back link, or h1 | accepted |
| FD-F8 | low | `reject-history-columns.tsx:24`, `reject-detail-screen.tsx:28` | Inline status labels instead of a typed label map | accepted |
| FD-F9 | low | `reverse-reject-dialog.tsx:42,51`, `reject-detail-screen.test.tsx` | No success toast after a confirmed reversal (ui.md:102); posting time text and download toasts untested | accepted |
| O-F1 | low | `reject/use.reject.ts`, `reject/reject.service.ts` | Orchestrator note from T16: 1-space indent and long one-line functions differ from the neighbor files | accepted (reformat while FA touches them) |

## Correction of an orchestrator statement

The orchestrator first rejected the 429 part of FC-F1 by `ui.md:458`. `ui.md:471` names the upload 429 explicitly ("Reject, reversal, or upload rate limit (429)"), and the specific row wins. The 429 part is accepted.

## Fix plan

Four sequential continuations to the fe executor, root causes first: FA (hooks, route key, search), then FB (panel), then FC (stock screen), then FD (pages and dialog). Each batch is test-first. Round 2 reviews the delta `b25522da6..<fix head>`.
