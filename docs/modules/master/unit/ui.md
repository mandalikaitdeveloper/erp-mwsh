# Master unit — UI

| Screen or control | Route or file | Gate | Calls | Status |
|---|---|---|---|---|
| Unit screen (management) | `/master/unit` (`apps/web/src/app/(application)/master/unit/index.tsx`) | route `master:unit:read`; sidebar `master:unit:read`; `<Can>` per create, update, delete key | list, detail, writes | implemented |
| RM list filter **Satuan Bahan Baku** | `inventory/rm/components/rm-filters.tsx` | the RM list's own key; no unit key (global lookup read, frontend-auth) | list | implemented ([plan](../../../plans/2026-11-13-master-unit-global-read.md)) |
| Unit field in the FG forms and the FG builder | `inventory/fg/components/form/fg-form-fields.tsx`, `inventory/fg/builder/components/step-product.tsx`, `recipe-item-row.tsx` | the form's own key; no unit key | list | implemented ([plan](../../../plans/2026-11-13-master-unit-global-read.md)) |
| Unit field in the RM form | `inventory/rm/components/form/rm-form-fields.tsx` | the form's own key; no unit key | list | implemented ([plan](../../../plans/2026-11-13-master-unit-global-read.md)) |

The management screen keeps its three permission layers, because it also calls the detail and
the writes (plan note N3). UIT: [master-unit-global-read-fe-uit.md](../../../testing/master-unit-global-read-fe-uit.md).
