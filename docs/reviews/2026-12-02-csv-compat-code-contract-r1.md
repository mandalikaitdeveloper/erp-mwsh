# CODE review r1 — track contract (T4)

Reviewed SHA: 2026a8d07 (diff `7e39c6787..2026a8d07`, 10 files in two slices of 5)
Reviewer: codex:gpt-6-luna, effort medium, Orca workers (slice A `ctx_0aa79350fddd`, slice B `ctx_1c802200f4ac`), detached review worktree
Builder: claude:sonnet
`git status --short` of the review worktree before and after: clean.

## Slice A (csv-number.ts, csv-number.test.ts, sanitize-number.ts, sanitize-number.test.ts, recipe import.schema.ts) — reply (verbatim)

Verdict: REVISE
Summary: [Certain] parseCsvNumber violates ADR step 2 for leading zeroes, and requested edge coverage is incomplete. I reviewed the contract, rules, tests, and full target files without running tests.

Findings:
- id: F1
  severity: medium
  rule: G13
  path: packages/shared/src/lib/csv-number.ts:12
  evidence: NUMBER_PATTERN permits \d* before a separator; .5 and ,5 are intentionally accepted, but 00,500 and 0001,500 are also accepted despite ADR §6 step 2 requiring either digits alone or a separator after a nonempty integer part (or zero digits only as .5/,5); these yield 0.5 and 1.5.
  fix: Restrict integer-part zero padding to the explicitly supported leading-separator form; add rejection cases for 00,500 and 0001,500.
- id: F2
  severity: low
  rule: G13
  path: packages/shared/src/lib/csv-number.test.ts:1
  evidence: Required edge inputs +5, -0, 5., 00,500, 0001,500, a tab inside a cell, and very long digit strings are not covered; only 1, covers a separator without trailing digits. Thus the planned boundary behavior is unpinned.
  fix: Add separate assertions for each required edge input, including the exact result or exact message.

Coverage: Read AGENTS.md; plan T4, N1–N2; ADR 0024 §6; backend rules, code-review skill, and testing policy. Read all five target files at HEAD and inspected the slice diff. Checked requested ambiguity cases, sanitizer issue behavior and numeric pass-through, recipe quantity pipeline, and listed edge inputs.
Limitations: Did not run tests as instructed. Reference inventory schemas and the full backend-code-review checklist could not be individually inspected in this reply.

## Slice B (recipe and four inventory import.schema.test.ts files) — reply (verbatim)

Verdict: REVISE; Summary: [Certain] Review menemukan gap cakupan test untuk edge input N1 dan refusal exact. Tests tidak dijalankan. Findings: F1 medium, T01, packages/shared/src/forecast/recipe/import/import.schema.test.ts:52: input +5, -0, .5, 5., 1,, 00,500, 0001,500, tab internal, dan digit sangat panjang tidak diuji. Tambahkan test tabel untuk semua edge input dengan expected output atau pesan exact menurut ADR §6. F2 low, T01, packages/shared/src/inventory/fg/import/import.schema.test.ts:28: penolakan ribuan hanya memakai toHaveLength dan toContain, bukan pesan exact. Assert seluruh pesan issue. Coverage: membaca AGENTS.md, ADR §6, checklist review dan testing policy, kelima test dan helper, serta diff. Menilai jumlah issue optional serta recipe quantity precision/range secara statis. Limitations: tidak menjalankan test; pembacaan plan dan aturan terpotong, schema referensi tidak diperiksa.

## Dispositions

- A-F1 — rejected. ADR 0024 §6 step 2 is the regex `^[+-]?(\d+|\d*[.,]\d+)$`; its `\d*` admits a zero-padded integer part, so `00,500` and `0001,500` are valid by design. Step 3 makes an integer part that starts with `0` non-ambiguous, because a thousands group never starts with `0` (BR8: "`0,125` and `1000,500` are not ambiguous"). The decimal reading is the only reading: probe 2026-12-02 gives 0.5 and 1.5. The edge cases get tests (A-F2) so the behavior is pinned.
- A-F2 (low) and B-F1 (medium) — accepted, one fix. `csv-number.test.ts` gets one test per edge input with the exact result: `+5` → 5, `-0` → 0, `.5` → 0.5, `5.` → invalid, `1,` → invalid, `00,500` → 0.5, `0001,500` → 1.5, `\t5` → 5 (trim), `1\t5` → invalid, 400 digits of `9` → invalid (non-finite, ADR §8 item 9). `parseCsvNumber` normalizes `-0` to `0` so the result is a plain zero. The recipe test gets one case for the 400-digit cell with its exact message.
- B-F2 (low) — accepted (cheap). The FG, RM, FG issuance, and RM issuance schema tests assert the full issue message with `toEqual`, not `toContain`.

Fix owner: claude:sonnet (contract executor) on the feature branch. Solo mode; the be track does not touch these files (ownership row `be`), so the fix does not pause `be` or `fe`.

Candidate lessons: none yet; the reviewer's misreading of ADR step 2 is not a builder error.
