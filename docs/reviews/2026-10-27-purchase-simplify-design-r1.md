# Purchase simplify — DESIGN review r1

Stage: DESIGN · Reviewed commit: 8d067869 · Reviewer: codex 0.163.0 `gpt-6-luna`, effort medium (user choice) · Author: claude-opus-5-5
Verdict: REVISE

| ID | Severity | Finding | Disposition |
|---|---|---|---|
| F1 | medium | Removing the discrepancy report drops behavior named in the legacy plan and read by test QC-06 | Accepted as a user decision (L022): remove from Purchase; the report belongs to QC and gets its own design. Docs record the superseded line and the QC-06 assertion change |
| F2 | medium | `GET /po/lines` has no `scope=draft`, so "Per Item" cannot serve tab Draf | Accepted: keep today's split; "Per Item" shows on lifecycle tabs only (BR3, ui.md) |
| F3 | medium | BR2 claimed an API 403; the service returns an empty list | Accepted: BR2, AC1, AB1 now state the route-guard 403 and the API empty list (no behavior change) |
