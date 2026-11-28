# Plan: html-notranslate

Date: 2026-11-28 · Branch: `hotfix/html-notranslate` (flow §2.0) · Tier: Bug · Job: hotfix
Modules: `-` (app shell, `apps/web/src/app/__root.tsx`)

## Brief

- Goal: stop the crash "Failed to execute 'removeChild' on 'Node'" on the product list and other screens.
- Expected result: the browser does not offer or run page translation, and React keeps control of the DOM.
- Non-goals: support for machine translation of the UI; a change to any feature screen.

## Design

- Symptom: on `/inventory/fg` (Daftar Produk) the screen goes blank with `NotFoundError: Failed to
  execute 'removeChild' on 'Node': The node to be removed is not a child of this node.` The user saw
  the text in Indonesian. Chrome always writes DOMException text in English, so the page text was translated.
- Trigger (reproduced, 2026-11-28): log in, open `/inventory/fg`, replace each text node with
  `<font><font>text</font></font>` (what Google Translate does), click the tab `Discontinue`.
  React throws in `removeChildFromContainer` and the route error boundary replaces the screen.
  Without the simulated translation, 18 interactions on the same screen give no error.
- Root cause: `apps/web/src/app/__root.tsx:50` sets `<html lang="en">` while the UI text is Indonesian.
  Chrome detects a language mismatch and offers or auto-runs translation. The translator moves the text
  nodes that React owns, so a later React delete or update fails.
- Expected result source: the user report (the screen must not crash); `docs/DESIGN.md` sets Indonesian UI text.
- Scope (sweep of 20 list screens, 2026-11-28): no error without translation. With the simulated
  translation, `/inventory/rm/stock` and `/forecast` also throw the same error. Source scan of
  `apps/web/src`: no `dangerouslySetInnerHTML`, no `createPortal`, no text writes; direct DOM calls
  touch only own download links, print windows, and pin CSS variables. The cause is global, not one module.
- Fix: set `lang="id"` and `translate="no"` on `<html>`, and add `<meta name="google" content="notranslate">`
  to the root `head`. Chrome and Google Translate skip a page with these markers.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | fe | FE | route (root shell) | `apps/web/src/app/__root.tsx`, `apps/web/src/test/layout/root-notranslate.test.ts` | `frontend-route` | `bun run --cwd apps/web test:logic src/test/layout/root-notranslate.test.ts` (fails first); live check on `/inventory/fg`: the `html` element has `lang="id"` and `translate="no"` | – |

## Execution Context

- Plan approved: user, 2026-11-28 (Plan stop, flow §5)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline. When the Main executor is not this session, hand the plan mini to that
  executor's session; it runs inline there. A plan mini never goes to the `orchestrator`
- Main executor: claude:opus-5-5 (this session; the user approved without naming another executor)
- Code reviewer: codex:gpt-6-luna medium
- Review cap: 2 (hotfix)
- Finish: stop before push (default)
- Team mode: solo
- Positions: SA=n/a; ARC=solo; BE=n/a; FE=solo; QA=n/a

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| repro | T1 | claude:opus-5-5 | 0a758556e → – | Playwright on `localhost:3001/inventory/fg` with simulated translation | error | `NotFoundError ... removeChildFromContainer`, route error boundary |
| RED | T1 | claude:opus-5-5 | 0a758556e → – | `bun run --cwd apps/web test:logic src/test/layout/root-notranslate.test.ts` | 1 | 3 failed (lang, translate, meta) |
| GREEN | T1 | claude:opus-5-5 | – → T1 commit | same test; `test:logic src/test/layout`; `tsc --noEmit` | 0 | 3/3; 219/219; tsc clean |
| review | T1 | codex:gpt-6-luna medium | 3acf06877 → 9a02f5461 | `codex exec -s read-only`, r1 then r2 | 0 | r1 REVISE (F1 accepted), r2 APPROVED |
| reorder | T1 | claude:opus-5-5 | a4ca63fae → dd5cf86e0 | `check:plan-gate` exit 1, then local reorder (branch not pushed): approved plan alone in `6b4a11199` | 0 | tree identical; SHA map f00d84dc9→c49aa3d17, 3acf06877→cd747960d, 9a02f5461→25573947a (r2 approved tree, `git diff` empty), a4ca63fae→dd5cf86e0; L347 |
| merge | T1 | claude:opus-5-5 | 2ea6a3081 → 3087f9d7b | PR #533 dirty: `docs/lessons/README.md` conflict (main took L346); renumbered ours to L347 (L118), merged `origin/main`; web gate, test:ui, build, check:security, plan-gate, parity, golden rerun | 0 | gate 456 files / 4046 tests; ui 305 / 2986; `security-quality: PASS (8 changed files, 1 security scope(s))`; `apps/` PR diff identical to the approved `25573947a` |
| live | T1 | claude:opus-5-5 | T1 commit | vite dev :3011, `/inventory/fg`, tab Discontinue | 0 | `lang=id`, `translate=no`, meta `notranslate`, no page error; no lesson |

## Record

Bug: `NotFoundError: Failed to execute 'removeChild' on 'Node'` blanks `/inventory/fg` (also `/inventory/rm/stock`, `/forecast`) when the browser translates the page.
Root cause: `apps/web/src/app/__root.tsx:50` set `<html lang="en">` on an Indonesian UI, so Chrome offers or runs translation; the translator replaces React text nodes and the next React delete fails — evidence: Playwright repro with simulated translation (`removeChildFromContainer`, error in a `<Text>` host fiber); 20-screen sweep without translation has no error.
Fix: `lang="id"` and `translate="no"` on `<html>`, `<meta name="google" content="notranslate">` in the root `head` (f00d84dc9).
Test: `root-notranslate.test.ts` — markup guard, 3 failed before (markers missing), 3 passed after. It does not reproduce the crash: jsdom has no translator that honors `translate="no"`. The symptom evidence is the Playwright repro (Ledger row `repro`) and the live check after the fix.
Verification: `test:logic src/test/layout` exit 0 (10 files, 219 tests); `tsc --noEmit` in `apps/web` exit 0 (after `prisma generate` in `apps/api`, an environment step); live check on vite dev :3011 `/inventory/fg`; `check:security` `security-quality: PASS (4 changed files, 1 security scope(s))`; after the r1 fix `security-quality: PASS (5 changed files, 1 security scope(s))`. The full gate follows in `branch-finish` §2. Real Google Translate cannot run in Playwright; the fix relies on the documented `translate="no"` and `notranslate` markers.
Security: none — checked: static attributes and meta only; no input, token, permission, redirect, or HTML sink (`docs/reviews/2026-11-28-html-notranslate-web-security.md`).
Review: `docs/reviews/2026-11-28-html-notranslate-code-branch-r1.md` REVISE (F1 medium, accepted, fixed in 9a02f5461); `docs/reviews/2026-11-28-html-notranslate-code-branch-r2.md` APPROVED on 9a02f5461
Related risks: users can no longer machine-translate the UI. Other browser extensions that edit the DOM can still cause the same error. `po-print.ts:123` keeps `lang="en"` in a print window (not React, no crash risk).

QA report: n/a — solo mode, hotfix

Lessons: L347 (approved plan in its own commit; found by `check:plan-gate` in branch-finish). Re-hit L024 (a fresh worktree needed `prisma generate` before the web typecheck) and L043 (macOS has no `timeout`); both are covered as written.
