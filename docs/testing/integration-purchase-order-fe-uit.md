# Integration purchase order FE UIT

Status: 8 Pass, 0 Fail, 3 Not run on 2026-11-06.
FE source of the controls in this document: branch `feature/integration-purchase-order`, commit `fd0070bd`
(browser run). Later FE commit `a01d762f` moves the category labels to `integration-client.labels.ts` and changes
the `take` example to `take=50`; the controls and messages below did not change.

## Scope and environment

- FE routes: `/integration-client` (client list and the "Tambah Client" dialog), `/integration-client/$code`
  ("Ubah Client" dialog and the docs panel).
- FE: Vite dev server of this worktree on port 3111 with `VITE_API_URL=http://localhost:3110`. API: the worktree API
  on port 3110 with `CORS_ORIGINS=http://localhost:3111`.
- Database: the worktree development database `flamboyan_ipo` (seeded with `SEED_TARGET_DB=flamboyan_ipo`), not the
  shared development database. No case saved data.
- Storage, queue, or sheet targets the cases need: none.
- API contract: [api.md](../modules/integration/purchase-order/api.md); UI: [ui.md](../modules/integration/purchase-order/ui.md).

## Actors and permissions

| Actor | Permission keys | Use |
| --- | --- | --- |
| A1 seeded local developer account (system position) | every key | U-01 to U-08, U-10, U-11 (display and form rules only) |
| A2 integration read-only | `system:integration:read` | U-09: no "Ubah" or "Tambah Client" control |

A1 is a system position. It proves no permission rule; the permission gates of this screen did not change.

## Fixtures

| ID | Data | How to create |
| --- | --- | --- |
| F1 | Client `smoke_fragrance`: catalog, outlet stock, PO fragrance | `create` and `createKey` of the integration-client service on `flamboyan_ipo` (plan ledger T5) |
| F2 | Client `smoke_nopo`: catalog, outlet stock | Same as F1 |
| F3 | Client `smoke_full`: every scope | `apps/api/scripts/seed-integration-client.ts smoke_full` |
| F4 | A client with only the three PO scopes | Not created; the AC9 case did not run in the browser |

## Case matrix

| ID | Actor | Steps | Expected result | Result |
| --- | --- | --- | --- | --- |
| U-01 | A1 | Open `/integration-client` | Scope pills show "Purchase order fragrance (baca)", "… import (baca)", "… local (baca)" | Pass (B1) |
| U-02 | A1 | Click "Tambah Client" | Three flat scopes and "Purchase order (baca)" unticked; no Fragrance, Import, Local boxes | Pass (B2) |
| U-03 | A1 | Tick "Purchase order (baca)" | Fragrance, Import, and Local show and are ticked (AC5) | Pass (B3) |
| U-04 | A1 | Untick Fragrance, Import, Local; click "Tambah" | "Pilih minimal 1 jenis PO" under the group; no request sent (AC7) | Pass (B4) |
| U-05 | A1 | Open F1, click "Ubah" | Group ticked; only Fragrance ticked (AC8) | Pass (B5) |
| U-06 | A1 | F1 detail → docs panel → tab "Endpoint" | Both PO endpoints show the three PO scope labels and no "Client ini belum punya izin" (AC6) | Pass (B6) |
| U-07 | A1 | F2 detail → docs panel → tab "Endpoint" | Both PO endpoints show "Client ini belum punya izin" | Pass (B7) |
| U-08 | A1 | F2 "Ubah" at 375 px, tick the group | Sub boxes in one row; no horizontal scroll | Pass (B8) |
| U-09 | A2 | Open `/integration-client/smoke_fragrance` | No "Ubah" control | Not run: no seeded integration read-only account |
| U-10 | A1 | F3 "Ubah", untick the group, click "Simpan" | Client keeps only non-PO scopes (AC8 save path) | Not run: write case; covered by `integration-client.form.test.ts` |
| U-11 | A1 | F4 "Ubah", untick the group, click "Simpan" | "Pilih minimal 1 scope"; no request; the client keeps its scopes (AC9) | Not run: no F4 fixture; covered by `integration-client.form.test.ts` → "AC9: a client with only PO scopes cannot save after unticking the group" |

## Network proof

U-04: no `POST` or `PUT` to `/api/app/integration-clients` after "Tambah" (browser network log). No case saved data.

## Viewports

Desktop (1024 px pane) for U-01 to U-07; mobile 375 px for U-08. No horizontal page scroll.

## Cleanup

No case wrote data. The fixtures stay in `flamboyan_ipo`, the disposable worktree database.

## Sign-off

| Date | Tester | Commit | Result |
| --- | --- | --- | --- |
| 2026-11-06 | Claude Code `claude-opus-5-5` (built-in browser) | `fd0070bd` | 8 Pass, 3 Not run |
