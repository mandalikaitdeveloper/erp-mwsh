# Frontend security evidence — Forecast RM approval selection

Skill: frontend-security-review
Scope: apps/web/src/features/forecast/rm
Findings: none
Remediation: not needed
Re-review: Confirmed category, period, and version checks. The security scan passed for 10 changed files and one frontend scope.
Status: PASS

### Coverage

- Idempotency and races. The dialog freezes the confirmed IDs and versions. The client blocks duplicate submission. The server locks and rechecks status and version.
- Access control and object scope. The toolbar checks each category permission. Each existing bulk endpoint enforces the same key and checks the supplier category in the service.
- Resource use and integrity. Selection trimming requires an explicit click. Confirm and submit only when the current selection exactly matches the reviewed WO. Send one request with up to 100 WO in one category. Payload fields contain only IDs and expected versions.
- Injection and exceptional conditions. React renders material names and failure messages as text. Transport errors use the existing API error handling. A partial result displays per-row failures.
- Authentication, configuration, supply chain, logging, and third-party integrations. The change uses the existing mutation and category routes with their current auth and activity logs.
