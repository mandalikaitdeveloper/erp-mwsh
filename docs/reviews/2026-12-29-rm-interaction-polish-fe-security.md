# Frontend security review of RM interaction changes

Scope: apps/web/src/features/forecast, apps/web/src/components/ui/table, apps/web/src/test/forecast, apps/web/src/test/components/table
Skill: frontend-security-review
Findings: No open findings.
Remediation: None needed.
Re-review: Checked the scoped diff from 7fbbc66b47 through 9af5b933ab.
Status: PASS

- **Access.** The list switch changes only the search state. The material pickers keep the adjust permission.
  The server checks forecast:rm:adjust on planning/visibility. The month sheet and GET units retain forecast:rm:approve.
  Buka retains the read permission for the destination. Legacy units retain their existing eligibility rules.
- **Integrity.** Selection actions reuse the existing eligibility, confirmation and mutation paths. The approve-all action remains separate.
  The drag marker reads only local column IDs. It does not change persisted order or read external drop data.
- **Rendering.** React renders labels, blocker details and names as text. No HTML injection, new navigation target or new error channel.
- **Session.** No change to tokens, credentials, browser storage, API clients, dependencies, uploads, downloads or environment secrets.
- **Evidence.** The affected tests check permission denial, the selected unit scope and pin controls.
  Isolated Chrome blocked business writes. Only the test login used authentication writes.

### Unit sections (E15)

- The responsive RM panel checks the existing grants before it mounts the purchase summary.
- Rincian PO keeps the category check on PO links. No new navigation or mutation was added.
- History uses the existing unit query key and includes its page size. React escapes the actor, supplier, reference and reason.
- Affected suites passed with the permission and lazy read cases. No new security findings.
