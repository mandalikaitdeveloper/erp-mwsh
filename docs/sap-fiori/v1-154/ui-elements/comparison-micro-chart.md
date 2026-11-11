# Comparison Micro Chart

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/comparison-micro-chart)

The comparison micro chart is a bar chart. It compares entries in a top N list. Depending on the width of the parent container, it can have two different layouts: normal view and wide view.

<a id="page-sapsuiteuimicrochartcomparisonmicrochart"></a>

#### sap.suite.ui.microchart.ComparisonMicroChart

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/comparison-micro-chart/usage)

<a id="usage-intro"></a>

## Intro

The comparison micro chart is a bar chart. It compares entries in a top N list. Depending on the width of the parent container, it can have two different layouts: normal view and wide view. You can use either the [semantic chart palette](../foundations/best-practices/ui-elements/charts-vizframe/color-palettes.md#usage-semantic-palette) or the [qualitative chart palette](../foundations/best-practices/ui-elements/charts-vizframe/color-palettes.md#usage-qualitative-palette).

![Comparison micro charts in normal view](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/comparison-micro-chart/media_11512ba95d7c0c6822e21326c68ebbe76202a2205.png?width=750&format=png&optimize=medium)

*Comparison micro charts in normal view*

![Comparison micro charts in wide view](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/comparison-micro-chart/media_11915f8233ab298fb4706b99dd0510c12adce4912.png?width=750&format=png&optimize=medium)

*Comparison micro charts in wide view*

<a id="usage-usage"></a>

## Usage

The comparison micro chart can be embedded into a [table](../foundations/best-practices/ui-elements/tables/table-overview.md#page-top), [list](list-overview.md#page-top), [tile](tile.md#page-top), or [header](../page-types/page-layouts/dynamic-page-layout.md#usage-dynamic-page-header).

<a id="usage-responsiveness"></a>

## Responsiveness

The comparison micro chart is fully responsive. The size adjusts dynamically based on the dimensions of the parent container. In addition, there are also four fixed sizes – L, M, S and XS. Each fixed size is a snapshot of the fully responsive micro chart for specific dimensions.

![Comparison micro chart with 3 bars \- Size L](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/comparison-micro-chart/media_1e19ae2ca4136c6163e1dec6fb7f04ce3b643eb70.png?width=750&format=png&optimize=medium)

*Comparison micro chart with 3 bars \- Size L*

![Comparison micro chart with 3 bars \- Size M](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/comparison-micro-chart/media_117dd21588d553fd6cf867a347f6620dafcb1f722.png?width=750&format=png&optimize=medium)

*Comparison micro chart with 3 bars \- Size M*

![Comparison micro chart with 3 bars \- Size S](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/comparison-micro-chart/media_131b18819604669a6588b749d98b15e79169a62c3.png?width=750&format=png&optimize=medium)

*Comparison micro chart with 3 bars \- Size S*

![Comparison micro chart with 3 bars \- Size XS](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/comparison-micro-chart/media_175150d92e725b8f7558d588555264ddc1ae7c423.png?width=750&format=png&optimize=medium)

*Comparison micro chart with 3 bars \- Size XS*

You can use the smallest XS size to embed the comparison micro chart in the table cells of the [grid table](grid-table.md#page-top), [analytical table](analytical-table-alv.md#page-top), or [tree table](tree-table.md#page-top) (also in condensed mode). Left-align the comparison micro chart in the table cell.

![Comparison micro chart with 3 bars in XS size in the grid table](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/comparison-micro-chart/media_12de92092a4c1fd484f0346022e8cea434a31c699.png?width=750&format=png&optimize=medium)

*Comparison micro chart with 3 bars in XS size in the grid table*

<a id="usage-maximum-and-minimum-sizes"></a>

### Maximum and Minimum Sizes

The column micro chart can have the following dimensions:

\<div\> \<div\>\</div\> \<div\>Width\</div\> \<div\>Height\</div\> \</div\> \<div\> \<div\>Maximum\</div\> \<div\>320 px\</div\> \<div\>94 px\</div\> \</div\> \<div\> \<div\>Minimum\</div\> \<div\>64 px\</div\> \<div\>18 px\</div\> \</div\>

In normal view, the labels for the bars are positioned on top of each bar.

If the chart width exceeds 192 px, the chart goes into wide view and the labels for the bars are positioned on both sides of the bar.

If the chart width is 96 px or less, the labels are hidden.

![Comparison micro chart with 3 bars and labels on both sides](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/comparison-micro-chart/media_145d8e2fcd0f584bdbd9cfc12a1133f3cbb26b849.png?width=750&format=png&optimize=medium)

*Comparison micro chart with 3 bars and labels on both sides*

![Comparison micro chart with 3 bars and labels above](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/comparison-micro-chart/media_117dd21588d553fd6cf867a347f6620dafcb1f722.png?width=750&format=png&optimize=medium)

*Comparison micro chart with 3 bars and labels above*

![Comparison micro chart with 3 bars without labels](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/comparison-micro-chart/media_175150d92e725b8f7558d588555264ddc1ae7c423.png?width=750&format=png&optimize=medium)

*Comparison micro chart with 3 bars without labels*

<a id="usage-guidelines"></a>

## Guidelines

- Use a maximum of 12 bars in a single comparison micro chart.
- We strongly recommended using at least 2 bars in a single chart to visualize a comparison.
- When embedding comparison charts in tables, use the same number of bars for all the charts in a given table column. This makes the data comparable and avoids misleading the user. Use a suitable column header to describe the embedded charts.

Do

![Use comparison charts with the same number of bars in a table column](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/comparison-micro-chart/media_18f4deee3009b5653db3723c0f7b84be1e3f73387.png?width=750&format=png&optimize=medium)

*Use comparison charts with the same number of bars in a table column*

Don't

![Do not use comparison charts with different numbers of bars in the same table column](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/comparison-micro-chart/media_1703b6073551eb214b52b507a67a9a94af64c279c.png?width=750&format=png&optimize=medium)

*Do not use comparison charts with different numbers of bars in the same table column*

<a id="usage-resources"></a>

## Resources

<a id="usage-elements-and-controls"></a>

#### Elements and Controls

- [Micro Chart](micro-chart.md#page-top) (guidelines)
- [Color Palette](../foundations/best-practices/ui-elements/charts-vizframe/color-palettes.md#page-top) (guidelines)
- [Chart Types](https://www.sap.com/design-system/fiori-design-web/ui-elements/chart-vizframe/chart-types) (guidelines)

<a id="usage-implementation"></a>

#### Implementation

- [Comparison Micro Chart](https://ui5.sap.com/#/entity/sap.suite.ui.microchart.ComparisonMicroChart) (SAPUI5 samples)
- [Comparison Micro Chart](https://ui5.sap.com/#/api/sap.suite.ui.microchart.ComparisonMicroChart) (SAPUI5 API reference)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/comparison-micro-chart/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/comparison-micro-chart": {"": "page-top", "comparison-micro-chart": "page-top", "sapsuiteuimicrochartcomparisonmicrochart": "page-sapsuiteuimicrochartcomparisonmicrochart", "usage": "tab-usage", "intro": "usage-intro", "responsiveness": "usage-responsiveness", "maximum-and-minimum-sizes": "usage-maximum-and-minimum-sizes", "guidelines": "usage-guidelines", "resources": "usage-resources", "elements-and-controls": "usage-elements-and-controls", "implementation": "usage-implementation"}, "/design-system/fiori-design-web/v1-154/ui-elements/comparison-micro-chart/usage": {"": "tab-usage", "intro": "usage-intro", "usage": "usage-usage", "responsiveness": "usage-responsiveness", "maximum-and-minimum-sizes": "usage-maximum-and-minimum-sizes", "guidelines": "usage-guidelines", "resources": "usage-resources", "elements-and-controls": "usage-elements-and-controls", "implementation": "usage-implementation"}} -->
