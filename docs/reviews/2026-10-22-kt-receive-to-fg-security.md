# Security evidence — Kertas Tester received to FG, stock in QC on the Recommendation

Skill: backend-security-review, frontend-security-review (Full tier, inline)
Scope: apps/api (lib/warehouse-destination.ts, lib/errors.ts code parameter; purchase/po/po.service.ts destination and FG item rule; inventory/rm mapper paired_fg; qc/incoming, qc/issue, qc/handover services, qc/internal/qc.shared.ts; forecast stock loaders, rm-planning read/source/report; migration qc_destination_kind; tests), packages/shared (additive optional fields and enum QCDestinationKind, report column in_qc), apps/web (purchase PO editor destination options, QC handover editor/detail/print, forecast RM columns and print; tests)
Findings: no high, no medium, no low finding.
- Authorization: no new route and no new permission key; every changed route keeps its existing `requirePerm` and category checks (user decision: same keys as the RM handover).
- Integrity (S10, S13, D12): the destination kind is stored once at incoming and handover create; receive stores the FG it posted (`qc_handover_items.fg_id`); reverse posts exactly that FG, never re-reading the pair or the warehouse type (tests AB6, AB8). RM out and FG in post in one `postStockEntries` call, one transaction, existing lock order. A missing pair answers 409 before any posting (AB5).
- Input: an FG lot accepts whole quantities only at receive, count, decision, Goods Issue, return, settlement, and handover (422 `QC_FG_QTY_NOT_WHOLE`); no silent rounding (AB7). A PO to an FG warehouse with a non-paired item answers 422 `PO_FG_DESTINATION_ITEM` on create, replace, add-to-draft, and submit (AB1).
- SQL: the new queries are tagged templates with bound ids; the Di QC loaders are one batched query per page (no N+1).
- Data exposure: `paired_fg` and `fg` show an FG code and name to actors who already read the RM, PO, or QC document; no cross-category data is added.
- Frontend: static labels and React-rendered values; print strings go through the existing escaping print renderer; no token, redirect, env, or permission change.
Remediation: none needed (no finding).
Re-review: CODE review of the whole branch follows (Codex, cap 2).
Verification on the working tree, run in this session (local `flamboyan_test`, run alone): RED first per task; api gate pass; shared gate pass (893); forecast 1112 pass; qc + inventory + purchase 1683 pass; migration suite 151 pass + 3 skip.
Status: PASS
