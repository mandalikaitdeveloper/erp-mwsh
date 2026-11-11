# Harvey Ball Micro Chart

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/harvey-ball-micro-chart)

You can use a Harvey Ball chart to visualize a value compared to its total.

<a id="page-sapsuiteuimicrochartharveyballmicrochart"></a>

#### sap.suite.ui.microchart.HarveyBallMicroChart

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/harvey-ball-micro-chart/usage)

<a id="usage-intro"></a>

## Intro

You can use a Harvey Ball chart to visualize a value compared to its total. This is not a pie chart with multiple values or sections, but rather just one value from a total. If you configure thresholds, the [semantic color](../foundations/best-practices/ui-elements/charts-vizframe/color-palettes.md#usage-semantic-palette) of the value shows a positive, critical, or negative value. You can also use regular chart colors from the [qualitative palette](../foundations/best-practices/ui-elements/charts-vizframe/color-palettes.md#usage-qualitative-palette) without a semantic meaning.

![Different Harvey Ball charts](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/harvey-ball-micro-chart/media_1ab294462195e8cbc2a2a3a336fc5df519c5dfb25.png?width=750&format=png&optimize=medium)

*Different Harvey Ball charts*

<a id="usage-usage"></a>

## Usage

The Harvey Ball micro chart can be embedded into a [table](../foundations/best-practices/ui-elements/tables/table-overview.md#page-top), [list](list-overview.md#page-top), [tile](tile.md#page-top),or [header](../page-types/page-layouts/dynamic-page-layout.md#usage-dynamic-page-header).

<a id="usage-responsiveness"></a>

## Responsiveness

The Harvey Ball micro chart is fully responsive. The size adjusts dynamically based on the dimensions of the parent container. In addition, there are four fixed sizes: L, M, S and XS. Each fixed size is a snapshot of the fully responsive micro chart for specific dimensions.

![Harvey Ball micro chart \- Size L](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/harvey-ball-micro-chart/media_1db82bf2dd33ba0107f56d006471962c891e5b60a.png?width=750&format=png&optimize=medium)

*Harvey Ball micro chart \- Size L*

![Harvey Ball micro chart \- Size M](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/harvey-ball-micro-chart/media_137d316074bd82401a4b47838c359d0fe64837bf5.png?width=750&format=png&optimize=medium)

*Harvey Ball micro chart \- Size M*

![Harvey Ball micro chart \- Size S](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/harvey-ball-micro-chart/media_1d1a75d6bde258e6493223a179cb3b987456c2d67.png?width=750&format=png&optimize=medium)

*Harvey Ball micro chart \- Size S*

![Harvey Ball micro chart \- Size XS](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/harvey-ball-micro-chart/media_1d82d4763a7f8c7acebb5441e9edd72925b110eae.png?width=750&format=png&optimize=medium)

*Harvey Ball micro chart \- Size XS*

You can use size XS to embed the Harvey Ball micro chart in the cells of a [grid table](grid-table.md#page-top), [analytical table](analytical-table-alv.md#page-top), or [tree table](tree-table.md#page-top) (also in condensed mode). Left-align the Harvey Ball micro chart in the table cell.

![Harvey Ball micro chart in size XS in a grid table](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/harvey-ball-micro-chart/media_110e3166f68eb9ef5ae946a33b7baf27cb1a3a059.png?width=750&format=png&optimize=medium)

*Harvey Ball micro chart in size XS in a grid table*

<a id="usage-maximum-and-minimum-sizes"></a>

### Maximum and Minimum Sizes

The Harvey Ball micro chart can have the following dimensions:

\<div\> \<div\>\</div\> \<div\>\<strong\>Width\</strong\>\</div\> \<div\>\<strong\>Height\</strong\>\</div\> \</div\> \<div\> \<div\>Maximum\</div\> \<div\>320 px\</div\> \<div\>94 px\</div\> \</div\> \<div\> \<div\>Minimum\</div\> \<div\>64 px\</div\> \<div\>18 px\</div\> \</div\>

If the chart height is less than 56 px, only the slice label is visible.

<a id="usage-components"></a>

## Components

<a id="usage-labels"></a>

### Labels

If the container scales in height, the size of the micro chart adapts to the available vertical space.

- If the container height increases, the size of the micro chart increases (assuming the available width is suffcient).
- If the container height decreases, the size of the micro chart is reduced again.

If the micro chart is smaller than size S, only the chart slice and slice label are visible. If there is not enough space for the label, it is not shown.

![Harvey Ball micro chart \- components](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/harvey-ball-micro-chart/media_1f703f7c3b75a9f6670e7b078da78d1e1003054f5.png?width=750&format=png&optimize=medium)

*Harvey Ball micro chart \- components*

<a id="usage-resources"></a>

## Resources

<a id="usage-elements-and-controls"></a>

#### Elements and Controls

- [Micro Chart](https://www.sap.com/design-system/fiori-design-web/v1-145/ui-elements/micro-chart) (guidelines)
- [Color Palette](../foundations/best-practices/ui-elements/charts-vizframe/color-palettes.md#page-top) (guidelines)
- [Chart Types](../foundations/best-practices/ui-elements/charts-vizframe/chart-types.md#page-top) (guidelines)

<a id="usage-implementation"></a>

#### Implementation

- [Harvey Ball Micro Chart](https://ui5.sap.com/#/entity/sap.suite.ui.microchart.HarveyBallMicroChart) (SAPUI5 samples)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/harvey-ball-micro-chart/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/harvey-ball-micro-chart": {"": "page-top", "harvey-ball-micro-chart": "page-top", "sapsuiteuimicrochartharveyballmicrochart": "page-sapsuiteuimicrochartharveyballmicrochart", "usage": "tab-usage", "intro": "usage-intro", "responsiveness": "usage-responsiveness", "maximum-and-minimum-sizes": "usage-maximum-and-minimum-sizes", "components": "usage-components", "labels": "usage-labels", "resources": "usage-resources", "elements-and-controls": "usage-elements-and-controls", "implementation": "usage-implementation"}, "/design-system/fiori-design-web/v1-154/ui-elements/harvey-ball-micro-chart/usage": {"": "tab-usage", "intro": "usage-intro", "usage": "usage-usage", "responsiveness": "usage-responsiveness", "maximum-and-minimum-sizes": "usage-maximum-and-minimum-sizes", "components": "usage-components", "labels": "usage-labels", "resources": "usage-resources", "elements-and-controls": "usage-elements-and-controls", "implementation": "usage-implementation"}} -->
