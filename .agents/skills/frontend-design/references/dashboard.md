# Dashboard cards and KPI summaries

Use the [floorplan guide](floorplans.md#overview-page) to choose the screen. A role dashboard brings together work across modules.
A module summary belongs with the records it explains. For example, keep Safety Stock metrics beside the selected period's outlet data.

## Choose content from the role's question

| User question | Design choice |
|---|---|
| How many records need attention? | Show the count with its scope. Link to the matching records when the user can act there. |
| Which record should I open first? | Show a short list ordered by the role's work priority. Identify each record and the reason it needs attention. |
| How has this measure changed? | Show the trend with its unit and comparison period. Include a text summary of the change. |

Put the most important decision first. Preserve that reading order when the cards stack on a phone.
Use the metric's business meaning to describe a change. Rising overdue counts and rising service levels have different implications.

## Keep the number and its destination consistent

Identify the data source and available filters before choosing a KPI or linking its value.
Carry the period, location, and status into the destination when they define the count.
Use “Lihat 12 pengiriman terlambat” when that list exists.
Apply the floorplan's permission rule to both card visibility and data loading.

Keep loading and request errors local to the affected card. Show zero when a successful count returns zero.
For an unavailable measure, explain the missing data. An average over an empty period can be undefined.

## Show the decision in a wireframe

Use the existing [wireframe syntax](../../design-board/references/wireframe.md) in the module's UI design.
This illustrative dashboard gives late deliveries priority over pending receipts.

```wireframe
Ringkasan gudang
Gudang | Periode
Pengiriman terlambat: 12 | Penerimaan tertunda: 5
Pengiriman paling terlambat @table
Lihat 12 pengiriman terlambat
```

In the screen description, identify the destination and filters behind the link.
