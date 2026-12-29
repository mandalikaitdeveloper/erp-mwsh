# DESIGN review r2 — Estimasi Pembelian and the legacy Kandidat WO take-down

- Reviewed commit: 041460e9ec
- Reviewer: Codex CLI 0.179.0, model gpt-6-luna, effort high, read-only (`codex exec -s read-only -c approval_policy=never`, `CODEX_HOME=~/.codex`), parallel slices
- Author: Claude Code (claude-opus-5-5), orchestrator session (design draft by an Opus subagent, reviewed by the orchestrator)
- Target: `docs/modules/forecast/purchase-estimate/` (README, ui, api, data, flow) and the module index rows
- Slices: d2-s2
- Result: REVISE: d1-s2-F1 verified closed; d2-s2-F1 (medium, AC19 against BR12) fixed in a18d558690. The reviewer again skipped mandatory code, so round 3 split the slice in two with mandatory reads

## Slice d2-s2

Verdict: REVISE  
Summary: [Certain] AC19 conflicts with BR12: the release preserves finished legacy units, but AC19 says the new flow holds every unit. The release sequence in step 11 places the unfinalize action after the API and worker restart, matching the stated need for the running API.

Findings:
- id: d2-s2-F1
  severity: medium
  rule: -
  path: docs/modules/forecast/purchase-estimate/README.md (AC19)
  evidence: AC19 says “no unit stays unfinished legacy and the new flow holds every unit.” BR12 says finished legacy units stay unchanged as read-only history. The AC therefore includes units that BR12 explicitly keeps in the legacy flow.
  fix: Change AC19 to require every unfinished legacy unit to move to the new flow, while finished legacy units remain read-only legacy history.

Coverage: Read AGENTS.md, docs/product-context.md, the full purchase-estimate data.md, flow.md, and README.md; checked the cutover migration, legacy-backfill script, revise implementation, stage computation, legacy guard, and sign-off content reader. Checked move sequence step 11, migration sequencing and described constraints, lock order, idempotency, and AC19 against BR12. Attempted the requested recommendation-stage path; the file is located under forecast/internal/sign-off in this checkout.

Limitations: Did not open schema.prisma, the draft-adjust and classification helpers, recommendation-gate.shared.ts, rm-work-order.shared.ts, recommendation-approval docs, transaction-control README, api.md, ui.md, or the backend/frontend rule catalogs and DESIGN.md. Therefore, the full required cross-check of schema models, lock ordering against approve, readers, and design rules remains incomplete.
