# Backend CODE round 6 dispositions

Reviewed `1df4627bcecb8d85f1feb56d3fd4ff24c91a18cf` against `68723060f`. Both slices returned REVISE. Reader identification and committed scan and suite input evidence are resolved.

| Finding | Disposition |
| --- | --- |
| Medium: A failed read can leave another read pending during fixture cleanup. | Accept. Wait for all started reads after rollback in each two-reader control. Preserve the actual database seam. |
| Medium: The R5 security record names its diff base as the reviewed head. | Accept. Record reviewed head `68723060fdf88ddb7b1d551b3e5c34b0a7cae50c` and distinguish it from the base. |
| Low: Restore test can pass without the intended rejection. | Accept in the same batch. Assert the exact failure before checking the restored wrapper. |

Run the affected test and typecheck on committed source. Capture the committed evidence scan separately. Keep the production code unchanged. Outputs are in `/tmp/purchase-tracking/be-code-r6/`.

Verdict: REVISE
