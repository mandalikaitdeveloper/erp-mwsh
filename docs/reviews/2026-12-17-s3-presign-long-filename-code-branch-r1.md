# CODE review r1: s3-presign-long-filename

Reviewer: codex:gpt-6-luna, effort medium (`codex exec -s read-only`), two parallel slices
Reviewed commit: 0838efff7 · Base: main (0fc278f2e)
Slice A (lib/s3.ts and lib tests): REVISE · Slice B (services, QC test, plan, security evidence): REVISE

## Findings and dispositions

| Id | Slice | Severity | Finding | Disposition |
|---|---|---|---|---|
| A-F1 | A | medium | `hasExtension` ignores a suffix longer than 16 characters and a name whose only dot is the first character, so trimming can cut that suffix, against the plan's "keeps the extension" | Accepted as a documentation gap; the 16-character rule stays. A suffix longer than 16 characters is part of the name (for example `Laporan.Bulanan Desember 2026`); keeping it would trim the real base name to one character. Uploads accept only document and image types, whose extensions are short. The rule is now in the JSDoc and the plan, with two new tests (long suffix, dot-first name) |
| B-F1 | B | low | Same as A-F1 | Same disposition; reviewer B's second option (define and document the rule) |

## Candidate lessons

None: the plan wording was looser than the helper rule; the fix aligns the plan.
