# Ganti Supplier per PO item · Frontend security

Scope: apps/web/src/features/purchase/po (item rows of the PO detail, section "Tujuan" of Ganti Supplier)
Skill: frontend-security-review (Fast security check, flow §2.1)
Findings: none.
Remediation: none needed.
Re-review: not needed.
Status: PASS

Entry point: `PoDetailItems` row link → `/purchase/po/$slug/supplier?lines=<line slug>` (existing route, hooks, and endpoints).

### Coverage (owasp.md)

- Idempotency — No new write. The page keeps its existing `idempotency_key`.
- Race conditions — No new write. The server checks `expected_version` and the status under its locks.
- N+1 — No new request.
- A01 Access control / API1 / API5 — The link shows only for a `DRAFT` with the draft edit right. This is UX only (FS01).
  The page checks the write key and the status again. The server refuses `PENDING_APPROVAL` and every other status that is not `DRAFT`.
- A02 / API8, A03, A04 — No configuration, dependency, or session change.
- A05 Injection — React renders the item name as text. The router encodes the line slug.
- A06 / API6 — A line slug that is not in the draft is dropped by the page (`supplier-change-form-body.tsx`).
- A07 / API2 — No authentication change.
- A08 — No total, status, or owner goes to the API from the new link.
- A09 — No log. The URL holds slugs only (FS11).
- A10 — The existing error states of the page stay.
- API3, API4, API7, API9, API10 — No DTO, limit, server fetch, endpoint, or integration change.
