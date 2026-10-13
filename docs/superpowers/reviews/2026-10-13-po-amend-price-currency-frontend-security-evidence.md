# PO amend price/currency — frontend security evidence

Scope: apps/web — `apps/web/src/features/purchase/po/` (`po.service.ts`, `use.po.ts`, `po-amend-calc.ts`, `po-amend-payload.ts`, `components/actions/amend-*.tsx|ts`, `components/po-detail.tsx`, `components/po-timeline.tsx`, `components/form/po.form.schema.ts`, `po-editor.tsx`, `po-line-editor.tsx`, `po-editor-defaults.ts`, `po-currency-select.tsx`, `po-exchange-rate-panel.tsx`) and the matching tests under `apps/web/src/test/purchase/po/`.

Skill: frontend-security-review (checklist §1–§7), branch `feature/po-amend-payment-invoice`, contract commit `2968be54`.

## Review

| Area | Check | Result |
|---|---|---|
| §1 Authorization | No new route. The Amend button in `po-detail.tsx` is still rendered only when `canOrder` is true, and the draft editor keeps its existing write gating. The backend is still the boundary: `requireAnyPerm(order)` plus the category check in the service (see the backend evidence). | Pass |
| §2 Token storage | The diff adds no `localStorage`/`sessionStorage` or other token handling. Requests go through the existing `apiFetch`. | Pass |
| §3 Redirects | The diff adds no `navigate`, `location`, or `href` driven by user input. | Pass |
| §4 Rendering | Reason, RM names, labels, and audit values render as React text children. The diff adds no `dangerouslySetInnerHTML`. | Pass |
| §5 Client trust | `po-amend-calc.ts` is a preview only; the server recomputes every amount and rebalances terms. The payload is validated with the shared `RequestPurchaseOrderAmendSchema` before sending. Server 400/422 issues are mapped to fields or the global error, 409 shows the conflict notice, and the form never assumes the server will accept. The draft currency rules in `po.form.schema.ts` repeat the server rules for UX only. | Pass |
| §6 Auth errors | The existing `apiFetch` refresh/retry contract is unchanged. The amend mutation still refreshes detail only on 409. | Pass |
| §7 Env | No new `VITE_*` variable. The exchange rate comes from the existing authenticated `/master/exchange-rates` query. | Pass |

Findings: no blocking findings.

Remediation: none required.

Re-review: re-checked after Task 15 (`d0005760`) and again after the frontend-code-review fixes (`d9579604`: IDR snapshot, term rescale, unrendered errors routed to the global error, which adds no new rendering sink). Re-checked again after the whole-branch review fixes (`0b6bbfa6`: payload-index → row mapping for field errors, term amount text input, timeline currency formatting — values still render as React text). Re-checked after the Codex fixes (`083d89c7`: totalChanged now includes IDR, the summary formats the IDR row in rupiah; text-only rendering). The purchase web suites pass and `bun run check` exits 0; see the plan ledger for the fresh gate run.

Status: PASS
