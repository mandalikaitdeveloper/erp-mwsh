# CODE branch review r1 — golden fixtures (#431)

Reviewed commit: `e54706dbb` (diff `a3e15cb8f..e54706dbb`) · Reviewer: Codex CLI via Orca worker,
model `gpt-6-luna`, effort `high` · Builder: Claude Code (claude-opus-5.5) · Round 1 of cap 2

## Reply

Verdict: REVISE
Summary: I reviewed both requested slices, AGENTS.md, the plan, ADR 0019, and the security evidence. I found one medium gap in label enforcement and three low issues in guidance and runner resource bounds. I did not run tests or gates, as instructed.

Findings:
- id: F1
  severity: medium
  rule: T13 / BR15 (ADR 0019 Decision 6)
  path: scripts/check-golden-fixtures.ts:41-43,88-98
  evidence: collectGoldenSets reads only JSON files and readSnapshot retains only cases; changed is computed from those case snapshots. Changing a runner file or JSON metadata such as inventory without changing cases leaves changed false, so CI does not require golden-fixture-approved despite a change under the protected folder.
  fix: Determine the CI label requirement from git changes to every path under GOLDEN_DIR. Keep case-level approval comparisons on JSON cases.
- id: F2
  severity: low
  rule: AGENTS.md Writing standard / T13 gate command
  path: .agents/skills/backend-testing/SKILL.md:160
  evidence: The instruction says to run bun run check:arch "from the repo root," but the root package.json defines no check:arch script; only apps/api/package.json defines it.
  fix: Use bun run --cwd apps/api check:arch, or instruct the reader to change to apps/api first.
- id: F3
  severity: low
  rule: AGENTS.md Writing standard
  path: docs/architecture/0019-golden-fixtures.md:31-36; docs/lessons/L318-roster-before-discovery.md:20-21
  evidence: The ADR sentence describing every case field exceeds the 25-word descriptive limit. The L318 instruction beginning "When the user starts…" is 25 words, above the 20-word procedural limit.
  fix: Split the ADR sentence into short sentences or bullets. Split the L318 instruction into separate commands.
- id: F4
  severity: low
  rule: S22 / API4 resource consumption
  path: scripts/check-golden-fixtures.ts:88-98
  evidence: readSnapshot buffers each full git show result and parses it without a byte limit. A very large PR fixture can consume excess memory or time in the five-minute positions job.
  fix: Reject fixture blobs above a documented size limit before parsing.

Coverage: Checked all Slice A files, Slice B files, AGENTS.md, plan Discovery BR/AC/Tasks/Notes/Ledger, ADR 0019, the backend rule catalog, backend-code-review and backend-security-review checklists, and the existing security evidence. T7 is a pure refactor against a3e15cb8f: nullish Z and lead-time defaults, lead time zero, system-ratio range branching, and two-decimal SS-ratio rounding are unchanged. Golden expected values are literals; sample AC2 recomputes to 1.65 × 40 × √2 = 93.338095… and stored 93.34. The storage test compares written database fields against fixture literals. CI uses the base checker, fetched head objects, and env-only label/SHAs; the added run block has no GitHub expressions. The script uses argument-array git calls, canonicalizes object-key order, parses labels as JSON, and handles added, changed, removed, and retired cases; F1 is the uncovered path/metadata case. Integrity classes: Idempotency — n/a, no posting endpoint changed. Race conditions — not found, no mutation or transaction behavior changed. N+1 — not found, no new production query or row loop was added. OWASP: A01/API1/API5/API7 — n/a. A02/API8 — not found. A03 — not found. A04 — n/a. A05 — not found. A06/API6 — found F1. A07/API2 — n/a. A08 — not found. A09 — n/a. A10 — not found. API3 — n/a. API4 — found F4. API9 — n/a. API10 — n/a.

Limitations: I made no file changes and ran no tests or gates, as instructed. I relied on the author's ledger and security report for execution evidence.

## Dispositions

- F1 accepted. `collectGoldenSets` returns every changed path under the folder
  (`git diff --name-only -z --no-renames <base> <head> -- apps/api/src/test/golden/`), and any
  changed path needs the label. Test first: "a changed runner or set metadata without a case
  change still needs the label (review F1)". Lesson L320.
- F2 accepted. `backend-testing` step 6 now says `bun run --cwd apps/api check:arch`.
- F3 accepted. The ADR case-field sentence is a list; the L318 rule is three short commands.
- F4 accepted. `MAX_SET_BYTES` = 1,000,000; `git cat-file -s` runs before `git show`. Test first:
  "a golden set above the size limit fails before parsing (review F4)". ADR Decision 6 records it.
