# Payment per term

Status: implemented ([plan](../../../plans/2027-01-02-po-payment-term.md))
Owner modules: backend `apps/api/src/modules/application/purchase/po/payment-term/`, contract `packages/shared/src/purchase/po/`, frontend `apps/web/src/features/purchase/po/components/payment/`
Base path: `/api/app/purchase/po/:slug/payments`
Plans: [2027-01-02-po-payment-term](../../../plans/2027-01-02-po-payment-term.md)
Design: [ui.md](ui.md), [api.md](api.md), [data.md](data.md), [flow.md](flow.md)

## Purpose

The user records a payment for the earliest open term, which the dialog names. The amount is free. When the amount is less than the term
remainder, the user decides in the dialog: keep the remainder on the same term (a later payment pays it), or move it to the
next term. When the picked term is the last one, moving the remainder creates a new term with a due date that the user enters.

## Problem and impact

- **Problem.** `Catat Pembayaran` takes one amount, and the server spreads it over the open terms in `sort_order`
  (termin-tracking BR2). The user cannot say which term a payment is for. An underpayment always closes the term and moves the
  remainder to the next term (BR6), so a term never takes two payments. The user finds the dialog confusing.
- **Who has it.** The Purchase team (holders of the category `pay` key).
- **Outcome.** The dialog names the term that the payment is for, the user types any amount, and sees where the money and the
  remainder go before saving.
- **Success signal.** A term of Rp 10 jt can take Rp 4 jt and later Rp 6 jt. A user can also close it at Rp 4 jt and move Rp 6 jt
  to the next term, or to a new term with its own due date.
- **Non-goals.** (1) No edit of a recorded payment (BR10 stays: cancel with a note). (2) No change to the term plan of the
  approval or of `Ubah PO`. (3) No change to the PO remaining payable guard (BR3) or to the production start at the first
  payment (BR15).
- **Affected modules and data.** `purchase/po` payment record and cancel, the allocation of `@erp/shared`
  (`payment/payment-allocation.ts`), `purchase_order_payments`, `purchase_order_payment_terms`, the web payment dialog and the
  terms card.

## Codebase findings

- Exists: one dialog `Catat Pembayaran` with one amount and `Bayar Lunas` (`record-payment-dialog.tsx:45`, `:187`), opened
  from one button on the terms card (`po-payment-terms-card.tsx:35`).
- Exists: the request holds `amount`, `paid_on`, `note`, `expected_version`, `idempotency_key`; no term
  (`po.schema.ts:457-463`).
- Exists: the allocation is one pure function that replays every active payment in record order over the planned term
  amounts (`packages/shared/src/purchase/po/payment/payment-allocation.ts:96-170`). The service writes its result after each
  record and cancel (`reallocatePurchaseOrderTerms`, `payment-term.service.ts:158`, `:235`). The dialog uses the same function
  for its preview.
- Exists: an underpayment with a later open term closes the term at the paid amount and adds the remainder to the next open term
  (`payment-allocation.ts:140-156`, BR6). An underpayment of the last open term keeps it open (BR7, `:133-137`).
- Exists: a cancel replays the remaining payments (BR10), so every new choice must be stored on the payment row to replay the
  same result.
- Exists: the payment row has no target term and no remainder choice (`schema.prisma:2600-2630`); `first_term_slug` is display
  only (`payment-term.service.ts:75-100`).
- Exists: a term amount of 0 starts closed (`payment-allocation.ts:100`); a term row has `planned_amount`, `due_date`, and
  `sort_order` (`schema.prisma:2558-2580`).
- Impact: the change needs a migration (target term and remainder choice on the payment row; a link from a new term to the
  payment that created it) and a contract change (request fields).

## Business rules

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | `Catat Pembayaran` stays the one entry. The dialog names the target term: the earliest open term in `sort_order`, with its remainder ("Untuk: Termin 1, sisa Rp 6.000.000"). | user 2027-01-02 ("Satu tombol + pilih termin"; "sebelum termin sebelumnya lunas harusnya bayar dulu") | form | implemented |
| BR2 | A payment always starts at the earliest open term. A later term cannot take a payment while an earlier term is open. The request names the target term; a target that is not the earliest open term answers 422 "Lunasi <Termin n> dulu" and stores nothing. | user 2027-01-02 ("sebelum termin sebelumnya lunas harusnya bayar dulu"), replaces the answer "Boleh" of the same day | contract, service | implemented |
| BR3 | The amount is above 0 and at most the PO remaining payable (termin-tracking BR3, unchanged). | termin-tracking BR3 | contract, service | implemented (unchanged) |
| BR4 | An amount above the target term remainder closes the target term and pays the next open terms in `sort_order` (termin-tracking BR5, unchanged). | user 2027-01-02 ("Lebihnya ke termin berikut") | service | implemented (unchanged) |
| BR5 | An amount below the target term remainder needs a remainder choice. `Tetap di termin ini` (default): the term stays open as partially paid, and the next payment continues it. `Pindah ke termin berikutnya`: the term closes at its paid total, and the remainder is added to the next open term (termin-tracking BR6). | user 2027-01-02 ("User pilih di dialog"; default "Tetap di termin ini") | form, service | implemented |
| BR6 | `Pindah` on a term without a later open term creates a new term after the last term, with the remainder as its amount and a due date that the user enters in the same dialog. The due date is required. A PO keeps at most 20 terms, the limit of `Ubah PO`: at 20 terms `Pindah` answers 422 and `Tetap di termin ini` stays open. | user 2027-01-02 ("otomatis ada termin 3 dan user bisa langsung isi juga estimasi kapan bayarnya") | form, service | implemented |
| BR7 | The payment row stores its target term and its remainder choice. A replay after a cancel applies the stored choice at the earliest open term (BR2 holds in the replay too), so the stored target is history, not a pin. Without a cancel, the replay gives the same terms (termin-tracking BR10). | termin-tracking BR10; `payment-allocation.ts:96-170`; review dp-r1 A F1 | service, DB | implemented |
| BR8 | A cancel of the payment that created a new term removes that term. Its remainder goes back to the term it came from, which opens again. The history keeps the cancel. | user 2027-01-02 ("Ikut hilang") | service | implemented |
| BR9 | Before saving, the dialog shows the result: the paid amount per term, the remainder, and where the remainder goes (same term, next term, or new term with its due date). | termin-tracking preview (same allocation function) | form | implemented |
| BR10 | A payment recorded before the release keeps its result: it replays with today's rule at the earliest open term (`Pindah` when a later open term exists; otherwise the term stays open, termin-tracking BR7). It never creates a new term. No stored term changes at the release. | production DB rule; ASSUMPTION A1 | migration, service | implemented |

## Acceptance criteria

Terms of the examples: Termin 1 Rp 10.000.000 due 2027-01-15, Termin 2 Rp 10.000.000 due 2027-02-15 (last), PO remaining Rp 20.000.000.

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR1, BR2 | Given both terms open, when the user opens `Catat Pembayaran`, then the dialog reads "Untuk: Termin 1, sisa Rp 10.000.000" and offers no other term | `/purchase/po/$slug` | UI test |
| AC2 | BR2 | Given Termin 1 open, when a client sends a payment with target Termin 2, then the answer is 422 "Lunasi Termin 1 dulu" and nothing is stored | - | route test |
| AC3 | BR5 | Given both terms open, when the user pays Rp 4.000.000 with `Tetap di termin ini`, then Termin 1 is open with paid Rp 4.000.000 and remainder Rp 6.000.000, and Termin 2 stays Rp 10.000.000 | `/purchase/po/$slug` | service test |
| AC4 | BR5 | Given AC3, when the user pays Rp 6.000.000, then Termin 1 is closed with two payments (Rp 4.000.000 and Rp 6.000.000), and Termin 2 stays Rp 10.000.000 | `/purchase/po/$slug` | service test |
| AC5 | BR5 | Given both terms open, when the user pays Rp 4.000.000 with `Pindah ke termin berikutnya`, then Termin 1 is closed at Rp 4.000.000 and Termin 2 becomes Rp 16.000.000 | `/purchase/po/$slug` | service test |
| AC6 | BR6 | Given Termin 1 paid in full, when the user pays Rp 7.000.000 on Termin 2 with `Pindah` and due date 2027-03-01, then Termin 2 is closed at Rp 7.000.000 and a new Termin 3 of Rp 3.000.000 due 2027-03-01 exists | `/purchase/po/$slug` | service test |
| AC7 | BR6 | Given AC6 setup, when the user chooses `Pindah` on Termin 2 without a due date, then the answer is 422 on the due date field and nothing is stored | `/purchase/po/$slug` | route test + UI test |
| AC8 | BR4 | Given both terms open, when the user pays Rp 12.000.000, then Termin 1 is closed at Rp 10.000.000 and Termin 2 is open with paid Rp 2.000.000; the dialog asks no remainder choice | `/purchase/po/$slug` | service test |
| AC9 | BR3 | Given both terms open, when the user pays Rp 20.000.001, then the answer is 422 on the amount and nothing is stored | `/purchase/po/$slug` | route test |
| AC10 | BR8 | Given AC6, when the user cancels the Rp 7.000.000 payment with a note, then Termin 3 is removed, Termin 2 is open at Rp 10.000.000 with paid Rp 0, and the history shows the cancel | `/purchase/po/$slug` | service test |
| AC11 | BR7 | Given AC4, when the user cancels the Rp 6.000.000 payment, then Termin 1 is open with paid Rp 4.000.000 and remainder Rp 6.000.000 | `/purchase/po/$slug` | service test |
| AC12 | BR5 | Given both terms open, when the user types Rp 4.000.000, then the choice `Tetap di termin ini` is selected, and the preview reads that Rp 6.000.000 stays on Termin 1 | `/purchase/po/$slug` | UI test |
| AC13 | BR9 | Given AC12, when the user selects `Pindah ke termin berikutnya`, then the preview reads that Termin 2 becomes Rp 16.000.000 | `/purchase/po/$slug` | UI test |
| AC15 | BR7, BR2 | Given payment A Rp 4.000.000 with `Pindah` on Termin 1 (Termin 1 closed at Rp 4.000.000, Termin 2 Rp 16.000.000) and payment B Rp 5.000.000 with `Tetap` on Termin 2, when the user cancels A, then B replays on Termin 1: Termin 1 is open with paid Rp 5.000.000 and remainder Rp 5.000.000, and Termin 2 is Rp 10.000.000 with paid Rp 0 | `/purchase/po/$slug` | service test |
| AC14 | BR10 | Given a PO with payments recorded before the release, when the release runs and the detail loads, then every term keeps its amount, paid amount, and status | - | migration test |

QA scope: report needed: black box AC1–AC15, white box BR1–BR10.

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | user 2027-01-02 |
| C2 | Actors, permissions, scope | Clear | category `pay` key (termin-tracking BR11); no new key |
| C3 | Scope and non-goals | Clear | Non-goals 1–3 |
| C4 | Rules and examples | Clear | BR1–BR10, AC1–AC15 |
| C5 | Data, lifecycle, delete strategy | Clear | payment row stores target and choice (BR7); a created term is removed on cancel (BR8) |
| C6 | States and transitions | Clear | term open, partially paid, closed; new term (BR6) |
| C7 | UX flow and list mode | Clear | one dialog (BR1); no list |
| C8 | Edge, failure, and abuse cases | Clear | AC2, AC7, AC9, AC10 |
| C9 | Integrations and background work | N/A | no job; production start at the first payment unchanged (BR15) |
| C10 | Non-functional, privacy, compliance | Clear | one transaction under the PO row lock (existing); idempotency key (existing) |
| C11 | Impact on modules and the contract | Clear | request fields, migration, allocation function |
| C12 | Terminology | Clear | `Tetap di termin ini`, `Pindah ke termin berikutnya`, `Dibayar sebagian` |
| C13 | Completion signal | Clear | AC1–AC15 |

## Clarifications

### Session 2027-01-02

- Q: Underpayment of a term? → A: the user chooses in the dialog: keep the remainder on the term, or move it. (user)
- Q: Entry? → A: one button `Catat Pembayaran`; the dialog names the term. (user)
- Q: Overpayment of the target term? → A: the excess pays the next terms. (user)
- Q: Pay a later term while an earlier term is open? → A: no; the earlier term must be paid in full first. This replaces the earlier answer "Boleh" of the same day. (user: "sebelum termin sebelumnya lunas harusnya bayar dulu")
- Q: Underpayment of the last term with `Pindah`? → A: a new term with the remainder; the user enters its due date. (user)
- Q: Cancel of the payment that created a new term? → A: the new term is removed; the remainder goes back. (user)
- Q: Default remainder choice? → A: `Tetap di termin ini`. (user)
- Q: Roster? → A: same as po-date-lock and po-eta-lead-time. (user)
- ASSUMPTION A1: payments recorded before the release replay with today's rule at the earliest open term, so no stored term changes (BR10). The start bundle shows it.
- ASSUMPTION A2: the due date of a new term may not be before the payment date. The start bundle shows it.

## Ready

Ready: 2027-01-02, user — the Definition of Ready holds (`feature-discovery` step 7).

SA hand-off (2027-01-02, mikaeladityan.99): part A self-review passed — every answer is in the docs, no invented rule, each AC
is testable, `ui.md` has the Screen design decisions before its `Elements`, and every permission matrix cell is filled. Open
questions for `ARC`: none. SA executor: this session (Opus). Next: ARC.
