# CODE review r1 — item stock S7a, track fe

- Reviewed commit: 7c5d79e60
- Reviewer: codex:gpt-6-luna medium (8 slices + 4 splits); fallback agy:gemini-4-neon-high for 01a, 03b, 06 after luna gave no usable verdict twice (output truncation, BLOCKED with a matching SHA)
- Verdict: REVISE

Findings and dispositions (orchestrator):

- luna: slices 02, 04, 05, 08, 01b APPROVED.
- 03a F1 medium (FS10: new key after a confirmed refusal): rejected. rules.md:130 asks a new key only when the payload changes and a reset after success; a confirmed refusal stores no row for the key. Confirmed by r2d.
- 07 F1 high (usePanelGuard allowRef stays true after a failed save): rejected. Every allowLeave() comes after a successful save, right before onClose(): stock-adjust-panel.tsx, catat-panel.tsx:137-140, fg-builder-form.tsx:164-166, rm-item-form-sheet.tsx:134-136. Confirmed by r2d.
- agy 06: F1 medium (FD04, L324: raw search parse) and F2 medium (FQ04: no route guard tests): accepted, fixed in 84cc267b2, 72f450936.
- agy 01a: F1 high (qty text "1.000" parsed as 1), F2-F6 medium (isCurrent, dead converters, FD01 alias, service error tests, query tests), F7 low: accepted, fixed in ab243bb47.
- agy 03b: F1 medium (component imports the service), F2 medium (empty columns give a raw ZodError toast), F3-F5 low: accepted, fixed in 28437e928.
- Follow-up: per-field search parser shared in lib/search-params.ts (6f21614a2).
