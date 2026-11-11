# Delta Micro Chart

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/delta-micro-chart)

The delta micro chart helps to visualize a delta value (difference) between two main key figures.

<a id="page-sapsuiteuimicrochartdeltamicrochart"></a>

#### sap.suite.ui.microchart.DeltaMicroChart

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/delta-micro-chart/usage)

<a id="usage-intro"></a>

## Intro

The delta micro chart helps to visualize a delta value (difference) between two main key figures. The delta can be a positive or negative value. Configured thresholds define the [semantic coloring](../foundations/best-practices/ui-elements/charts-vizframe/color-palettes.md#usage-semantic-palette) of the delta bar. The left-aligned labels can be omitted, whereas the right-aligned labels with the values are always shown.

![Different delta charts](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/delta-micro-chart/media_11d202839139b2d026bc0e12ec362caaa0d63a947.png?width=750&format=png&optimize=medium)

*Different delta charts*

<a id="usage-usage"></a>

## Usage

The delta micro chart can be embedded into a [table](../foundations/best-practices/ui-elements/tables/table-overview.md#page-top), [list](list-overview.md#page-top), [tile](tile.md#page-top), or [header](../page-types/page-layouts/dynamic-page-layout.md#usage-dynamic-page-header).

<a id="usage-responsiveness"></a>

## Responsiveness

The delta micro chart is fully responsive. The size adjusts dynamically based on the dimensions of the parent container. In addition, there are four fixed sizes: L, M, S and XS. Each fixed size is a snapshot of the fully responsive micro chart for specific dimensions.

![Delta micro chart \- Size L](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/delta-micro-chart/media_1c67825c0a9c2c2614501189e42ad06481d3011f4.png?width=750&format=png&optimize=medium)

*Delta micro chart \- Size L*

![Delta micro chart \- Size M](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/delta-micro-chart/media_112555de50277d63539d396ecfd44d75bb0718310.png?width=750&format=png&optimize=medium)

*Delta micro chart \- Size M*

![Delta micro chart \- Size S](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/delta-micro-chart/media_1908b2e4e1c5cffe31ae799d394b6accecacc9e6b.png?width=750&format=png&optimize=medium)

*Delta micro chart \- Size S*

![Delta micro chart \- Size XS](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/delta-micro-chart/media_137a7ac40816d902fdf72934e41a47b818e570851.png?width=750&format=png&optimize=medium)

*Delta micro chart \- Size XS*

You can use size XS to embed the delta micro chart in the cells of a [grid table](grid-table.md#page-top), [analytical table](analytical-table-alv.md#page-top), or [tree table](tree-table.md#page-top) (also in condensed mode). Left-align the delta micro chart in the table cell.

![Delta micro chart in size XS in a grid table](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/delta-micro-chart/media_1962cd30c0071c0085f8c35fa838abf12374f2f3f.png?width=750&format=png&optimize=medium)

*Delta micro chart in size XS in a grid table*

<a id="usage-maximum-and-minimum-sizes"></a>

### Maximum and Minimum Sizes

The delta micro chart can have the following dimensions:

\<div\> \<div\>\</div\> \<div\>\<strong\>Width\</strong\>\</div\> \<div\>\<strong\>Height\</strong\>\</div\> \</div\> \<div\> \<div\>Maximum\</div\> \<div\>320 px\</div\> \<div\>94 px\</div\> \</div\> \<div\> \<div\>Minimum\</div\> \<div\>64 px\</div\> \<div\>18 px\</div\> \</div\>

If the chart height is less than 56 px, all labels are hidden but the delta value is still visible.

With the minimum chart height, the labels are not shown.

<a id="usage-components"></a>

## Components

<a id="usage-labels"></a>

### Labels

The delta micro chart has two main labels, which refer to two data points:

- The **main key value labels** indicate the actual data points that are used to calculate the delta.
- The **delta value** is the difference between these two data points and is displayed in a semantic color.

In the wide mode, the labels are placed before and after the chart. If the width is not sufficient to show all labels, the values are hidden first, followed by the date labels.

![Delta micro chart \- components](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/delta-micro-chart/media_17a4d969f6cf92d65f62f7baad2c02300cd873fae.png?width=750&format=png&optimize=medium)

*Delta micro chart \- components*

<a id="usage-resources"></a>

## Resources

<a id="usage-elements-and-controls"></a>

#### Elements and Controls

- [Micro Chart](https://www.sap.com/design-system/fiori-design-web/v1-145/ui-elements/micro-chart) (guidelines)
- [Chart – Color Palettes](../foundations/best-practices/ui-elements/charts-vizframe/color-palettes.md#page-top) (guidelines)
- [Choosing the Correct Chart Type](https://www.sap.com/design-system/fiori-design-web/v1-145/ui-elements/chart-vizframe/choose-the-correct-chart-type) (guidelines)

<a id="usage-implementation"></a>

#### Implementation

- [Delta Micro Chart](https://ui5.sap.com/#/entity/sap.suite.ui.microchart.DeltaMicroChart) (SAPUI5 samples)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/delta-micro-chart/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/delta-micro-chart": {"": "page-top", "delta-micro-chart": "page-top", "sapsuiteuimicrochartdeltamicrochart": "page-sapsuiteuimicrochartdeltamicrochart", "usage": "tab-usage", "intro": "usage-intro", "responsiveness": "usage-responsiveness", "maximum-and-minimum-sizes": "usage-maximum-and-minimum-sizes", "components": "usage-components", "labels": "usage-labels", "resources": "usage-resources", "elements-and-controls": "usage-elements-and-controls", "implementation": "usage-implementation"}, "/design-system/fiori-design-web/v1-154/ui-elements/delta-micro-chart/usage": {"": "tab-usage", "intro": "usage-intro", "usage": "usage-usage", "responsiveness": "usage-responsiveness", "maximum-and-minimum-sizes": "usage-maximum-and-minimum-sizes", "components": "usage-components", "labels": "usage-labels", "resources": "usage-resources", "elements-and-controls": "usage-elements-and-controls", "implementation": "usage-implementation"}} -->
