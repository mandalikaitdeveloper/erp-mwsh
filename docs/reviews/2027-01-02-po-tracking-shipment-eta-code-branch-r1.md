# CODE branch review r1 — po-tracking-shipment-eta

- Reviewer: codex gpt-6-luna high, through two Orca workers in parallel slices, each in a detached review worktree; `git status` empty after the review.
  - Slice BE + contract (`apps/api`, `packages`): dispatch ctx_ed838fa28c23, worktree `../ERP-FLAMBOYAN-po-shipment-eta-review`.
  - Slice FE (`apps/web`): dispatch ctx_6e7cfbdb1071, worktree `../ERP-FLAMBOYAN-po-shipment-eta-review2`.
- Reviewed commit: f09a5fae0 (diff 4852d367f..f09a5fae0)
- Prompts: /tmp/po-eta-multi/review/code-r1-be.spec, /tmp/po-eta-multi/review/code-r1-fe.spec

## Slice BE + contract

Verdict: REVISE
Summary: [Certain] The reviewer checked the backend and shared contract diff, the module docs, the plan, and the BE security evidence. It reported one medium finding on `unshipped_eta` without a PO ETA.

Findings:
- id: F1
  severity: medium
  rule: BR3; API contract
  path: apps/api/src/modules/application/purchase/tracking/tracking-monitor.shared.ts:507
  evidence: With unshipped quantity and no PO ETA the row returns `{ eta_date: null }` (test `tracking.shipment-etas.test.ts:137`). The review focus said `unshipped_eta` is null without a PO ETA.
  fix: Resolve the contract conflict.
  disposition: rejected. The focus text of the orchestrator was wrong. `api.md:17` defines `unshipped_eta` as `{ eta_date: date | null } | null`, not null for an open PO with "Belum dikirim" above 0, and `eta_date` null without a PO ETA. `ui.md:41` shows `ETA belum diisi` for that case. Code, test, and docs agree. No code change.

Coverage: every changed file in `apps/api` and `packages`; S01, S05, H01–H07, D04, D09, D12, D14, S11, T01, T02, T04, T07–T09; BR1–BR9, AC1–AC18; legacy idempotency key 409; parallel-key test. Integrity: idempotency — not found; races — not found (PO lock, version-guarded update, parallel test); N+1 — not found (one window query per page or detail). OWASP Top 10:2025 / API Top 10:2023: A01 / API1, API5, API7 — not found; A02 / API8 — not found; A03 — n/a; A04 — n/a; A05 — not found (tagged templates); A06 / API6 — not found (server computes the ETA); A07 / API2 — not found; A08 — not found; A09 — not found; A10 — not found; API3 — not found; API4 — not found; API9 — n/a; API10 — n/a.
Limitations: No tests or gates run, as instructed.

## Slice FE

Verdict: APPROVED
Summary: [Certain] The reviewer checked all 21 changed files in `apps/web`, the module docs, the plan, the frontend rules, and `docs/DESIGN.md`. No finding. The changes in `tracking-detail.tsx` and `tracking-eta-section.tsx` pass the PO date to the sheet and are recorded in the ledger.

Findings:
- None

Coverage: cell rules 1–6; `Elements` rows; `shipmentEtaSlots`, ETA 1–3, cards, the extra ETA line, link target and accessible name; PO Delivery shipment number; form `lead_time_days`, bounds 0–365, preview date, 422 mapping, shared wire schema, idempotency and outcome; AC1–AC6, AC9–AC12, AC14–AC16; DS-G03, DS-W, DS-N01, DS-A02–A05. Integrity: idempotency — not found; races — not found; N+1 — not found. OWASP: A01 / API1, API5, API7 — not found; A02 / API8 — n/a; A03 — n/a; A04 — n/a; A05 — not found; A06 / API6 — not found; A07 / API2 — n/a; A08 — not found; A09 — n/a; A10 — not found; API3 — not found; API4 — not found; API9 — n/a; API10 — n/a.
Limitations: No tests or gates run, as instructed. No visual check; QA T22 covers it.
