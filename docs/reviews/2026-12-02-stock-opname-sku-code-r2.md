# Stock Opname SKU CSV CODE review, round 2

- Reviewed commit: `521e950b1`.
- Reviewer: Claude Sonnet, low effort, Claude Code 2.1.326.
- Verdict: APPROVED. No high or medium finding remains.

F1–F7 are closed. The service proves that formula-leading SKUs and SKUs with commas survive export and preview.
The upload dialog explains how to keep SKUs as text. The parser uses explicit code points for the literal BOM.
The last valid row wins. The approved design rejects ambiguous trimmed SKUs at preview.

N1 (low): The Excel instructions are in the upload dialog. Users may already have edited the CSV when they see them.
The reviewer approved the change with this finding. No additional UI change was made.

If a spreadsheet changes a SKU to another valid SKU in the same Stock Opname, preview cannot recover the original text.
Microsoft documents the option to disable automatic type detection in the [Text/CSV connector](https://learn.microsoft.com/power-query/connectors/text-csv).
