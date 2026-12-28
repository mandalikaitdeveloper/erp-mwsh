# CODE review r1 — purchase-draft-po-core, track fe-legacy

- Reviewed commit: `9649e681ec` (diff `1cec274f52..9649e681ec -- apps packages`, tasks T47-T49)
- Reviewer: Codex CLI `codex exec -s read-only`, model gpt-6-luna, effort high, `CODEX_HOME=~/.codex`; slices: pu1-felegacy-c1-s1 pu1-felegacy-c1-s2; each in a detached review worktree; `git status --short` empty after each run
- Author: claude:sonnet (Orca worker)
- Verdict: APPROVED (0 findings)

## Reply — pu1-felegacy-c1-s1

Verdict: APPROVED  
Summary: No high or medium findings remain. The legacy page’s category guard, permission-gated sidebar entry, redirects, and empty states match BR17 and T47; the totals tab and removed link match BR18 and T48.

Findings:
- None.

Coverage: Read the required product context and module docs, the T47–T49 plan rows, ownership, and fe-legacy security evidence. Reviewed the requested legacy route, guard, search, page, card, sidebar, and legacy-page, route, and sidebar tests; checked the diff for the totals-tab change and removed-link tests. Considered idempotency, concurrent writes, and N+1 scenarios; this track adds no write path or per-row read loop.

Limitations: Did not run tests or gates, as requested. This review checks code and documentation statically; it does not verify runtime behavior.

## Reply — pu1-felegacy-c1-s2

Verdict: APPROVED  
Summary: [Likely] The reviewed changes match the documented T47–T49 behavior. I found no open high or medium findings.

Findings:
- None.

Coverage: Read the supplied AGENTS.md, product context, purchase module docs, plan references for T47–T49, and self-review evidence. Reviewed the saved diff and the changed forecast recommendation components and tests, including the removal of `total-purchase-link.tsx`. Checked documented AC33 content, permissions, paging, UI states, and test policy. Also reviewed the legacy candidate route, guard, page, sidebar, and related tests.

Limitations: Did not run tests or gates, as requested. I did not independently verify the backend endpoint or its database behavior.

