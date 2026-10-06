# Forecast RM Recommendation — FE verification

Scope: approved 2026-10-06 RM Recommendation specification. Backend/shared
implementation belongs to OpenCode; this checklist covers frontend consumption.
Browser verification explicitly declined by user on 2026-10-06. Items below are
manual acceptance scenarios, not claimed browser passes.

## Group navigation follow-up (2026-10-06)

- [x] Replace group dropdown with Semua RM / FFO / FP Import / FP Local tabs.
- [x] Add matching permission-gated sidebar entries with exclusive active state.
- [x] Preserve RM period/filter query values and reset page on group navigation.
- [x] Apply missing additive dev migration after validated backup; counts preserved.
- [x] Verify development API returns HTTP 200 for all four group views.
- [ ] Verify browser rendering; user declined browser verification.

Evidence: [group navigation verification](../superpowers/reviews/2026-10-06-rm-group-navigation-verification.md).

| Scenario | Expected result | Browser evidence |
| --- | --- | --- |
| FG active | Source FG → BOM; server planning monthly needs and Safety displayed; engine run/reset absent | Not run |
| FG nonactive | Independent RM engine run/adjust/ratio/reset retained; planning override separate | Not run |
| Supplier grouping | All/FFO/FP Import/FP Local in URL and request; invalid priority remains in All | Not run |
| Combined filters/reload/reset | Period preserved; search/status/group/visibility reload consistently; reset clears filters | Not run |
| Bulk horizon | Selected current rows only, 1–12 months; no automatic Work Order | Not run |
| Monthly override | Zero accepted, blank/negative rejected; locked month disabled; reset restores source | Not run |
| Two-month benchmark | Server comparison shown even effective horizon is one month | Not run |
| Hide/unhide | Existing eligible Work Orders only, selected period; Purchase coverage unchanged | Not run |
| Context change | Changing period/filter/page/source clears selection and open dialogs | Not run |
| CSV/PDF | Actual visible column order, selected IDs, filters and period; full filtered dataset when none selected | Not run |
| PDF metadata | Source mode remains identified when source column hidden; user identity escaped | Not run |
| Open PO and Work Order | Existing dialogs and period semantics retained | Not run |
| Permission/error states | Read-only users cannot mutate; backend errors keep override dialog open | Not run |
| Responsive/accessibility | Mobile wrapping, keyboard/focus, light/dark contrast | Not run |

Automated results and outstanding quality gates are recorded in
[`rm-recommendation-fe-verification`](../superpowers/reviews/2026-10-06-rm-recommendation-fe-verification.md).
