# Radial Micro Chart

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/radial-micro-chart)

The goal of the radial chart is to display a single percentage value.

<a id="page-sapsuiteuimicrochartradialmicrochart"></a>

#### sap.suite.ui.microchart.RadialMicroChart

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/radial-micro-chart/usage)

<a id="usage-intro"></a>

## Intro

The goal of the radial chart is to display a single percentage value. The chart consists of a colored radial bar with a percentage value inside.

The radial micro chart can be embedded into a [table](../foundations/best-practices/ui-elements/tables/table-overview.md#page-top), [list](list-overview.md#page-top), [tile](tile.md#page-top), or [header](https://www.sap.com/internal/fiori-design-web/snapping-header/).

![Different radial charts](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/radial-micro-chart/media_1357a7cd9b53b3481c5e3b8592cf9b3e99b194f5a.png?width=750&format=png&optimize=medium)

*Different radial charts*

<a id="usage-usage"></a>

## Usage

<a id="usage-use-the-radial-micro-chart-if"></a>

### Use the radial micro chart if:

- You want to display a single value in a table.
- You want to show a percentage value; the proportion of the total is always calculated and displayed as a percentage.
- You want to emphasize the visualization; the circular shape is more prominent.
- You want to use colors from the [chart color palettes](../foundations/best-practices/ui-elements/charts-vizframe/color-palettes.md#page-top).

<a id="usage-do-not-use-the-radial-micro-chart-if"></a>

### Do not use the radial micro chart if:

- You want to display a single value in the form of a fillable shape or group of shapes that describe their context. Use the [status indicator](status-indicator.md#page-top) instead.
- You want to make it easier to compare better two or more values visually. Use the [progress indicator](progress-indicator.md#page-top) instead.
- You want to display custom values and not only percentages. Use the [progress indicator](progress-indicator.md#page-top) instead.

<a id="usage-responsiveness"></a>

## Responsiveness

The radial micro chart is fully responsive. The size adjusts dynamically based on the dimensions of the parent container. In addition, there are four fixed sizes: L, M, S and XS. Each fixed size is a snapshot of the fully responsive micro chart for specific dimensions.

![Radial micro chart \- Size L](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/radial-micro-chart/media_1a60ee63a2ab6cdbd5f69125940c7201c7abb97c0.png?width=750&format=png&optimize=medium)

*Radial micro chart \- Size L*

![Radial micro chart \- Size M](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/radial-micro-chart/media_1bb2ea7ad7548540eb0eccfc63ab334bff2fa90b5.png?width=750&format=png&optimize=medium)

*Radial micro chart \- Size M*

![Radial micro chart \- Size S](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/radial-micro-chart/media_19c0ffe9d9c3a31bdb9daaa6b14b0ab9034d2fc43.png?width=750&format=png&optimize=medium)

*Radial micro chart \- Size S*

![Radial micro chart \- Size XS](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/radial-micro-chart/media_1ff48a66c096b64ea641ed170c176fa45d7d14190.png?width=750&format=png&optimize=medium)

*Radial micro chart \- Size XS*

You can use size XS to embed the radial micro chart in the cells of a [grid table](grid-table.md#page-top), [analytical table](analytical-table-alv.md#page-top), or [tree table](tree-table.md#page-top) (also in condensed mode). Left-align the radial micro chart in the table cell.

![Radial micro chart in size XS in a grid table](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/radial-micro-chart/media_10f1e4e8a2f263cdadce2a09eb06b92bff5aefc50.png?width=750&format=png&optimize=medium)

*Radial micro chart in size XS in a grid table*

<a id="usage-maximum-and-minimum-sizes"></a>

### Maximum and Minimum Sizes

The radial micro chart can have the following dimensions:

\<div\> \<div\>\</div\> \<div\>\<strong\>Width\</strong\>\</div\> \<div\>\<strong\>Height\</strong\>\</div\> \</div\> \<div\> \<div\>Maximum\</div\> \<div\>320 px\</div\> \<div\>94 px\</div\> \</div\> \<div\> \<div\>Minimum\</div\> \<div\>64 px\</div\> \<div\>18 px\</div\> \</div\>

If the chart height is less than 56 px, only the slice label is visible.

<a id="usage-components"></a>

## Components

<a id="usage-labels"></a>

### Labels

If the micro chart is smaller than size S, the label moves to the right (outside the radial chart). If there is no space to the right of the chart, no label is displayed.

![Radial micro chart \- components](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/radial-micro-chart/media_165b0b3b5a6d667b12bf966a1c9e6659f70e75488.png?width=750&format=png&optimize=medium)

*Radial micro chart \- components*

<a id="usage-resources"></a>

## Resources

<a id="usage-elements-and-controls"></a>

#### Elements and Controls

- [Micro Chart](micro-chart.md#page-top) (guidelines)
- [Color Palette](../foundations/best-practices/ui-elements/charts-vizframe/color-palettes.md#page-top) (guidelines)
- [Choosing the Correct Chart Type](../foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type.md#page-top) (guidelines)

<a id="usage-implementation"></a>

#### Implementation

- [Radial Micro Chart](https://ui5.sap.com/#/entity/sap.suite.ui.microchart.RadialMicroChart) (SAPUI5 samples)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/radial-micro-chart/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/radial-micro-chart": {"": "page-top", "radial-micro-chart": "page-top", "sapsuiteuimicrochartradialmicrochart": "page-sapsuiteuimicrochartradialmicrochart", "usage": "tab-usage", "intro": "usage-intro", "use-the-radial-micro-chart-if": "usage-use-the-radial-micro-chart-if", "do-not-use-the-radial-micro-chart-if": "usage-do-not-use-the-radial-micro-chart-if", "responsiveness": "usage-responsiveness", "maximum-and-minimum-sizes": "usage-maximum-and-minimum-sizes", "components": "usage-components", "labels": "usage-labels", "resources": "usage-resources", "elements-and-controls": "usage-elements-and-controls", "implementation": "usage-implementation"}, "/design-system/fiori-design-web/v1-154/ui-elements/radial-micro-chart/usage": {"": "tab-usage", "intro": "usage-intro", "usage": "usage-usage", "use-the-radial-micro-chart-if": "usage-use-the-radial-micro-chart-if", "do-not-use-the-radial-micro-chart-if": "usage-do-not-use-the-radial-micro-chart-if", "responsiveness": "usage-responsiveness", "maximum-and-minimum-sizes": "usage-maximum-and-minimum-sizes", "components": "usage-components", "labels": "usage-labels", "resources": "usage-resources", "elements-and-controls": "usage-elements-and-controls", "implementation": "usage-implementation"}} -->
