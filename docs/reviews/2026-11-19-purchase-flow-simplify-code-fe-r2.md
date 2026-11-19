# Purchase frontend CODE review — round 2

- Reviewer: Gemini Hydrogen High in AGY plan mode with high effort.
- Author: Claude Sonnet Medium.
- Previous reviewed commit: `f9649d603851fc9d1847519733ba9b9295a66266`.
- Reviewed correction: `592dad1c4fc3d4fe1d11e78a56ab13e3df569cad`.
- Verdict: CHANGES REQUESTED.
- Correction dispatch: `ctx_39163f4a6d83`, task `task_c79616f893d7`.

The reviewer received three exact delta partitions. Responses are in `/tmp/purchase-flow-execute/code-fe-r2-part*.out.txt`.
The worker reported 2,904 logic tests and 2,014 UI tests passed. The web gate, frontend greps, and security scan passed.

| Finding | Disposition |
|---|---|
| FE3 (medium) | Include the derived charge treatment in the draft review. Also keep entered details visible for added or removed material rows. |
| FE10 (medium) | Correct list component mock boundaries. Use an explicit integration test or feature hook mocks for the wizard. |
| FE20 (low) | Parse search state in the touched test helpers. |
| FE2, FE4, FE5, FE8, FE9, FE11–FE13, FE15–FE17, FE19 | Verified by the reviewer or exact worker evidence. |
| FE6 | The reviewer verified refresh and reconfirmation during a successful refetch. The coordinator requested the failed-refetch path and a retry test. |
| FE1, FE7, FE18 | Prior dispositions stand. Confirm the active wizard step in the browser. |
| FE14 | The wizard schema moved to the feature. The worker recorded moved legacy presentation props as a low-priority exception. |

The coordinator ran strict parity and found one error for the standalone system settings route directory. Keep the page as a flat route. The Purchase feature continues to own its data and components.
