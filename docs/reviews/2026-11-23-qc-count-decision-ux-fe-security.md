# Frontend security evidence — QC count and decision UX

Skill: frontend-security-review
Scope: apps/web/src/features/qc/incoming, apps/web/src/features/qc/attachment, apps/web/src/components/ui/toggle.tsx, apps/web/src/components/ui/toggle-group.tsx, apps/web/package.json, bun.lock
Findings:
1. `bun audit` reports 16 workspace advisories: 8 high, 7 moderate, and 1 low.
   - `deepmerge-ts`: GHSA-ggr8-5vv4-36mx.
   - `brace-expansion`: GHSA-qhr7-859c-m2p7, GHSA-6j4f-fj2g-mc7p, GHSA-q2hr-2g5m-vwhr.
   - `effect`: GHSA-7589-6fvf-x4pw.
   - `glob`: GHSA-3g3m-2fjr-6pw4.
   - `csv-parse`: GHSA-8cw4-87c7-c6xx.
   - `minimatch`: GHSA-g3hv-75wg-m249.
   - `uuid`: GHSA-w5hq-g745-h8pq.
   - `fast-xml-parser`: GHSA-474x-hrwr-fgx4.
   The graph includes existing API packages. The new Radix packages are not listed as vulnerable.
Remediation: Update affected dependency chains to patched compatible versions. Rerun `bun audit`.
Re-review: `apps/web` gate passed: 413 files and 3,631 logic tests. QC UI tests passed: 14 files and 83 tests. `verify-greps.ts --include-ui` reported no hits. `check:parity` reported 0 errors and 0 warnings. Check the backend route after merge against the planned permission keys and disposition query.
Status: OPEN
