# Plan: print popup on low-spec PCs (Forecast RM case study)

Date: 2026-10-28 · Branch: `bugfix/print-popup-low-spec-render` (flow §2.0) · Tier: Standard (bugfix, escalated: it changes the shared report hook used by other modules)
Modules: [forecast](../modules/forecast/README.md), [table reports](../modules/table-reports.md)

## Change brief

Symptom (user, 2026-10-28): on a low-spec PC, "Print PDF" on `/forecast/rm` (Rekomendasi FP Local)
opens an `about:blank` tab that stays white, and the print dialog comes late. While the print dialog
is open, the ERP tab does not respond and does not reload.

Root cause, reproduced with probes (N1):

1. **White tab.** The report HTML calls `window.print()` 200 ms after `load` (`forecast-print.ts:135`).
   On a slow CPU the first paint comes only about 150 ms before that call. The popup also shares the
   main thread of the ERP tab. Scripted print then blocks while Chrome builds the full preview PDF.
2. **Frozen ERP tab.** `window.open("")` with `document.write` keeps the popup in the browsing context
   group of the ERP tab. A scripted `print()` pauses every page of that group until the dialog closes.

Approach:

- The RM report print opens a static same-origin print host (`/print-host.html#<id>`) with `noopener`,
  in the click handler. The host shows "Menyiapkan laporan…". The ERP tab sends the rendered HTML
  over a `BroadcastChannel`, and the host writes it. The print dialog of the host does not pause the
  ERP tab, because the host is in another browsing context group (N2).
- The forecast print template calls `print()` only after `load`, `document.fonts.ready`, and two
  animation frames, so the report is painted before the dialog opens.
- Content parity: the renderers, the cells, and the CSS stay the same. `zoom: 95%` stays (user
  decision). Only the print trigger script changes. N3 covers the Chrome footer URL.

Scope: the `/forecast/rm` print (Master RM and the recommendation groups FFO, FP Import, FP Local,
Kertas Tester) through `useActionRmPlanningReport`. The trigger change in `forecast-print.ts`
`render()` also applies to the Forecast FG and Forecast Others prints, because they use the same
template in the same module.

Non-goals (user decision, 2026-10-28):

- The other print popups stay as they are: `renderCanonicalPrintHtml`, `renderDocumentPrintHtml`,
  `po-print.ts`, `candidates-print.ts`, and the supplier, FG, RM, issuance, handover, recipe, and
  `printTableReport` popups. L057 lists them for a later migration.
- No API, `@erp/shared` contract, permission, or data change. No Prisma model was inspected,
  because the change has no data part.
- Dead code noticed, not removed: `printForecast`, `printForecastRm`, `printForecastOthers`, and
  `openPrint` in `forecast-print.ts` have no caller outside tests.

Codebase findings (`docs/conventions/discovery.md` §5):

| Finding | Source |
|---|---|
| `printTableReport` opens `window.open("", "_blank")`, sets `opener = null`, waits for the report, and writes the HTML | `apps/web/src/lib/utils/table-report.ts:23-39` |
| `useActionTableReport` holds the busy ref, the pending state, and the error atom, then calls `printTableReport`. Nine feature hooks use it | `apps/web/src/hooks/use-table-report-actions.ts` |
| RM print path: `useActionRmPlanningReport` → `renderRmPlanningTableReport` → `renderRecommendationPrint` / `renderMaterialForecastPrint` → `render()` | `features/forecast/rm/use.planning-report.ts`, `planning-report.ts`, `components/forecast-print.ts` |
| The same `load` → `setTimeout(print, 200)` trigger exists in five templates | `forecast-print.ts:135`, `print-report.ts:269`, `print-report.ts:426`, `po-print.ts:288`, `candidates-print.ts:224` |
| The `print-report` checklist says: "The popup opens synchronously in the click, then sets `opener = null`." This plan keeps the synchronous open | `.agents/skills/print-report/SKILL.md` §7 |
| `apps/web` sets no CSP header. The `about:blank` popup inherits the ERP policy today, and its inline scripts run in production | grep of `apps/web` |

## Tasks

| # | Track | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | fe | ui | `apps/web/public/print-host.html`, `apps/web/src/test/forecast/components/print-host-page.test.ts` | `print-report`, `frontend-ui`, `frontend-testing` | FS03, FT03, FU08 | `bun run --cwd apps/web test:logic src/test/forecast/components/print-host-page.test.ts` (fails first: no host page); host cases in N2 | – |
| T2 | fe | api-client | `apps/web/src/features/forecast/components/print-host.ts`, `apps/web/src/test/forecast/components/print-host.test.ts` | `print-report`, `frontend-api-client`, `frontend-testing` | FT01, FT03, FD03, FQ01, FQ03 | `bun run --cwd apps/web test:logic src/test/forecast/components/print-host.test.ts` (fails first); ERP-side cases in N2 | T1 |
| T3 | fe | api-client | `apps/web/src/hooks/use-table-report-actions.ts`, `apps/web/src/features/forecast/rm/use.planning-report.ts`, `apps/web/src/test/hooks/use-table-report-actions.test.tsx`, `apps/web/src/test/forecast/rm/use.planning-report.test.tsx` | `print-report`, `frontend-api-client`, `frontend-testing` | FD03, FD10, FQ01, FQ03, FQ07 | `bun run --cwd apps/web test:logic src/test/hooks/use-table-report-actions.test.tsx src/test/forecast/rm/use.planning-report.test.tsx` (the RM host case fails first; the default-printer cases stay green) | T2 |
| T4 | fe | ui | `apps/web/src/features/forecast/components/forecast-print.ts`, `apps/web/src/test/forecast/components/forecast-print.test.ts` | `print-report`, `frontend-ui`, `frontend-testing` | FS03 | `bun run --cwd apps/web test:logic src/test/forecast` (the trigger case fails first); parity probe N4 | – |
| T5 | docs | docs | `docs/lessons/L057-print-popup-shares-opener.md`, `docs/lessons/README.md`, `.agents/skills/print-report/SKILL.md`, `.agents/skills/print-report/references/frontend.md`, `docs/modules/table-reports.md`, `docs/testing/table-export-print-fe-uit.md` | `lessons-learned`, `print-report`, `module-documentation` | – | `bun .agents/skills/lessons-learned/scripts/lessons.ts check`; links resolve; runs before the CODE review | T3, T4 |

Notes (only decisions a skill template cannot show):

- **N1 Evidence.** Probes ran in the session scratchpad; this plan keeps only the numbers.
  - Headless Chrome, CPU throttled 6×, real `renderRmPlanningTableReport` HTML with the FP Local
    columns:

    | Rows | PDF pages | First paint | `print()` call | Preview build (`printToPDF`) |
    |---|---|---|---|---|
    | 126 | 12 | 226 ms | 396 ms | 1.1 s |
    | 500 | 46 | 596 ms | 757 ms | 3.4 s |
    | 2000 | 189 | 2141 ms | 2295 ms | 14.6 s |

  - CSS attribution, 500 rows at 6×:
    - Without `zoom: 95%`, the preview drops from 3.0 s to 2.0 s. The zoom stays (user decision).
    - `print-color-adjust`, `break-inside`, the row background, `tabular-nums`, and the header
      padding each change it by less than 3%.
    - `table-layout: fixed` makes it slower (+25%, 84 pages instead of 51).
  - Headed Chrome freeze probe:
    - Current flow: the ERP tab heartbeat stayed at 390 → 390 for 3 s, and its reload hung for more
      than 6 s.
    - `noopener` host with a `BroadcastChannel`: the heartbeat ran, and the reload finished.
    - The host result was the same with `--renderer-process-limit=1`.
- **N2 Host protocol.**
  - Channel `erp-print`. The id is `crypto.randomUUID()` in the URL hash.
  - Host → ERP: `{ type: "ready", id }`, once, on load.
  - ERP → host: `{ type: "report", id, html }`, once, after both ready and the report. Send
    `{ type: "fail", id }` on an empty report or an error.
  - The host accepts only a known `type`, the matching `id`, and a string `html`. It ignores every
    other message and writes one report only. It removes the hash with `history.replaceState`
    before `document.open()`, and it closes itself on `fail`.
  - With `noopener`, `window.open` always returns `null`. The ERP tab therefore waits for `ready`
    for at most 10 s. No `ready` → "Izinkan pop-up untuk mencetak laporan".
  - An empty report → "Tidak ada data untuk dicetak". A request error → its message. Both go to
    the error atom, as today.
  - Host page cases (T1):
    - It ignores a wrong id, a wrong type, and a non-string `html`.
    - It writes the first valid report only.
    - It shows "Menyiapkan laporan…" before the write, drops the hash, and closes on `fail`.
  - ERP-side cases (T2):
    - It opens `/print-host.html#<uuid>` with `noopener` in the same task as the click.
    - It posts only after both ready and the report.
    - It rejects after 10 s without ready (fake timers) and sends `fail` on an error.
    - It closes the channel on every path.
- **N3 Footer URL.** Chrome prints the document URL in its default footer.
  - Today the footer shows `about:blank`. With the host, it shows `https://<erp host>/print-host.html`.
  - The report body does not change.
  - ASSUMPTION: the user accepts this footer change when they approve the plan.
- **N4 Parity probe.**
  - Generate the RM recommendation HTML for 126 and 500 rows before and after the change.
  - Remove the trigger script and compare the two strings.
  - Print both with headless Chrome `printToPDF`. The page counts must stay at 12 and 46.
- **N5 Security.**
  - `BroadcastChannel` is same-origin only. Every ERP tab can read the message, as every ERP tab
    can already read ERP data.
  - The host never builds HTML. It writes the renderer output, which escapes every value (FS03).
  - The id is not a secret. Report data stays in the browser.
- **N6 Browser check** after T3 and T4. FQ06: ask the user first.
  - Run the freeze probe against the dev web app on `/forecast/rm`.
  - The ERP tab heartbeat runs, and its reload finishes, while the print dialog is open.
  - The host tab shows the report behind the dialog.
  - "Tutup" closes the host tab.
- **Branch gates** (not tasks):
  - `frontend-security-review` with the evidence file
    `docs/reviews/2026-10-28-print-popup-low-spec-render-security.md`.
  - The CODE review of the whole branch.
  - `frontend-verify`: the gate, `test:ui`, and `build`. The build runs because a public asset is
    new; check that `.output/public/print-host.html` exists.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| fe | claude:claude-opus-5-5 (this session) | `bugfix/print-popup-low-spec-render` | `apps/web/public/print-host.html`, `apps/web/src/features/forecast/components/print-host.ts`, `apps/web/src/features/forecast/components/forecast-print.ts`, `apps/web/src/features/forecast/rm/use.planning-report.ts`, `apps/web/src/hooks/use-table-report-actions.ts`, `apps/web/src/test/forecast/`, `apps/web/src/test/hooks/use-table-report-actions.test.tsx` | `apps/api/`, `packages/`, the print files of other features, `apps/web/src/lib/utils/` |
| docs | plan owner (this session) | `bugfix/print-popup-low-spec-render`, after fe | `docs/lessons/`, `.agents/skills/print-report/`, `docs/modules/table-reports.md`, `docs/testing/table-export-print-fe-uit.md`, `docs/reviews/`, this plan's ledger | `apps/*/src/`, `packages/` |

L055 check:

- `useActionTableReport` gets an optional parameter. Its eight other callers keep the default
  `printTableReport`, so their tests do not change.
- No test outside `apps/web/src/test/forecast/` asserts the forecast trigger text.

## Execution Context

- Execution mode: `PENDING`
- Transport: `inline`
- Orchestrator: `none`
- Doc author: `claude:claude-opus-5-5`
- Doc reviewer: `codex:gpt-6.1-sol` effort high
- Main executor (contract + be): `n/a` (no backend track)
- Parallel executors (fe, be-<module>, or `none`): `none` (this session builds fe)
- Code reviewer: `codex:gpt-6.1-sol` effort high
- Review cap: `5`
- Finish: `stop before push`
- GitHub tracking: `no`
- Team mode: `solo`
- Contract SHA: `n/a`
- Fork SHA (track worktrees start here): `n/a`
- Base commit: `PENDING`
- Environment per track (development database, test database, `REDIS_DB` index, API port, Vite port): `PENDING`

## Ledger

Format and writer: `docs/ai-development-flow.md` §7.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
