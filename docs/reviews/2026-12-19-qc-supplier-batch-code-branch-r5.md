# CODE branch review r5: QC supplier batch

- Stage: CODE branch review (Full), round 5 (delta; the last round of the cap of 5)
- Reviewed commit: `7a21899f3` (delta `c8cea42e8..7a21899f3` on `apps`, `packages`, `docs/modules`, and the two security evidence files; `apps/web` equal to `464a6c578`)
- Reviewer: codex `gpt-6.3-astra`, effort high, Orca worker `ctx_49fd0a6013fa` in a detached review worktree (read only)
- Previous round: `docs/reviews/2026-12-19-qc-supplier-batch-code-branch-r4.md`
- Verdict: **APPROVED**. No finding in the delta. The reply was in Indonesian; this is a faithful English record.

## Coverage

- r4 F1 and F2: `incoming-final-dialog.tsx:55–91,106,130–134,149,186–192` and the test at `incoming-final-dialog.test.tsx:271–303`. A 422 on lot A, a failed GET, lot B, then lot A without a GET: the Alert stays, and "Simpan" and Enter stay off. The next read decides from the real batch. The refusal per slug and read lives in `OpenFinalDialog`; the callbacks follow FT06.
- r4 F3: the FE re-review covers r1 to r4 and the QA fix. Both security evidence files are PASS.
- QA fix `5ef5dc312`: `lot-outcome-field.tsx:37–42`, `radio-group.tsx`, `label.tsx`. Each option has its own wrapper, so only the Label of "Tolak seluruh lot" dims (`hold-radios.png`, `hold-radios-after.png`).
- OWASP 2025 and API Top 10: no class found; A02, A03, A04, A07, A09, API9, API10 n/a.
- Reviewer note: the browser check B5 shows the first batch of a lot, which is AC55 (ui.md:61), not AC57. The evidence file now says AC55.

## Limitations

Static read-only review. Test evidence comes from `464a6c578`; the browser evidence predates the r4 fix, which the component tests cover.
