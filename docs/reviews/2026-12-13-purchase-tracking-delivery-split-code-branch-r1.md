# CODE review r1: purchase tracking and delivery split

Reviewer: codex:gpt-6-luna, effort medium, `codex exec -s read-only` (chosen by the user at the Plan stop, 2026-12-13)
Reviewed commit: 78648cf4c · Base: 6281e4750 · Round: 1 · Verdict: REVISE

| Id | Severity | Finding | Disposition |
|---|---|---|---|
| F1 | low | The list loaders prefetch the feed of the URL category. The list reads the first readable category when the URL has none. The cache keys differ. | Accepted, fixed in 168436917. Both list routes redirect in `beforeLoad` (`trackingCategoryRedirect`), like the PO list. Tests in `tracking-routes.test.ts` and `tracking-access.test.ts`. |
| F2 | low | `deliveryOriginOf`, `trackingDetailSearchFromDelivery`, `useTrackingDeliveryOrigin` are unused. | Accepted, fixed in 168436917. Code, `from` / `deliveryTab` keys and their tests removed. An old `from=delivery` link still opens PO Tracking. |

Candidate lessons: none (a loader and a component that derive a default differently is already covered by L501 / FD05 reading).
