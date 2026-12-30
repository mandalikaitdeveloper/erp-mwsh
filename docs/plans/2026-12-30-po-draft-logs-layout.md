# Plan: PO Draft Logs layout

Date: 2026-12-30 · Branch: `refactor/po-approval-table` · Tier: Fast · Job: refactor
Modules: [Purchase PO](../modules/purchase/simplify/ui.md), [Merge history](../modules/purchase/draft-flexibility/ui.md)

## Brief

- Goal: Help Purchasing locate a deleted draft, verify the author and reason, and inspect its recorded contents.
- Expected result: Keep the identifier and detail action visible at desktop widths. Read each record on narrower screens without sideways scrolling.
- Non-goals: Keep the API, query contract, category access, audit contents, page sizes and retention unchanged. Add no write or restore action.

## Design

Coverage: SAP Fiori List Report and Object Page, Android object cells, ERP DS-F02, DS-F03, DS-G01–G06 and DS-W01.
At 1440 px the detail action starts outside the visible table. At 390 px the table spans 1228 px.
L1 keeps Draf Terhapus and Hanya baca. L2 groups search, the existing category parameter, Reset and Muat ulang.
Search matches po_slug only. Label it Cari kode draf PO. Keep the sole secondary filter visible and limit options to readable categories.
L3 shows the count, draft code, version, supplier, category, actor, deletion time, reason and a centered Lihat Detail action.
Use aligned desktop columns, tablet rows and stacked phone cards. Keep one paged list, URL state, column controls and recovery states.
L4 groups deletion facts and recorded contents into readable sections. Use Indonesian labels and keep unfamiliar fields visible.
Retain merge reasons, missing-value states, legacy audit warnings and all authorized snapshot fields. Preserve list context on return.
Use the existing deletion audit page, shared table controls and read hooks. Leave the purchase order editor and payment page untouched.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | fe | FE | UI · DS-F02, DS-G01–G06 | `apps/web/src/features/purchase/po/components/po-deletion-audit-page.tsx`, local audit components and `apps/web/src/test/purchase/po/po-deletion-audit*.test.tsx` | `sap-fiori`, `frontend-design`, `frontend-ui`, `frontend-testing` | Run `bun run --cwd apps/web test:ui po-deletion-audit`. Check search, category grants, Reset, paging, keyboard, retry, empty states and action alignment. | – |
| T2 | fe | FE | UI · DS-F03, DS-W01 | Same audit components and tests, FE evidence | `sap-fiori`, `frontend-design`, `frontend-ui`, `frontend-testing`, `frontend-security-review`, `frontend-verify` | Run audit logic and UI tests. Verify nested data, legacy audits, merge reasons and return navigation. Compare list and detail at 320, 390, 768, 1440 and 1920 px without writes. Verify web and security checks. Hand off locally. | T1 |

## Execution Context

- Plan approved: user, 2026-12-30 (Plan stop, list and detail)
- Execution mode: 1
- Transport: inline
- Main executor: codex:gpt-6
- Code reviewer: none
- Review cap: 0
- Finish: stop before push
- Team mode: team
- Positions: SA=n/a; ARC=Kujangga; BE=n/a; FE=Kujangga; QA=n/a

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| Baseline | T1–T2 | codex:gpt-6 | 77854d44c | web gate, verify-greps, purchase UI | 0 | 13 architecture, 8,263 logic, 2,255 purchase UI tests passed |
| RED | T1 | codex:gpt-6 | 77854d44c | test:ui po-deletion-audit | 1 | Four new list tests failed |
| GREEN | T1 | codex:gpt-6 | 77854d44c → e3acd4de9 | test:ui po-deletion-audit | 0 | Six tests passed |
| RED | T2 | codex:gpt-6 | e3acd4de9 | test:ui po-deletion-audit | 1 | Three detail tests failed. A further test exposed the long document section. |
| GREEN | T2 | codex:gpt-6 | e3acd4de9 → 19dd39254 | test:ui po-deletion-audit and test:logic po-deletion-audit po-list-loaders | 0 | Ten UI and ten logic tests passed |
| Visual | T1–T2 | codex:gpt-6 | 19dd39254 | Local Chromium and image comparison | 0 | Ten pairs and navigation checks passed |
| Security | T1–T2 | codex:gpt-6 | 19dd39254 → 0795d6494 | frontend-security-review and check:security | 0 | [No findings](../reviews/2026-12-30-po-draft-logs-layout-fe-security.md) |
| Self-review FE | T1–T2 | codex:gpt-6 | 19dd39254 | web gate and test:ui --maxWorkers=2 | 0 | 8,018 UI tests across 531 files passed. |

## Record

Local Chromium baseline: ten screenshots under `.design-board/qa/po-audit-1216/draft-logs-before-*.png`.
The session opened an existing audit record. It submitted no business changes.

The local comparison at .design-board/po-draft-logs-comparison.html shows ten matching pairs at 320, 390, 768, 1440 and 1920 px.
Each pair uses the same local records and viewport. The screenshots stay outside version control.
The desktop table fits at 1440 px. Each detail action stays centered in its column.
Tablet and phone cards replace the table below 1024 px. Neither screen caused page overflow.
Chromium checked keyboard navigation, direct entry, search, category, page size, Reset, browser Back, reload and empty results.
The return link preserved the filters and page size. Expanded items stayed open across viewport changes.
These checks used browser viewports. They did not use physical devices.

## Verification

- The web gate passed for the T2 sources. All 13 architecture and 8,263 active logic tests passed.
- Type checking passed. The six skipped tests and four unrelated warnings matched the baseline.
- The full web UI run passed 8,018 tests in 531 files. Host load at launch was 3.10, 4.40 and 4.24.
- That run started before the PO Delivery button follow-up. The Delivery plan records its separate Tracking suite.
- Strict parity, the tracked route tree, verify-greps and the security scan passed.
- Routes, configuration, dependencies and shared contracts did not change. Build and dependency audit did not apply.
- The FE self-review covered accessible labels, keyboard navigation, list state, audit visibility, permissions and error recovery.
- Local FE hand-off only. No issue, PR change or push.

QA report: n/a — Fast frontend layout change.

Lessons: none. Existing responsive and permission checks covered the change.
