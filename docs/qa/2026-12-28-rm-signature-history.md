# QA: RM signature revocations

Date: 2026-12-28 · Branch: `feature/responsive-rm-recommendations` · [Plan](../plans/2026-12-28-rm-signature-history.md)
Module: [Forecast RM](../modules/forecast/rm-signature-history/README.md)
Head commit: `b01ef4a408` · Team mode: team · QA holder: Kujangga

## Environment

- Real route tests used a separate PostgreSQL database, `rm_revoked_pr1174_test`, and Redis port 6474, index 9.
- Chrome used localhost ports 3175 and 3176, an isolated seed login and synthetic legacy responses. Business writes were blocked.
- A separate read-only Prisma transaction compared the history reader with the local December 2026 dump copy. No external account data appears here.

## Black box

| ID | AC | Method | Expected | Actual | Result |
|---|---|---|---|---|---|
| BB1 | AC1 | Expand Riwayat at 1440 and 390 px in Chrome. | Four rows with distinct roles and original signatures. | Both revocation labels, Disetujui and Diajukan appeared. No page overflow. | PASS |
| BB2 | AC2 | GET history with active, replaced and revoked maker fixtures. | Only one end event. | Three original signatures and one maker revocation. | PASS |
| BB3 | AC3 | GET two pages of two with different signers and ending actor. Check Chrome rendering. | Newest ends first with ending email and WIB time. | Total four. Page one contained the two revocations. Chrome showed email even with names available. | PASS |
| BB4 | AC4 | Read separate periods, groups, Discontinue and Prodev. Check missing grants and session. | No foreign revocations. Deny unauthorized reads. | Both non-RM fixtures kept only the original submission. Scope tests returned 401 and 403 as expected. | PASS |
| BB5 | AC3 | Render loading, error, retry and empty responses in the existing history tab tests. | Preserve the existing states. | Skeleton, alert, retry and empty message passed. | PASS |

## White box

| ID | Rule | Evidence | Result |
|---|---|---|---|
| WB1 | BR1 | The end branch in recommendation.history.shared.ts requires RM_GROUP and REVOKED for the new events. The shared enum and exhaustive labels cover both roles. | PASS |
| WB2 | BR2 | Count and page use the same relation. The unchanged unit filter binds group and period. The new actor cells read actor_email. | PASS |
| WB3 | BR1–2 | The local read matched all seven recorded revocations by ID, time, email and role. FFO had two makers and one approver. FP Import had four makers. | PASS |

## Security review

[Backend and frontend security review](../reviews/2026-12-28-rm-revocation-security.md) passed.
[Claude Sonnet CODE review](../reviews/2026-12-28-rm-revocation-code-r1.md) approved the production changes.
No high or medium findings remain. The added Prodev route test covers the low finding.

## Sign-off

The user requested focused checks until push. The local counts are 26 shared, 27 route and 75 UI tests.
This report covers the RM signature history delta only. Full branch verification remains due before push.

The web type check passed. The full API type check exceeded three minutes under memory pressure and was stopped.
TypeScript reported no diagnostics for the changed API and shared files under each package configuration.
Repeat the full API type check with the pre-push gates.

Result: PASS
Sign-off: Kujangga, 2026-12-28 (local scope only).
