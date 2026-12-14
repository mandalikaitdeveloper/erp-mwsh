# Review — item S4 PO and QC design, round 5 (staging sync and items replace RM)

- Stage: DESIGN (delta), round 5 (r5), two parallel slices
- Reviewed commit: `5ab5de287` (delta `084b63e1f..5ab5de287`)
- Author: Claude Code (claude-opus-5-5); reviewer: codex gpt-6-luna high (Orca, detached review worktree)
- Slices: s1 staging sync (shipment guard, Delivery, auto-start, migration order); s2 items replace RM and FG
- Verdict: s1 REVISE, s2 REVISE

## Findings and dispositions

| ID | Severity | Finding | Disposition |
|---|---|---|---|
| R5-s1-F1 | high | The auto-start reads RM rows; BR25 and T13 do not say how it changes | Accepted. BR25 names candidate selection and history by `item_id`; plan N9 names the present code and the T13 change |
| R5-s1-F2 | medium | The Delivery query searches snapshots and joins no item | Accepted. N9: join `items` and `units`, search `items.sku` and `items.name`, item lines only |
| R5-s1-F3 | medium | BR22 runs after the multipart read; AC23 has no update case | Accepted. BR22 says "before any object is stored"; AC23 adds the update save |
| R5-s1-F4 | medium | Notifications, server-set dates, and BR37 coverage unclear | Accepted. README finding: notifications store `po_id`, `payment_id`, category only; dates and BR37 key on the PO line slug; BR37 is reached on item POs only in S4-2 |
| R5-s2-F1 | high | The amend audit line (`po.schema.ts:485`) keeps `rm_name` | Accepted. BR18, `api.md`, N8, T33, T34, T11 cover it (`sku`, `item_name`, `unit_name`) |
| R5-s2-F2 | high | T33 is a contract change after the lock without a hand-off | Accepted. T33 moves after T6; new hand-off row T35 sets the new contract and fork SHA; T19 and T30 depend on T35 |
| R5-s2-F3 | medium | AC19 covers only two responses and few fields | Accepted. AC19 covers every response row type, every item field, and the audit line |
| R5-s2-F4 | medium | T10 still asks the compat parse; the compat test list is incomplete | Accepted. T10 wording changed; T34 names the three test files |
| R5-s2-F5 | medium | BE and FE task wording keeps RM-shaped responses | Accepted. T10–T13, T19, T20 require the item fields and no RM field |

## Round 6 (delta `5ab5de287..424187bcc`, reviewed commit `424187bcc`)

- s1: APPROVED. R5-s1-F1 to F4 fixed; no new finding.
- s2: REVISE. R5-s2-F1 to F5 fixed. New R6-s2-F1 (medium): T33 kept the RM and FG fields optional while BR18 says no
  S4-1 response has them. Accepted: T33 is labeled a transition contract (L212), BR18 names T34 as the final
  contract, and the BE tasks send none of the fields (`a3f5e01fc`).

## Round 7 (delta `424187bcc..a3f5e01fc`, slice s2 only)

- s2: APPROVED. No finding.

Closed: APPROVED (both slices) at `a3f5e01fc`.
