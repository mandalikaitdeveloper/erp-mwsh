# Column Micro Chart

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/column-micro-chart)

A column chart uses vertical bars to compare multiple values over time or across categories.

<a id="page-sapsuiteuimicrochartcolumnmicrochart"></a>

#### sap.suite.ui.microchart.ColumnMicroChart

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/column-micro-chart/usage)

<a id="usage-intro"></a>

## Intro

A column chart uses vertical bars to compare multiple values over time or across categories. One axis of the chart shows the categories being compared, the other axis represents a value. The bars of the column micro chart can represent both positive and negative values.

There are three main ways to visualize a column micro chart:

- View with top labels for start and end values, and bottom labels for start and end dates
- Detail view with labels for each vertical bar. This view can be used only if there is enough space for enough bars width in the container.
- No labels. In all cases, the label can be switched off.

You can use either the [semantic chart palette](../foundations/best-practices/ui-elements/charts-vizframe/color-palettes.md#usage-semantic-palette) or the [qualitative chart palette](../foundations/best-practices/ui-elements/charts-vizframe/color-palettes.md#usage-qualitative-palette).

![Column micro chart with top labels for start and end values, and bottom labels for start and end dates](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/column-micro-chart/media_1b9da7d08da19cca893ed73e790c7c2223794e56a.png?width=750&format=png&optimize=medium)

*Column micro chart with top labels for start and end values, and bottom labels for start and end dates*

![Column micro chart without labels, using semantic colors](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/column-micro-chart/media_19ec42c1e368bba9efbe4a525a2dc584fc2e4cf1c.png?width=750&format=png&optimize=medium)

*Column micro chart without labels, using semantic colors*

![Column micro chart without labels, using qualitative colors](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/column-micro-chart/media_142d3dd7958601077064970908388c9132feb83c1.png?width=750&format=png&optimize=medium)

*Column micro chart without labels, using qualitative colors*

<a id="usage-usage"></a>

## Usage

The column micro chart can be embedded into a [table](../foundations/best-practices/ui-elements/tables/table-overview.md#page-top), [list](list-overview.md#page-top), [tile](tile.md#page-top), or [header](https://www.sap.com/internal/fiori-design-web/snapping-header/).

<a id="usage-use-the-column-micro-chart-if"></a>

### Use the column micro chart if:

- You want to visualize a trend.
- You want to compare multiple values over time or across categories.

<a id="usage-do-not-use-the-column-micro-chart-if"></a>

### Do not use the column micro chart if:

- You have a scenario that does not require a comparison over time.

<a id="usage-responsiveness"></a>

## Responsiveness

The column micro chart is fully responsive. The size adjusts dynamically based on the dimensions of the parent container. In addition, there are four fixed sizes: L, M, S and XS. Each fixed size is a snapshot of the fully responsive micro chart for specific dimensions.

![Column micro chart \- Size L](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/column-micro-chart/media_10afe4701671be2c676bec0ae5e7b9b4f0160f028.png?width=750&format=png&optimize=medium)

*Column micro chart \- Size L*

![Column micro chart \- Size M](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/column-micro-chart/media_15f299df160d0e76bea17dea95057c33a9913120b.png?width=750&format=png&optimize=medium)

*Column micro chart \- Size M*

![Column micro chart \- Size S](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/column-micro-chart/media_14c25f7039e3cd7fce8385e9cf5d90b04ae496d4f.png?width=750&format=png&optimize=medium)

*Column micro chart \- Size S*

![Column micro chart \- Size XS](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/column-micro-chart/media_10c12948db94ebcb16ebc72f2b43eb6338d2ad766.png?width=750&format=png&optimize=medium)

*Column micro chart \- Size XS*

You can use size XS to embed the column micro chart in the cells of a [grid table](grid-table.md#page-top), [analytical table](analytical-table-alv.md#page-top), or [tree table](tree-table.md#page-top) (also in condensed mode). Left-align the column micro chart in the table cell.

![Column micro chart in size XS in a grid table](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/column-micro-chart/media_1c8dfb8ccbf8831db8a3276b0ab611b106f0fc2f5.png?width=750&format=png&optimize=medium)

*Column micro chart in size XS in a grid table*

<a id="usage-maximum-and-minimum-sizes"></a>

### Maximum and Minimum Sizes

The column micro chart can have the following dimensions:

\<div\> \<div\>\</div\> \<div\>Width\</div\> \<div\>Height\</div\> \</div\> \<div\> \<div\>Maximum\</div\> \<div\>320 px\</div\> \<div\>94 px\</div\> \</div\> \<div\> \<div\>Minimum\</div\> \<div\>64 px\</div\> \<div\>18 px\</div\> \</div\>

If the chart height is less than 72 px, the column labels are hidden. Instead, the chart switches to the standard view, and shows the start and end values per chart, as well as start and end dates.

If the chart height is less than 56 px, all labels are hidden.

<a id="usage-components"></a>

## Components

<a id="usage-bars"></a>

### Bars

The bars of the column micro chart can represent both positive and negative values.

We strongly recommend using only colours from the [semantic palette](../foundations/best-practices/ui-elements/charts-vizframe/color-palettes.md#usage-semantic-palette) for the bars (good, critical, bad, neutral). If your use case requires colours from the [qualitative palette](../foundations/best-practices/ui-elements/charts-vizframe/color-palettes.md#usage-qualitative-palette), use only one colour per chart.

<a id="usage-top-and-bottom-labels"></a>

### Top and Bottom Labels

The labels for the column micro chart are optional. Use the bottom labels to indicate the beginning and the end of the time period. Use the top labels to show the corresponding values for the beginning and the end of the chart. The responsive behaviour of the chart hides labels if there is not enough space to display them (for XS size and smaller or if If the chart height is less than 56 px). Ensure that the labels for the values are not truncated.

<a id="usage-bar-labels"></a>

### Bar Labels

For a more detailed view of the chart, you can use bar labels. The bar labels are displayed only if the container is wide enough to accommodate a minimum number of bars. The bars must be at least as wide as the label. Otherwise, the responsive behavior of the chart automatically switches to the mode with only top and bottom labels displayed. Ensure that the labels for the values are not truncated.

![Column micro chart \- Components](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/column-micro-chart/media_199ccb6dcaf3cb06328b8408274cef5bff8ad04ac.png?width=750&format=png&optimize=medium)

*Column micro chart \- Components*

<a id="usage-resources"></a>

## Resources

<a id="usage-elements-and-controls"></a>

#### Elements and Controls

- [Micro Chart](micro-chart.md#page-top) (guidelines)
- [Color Palette](../foundations/best-practices/ui-elements/charts-vizframe/color-palettes.md#page-top) (guidelines)
- [Chart Types](../foundations/best-practices/ui-elements/charts-vizframe/chart-types.md#page-top) (guidelines)

<a id="usage-implementation"></a>

#### Implementation

- [Column Micro Chart](https://ui5.sap.com/#/entity/sap.suite.ui.microchart.ColumnMicroChart) (SAPUI5 samples)
- [Column Micro Chart](https://ui5.sap.com/#/api/sap.suite.ui.microchart.ColumnMicroChart) (SAPUI5 API reference)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/column-micro-chart/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/column-micro-chart": {"": "page-top", "column-micro-chart": "page-top", "sapsuiteuimicrochartcolumnmicrochart": "page-sapsuiteuimicrochartcolumnmicrochart", "usage": "tab-usage", "intro": "usage-intro", "use-the-column-micro-chart-if": "usage-use-the-column-micro-chart-if", "do-not-use-the-column-micro-chart-if": "usage-do-not-use-the-column-micro-chart-if", "responsiveness": "usage-responsiveness", "maximum-and-minimum-sizes": "usage-maximum-and-minimum-sizes", "components": "usage-components", "bars": "usage-bars", "top-and-bottom-labels": "usage-top-and-bottom-labels", "bar-labels": "usage-bar-labels", "resources": "usage-resources", "elements-and-controls": "usage-elements-and-controls", "implementation": "usage-implementation"}, "/design-system/fiori-design-web/v1-154/ui-elements/column-micro-chart/usage": {"": "tab-usage", "intro": "usage-intro", "usage": "usage-usage", "use-the-column-micro-chart-if": "usage-use-the-column-micro-chart-if", "do-not-use-the-column-micro-chart-if": "usage-do-not-use-the-column-micro-chart-if", "responsiveness": "usage-responsiveness", "maximum-and-minimum-sizes": "usage-maximum-and-minimum-sizes", "components": "usage-components", "bars": "usage-bars", "top-and-bottom-labels": "usage-top-and-bottom-labels", "bar-labels": "usage-bar-labels", "resources": "usage-resources", "elements-and-controls": "usage-elements-and-controls", "implementation": "usage-implementation"}} -->
