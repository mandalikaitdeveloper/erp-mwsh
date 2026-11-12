# Final review for Finished Goods list updates

- Reviewed commit: `5e9f8cadc885d8ce7a8d95456873732d3b98ba24`.
- Base commit: `14e5f39184cbba2ee7d6e3e78759b7878be4c786`.
- Reviewer: Claude Code 2.1.310, Sonnet, effort medium, read-only.
- Scope: CODE follow-up and DESIGN review of the workflow guidance.

## Reviewer response

**Verdict: APPROVED**

**Summary:** I found no new actionable findings. The new test covers the filtered, trash, malformed and multi-page branches. The F5 section, the L130 row and the client guidance agree with each other, and I found no conflict with DS-M04. Since `apps/web/src/features` has no diff from c4b1e91d, the round 1 and 2 approvals of that code can apply to 5e9f8cad.

**Findings:** None. I did not reopen the accepted lows (transient server-owned metadata, recoverable empty-page wording, brief out-of-order PATCH feedback, deferred overlap test).

Two optional nits, neither blocking:
- The test has no case where a filtered page keeps a row because its new value still matches the filter. The hook tests cover only the `exclude_status` retain path.
- "Use paged loading" in `ui.md:11` is terse, but the lines after it make the behavior clear.

**Coverage:**
- **Test** (`fg-list-cache.test.ts:7-45`), checked against `fg-list-cache.ts:6-32` and the keys built in `fg.queries.ts:10,15`:
  - **Status filter:** the `ACTIVE` key loses the row once the status becomes `FAVOURITE`. The fixture starts as `ACTIVE` with `is_others: false`, so the change is real.
  - **Others filter:** the `is_others: false` key drops the row through the Others branch alone, because that key has no status filter.
  - **Trash:** the `trash: true` key parses and is skipped, and the test asserts the data is unchanged.
  - **Malformed:** the `{status:"invalid"}` key passes the object predicate, fails `QueryFGSchema.safeParse`, and stays unchanged.
  - **Multiple pages:** page 1 and page 2 are patched, and `total` and `page` stay at the server values.
  - **Row scoping:** an unselected row is untouched. The detail key, whose second element is a string, is skipped.
  - **Overall:** the test reaches every branch except retaining a row that still matches a filter.
- **F5** (`ui.md:9-15`):
  - **What it says:** it covers immediate confirmed Status and Others values, a visible table during automatic revalidation, the refresh indicator on a user-requested refresh, and pagination on an empty page.
  - **Contradictions:** it does not contradict `client.md` or DS-G06 beyond the accepted empty-page wording.
  - **Matches `frontend-code-review` step 3:** I did not re-read that skill. This rests on the round 2 reading.
- **L130:**
  - **Row format:** the row at `README.md:159` matches the format of the other `folded →` rows.
  - **Link target:** the folded target `references/client.md` exists and has the new section.
  - **Anchor:** `#update-a-loaded-list-after-a-save` matches the heading and the TOC entry in `client.md`.
  - **Scope:** the lesson, the bullets and the `SKILL.md` pointer are limited to confirmed values in a loaded list.
  - **FD05:** the `SKILL.md` line 8 invalidation rule is untouched, and the new bullet only adds the patch step "before invalidating".
  - **Server-owned data:** the bullets "Revalidate ambiguous bulk results" and "Let the server supply the order, page boundaries, and total" keep order, page boundaries and total with the server.
- **DS-M04** (`DESIGN.md:654`): "Keep the table visible and controls usable during background revalidation (DS-M04)" is consistent with "busy state covers only the region that waits". The skeleton-only-when-no-cached-result rule is consistent too.
- **Workflow-docs DESIGN check:** I checked the contradiction and broken-reference criteria for the five files. I found no contradiction and no missing section, file or rule id.

**Approval for the final commit:** Yes. It applies to 5e9f8cad. The unchanged production code relies on the earlier approvals, and the new test, the docs and the L130 row are approved in this round.

**Limitations:**
- I did not run tests, grep gates or a browser. The 9 passing tests, the security PASS and the lessons and frontend greps are as you reported.
- I did not re-diff the production files between the two commits. I relied on your statement that there is no diff.
- I did not re-read the full `client.md` or `SKILL.md`, only the changed ranges in the diff and the cited anchors.
- I did not re-read `AGENTS.md`, `CLAUDE.md`, `product-context.md` or the OWASP block this round. The diff is test and docs only, and rounds 1 and 2 covered those items for the production code.

## Author dispositions

- The direct test and the module docs close F1 and F5. The production diff matches the earlier reviewed snapshot.
- The optional retain-path test is deferred. The existing hook test keeps a changed row that matches the main list.
- The paged loading sentence stays concise. The following sentences define the user-visible behavior.
- Round 2 records the accepted low findings. No high or medium finding remains open.

## Verification

- The final snapshot passed typecheck and the security scan. The security scan checked 12 changed files and one security scope.
- The affected logic tests passed 9 of 9. The affected UI tests passed 25 of 25 before the test-only follow-up.
- Frontend greps found no hits. The lesson index check passed.
- Browser evidence applies to the unchanged production files. The real API accepted the row status, bulk status, and Others writes.
- Each new value appeared while the list response was held. The table stayed mounted and the refresh indicator stayed idle.
- Manual refresh showed its own indicator. The browser ran with a staff account and disposable local data.
