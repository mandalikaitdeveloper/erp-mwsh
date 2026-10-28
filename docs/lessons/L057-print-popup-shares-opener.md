# L057 — Print popup freezes the ERP tab

Date: 2026-10-28 · Area: frontend · Source: user · Status: active
Keywords: print, popup, window.open, noopener, document.write, freeze, low-spec, print-host

## Symptom

On a low-spec PC, "Print PDF" on `/forecast/rm` opened an `about:blank` tab. The tab stayed white
before the print dialog came. While the dialog was open, the ERP tab did not respond or reload
(user, 2026-10-28).

## Cause

The popup came from `window.open("")` plus `document.write`. It stayed in the browsing context
group of the ERP tab. A scripted `print()` pauses every page of that group until the dialog closes.
The template also called `print()` 200 ms after `load`, before a slow CPU painted the report.

## Rule

Print in a noopener host tab; never script-print a document.write popup that shares the ERP tab's browsing context group.

## Guard

- Rule lines in `.agents/skills/print-report/SKILL.md` (§7 checklist, §8 anti-patterns) and in
  `references/frontend.md` (popup flow).
- The Forecast RM print uses `printTableReportInHost`
  (`apps/web/src/features/forecast/components/print-host.ts`) and `apps/web/public/print-host.html`.
  Tests: `apps/web/src/test/forecast/components/`.
- No machine check yet.
- Not migrated yet (user decision, 2026-10-28):
  - `renderCanonicalPrintHtml` and `renderDocumentPrintHtml` in `lib/utils/print-report.ts`.
  - `po-print.ts` and `candidates-print.ts`.
  - The `printTableReport` popups of suppliers, fragrance, FG, RM, FG issuance, RM issuance,
    recipe, and Forecast FG and Others.
  - The QC handover print.

## Evidence

- Plan `docs/plans/2026-10-28-print-popup-low-spec-render.md`, notes N1 and N6.
- Headed Chrome probe: the opener heartbeat stopped (390 → 390), and its reload hung over 6 s.
  With the noopener host, the heartbeat ran and the reload finished.
- N6 on the dev app: the ERP tab reloaded in 203 ms while the dialog was open.
- Commits `b76402e6`, `a85f34c0`, `a369742f`, `df3d2e51`.
