# Finished Goods create and grouping UIT

Environment: FG index, Create/Update dialogs, `/inventory/fg/builder`. Staff permission cases: FG read/write; grouping additionally requires forecast read/settings. Test records must be isolated. Current browser evidence uses real components and mocked hooks, without dev database writes.

| Flow | Expected behavior | Evidence |
| --- | --- | --- |
| Index toolbar | Toolbar inside table Card; primary Tambah FG; dropdown Buat Lengkap; Alat data contains Sheet, Sync and Import | Desktop/mobile browser PASS |
| Create without group | Null/omitted assignment; same FG behavior | Shared/backend tests PASS |
| Group picker | Search/pagination; selected group remains across pages; role/group changes clear stale mirror source | Vitest and browser PASS |
| Permission | Without both grouping permissions, picker hidden and no Settings query | Three actual Create component permission cases and six POST permission cases PASS |
| Eligible status | ACTIVE/FAVOURITE can join; PENDING rejected; disabled choices and explanatory text in UI | Backend PASS; UI implementation reviewed |
| Builder | Forecast before Review; optional skip; Review group/role/source; return preserves assignment | Logic/browser PASS |
| Error states | Query loading/empty/retry; missing group/source mapped to field; stale 409 jumps to Forecast and asks explicit reload | Vitest/backend PASS; conflict UI reviewed |
| Atomic submission | Membership, initial ACUAN and history persist together; later builder error rolls back all writes | Real Postgres backend tests PASS |
| Update | Code stays immutable; create-only grouping rejected by PATCH | Browser/route tests PASS |
| Responsive/accessibility | 1440x1000 and 390x844; no document/dialog overflow; fixed bottom footer; semantic labels, keyboard dropdowns | Browser PASS |
| Browser sanity | No page/console errors in prepared matrix; literal back/import/builder routes | Browser PASS |
| Authenticated live network | Signed-in app request/response, real permission refresh and persistent UI create | NOT RUN — E2E credentials unavailable; fixture harness is separate evidence |

Latest toolbar revision (single combined search/action panel, Trash in action group): additional UIT skipped at explicit user request; code/type/security checks retained. Earlier toolbar browser captures predate this final consolidation.

Sign-off: component UI and backend integration verified 2026-10-03. Live authenticated E2E remains unverified. [Prepared matrix](../superpowers/reviews/2026-10-03-fg-group-browser-matrix.md).
