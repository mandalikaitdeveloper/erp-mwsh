# Forecast Model Label Frontend Code Review, Round 1

- Reviewer: Claude Sonnet, high, read-only
- Reviewed commit: `e9d386e0f`
- Verdict: CHANGES_REQUESTED

| Finding | Disposition |
| --- | --- |
| F1, name weight | Preserve the current font weight in the FG, Master RM, and Recommendation name cells. Assert parity across rows with and without a model. |
| F2, width | Let the month strip set its width. Wrap the label inside that width. Check horizons of 1, 2, 4, and 12 months in Chrome. |
| F3, entry-point tests | Cover FG inactive on the FG list. Exercise active and inactive FG settings through ForecastRmList. |
| F4, model names | Use the approved compact report labels. Settings retains expanded aliases alongside its descriptions. |
| F5, invalid report values | Keep strict parsing. The server sends a known statistical code or null. |
