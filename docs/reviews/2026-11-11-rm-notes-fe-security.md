# Frontend security evidence — RM notes per month

Skill: frontend-security-review
Scope: apps/web/src/features/forecast/rm/note, apps/web/src/features/forecast/rm (components/columns.tsx, components/recommendation-columns.tsx, planning-report.ts), apps/web/src/features/forecast/discontinue/components (material-columns.tsx, material-tab.tsx)
Findings: 0 high, 0 medium, 1 low (L1 FF08: an empty save clears the note without a confirmation; accepted, see below)
Remediation: not needed
Re-review: diff af548da0..45cfccab under apps/web/src (12 source files, 11 test files); greps for Web Storage, dangerouslySetInnerHTML, window.location, navigate, import.meta.env, console, and raw fetch on added lines: no hit; `verify-greps.ts --include-ui`: no hit; web gate 2569 pass; `bun run check:security`: `security-quality: PASS (74 changed files, 2 security scope(s))`
Status: PASS

Plan: `docs/plans/2026-11-11-rm-notes.md` (T5 web part, T6–T8). Module docs: `docs/modules/forecast/rm-notes/`.

## Entry points reviewed

| UI | Hook | Service | Backend route and key |
|---|---|---|---|
| `RmNoteCell` → `RmNoteDialog` (Master RM, 4 Recommendation groups, Discontinue material) | `useFormRmNote` | `rmNoteService.save` → `apiFetch` PUT | `PUT /forecast/rm/notes/:rm_slug`, `requirePerm("forecast:rm:adjust")` (`note.route.ts`) |
| `RmNoteCell` → `RmNoteHistoryDialog` | `useRmNoteHistory` (enabled only while open) | `rmNoteService.history` → `apiFetch` GET | `GET /forecast/rm/notes/:rm_slug/history`, `requirePerm("forecast:rm:read")` |
| Report column "Catatan" (`planning-report.ts`, Discontinue CSV) | existing report hooks | existing report services | existing report routes, `forecast:rm:read`; formula guard on the backend |

## Checklist

- Authorization (FS01): no new route or sidebar entry. The screens keep their `beforeLoad` guards (`forecast:rm:read`). The edit button sits in `<Can perm={PERMISSIONS.forecastRm.adjust}>`; the backend PUT checks the same key. History needs only read, as the backend. Keys come from `PERMISSIONS`.
- Tokens and session (FS02): no token, storage, or session code changed.
- Transport (FS07, FS08, FA02): both calls go through `apiFetch` in `rm-note.service.ts`; the body is parsed with `RequestRmNoteSaveSchema` before the request.
- Env (FS05): no `VITE_*` change.
- Rendering (FS03): note and revision text render as React text; `rm-note-cell.test.tsx` and `rm-note-history-dialog.test.tsx` prove `<b>` and `<img onerror>` stay text. Print escapes through `forecast-print.ts:28`; `planning-report.test.ts` proves `&lt;b&gt;`.
- Redirects (FS04): none.
- Errors (FS06): the dialog shows `ApiClientError.message` or a generic Indonesian message; a 409 shows the fixed reload toast.
- Client trust (FF05, FS09–FS11): the body is `month`, `year`, `text`, and `version` only; the actor comes from the token. `version` is a concurrency token, not an authority: a stale one gets 409. No `idempotency_key` in the contract: a note is not stock, money, or a posted document; a repeated save of the same text is a no-op on the server (BR6). The query key holds the RM slug and the period only; no personal data in a URL.
- Uploads and downloads: CSV comes from the backend (`apiFetchBlob`); no `exportToCSV` use.
- Dependencies: none added.

## Findings

- L1 (low, FF08): saving an empty text clears the month's note without a `ConfirmDialog`. Accepted: the revision keeps the old text (BR3, BR4) and the history dialog shows it, so no data is lost; the dialog states "Kosongkan untuk menghapus catatan bulan ini." (approved `ui.md`, DS-M03 confirms only what destroys data).

## Coverage (owasp.md)

- Idempotency: not found — no stock, money, or document post; a repeated save is a server no-op (BR6); the submit button is disabled while pending, and the server guard is the version check.
- Race conditions: not found — a 409 keeps the user's text and reloads the row; `rm-note-dialog.test.tsx` covers the next save with the reloaded version.
- N+1: not found — the cell makes no request; the note comes with the list row; history loads once per open dialog (`use.rm-note.test.tsx`, `rm-note-history-dialog.test.tsx`).
- A01 / API1 / API5: not found — UI gates match the backend keys; the backend is the boundary.
- A02 / API8: not found — no config change.
- A03: not found — no dependency change.
- A04: n/a — no crypto or token handling.
- A05 Injection: not found — React text rendering, print escaping, backend CSV guard.
- A06 / API6: low L1 — clear without confirmation, by design.
- A07 / API2: not found — no auth change.
- A08: not found — no client authority fields.
- A09: not found — no client logging added.
- A10: not found — errors map to the backend message or a generic message.
- API3: not found — the UI shows the actor email the response already carries (backend review L3).
- API4: not found — `maxLength` 2000 in the textarea; history take 20.
- API7, API9, API10: n/a — no outbound call, no new route, no third-party API in the browser.

## Addendum 2026-11-12 — PO editor money format (user decision: fix on this branch)

- Scope: `apps/web/src/features/purchase/po/components/form/po-editor.tsx`, display only. "Total PO" and its IDR equivalent now use `formatCurrencyAmount` (`@/lib/utils`) instead of `Intl` currency style.
- Checked: no request, permission, storage, or rendering change; the value is a number from the form preview, rendered as React text. Findings: none. Status stays PASS.
