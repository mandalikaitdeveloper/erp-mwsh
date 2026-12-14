# QA: PO Tracking inline production status and item cards

Date: 2026-12-14 · Branch: `feature/purchase-tracking-inline-production` · Plan: [2026-12-14-purchase-tracking-inline-production](../plans/2026-12-14-purchase-tracking-inline-production.md)
Modules: [purchase/tracking](../modules/purchase/tracking/README.md)
Head commit: `abd14531d` (docs commits may follow) · Team mode: team · QA holder: Mikael Aditya N
Result: PENDING (user black box sign-off) · Sign-off: pending

## Environment

- API: `localhost:3000` (main code, unchanged by this branch) · Web: `localhost:3001` (this branch) · Database: `flamboyan_qalive` (clone of the development database, never production)
- Accounts per role: account A = tracking writer of all PO categories (super-admin). A reader and a read-only PO were checked by component tests only, not live.
- Tools: Orca browser, driven by a Haiku subagent; the main session read the screenshots and the database. Evidence in `.design-board/qa/purchase-live/shots/` (`Q-*.png` for the table version, `R-*.png` for the final card version).

## Black box

Live rows ran on the card layout (`R-*`) or on the table layout that preceded it (`Q-*`); the behavior of the buttons did not change between them. IDs of the rules and examples use the prefix `IP-`.

| ID | AC | Type | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|---|
| BB1 | IP-AC1 | main | Started item: click `Tandai Selesai` once | One save, toast `Produksi <item> ditandai selesai.`, stage `Siap kirim`, finish pill, button `Batalkan Selesai` | As expected (finish pill `Lebih cepat 10 hari`) | PASS | `R-3b.png` |
| BB2 | IP-AC2 | main | Click `Batalkan Selesai`, `Batal`, again, `Konfirmasi` | Confirm text `Item tidak bisa dikirim sampai ditandai selesai lagi.`; `Batal` changes nothing; confirm returns the item to `Diproduksi supplier` | As expected, toast `Status selesai ... dibatalkan.` | PASS | `R-3a.png`, `Q-5.png` |
| BB3 | IP-AC3 | main | Item with no production | Footer has `Atur Produksi` and no `Ubah Progres` | As expected (table version); dialog sets 7 days, item becomes `Diproduksi supplier` | PASS | `Q-2.png`, `Q-3.png` |
| BB4 | IP-AC5, IP-AC14 | main | Open the dialog; save 7 days; finished item: change days to 10 | No field `Tahap produksi supplier`; stage stays `Siap kirim` for a finished item | As expected | PASS | `Q-3a.png`, `Q-6.png`, `R-3b.png` |
| BB5 | IP-AC8 | boundary | Footer of a started item | At most two buttons, link `PO Delivery` at the right, no pencil | Two buttons and the link | PASS | `R-1.png` |
| BB6 | IP-AC9 | main | Card parts | Name bold above code, `Dipesan` at the right, progress, stage pill, finish pill, one date line | As expected, no table header | PASS | `R-1.png` |
| BB7 | IP-AC10 | main | PO Delivery | No `Produksi` part, only `Kirim` on a shippable card, no `PO Delivery` link | As expected | PASS | `R-5.png` |
| BB8 | IP-AC11 | main | Sidebar | `PO Tracking` gauge, `PO Delivery` truck | As expected | PASS | `Q-1.png` |
| BB9 | IP-AC4, IP-AC15 | permission | Completed PO, read-only PO, reader | No inline status button; `Ubah Progres` only for a completed PO; reader sees only the link | Not run live (no such PO in the clone) | Test only | WB4 to WB6 |
| BB10 | IP-AC6, IP-AC7, IP-AC12, IP-AC13 | negative | Stale revision, lost answer, double click, server refusal | Notices and blocked retry as in the rules | Not run live (needs a forced failure) | Test only | WB7 to WB10 |
| BB11 | IP-BR8 | boundary | Narrow screen (420 px) | The card wraps | The tool changed the viewport but the page width did not change (`window.innerWidth` stayed 2158), so the check did not run | BLOCKED | `R-6.png` |

## White box

| ID | BR / AC | Code location | Path or branch | Test that proves it | Result | Note |
|---|---|---|---|---|---|---|
| WB1 | IP-BR2, IP-AC1, IP-AC13 | `tracking-form.schema.ts:162` | `finishProductionRequest`: saved days, note, revision, `finished` | `tracking-form.test.ts` → `inline status request (IP-BR2)` | PASS | |
| WB2 | IP-BR6, IP-AC13, IP-AC14 | `tracking-form.schema.ts:127` | `derivedProductionStage`: finish true, finish false, saved finish, days or none | `tracking-form.test.ts` → `derived stage (IP-BR6, IP-AC13, IP-AC14)` | PASS | |
| WB3 | IP-BR6, IP-AC5 | `tracking-production-dialog.tsx` | The stage field and the saved-stage line are gone | `tracking-production-dialog.test.tsx` → `IP-AC5: ...has no stage field`, `IP-AC14: a plain save of a finished item...` | PASS | |
| WB4 | IP-BR1, IP-BR4, IP-AC3 | `tracking-item-card.tsx:67` | `showStatus`: EDIT, writable | `tracking-item-list.test.tsx` → `IP-AC3: an item with no production shows Atur Produksi...` | PASS | |
| WB5 | IP-BR5, IP-AC4 | `tracking-item-card.tsx:68` | `showEdit`: CORRECTION with a record, EDIT started | `tracking-item-list.test.tsx` → `IP-AC4: a completed PO (CORRECTION mode) has no status button...` | PASS | |
| WB6 | IP-BR11, IP-AC8, IP-AC15 | `tracking-item-card.tsx:67-72` | READ_ONLY mode, reader, PO Delivery view | `tracking-item-list.test.tsx` → `IP-AC15...`, `IP-AC8: a reader...`, `PO Delivery has no status button` | PASS | |
| WB7 | IP-BR3, IP-AC2 | `tracking-status-button.tsx:105` | `ConfirmDialog` for `Batalkan Selesai`; `Batal` sends nothing | `tracking-status-button.test.tsx` → `IP-AC2: Batalkan Selesai asks first` | PASS | |
| WB8 | IP-BR7, IP-AC7 | `tracking-status-button.tsx:43,60` | Ref guard, `isPending`, `blocked` | `tracking-status-button.test.tsx` → `IP-AC7: one request at a time`, `IP-BR7: while an uncertain answer is open...` | PASS | |
| WB9 | IP-BR7, IP-AC6 | `tracking-status-button.tsx:45` | Stale 409, 4xx with body, lost answer, 5xx, 4xx without body | `tracking-status-button.test.tsx` → `IP-AC6, IP-AC12: failures`; `tracking-item-list.test.tsx` → `IP-AC6: a lost answer shows the uncertain notice...` | PASS | The key reuse is proved at the hook: `use.tracking.test.tsx` → `reuses the key for a retry of the same payload after a network error` |
| WB10 | IP-AC1, IP-AC12 | `tracking-detail.tsx` (card list host) | Refreshed card after success; rendered 422 message | `tracking-detail.test.tsx` → `row status button (IP-AC1, IP-AC2, IP-AC12)` | PASS | |
| WB11 | IP-BR8, IP-BR9, IP-AC9, IP-AC10 | `tracking-item-card.tsx`, `tracking-item-list.tsx` | Card parts; no `Produksi` part and `Kirim` on PO Delivery | `tracking-item-list.test.tsx` → `IP-AC9: PO Tracking item cards`, `IP-AC10: a card shows the name...`; `tracking-detail.test.tsx` → `TrackingDetail item cards` | PASS | |
| WB12 | IP-BR10, IP-AC11 | `sidebar.config.ts:357,365` | Distinct icons | `tracking-menu.test.ts` → `PO Tracking and PO Delivery sidebar icons (IP-AC11)` | PASS | |

## Security review

| Track | Evidence file | High/medium open | Result |
|---|---|---|---|
| fe | `docs/reviews/2026-12-14-purchase-tracking-inline-production-fe-security.md` | 0 | PASS |

CODE review (another model family): `codex:gpt-6-luna medium`, round 3, verdict APPROVED, records
`docs/reviews/2026-12-14-purchase-tracking-inline-production-code-branch-r1.md` and `-r2.md`. DESIGN+PLAN review ran 3 rounds before the build (`/tmp/purchase-tracking-inline/out-doc-r*.md`).

## Findings

| ID | Severity | Found in | Description | Owner position | Status |
|---|---|---|---|---|---|
| Q1 | low | BB1 | The change history names a `Tandai Selesai` save and a plain save the same: `Progres produksi diatur` | FE | open: existing label; needs a backend text change, not in this plan |
| Q2 | medium | BB2 | `Batalkan Selesai` succeeded for an item that already had a shipment (PO POL20261214001, 100 pcs of `BOX 100ML NO1 EXT` shipped). The server accepts the undo; BR38 only blocks shipping an unfinished item | BE | open: server rule unchanged by this plan; the user decides whether the server must refuse it |
| Q3 | low | BB11 | The narrow-screen check did not run (tool). The card uses `flex-wrap` | QA | open: check by hand on a phone-width window |
| Q4 | low | R-5 | The `PO Delivery` link with `item=` opens the shipment form at once (existing behavior of the 2026-12-13 change) | FE | accepted: unchanged, by design |

## Sign-off

- [ ] Every BB and WB row is PASS. BB9 and BB10 are test only, BB11 is blocked.
- [ ] No high or medium finding is open. Q2 is medium and open for the user's decision.
- [x] No password, token, cookie, or reset link appears in the evidence.

QA sign-off: pending. Black box sign-off: pending (user).
