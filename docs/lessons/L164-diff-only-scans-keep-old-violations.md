# L164 — Diff-only scans keep old violations

Date: 2026-11-14 · Area: process · Source: review · Status: active
Keywords: check:security, verify-greps, BSEC001, FA02, DS-N01, diff, full scan, audit

## Symptom

All automated gates were green on `main`, but a repo-wide review found a route without `requirePerm`, `apiFetch` outside services, N+1 loops, and native controls. `check:security` passed the exchange rate route because the file never changed.

## Cause

`check:security` (BSEC001) scans only the changed files, and `verify-greps` (FA02, DS-N01) only the added lines. Code that was written before a rule existed is never scanned again.

## Rule

A diff-only gate never fails old code; audit the whole repo with a full scan before you trust it.

## Guard

CI now runs `verify-greps` on added lines (plan T9). Legacy hits are listed in `docs/DESIGN.md` → Known Deviations. A full-repo audit is still manual: `verify-greps --all` and a scan of every route file.

## Evidence

Plan `docs/plans/2026-11-14-sop-review-findings.md` (change brief and ledger); BSEC001 allowlist test in `scripts/__tests__/check-security-quality.test.ts`.
