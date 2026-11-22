# Frontend CODE round 4 dispositions

Reviewed `07f1555a6161f8bcccdbf23d4e1aa6ccef8371da` against `1315e939e`. Claude Sonnet built the track. Five independent Codex slices returned REVISE.

| Finding | Disposition |
| --- | --- |
| HIGH: A read started before PO access denial can restore old data. | Accept. Consolidates the routing, logic, and component findings. Discard denied data for the affected records. Allow recovery only from fresh authorized reads. Cover loaders and observers. |
| MEDIUM: Missing shipment suppresses valid parent PO access. | Accept. Keep shipment absence specific to that shipment. Let a fresh PO read determine parent access. |
| MEDIUM: A refresh response can modify auth state after identity changes. | Accept. Guard token application against a changed auth session. Preserve refresh and retry for the active identity. Keep the change limited to this behavior. |
| MEDIUM: Repeated retry clicks restart pending reads. | Accept. Disable the affected retry action while fetching. Reuse the active request. |
| MEDIUM: Some tests can pass when the security or retry behavior fails. | Accept. Exercise the actual route and auth bridge. Verify late refresh and retry handling, both act-as transitions, and independent retry targets with retained data. |
| MEDIUM: The list, form blocker, and idempotency assertions leave gaps. | Accept. Match the list page fixture, edit before blocking, and validate both idempotency keys. Keep exact mutation call assertions. |
| HIGH: The security evidence omits the literal required label. | Accept. Restore one `Re-review:` label. Run the applicable security validator on the committed evidence. |
| MEDIUM: The security record marks outstanding findings fixed. | Accept. Report open and closed findings accurately. Bind the verification result to the tested commit. |
| LOW: The null ETA test does not prove the complete service call list. | Accept with the same test batch. Assert one PATCH request with the intended path and null ETA. |

Raw slices are in `/tmp/purchase-tracking/fe-code-r4/`. FE code at `f7bc1a573` passed the web gate with 3095 logic tests and 176 focused UI tests. The new findings come from static review.

Verdict: REVISE
