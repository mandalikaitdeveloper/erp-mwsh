# Frontend security review — RM toolbar and legacy history

Scope: apps/web/src/features/forecast/rm, apps/web/src/features/forecast/recommendation, apps/web/src/components/signature, apps/web/src/test
Skill: frontend-security-review
Findings: None open.
Remediation: None needed.
Re-review: Checked group and period keys, existing read guards, signer identity and image URL handling through 84c495d98a.
Status: PASS

Kujangga, FE. [Plan](../plans/2026-12-28-rm-toolbar-history.md).

- **Access and identity.** The RM screen keeps the existing route guard. History uses the same unit as the signature panel.
  The endpoint checks the read grant, release state and scope. A group or period change resets the legacy disclosure.
- **Data and display.** History uses the existing validated page and React text rendering. The image still uses `safeSignatureSrc`.
  An unavailable URL stays in component state for that signature only. The change adds no log, persistent browser storage or HTML injection.
- **Integrity.** Opening history runs a GET only. The legacy branch exposes no new command or totals. A finished unit keeps its original restrictions.
  The image failure refreshes the read once. No signature or WO mutation runs on image failure.
- **Configuration.** Authentication, errors, API clients, secrets, cryptography, dependencies, uploads and exports remain unchanged.
- **Evidence.** The affected tests cover active and finished legacy units, lazy reads, scope, unsafe URLs and image failure.
  Chrome used local fixtures. The harness blocked business writes.
