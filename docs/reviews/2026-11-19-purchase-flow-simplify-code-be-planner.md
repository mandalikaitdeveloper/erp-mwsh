# Purchase backend CODE review — selective search planner

- Reviewer: Gemini Hydrogen High in AGY plan mode with high effort.
- Author: Claude Sonnet Medium.
- Previous BE tip: `4e3d14749`.
- Reviewed correction: `6d2b45611` (includes harness correction `aa117e679`).
- Verdict: APPROVED.

The reviewer checked parameter binding, category scope, exact totals, paging, deduplication, and the restored planner assertions.
Both the pattern and supplier identifier array are bound parameters. The query returns only a bounded page of PO identifiers for hydration.

The selective PO query fell from 2.285 ms and 621 buffers to 0.090 ms and 96 buffers in the test fixture. The full scan of 20,000 POs was removed.
A selective supplier-only match fell from 3.79 ms and 848 buffers to 0.40 ms and 323 buffers. The supplier lookup adds about 0.02 ms and two buffers in the fixture.
These times apply to the measured statements, not the complete HTTP response. The supplier index is available. PostgreSQL may scan the small supplier fixture.

## Accepted low findings

- Broad search transfers matching supplier identifiers as one bound array. The fixture measures the two statements separately.
- A supplier rename between the lookup and filtering can affect one read. Pagination and count share the filtering statement.
- Clarify the lookup measurement as an observation on the fixture. Do not assume an index scan on its supplier table.

Worker evidence: 265 migration tests passed with three existing skips. The Purchase suite passed 887 tests. The API gate and security scan passed.
The coordinator reran the migration suite in the released BE slot and observed the same counts.
