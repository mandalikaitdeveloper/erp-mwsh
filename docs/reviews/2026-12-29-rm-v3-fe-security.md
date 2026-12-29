# Frontend security review of responsive RM V3

Scope: apps/web/src/features/forecast, apps/web/src/components/ui/table, apps/web/src/test/forecast
Skill: frontend-security-review
Findings: No open findings in the presentation delta.
Remediation: None required.
Re-review: Checked the changes from 8f5fca2be for both responsive and shared hosts.
Status: PASS

- Access. The approval trigger still needs forecast:rm:approve. The units route checks this grant before it reads data.
  Detail retains the destination read grant. Alokasi WO retains the submit or approve requirement.
  Period commands retain separate grants. The new labels do not determine eligibility.
- Integrity. Pilih Semua reuses the current loaded rows. Batalkan clears local selections and their verification results.
  Approval uses the existing qualifying rows or the existing month-wide preview. Signed attempt slots and confirmation steps remain unchanged.
  Priority writes retain the WO version. Hapus Forecast uses the original item IDs and period.
- Reports. Both downloads keep the selected IDs, report order and visibility checks. No CSV or print renderer changed.
- Rendering. React escapes text from rows, makers and blockers. No new HTML injection, navigation target or storage.
- Environment. No changes to authentication, tokens, service clients, backend code or dependency versions.
  Local browser checks used a disposable database and synthetic roles. No business transaction was submitted.
