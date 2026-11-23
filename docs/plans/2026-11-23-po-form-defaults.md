# Plan: PO form defaults, reason field, and line effect

Date: 2026-11-23 · Branch: `bugfix/po-list-infinite-autoload` (second plan mini on this branch, user decision
2026-11-23) · Tier: Bug · Job: bugfix
Modules: [purchase](../modules/purchase/README.md)

## Brief

- Goal: the PO editor starts a line with a fake quantity and price (0.01), can start on yesterday's date, can
  block a save after a typed reason is cleared, and runs a line effect on every render while no supplier is set.
- Expected result: a new line has an empty quantity and price; the price shows "—" until it is filled; `po_date`
  is today in the user's time zone; an empty reason saves as `null`; the line effect runs only on a real change.
- Non-goals: the old production form (`po-editor-drawer.tsx`, removed in `b2244fdcc`; a deploy replaces it),
  the PO list (first plan mini), server-side validation.

## Design

- Capture: production screenshot 2026-11-23 shows "Harga Satuan Rp0,01" and "Subtotal Rp3" for qty 330 with no
  supplier. Audit of the current editor, checked against source by the coordinator.
- Expected result source: the user, 2026-11-23: "kosongkan saja" for the 0.01 defaults. Date: the ERP business
  day (`docs/product-context.md`; `localDay` in `use-negotiated-rate.ts:6`).
- Cause 1: `defaultLine()` sets `ordered_qty: "0.01"` and `unit_price: "0.01"` (`po-editor-defaults.ts:25,29`).
  Without a master price (`po-line-editor.tsx:131`) the 0.01 stays and can be saved.
- Cause 2: `po_date: new Date().toISOString().slice(0, 10)` (`po-editor-defaults.ts:86`) is the UTC day;
  00:00–06:59 WIB gives yesterday.
- Cause 3 (confirm by test): `manual_reason: z.string().trim().min(1)...nullable().optional()`
  (`po.form.schema.ts:20`); a cleared textarea holds `""`, which fails `min(1)`, while the payload maps `""` to
  `null` (`po-form-payload.ts:85`).
- Cause 4: `const rms = supplierSlug ? queriedRms : []` (`po-line-editor.tsx:66`) is a new array each render, so
  the effect at `:157` calls `setValue` three times per line per render while no supplier is set.
- Consequence of fix 1: the existing `numericText` rule ("Qty Pesan wajib diisi", "Harga Satuan wajib diisi")
  now asks for a real value before save. The master price still fills an empty price (`:125-133`).

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| task | T1 | claude:sonnet-5.5 | `15af9e352` → `6d7b0cefd` | RED: `test:logic -- po-editor-defaults` 2 failed (qty and price not empty; po_date "2026-11-23" not "2026-11-24" at 03:00 WIB); `test:ui -- po-editor` 1 failed (no "—"). GREEN: po-editor-defaults 20 passed; `test:ui -- purchase/po` 602 passed. 8 existing editor tests that relied on 0.01 were updated: they type a quantity and price before a save (a save attempt with an empty line now fails validation, which closed a popover in one test). `localDay` moved to `lib/utils/local-day.ts` (second use) | 0 | `frontend-forms`; no lesson |
| task | T2 | claude:sonnet-5.5 | `6d7b0cefd` → `81a2e3187` | Bug confirmed by test first. RED: `test:logic -- po-form-line-reason` 2 failed (empty text and spaces fail `min(1)`); the payload guard test (a cleared reason sends null) already passed. GREEN: 6 passed; `test:ui -- purchase/po` 602 passed. Deviation: the plan said a required reason "still fails with an Indonesian message" in this schema; the form schema has no required-reason rule (the server gate decides, its field error shows on the field), so no such test exists | 0 | `frontend-forms`; no lesson |
| task | T3 | claude:sonnet-5.5 | `81a2e3187` → `0625a6c77` | RED against the old code: `test:ui -- po-editor -t "with no supplier, a rerender"` failed ("expected 17 to be 8": five `setValue` calls per rerender). GREEN: passes with a module-level empty list; `test:ui -- purchase/po` 603 passed. The first fix idea (`useMemo` on `queriedRms`) failed: `useInventoryRMQuery` returns a new `[]` each render when it has no data | 0 | `frontend-forms`; no lesson |
| task | chore | claude:sonnet-5.5 | `0625a6c77` → `219cc99b5` | Four TS6133 imports removed (`ResponsePurchaseOrderDTO`, `arrivalRoomQty`, `toQcResultJson`, `Prisma`), each checked as unused in its file and not re-exported. `bun run check:bun` ok; `apps/api gate` `0 error, 0 warn`, arch 33 passed, tsc silent; `check-parity --strict` 0 error; `apps/api test` not run: no `.env.test` in this worktree | 0 | `docs/reviews/2026-11-23-po-list-infinite-autoload-be-security.md` |
| self-review FE | – | claude:sonnet-5.5 | `219cc99b5` | `frontend-security-review` checklist on the branch diff | PASS | `docs/reviews/2026-11-23-po-list-infinite-autoload-fe-security.md` (Finding 2) |
| T1 | fe | FE | form | `apps/web/src/features/purchase/po/components/form/po-editor-defaults.ts`, `po-line-editor.tsx` (price "—" when empty), shared `localDay` helper if one exists in `apps/web/src/lib/`, tests in `apps/web/src/test/purchase/po/` | `frontend-forms` | Logic test fails first: `defaultLine()` quantity and price are `""`; `buildDefaultValues()` at 2026-11-23T20:00:00Z (03:00 WIB) gives `po_date` 2026-11-24; UI test: empty price shows "—" | – |
| T2 | fe | FE | form schema | `apps/web/src/features/purchase/po/components/form/po.form.schema.ts`, its test | `frontend-forms` | Test fails first: a line with `manual_reason: ""` where no reason is required passes `PurchaseOrderFormItemSchema`; a required reason still fails with an Indonesian message | T1 |
| T3 | fe | FE | component | `apps/web/src/features/purchase/po/components/form/po-line-editor.tsx`, its test | `frontend-forms` | Test fails first: with no supplier, a rerender calls `setValue` for `rm_slug` zero times after the first clear; then `frontend-verify`. Hand-off: code review | T2 |

## Execution Context

- Plan approved: user, 2026-11-23 (Plan stop, flow §5)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline. When the Main executor is not this session, hand the plan mini to that
  executor's session; it runs inline there. A plan mini never goes to the `orchestrator`
- Main executor: claude:sonnet-5.5 (user, 2026-11-23)
- Code reviewer: codex:gpt-6-luna medium (user, 2026-11-23, same branch)
- Review cap: 5
- Finish: stop before push
- Team mode: solo
- Positions: SA=n/a; ARC=solo; BE=n/a; FE=solo; QA=solo

## Ledger

Format: `docs/ai-development-flow.md` §7. Each position adds a `self-review <code>` row before
its hand-off.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|

## Record

Bug only: the `bug-fix` report goes here at the end.

QA report: PENDING

Lessons: PENDING
