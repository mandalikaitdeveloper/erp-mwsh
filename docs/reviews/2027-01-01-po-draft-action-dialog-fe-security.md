# Draft action dialog · Frontend security

Scope: apps/web/src/features/purchase/po (container of "Ubah Supplier" and "Gabung Draft"), apps/web/src/components/ui/dialog.tsx
Skill: frontend-security-review (Fast security check, flow §2.1)
Findings: none.
Remediation: none needed.
Re-review: not needed.
Status: PASS

Entry point: `DraftActionPanel`, from the PO table and the PO detail (existing hooks and endpoints).

### Coverage (owasp.md)

- Idempotency — No change. One `idempotency_key` per open form; a lost answer keeps its key (FS10, FS12).
- Race conditions — No change. A save keeps the dialog open, and the server checks `expected_version`.
- N+1 — No new request.
- A01 Access control / API1 / API5 — No change. The dialog checks the write key and the `DRAFT` status for UX only (FS01). The server decides.
- A02 / API8, A03, A04 — No configuration, dependency, or session change.
- A05 Injection — React renders every text. The new prop `closeLabel` is a literal in the code.
- A06 / API6 — The form and its preview do not change.
- A07 / API2 — No authentication change.
- A08 — No new field goes to the API.
- A09 — No log and no URL change.
- A10 — The loading, error, no-access, and not-`DRAFT` states stay, and their tests pass.
- API3, API4, API7, API9, API10 — No DTO, limit, server fetch, endpoint, or integration change.
