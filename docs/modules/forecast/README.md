# Forecast

Status: implemented (legacy docs), with new features designed here
Owner modules: backend `apps/api/src/modules/application/forecast/`, contract `packages/shared/src/forecast/`, frontend `apps/web/src/features/forecast/`

The forecast module existed before this flow. Its legacy docs stay in
`apps/api/docs/application/forecast/` and `docs/superpowers/specs/`. New features of the module
write one subfolder here (`module-documentation` → split rule).

| Feature | Status | Docs |
|---|---|---|
| FG and RM forecast runs, settings, recipes, percentages, Recommendation | implemented | legacy: `apps/api/docs/application/forecast/` |
| Anchor groups (Kertas Tester and Kertas Absorb) | implemented | [`anchor-group/`](anchor-group/README.md) |
| Work Order approval and correction in Recommendation | implemented | legacy: `apps/api/docs/application/forecast/rm/README.md` → Work Order review from Recommendation; plan [`2026-10-23-recommendation-approval`](../../plans/2026-10-23-recommendation-approval.md) |
| RM forecast buffer: named buffers, one active (CRUD) | implemented ([plan](../../plans/2026-11-03-forecast-buffer.md)) | [`buffer/`](buffer/README.md) |
| RM forecast buffer applied to the RM forecast M1–Mn while FG Forecast is inactive | implemented ([plan](../../plans/2026-11-04-forecast-buffer-apply.md)) | [`buffer/apply.md`](buffer/apply.md) |
| FAVOURITE FG counted like ACTIVE in BOM and RM planning | implemented ([plan](../../plans/2026-11-05-favourite-rm-planning.md)) | legacy: `apps/api/docs/application/forecast/recipe/README.md` |
| Prodev integration: Prodev reservation in the General Recommendation, Work Order source, settings hide Prodev groups, seed history after finish | implemented ([plan](../../plans/2026-11-05-prodev-new-launching.md)) | [`../prodev/`](../prodev/README.md) (BR8–BR14) |

## Decisions

- FG eligibility (user, 2026-11-05): Forecast FG, BOM, and RM planning count `ACTIVE` and
  `FAVOURITE` FG (`FORECAST_ELIGIBLE_FG_STATUSES`). `NEW_LAUNCHING` FG stay outside Forecast and RM
  planning until the Prodev module plans them with their own forecast. Purchasing keeps one PO
  flow for both. Prodev: [`../prodev/`](../prodev/README.md) (implemented).
