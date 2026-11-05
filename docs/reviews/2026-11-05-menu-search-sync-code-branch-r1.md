# Menu search main synchronization — independent CODE review

Date: 2026-11-05
Reviewed commit: `181c0660255a7636ced86a332a36511391ec2628`
Pre-sync feature commit: `e6db21147633470ac49a90e8b9fec9bf49c4cdaf`
Main base: `34488a4c51a020c1047b06bdb3a62dd7723d5971`
Builder: Codex, OpenAI family
Reviewer: Claude Code 2.1.310, requested `opus`, actual `claude-opus-5-5`, effort `high`
Session: `2382b429-220b-4b84-b544-06ec62c0670f`
Transport: fresh read-only CLI session; only Read, Grep, and Glob; strict MCP configuration
Process: PID 10279; exit 0; successful structured result
Scope: synchronization authorized after the feature's two completed CODE rounds; integration round 1 of 2
Manifest: `/tmp/menu-search/code-review-sync-files.txt`, all 11 files covered
Diff: `/tmp/menu-search/code-review-sync.diff`
Prompt: `/tmp/menu-search/code-review-sync.md`
Raw output: `/tmp/menu-search/code-review-sync.stream.jsonl`

Verdict: APPROVED. No high or medium finding; one optional low documentation clarification.
Full integration verification remained a separate pre-push gate when the reviewer answered.
The plan ledger records its final results.

## Full reviewer reply

Verdict: APPROVED

Summary: **[Certain]** At reviewed commit `181c0660255a7636ced86a332a36511391ec2628`, the main-sync reconciliation keeps main's favicon logo and lesson IDs L073–L075, moves the menu search lessons to L078–L080, and maps the old IDs. It adds no high or medium issue. The earlier feature approval stays valid for the unchanged source, based on the author's patch-id evidence. One low documentation finding is reported below.

Findings:
- id: F1
  severity: low
  rule: `lessons-learned` SKILL "How to write one" step 3 ("The guard names what stops a repeat (test, lint, …)")
  path: docs/lessons/L078-menu-search-preload.md:24
  evidence: **[Certain]** The new guard line reads "The menu search regression tests reject preloading before selection." It names no test file or assertion. CODE R1 already recorded that the `mocks.preload` assertion (`apps/web/src/test/layout/menu-search.test.tsx:183`) cannot fail, because `MenuSearch` never calls `useRouter`. The checks that actually guard against preloading are the no-link assertion at `menu-search.test.tsx:172` and the no-navigation check at `:182`. Scenario: a future agent reads L078, trusts the preload-mock assertion as the guard, and swaps `CommandItem` for `<Link>`. The real guard is the line-172 assertion, and nothing tells that agent to keep it.
  fix: Change the line to name `apps/web/src/test/layout/menu-search.test.tsx`. Say that the no-link assertion (results have no `link` role) and the no-navigation-on-hover check are the guard. This is a documentation-only edit and does not affect the source approval. Accepting the line as written is also defensible, because the tests together do guard the behavior.

Coverage:
- **Manifest files read in full, all 11 (one file per call, at most 150 lines each):**
  - `apps/web/src/components/layout/sidebar.tsx` (140)
  - `docs/lessons/README.md` (110)
  - `docs/lessons/L078-menu-search-preload.md`
  - `docs/lessons/L079-bun-script-runtime.md`
  - `docs/lessons/L080-cmdk-accessible-label.md`
  - `docs/plans/2026-11-04-menu-search.md` (270, full)
  - `docs/reviews/2026-11-04-menu-search-fe-security.md` (133)
  - `docs/reviews/2026-11-04-menu-search-plan-r2.md` (124)
  - `docs/reviews/2026-11-04-menu-search-plan-r3.md` (59)
  - `docs/reviews/2026-11-05-menu-search-code-branch-r1.md` (192, full)
  - `docs/reviews/2026-11-05-menu-search-code-branch-r2.md` (184, full; this is the prior CODE R2)
- **Other inputs read:**
  - The saved diff `/tmp/menu-search/code-review-sync.diff` (213 lines, complete) and the manifest.
  - The three renamed lessons, inspected in the diff only.
- **Rules and instructions read:**
  - `.agents/prompt-review.md` (rule 4 binding), `frontend-code-review/SKILL.md`, `frontend-dev-flow/references/rules.md` (FA, FT, FD, FF, FU, FS, FQ), `lessons-learned/SKILL.md`, `backend-dev-flow/references/rules/owasp.md`, and `docs/conventions/testing-policy.md`.
  - `docs/DESIGN.md`: the DS-A02–A05 entries.
  - `docs/product-context.md`: the brand and organization lines.
  - AGENTS.md and CLAUDE.md were already in context.
- **Target 1, sidebar (not found):** **[Certain]**
  - The logo is main's `<img src="/favicon.svg" … width={32} height={32} className="size-8 …">` (sidebar.tsx:46-52). `apps/web/public/favicon.svg` exists.
  - `apps/web/src/lib/brand.ts` no longer exports `initial`, so no stale `brand.initial` reference survived the merge.
  - In the collapsed sidebar, `alt={brand.name}` gives the accessible name. In the expanded sidebar, `alt=""` is decorative and the visible `{brand.name}` text names the brand (DS-A03, FU05).
  - The brand comes from deployment env, not a hard-coded organization (product-context, FS05 `VITE_BRAND_NAME`).
  - Placement: the trigger sits after the brand row and accent rule and before `SidebarNav` (sidebar.tsx:65-71).
  - Callback wiring: `onSearch` goes to `MenuSearchTrigger onOpen` (sidebar.tsx:68). `route.tsx:109-150` passes `onSearch` to both the desktop sidebar (:122) and the mobile sidebar (:133). This is unchanged.
- **Target 2 (not found):** **[Certain]**
  - Main's L073 (`permission-split-pickers`), L074 (`stale-mock-after-hook-swap`), and L075 (`convention-rule-resolve-symbols`) files exist, and their index rows are intact.
  - `.agents/skills/frontend-api-client/SKILL.md:162` (L073) and `docs/conventions/check-conventions.md:30` (L075) still resolve to main's lessons.
  - L076 and L077 rows are unchanged. L078–L080 rows keep the original rules, keywords, and dates.
- **Target 3 (not found):** README:103 holds exactly one L073 row.
- **Target 4 (not found, apart from F1):**
  - Each of the three renamed files has a matching title ID.
  - The stale line "implementation has not started" in L078 is replaced.
- **Target 5 (not found):**
  - The only current reference before the ledger, plan:57, now cites L078.
  - Ledger rows 230, 233, 236–237, 241, and 245 and the reviewer replies keep their original wording.
  - A mapping table is at README:16-25, and mapping notes close all four historical review files.
  - A repo-wide grep found no other stale menu search ID in `docs/modules/navigation.md`, `docs/testing/menu-search-fe-uit.md`, or the source.
  - The note says "the reviewer reply above", but it also covers the author disposition text that keeps the old IDs (plan-r2:108,118; plan-r3:51), because its next sentence maps all "menu search records". This is acceptable.
- **Target 6 (not found):**
  - The security evidence section "Main synchronization" (fe-security:121-133) states the merge, the lesson conflict, the fixed local favicon `src`, unchanged search boundaries, the patch-id, and the main-based scan result.
  - **[Likely]** Line 7 says "refreshed against `34488a4c`", which is the main commit, not the merge commit. Read as "against the main base", it agrees with the scan claim.
- **Target 7 (not found):**
  - The sidebar change is upstream main code. No feature-owned line changed.
  - Under prompt-review rule 4, the feature approval stays valid, because the author's verbatim patch-id is identical before and after the sync. I relied on that evidence and did not recompute it.
- **Observation, not a finding:**
  - The plan still says `Finish: stop before push` (plan:209), "Stop before push" (:196), and D6 (:27).
  - Ledger row 268 explicitly supersedes these by user authorization, and AGENTS.md gives precedence to explicit user instructions.
  - Editing the plan body would rebind the plan approval, so the ledger row is the right place for this.
- **Frontend checklist on the sync delta:**
  - FU01: the `<img>` is not a banned native control. The raw `<button>` in the user chip is unchanged and comes from main.
  - FU02: `shadow-card` and `rounded-md` are tokens or utilities.
  - FS03: the `src` is a static same-origin path.
  - FT01, FT05, and FT08: nothing new.
  - testing-policy: the logo is presentation only and needs no new test.
- **Integrity classes:** see the OWASP block.

### Coverage (owasp.md)
- Idempotency: n/a. The sync adds no mutation, form, or `idempotency_key` schema; the sidebar change is a static image.
- Race conditions: n/a. No write or check-then-act. The selection guard (L076) is unchanged under the patch-id.
- N+1: not found. The sync adds no API call or query hook. `/favicon.svg` is one static asset request per shell render, cached by the browser.
- A01 Access control / API1 / API5 / API7: not found. No route guard, `<Can>`, sidebar `perm:`, or `requirePerm` changed. The image `src` is a fixed relative path, so no user-supplied URL and no SSRF. Tenant isolation: n/a (S09).
- A02 Misconfiguration / API8: n/a. No config, headers, CORS, or env change. The existing gap that `apps/web` sets no CSP (FS08) is unchanged.
- A03 Supply chain: n/a. The author states there is no diff under `package.json`, `bun.lock`, or `packages` against current main. No manifest is in the sync diff.
- A04 Cryptography: n/a. No token, cookie, secret, or crypto code touched.
- A05 Injection: not found. `alt` gets `brand.name` as a React attribute, which is escaped. `src` is a constant. No `dangerouslySetInnerHTML`.
- A06 Insecure design / API6: n/a. No business flow; documentation reconciliation and a main-owned logo only.
- A07 Authentication / API2: n/a. Auth bootstrap and refresh are unchanged.
- A08 Data integrity: n/a. No writes, queues, callbacks, or activity log. The lesson renumbering keeps historical records verbatim, with explicit mappings.
- A09 Logging and alerting: n/a. No logging added; no `console.*` in the diff.
- A10 Exceptional conditions: n/a. No error path changed. A missing favicon degrades to `alt` text, or to an empty decorative box when expanded, with no exception.
- API3 Object properties: n/a. No request or response DTO changed.
- API4 Resource consumption: not found. One fixed 32×32 static asset; no request per item or per keystroke.
- API9 Inventory: n/a. No endpoint added or changed.
- API10 Third-party APIs: n/a. No outbound integration.

Limitations:
- **Unchanged feature coverage:** Feature source files outside the manifest were not reviewed again. CODE R1 at `1da2afbf` and R2 at `0a0130f5` cover them. This review's approval for the unchanged source rests on the author's patch-id evidence (`3ba8a2f823e676c78467bfac6b0257532ec730e9`). I did not recompute it, because git is out of scope.
- **Accepted low risks:** R1 F2 (unmeasured shell rerenders) and R2 F1 (imprecise false-branch type of the predicate) were not reopened.
- **Upstream main scope:** Main's favicon change, its L073–L075 lessons, and other main-only changes belong to main. I checked them only where they meet the feature: sidebar.tsx, the lesson index, and references to the lesson IDs. I could not view main's pre-merge `sidebar.tsx` directly. I relied on the saved diff, which shows the logo block as the only sidebar delta.
- **Pending verification:** The fresh full gate, full UI suite, and production build on the merged commit are not claimed as passing. They remain a separate gate the author must clear before push. The security PASS, strict parity, greps, lessons check (80 total, 11 active, 69 folded), and Bun pin are author-reported. I confirmed the lesson counts against the index: L070–L080 are active and L001–L069 are folded.
- **Browser limits:** No browser check of the merged favicon-plus-trigger sidebar is claimed or was done. The earlier desktop, collapsed, and 390px evidence predates the favicon. The 32×32 size, `shrink-0`, and the unchanged row height (`h-14`) make a layout regression unlikely **[Likely]**, but this is not observed.
- **Tooling:** As instructed, I ran no tests, gates, git, or browser.

## Author disposition

F1: accepted as an optional clarification; deferred without changing the approved text.
The existing guard names plan task T3, which names the exact component test file and requires the no-anchor and no-preload checks.
The tests already assert that result rows have no link role and that hovering does not navigate.
The standalone preload mock is not sufficient evidence; the structural no-link assertion provides that boundary.
There is no missing behavior guard. A future wording edit can name the structural assertion directly in L078.
No new lesson: this is an optional clarification of existing L078, not a new incident.

The existing accepted risks remain unchanged: unmeasured shell rerenders and imprecise false-branch predicate typing.
No product code changed in response to this integration review.

## Approval binding

| Scope | Approval | Later changes allowed |
|---|---|---|
| Feature implementation | CODE R1 `1da2afbf`, R2 `0a0130f5` | Source patch remains identical after main synchronization |
| Main synchronization and documentation reconciliation | This review at `181c0660255a7636ced86a332a36511391ec2628` | Review records and added plan ledger rows only |

Source comparison uses `git patch-id --verbatim`:
`3ba8a2f823e676c78467bfac6b0257532ec730e9` before and after synchronization.
The final push must also preserve the full reviewed patch outside review records and the plan.

Lessons: L076, L077; renamed historical menu search lessons L078, L079, L080.
