# CODE review r1: back-merge-s3-presign-long-filename

Reviewer: codex:gpt-6-luna, effort medium (`codex exec -s read-only`), two parallel slices
Reviewed commit: 1bd0b0b9a · Base: origin/staging (85a78d43e)

| Slice | Verdict | Findings |
|---|---|---|
| port (efad40117: warehouse condition, disposal, outlet return; tests; `test/fixtures/presign-probe.ts`) | APPROVED | none; no other presign caller builds its own `filename*` |
| merge (lessons README, L569, back-merge plan, security evidence) | REVISE | F1 medium |

## Findings and dispositions

| Id | Severity | Finding | Disposition |
|---|---|---|---|
| F1 | medium | `docs/lessons/README.md` maps main L352 and L360 but not main L388, which `lessons.ts merge-check` reports as missing; staging holds it as L431 | Accepted. Mapping line added in 8d310ce82 |

Candidate lessons: none (an older divergence that the id list did not record).
