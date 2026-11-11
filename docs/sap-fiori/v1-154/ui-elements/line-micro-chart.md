# Line Micro Chart

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/line-micro-chart)

A line chart is a basic type of chart used in many fields.

<a id="page-sapsuiteuimicrochartlinemicrochart"></a>

#### sap.suite.ui.microchart.LineMicroChart

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/line-micro-chart/usage)

<a id="usage-intro"></a>

## Intro

A line chart is a basic type of chart used in many fields. It displays information as a series of data points connected by a line. The chart is often used to visualize a trend over time.

The line micro chart supports up to three lines, but we recommend using only one. You can modify the color of each line using the [qualitative color palette](../foundations/best-practices/ui-elements/charts-vizframe/color-palettes.md#usage-qualitative-palette) or [semantic patterns for charts](../foundations/best-practices/ui-elements/charts-vizframe/chart-semantic-pattern.md#page-top).

![Line micro chart \- Single line](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/line-micro-chart/media_102514c983a54041c2327d64722d3b301ac798bee.png?width=750&format=png&optimize=medium)

*Line micro chart \- Single line*

![Line micro chart \- Multiple lines using semantic chart patterns](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/line-micro-chart/media_107a069abdb51a84d901ae2755abf49e6e69b61fd.png?width=750&format=png&optimize=medium)

*Line micro chart \- Multiple lines using semantic chart patterns*

![Line micro chart with semantic colors](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/line-micro-chart/media_11e777aac6f76788adbe1294183ae08d98dff392d.png?width=750&format=png&optimize=medium)

*Line micro chart with semantic colors*

<a id="usage-usage"></a>

## Usage

<a id="usage-use-the-line-micro-chart-if"></a>

### Use the line micro chart if:

The line micro chart can be embedded into a [table](../foundations/best-practices/ui-elements/tables/table-overview.md#page-top), [list](list-overview.md#page-top), [tile](tile.md#page-top), or [header](../page-types/page-layouts/dynamic-page-layout.md#usage-dynamic-page-header).

- You want to **visualize the shape.**

Use this option to show a trend or sparkline. By default, the chart is rendered in blue, but application developers can set any color for the chart using the names for [semantic palette](../foundations/best-practices/ui-elements/charts-vizframe/color-palettes.md#usage-semantic-palette) or names from the [qualitative palette](../foundations/best-practices/ui-elements/charts-vizframe/color-palettes.md#usage-qualitative-palette).

![Line micro chart \- Sparkline](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/line-micro-chart/media_1ce72c6f44e5da6b6e660fb9cc13271246459b458.png?width=750&format=png&optimize=medium)

*Line micro chart \- Sparkline*

- You want to **show data points that are above or below a certain threshold**.

In addition to data points, you can use two different colors for the lines. When the micro chart displays only one line, we recommend that you use only [semantic colors](../foundations/best-practices/ui-elements/charts-vizframe/color-palettes.md#usage-semantic-palette), such as green for values above the threshold, and red for values below the threshold. When two or three lines are displayed, on the other hand, we recommended that you use one color per line to ensure clarity and avoid visual clutter. Note that the threshold can also be set to zero.

![Line micro chart \- Data points above and below a threshold](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/line-micro-chart/media_1b72228c4f727ebc602bc7329323365537e632289.png?width=750&format=png&optimize=medium)

*Line micro chart \- Data points above and below a threshold*

- You want to **show focus points**.

Use this option to display a trend or sparkline to focus on several special values, such as the first and/or last value of the chart. By default, the chart is rendered in blue, but application developers can choose another color for the chart line and data points from the [qualitative palette](../foundations/best-practices/ui-elements/charts-vizframe/color-palettes.md#usage-qualitative-palette). Note that the threshold can also be set to zero.

![Line micro chart \- 2 focus points](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/line-micro-chart/media_1f2e6c00396499cb8fc11446b79878db9e7e75347.png?width=750&format=png&optimize=medium)

*Line micro chart \- 2 focus points*

- You want to **show focus points with semantic colours**.

Use this option to display a trend or sparkline to focus on several special values with a semantic meaning, such as the first and/or last value above or below a certain threshold. Note that the threshold can also be set to zero.

![Line micro chart \- 2 focus points with semantic colors](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/line-micro-chart/media_155ef1d25ee0857e46f1501cd5168ad859afb3e05.png?width=750&format=png&optimize=medium)

*Line micro chart \- 2 focus points with semantic colors*

<a id="usage-do-not-use-the-line-micro-chart-if"></a>

### Do not use the line micro chart if:

- You have scenarios that do not depict time periods.
- You need to show more than three lines.

<a id="usage-responsiveness"></a>

## Responsiveness

The Line micro chart is fully responsive. The size adjusts dynamically based on the dimensions of the parent container. In addition, there are also four fixed sizes – L, M, S and XS. Each fixed size is a snapshot of the fully responsive micro chart for specific dimensions.

![Line micro chart \- Size L](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/line-micro-chart/media_1d377363a8fde533396249b3226e81a58bc6ed5aa.png?width=750&format=png&optimize=medium)

*Line micro chart \- Size L*

![Line micro chart \- Size M](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/line-micro-chart/media_1971272143c8c924c83791c73772ee17683b516ff.png?width=750&format=png&optimize=medium)

*Line micro chart \- Size M*

![Line micro chart \- Size S](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/line-micro-chart/media_1e7e0eb23acd88ea767997794b5568cd6fff11be4.png?width=750&format=png&optimize=medium)

*Line micro chart \- Size S*

![Line micro chart \- Size XS](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/line-micro-chart/media_16c320c6990ad474fe92de68cb6c1eedd54de42ea.png?width=750&format=png&optimize=medium)

*Line micro chart \- Size XS*

You can use the smallest XS size to embed the line micro chart in table cells of the [grid table](grid-table.md#page-top), [analytical table](analytical-table-alv.md#page-top), or [tree table](tree-table.md#page-top) (also in condensed mode). When displayed in a table cell, the line micro chart should be left-aligned.

![Line micro chart in XS size in the grid table](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/line-micro-chart/media_105e97f484810daef76d8d304e4f7acc1c4e936aa.png?width=750&format=png&optimize=medium)

*Line micro chart in XS size in the grid table*

<a id="usage-maximum-and-minimum-sizes"></a>

### Maximum and Minimum Sizes

The line micro chart can have the following dimensions:

\<div\> \<div\>\</div\> \<div\>Width\</div\> \<div\>Height\</div\> \</div\> \<div\> \<div\>Maximum\</div\> \<div\>320 px\</div\> \<div\>94 px\</div\> \</div\> \<div\> \<div\>Minimum\</div\> \<div\>64 px\</div\> \<div\>18 px\</div\> \</div\>

If the height of the chart is less than 56 px, the labels are hidden.

<a id="usage-layout"></a>

## Layout

<a id="usage-line-micro-chart-in-a-tile-or-facet"></a>

### Line Micro Chart in a Tile or Facet

You can embed the line microchart with all its features in a [tile](tile.md#page-top) or [header facet](https://www.sap.com/internal/fiori-design-web/v1-58/snapping-header/). The chart uses the full height and width of the control.

**Note:** If the threshold is not zero, the title of the tile or header facet should clearly express the value of the threshold (for example, “Values above/below 50”).

![Line micro chart in a tile with data points above and below the zero threshold](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/line-micro-chart/media_135c2c48a75cec5784018ad672941dcd7064278b0.png?width=750&format=png&optimize=medium)

*Line micro chart in a tile with data points above and below the zero threshold*

![Line micro chart (sparkline) in a tile with no semantic meaning](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/line-micro-chart/media_11ad724c259c5615b8f353d9675cd93f81cc50c42.png?width=750&format=png&optimize=medium)

*Line micro chart (sparkline) in a tile with no semantic meaning*

![Line micro chart in a tile with focus on first and last data points](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/line-micro-chart/media_1665123aeed41d4faf1fc472133013f4a9db307dd.png?width=750&format=png&optimize=medium)

*Line micro chart in a tile with focus on first and last data points*

![Line micro chart in a tile with a semantic focus point and KPI value](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/line-micro-chart/media_194a043adb6126a61d9f9037da34811770fa21ba4.png?width=750&format=png&optimize=medium)

*Line micro chart in a tile with a semantic focus point and KPI value*

<a id="usage-line-micro-chart-in-a-table-or-list"></a>

### Line Micro Chart in a Table or List

You can embed a line micro chart with all its features in a [table](../foundations/best-practices/ui-elements/tables/table-overview.md#page-top) or [list](list-overview.md#page-top).

**Note:** If you intend to synchronize the chart visualization, use the manual scale.

![Line micro chart in a table with values above and below a threshold](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/line-micro-chart/media_14039936faea792e843d374ab977b84f967919d82.png?width=750&format=png&optimize=medium)

*Line micro chart in a table with values above and below a threshold*

![Line micro chart in a table \- Smaller size](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/line-micro-chart/media_118821480d7870e0b91b26dd69a425c5c71fe22df.png?width=750&format=png&optimize=medium)

*Line micro chart in a table \- Smaller size*

![Line micro chart in a table with 4 focus points \- First/last and min/max value](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/line-micro-chart/media_1ef1b2e1c6af70757cb9f9bbec608b6a59047d3ad.png?width=750&format=png&optimize=medium)

*Line micro chart in a table with 4 focus points \- First/last and min/max value*

![Line micro chart in a table with data points hidden](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/line-micro-chart/media_11dc060fdf6659543468e7ea3f9d215a8b4a3c577.png?width=750&format=png&optimize=medium)

*Line micro chart in a table with data points hidden*

<a id="usage-components"></a>

## Components

To present the line micro chart in the most useful way, application developers can set several properties.

<a id="usage-data-points"></a>

### Data points

The line micro chart can display or hide data points. To display data points, we recommend that you use 4 (for quarters) to 12 (for months) data points per chart. The responsive behaviour of the chart hides data points if there is not enough space to display them (for XS size and smaller).

Data points with a semantic meaning can use colors defined by the [semantic color palette](../foundations/best-practices/ui-elements/charts-vizframe/color-palettes.md#usage-qualitative-palette) (green, orange, or red).

If data points do not have a semantic meaning, the line is colored blue by default, but application developers can assign any color from the [qualitative palette](../foundations/best-practices/ui-elements/charts-vizframe/color-palettes.md#usage-qualitative-palette).

Alternatively, you can show a line-only chart, with all the data points hidden. In this case, you can use up to two colors per line in the chart. If the values relate to a threshold, we recommend using semantic colors for the line to highlight values above or below the threshold.

![Line micro chart \- Data points](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/line-micro-chart/media_141d436ce388e54639b5713739f436f8a2ca47803.png?width=750&format=png&optimize=medium)

*Line micro chart \- Data points*

<a id="usage-focus-points"></a>

### Focus points

Unlike data points, focus points highlight specific values, such as the first and/or last value of a time series. Neutral focus points are coloured blue. Focus points with a semantic meaning can be colored using the [semantic colors](../foundations/best-practices/ui-elements/charts-vizframe/color-palettes.md#usage-semantic-palette) (green, orange, or red). The responsive behaviour of the chart hides focus points if there is not enough space to display them (for XS size and smaller).

![Line micro chart \- Focus points](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/line-micro-chart/media_1ffcea6896b4b7c8b10f92dd3a1c3e6d34241fe2f.png?width=750&format=png&optimize=medium)

*Line micro chart \- Focus points*

<a id="usage-threshold"></a>

### Threshold

You can set a threshold line. If the threshold isn’t zero, include its value in the title of the tile, header facet, or column in lists and tables to ensure that the chart is not misleading for the user.

There is also an optional threshold value label. The threshold value is hidden if it takes more than 50% of the chart’s parent container. The threshold value is shown only when the threshold line is displayed.

![Line micro chart with threshold line and threshold label](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/line-micro-chart/media_107a6ee16c79bee4779c2aa67e185ef3fe49839b9.png?width=750&format=png&optimize=medium)

*Line micro chart with threshold line and threshold label*

<a id="usage-labels"></a>

### Labels

The labels for the line micro chart are optional. Use the bottom labels to indicate the beginning and the end of the time period. Use the top labels to show the corresponding values for the beginning and the end of the chart. When the chart includes more lines, the smallest values appear in the beginning and the largest values at the end of the chart (across lines). The responsive behavior of the chart hides labels if there is not enough space to display them (for XS size and smaller or if If the chart height is less than 56 px). Ensure that the labels for the values are not truncated.

![Line micro chart with labels](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/line-micro-chart/media_15598ce9efa8bf8e4fa204064de34d5f3da755529.png?width=750&format=png&optimize=medium)

*Line micro chart with labels*

<a id="usage-resources"></a>

## Resources

<a id="usage-elements-and-controls"></a>

#### Elements and Controls

- [Micro Chart](micro-chart.md#page-top) (guidelines)
- [Color Palette](../foundations/best-practices/ui-elements/charts-vizframe/color-palettes.md#page-top) (guidelines)
- [Chart Types](https://www.sap.com/design-system/fiori-design-web/ui-elements/chart-vizframe/choose-the-correct-chart-type) (guidelines)

<a id="usage-implementation"></a>

#### Implementation

- [Line Micro Chart](https://ui5.sap.com/#/entity/sap.suite.ui.microchart.LineMicroChart) (SAPUI5 samples)
- [Line Micro Chart](https://ui5.sap.com/#/api/sap.suite.ui.microchart.LineMicroChart) (SAPUI5 API reference)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/line-micro-chart/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/line-micro-chart": {"": "page-top", "line-micro-chart": "page-top", "sapsuiteuimicrochartlinemicrochart": "page-sapsuiteuimicrochartlinemicrochart", "usage": "tab-usage", "intro": "usage-intro", "use-the-line-micro-chart-if": "usage-use-the-line-micro-chart-if", "do-not-use-the-line-micro-chart-if": "usage-do-not-use-the-line-micro-chart-if", "responsiveness": "usage-responsiveness", "maximum-and-minimum-sizes": "usage-maximum-and-minimum-sizes", "layout": "usage-layout", "line-micro-chart-in-a-tile-or-facet": "usage-line-micro-chart-in-a-tile-or-facet", "line-micro-chart-in-a-table-or-list": "usage-line-micro-chart-in-a-table-or-list", "components": "usage-components", "data-points": "usage-data-points", "focus-points": "usage-focus-points", "threshold": "usage-threshold", "labels": "usage-labels", "resources": "usage-resources", "elements-and-controls": "usage-elements-and-controls", "implementation": "usage-implementation"}, "/design-system/fiori-design-web/v1-154/ui-elements/line-micro-chart/usage": {"": "tab-usage", "intro": "usage-intro", "usage": "usage-usage", "use-the-line-micro-chart-if": "usage-use-the-line-micro-chart-if", "do-not-use-the-line-micro-chart-if": "usage-do-not-use-the-line-micro-chart-if", "responsiveness": "usage-responsiveness", "maximum-and-minimum-sizes": "usage-maximum-and-minimum-sizes", "layout": "usage-layout", "line-micro-chart-in-a-tile-or-facet": "usage-line-micro-chart-in-a-tile-or-facet", "line-micro-chart-in-a-table-or-list": "usage-line-micro-chart-in-a-table-or-list", "components": "usage-components", "data-points": "usage-data-points", "focus-points": "usage-focus-points", "threshold": "usage-threshold", "labels": "usage-labels", "resources": "usage-resources", "elements-and-controls": "usage-elements-and-controls", "implementation": "usage-implementation"}} -->
