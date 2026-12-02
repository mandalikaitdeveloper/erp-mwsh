# Stock Opname SKU CSV DESIGN+PLAN review

- Reviewed commit: `31b56613e`.
- Reviewer: Claude Sonnet, low effort, Claude Code 2.1.326.
- Verdict: CHANGES_REQUESTED. Five medium and four low findings.

| Finding | Severity | Disposition |
|---|---|---|
| F1 BOM definition and missing dependency | Medium | Put the parser fix in T1 and name the exact prefix and encoding cases. |
| F2 Parser and lookup contracts | Medium | Specify header-based row classification, cell positions, and SKU lookup. |
| F3 Current and planned CSV layouts | Medium | Label the current layout and record the planned download contract change. |
| F4 Verification detail | Medium | Name scoped commands and test coverage for both item types and legacy formats. |
| F5 Spreadsheet coercion and whitespace | Medium | Preserve string identities, trim both sides, and explain Excel text handling. |
| F6 Literal apostrophe round trip | Low | Specify reversible escaping for the new layout. |
| F7 Ambiguous identity | Low | Keep ambiguity rejection for collisions after trimming. |
| F8 Overlapping rule IDs | Low | Use SKU-specific rule IDs and identify code anchors. |
| F9 Operator guidance and scope | Low | Record manual entry for omitted rows and the existing web DTO compatibility. |
