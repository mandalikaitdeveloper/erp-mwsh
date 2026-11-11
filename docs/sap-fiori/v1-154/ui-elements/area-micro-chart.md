# Area Micro Chart

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/area-micro-chart)

An area micro chart is a trend chart. It provides information for actual and target values for a specific time range.

<a id="page-sapsuiteuimicrochartareamicrochart"></a>

#### sap.suite.ui.microchart.AreaMicroChart

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/area-micro-chart/usage)

<a id="usage-intro"></a>

## Intro

An area micro chart is a trend chart. It provides information for actual and target values for a specific time range. These values are visualized as segmented lines and can be compared to threshold areas shown in the background.

The area micro chart can be visualized in normal or wide mode. If no thresholds are defined, the area micro chart shows only the lines on a transparent background. You can also use colored lines from the [qualitative color palette](../foundations/best-practices/ui-elements/charts-vizframe/color-palettes.md#usage-qualitative-palette) or apply [semantic colors](../foundations/best-practices/ui-elements/charts-vizframe/color-palettes.md#usage-semantic-palette).

![Area micro chart](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/area-micro-chart/media_1a44ce4bcf73d12bad4a4de3494429e6b0416e2b2.png?width=750&format=png&optimize=medium)

*Area micro chart*

<a id="usage-usage"></a>

## Usage

The area micro chart can be embedded into a [table](../foundations/best-practices/ui-elements/tables/table-overview.md#page-top), [list](list-overview.md#page-top), [tile](tile.md#page-top), or [header](https://www.sap.com/internal/fiori-design-web/snapping-header/).

<a id="usage-use-the-area-micro-chart-if"></a>

### Use the area micro chart if:

- You want to visualize a trend with information about actual and target values for a specific time range.
- You want to visualize and compare actual and target values with threshold values.

<a id="usage-do-not-use-the-area-micro-chart-if"></a>

### Do not use the area micro chart if:

- You have a scenario that does not require a comparison over time.

<a id="usage-responsiveness"></a>

## Responsiveness

The area micro chart is fully responsive. The size adjusts dynamically based on the dimensions of the parent container. In addition, there are four fixed sizes: L, M, S, and XS. Each fixed size is a snapshot of the fully responsive micro chart for specific dimensions.

![Area micro chart \- Size L](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/area-micro-chart/media_1291382dd1d1be9cb6fadacde4edccc26bc07760d.png?width=750&format=png&optimize=medium)

*Area micro chart \- Size L*

![Area micro chart \- Size M](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/area-micro-chart/media_17885b2e1b7df6ea90e8bee71f3e94510960e8b2c.png?width=750&format=png&optimize=medium)

*Area micro chart \- Size M*

![Area micro chart \- Size S](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/area-micro-chart/media_156817606b6d7eaf4e6c8a552dd82358d0d2fb7a1.png?width=750&format=png&optimize=medium)

*Area micro chart \- Size S*

![Area micro chart \- Size XS](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/area-micro-chart/media_1f34442b72092527af7d2689ca3e76364d93062df.png?width=750&format=png&optimize=medium)

*Area micro chart \- Size XS*

You can use size XS to embed the area micro chart in the cells of a [grid table](grid-table.md#page-top), [analytical table](analytical-table-alv.md#page-top), or [tree table](tree-table.md#page-top) (also in condensed mode). Left-align the area micro chart in the table cell.

![Area micro chart in size XS in a grid table](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/area-micro-chart/media_1fe3f2519b7722bf5a650edef8d79e10dffb275a3.png?width=750&format=png&optimize=medium)

*Area micro chart in size XS in a grid table*

<a id="usage-maximum-and-minimum-sizes"></a>

### Maximum and Minimum Sizes

The area micro chart can have the following dimensions:

\<div\> \<div\>\</div\> \<div\>Width\</div\> \<div\>Height\</div\> \</div\> \<div\> \<div\>Maximum\</div\> \<div\>320 px\</div\> \<div\>94 px\</div\> \</div\> \<div\> \<div\>Minimum\</div\> \<div\>64 px\</div\> \<div\>18 px\</div\> \</div\>

If the chart height is less than 56 px, the labels are hidden in the normal mode.\
If the chart height is less than 36 px, the labels are hidden in the wide mode.

<a id="usage-layout"></a>

## Layout

The area micro chart can be visualized in normal or wide mode. When no thresholds are defined, the area micro chart shows only the lines on a transparent background.

![Area micro chart \- Normal mode](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/area-micro-chart/media_135126c4446480f0d6139c38850655552b155fb70.png?width=750&format=png&optimize=medium)

*Area micro chart \- Normal mode*

![Area micro chart \- Wide mode](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/area-micro-chart/media_199fb2c492afe0e5504a3ef141290f7f116c84524.png?width=750&format=png&optimize=medium)

*Area micro chart \- Wide mode*

![Area micro chart without thresholds](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/area-micro-chart/media_198717f6b8b425aba01d449c449c60058d9a319ff.png?width=750&format=png&optimize=medium)

*Area micro chart without thresholds*

<a id="usage-components"></a>

## Components

<a id="usage-actual-and-target-values"></a>

### Actual and target values

The actual values are displayed as a solid line, the target values as a dotted line.

<a id="usage-thresholds"></a>

### Thresholds

The thresholds are displayed as colored areas in the background.

<a id="usage-labels"></a>

### Labels

You can show labels for the start and end values, the maximum and minimum values, and the beginning and end of the time range.

If the chart contains only start and end value labels and start and end date labels, each takes up half of the chart width. The responsive behavior of the chart hides the labels if there is not enough space to display them (for XS size and smaller or if If the chart height is less than 56 px for normal mode or less than 36 px for wide mode). Ensure that the labels for the values are not truncated. Bear in mind that if one of the paired labels (start or end) is too long, both labels are hidden.

If the chart also has minimum or maximum value labels, each label takes up a third of the chart width. The minimum or maximum value labels are optional. If the minimum or maximum value label gets truncated, both the minimum and maximum value labels are hidden.

In the wide mode, the labels are placed before and after the chart. The same rules apply to hiding the labels: if one of the paired labels does not fit in, they are both hidden.

![Area micro chart \- Components](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/area-micro-chart/media_175d0c7370db284016fe894638644c245e2ebf787.png?width=750&format=png&optimize=medium)

*Area micro chart \- Components*

<a id="usage-guidelines"></a>

## Guidelines

For the wide mode, we strongly recommend that the chart width is greater than or equal to the chart height. Otherwise, use the normal mode.

Do

![Chart width is greater than or equal to the chart height](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/area-micro-chart/media_13a30cb202e66c759ef4e867a3fab20899e764118.png?width=750&format=png&optimize=medium)

*Chart width is greater than or equal to the chart height*

Don't

![Chart width is less than the chart height](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/area-micro-chart/media_1229cbb114c5c075255c1c6842c41fbcaf813ef1d.png?width=750&format=png&optimize=medium)

*Chart width is less than the chart height*

<a id="usage-resources"></a>

## Resources

<a id="usage-elements-and-controls"></a>

#### Elements and Controls

- [Micro Chart](micro-chart.md#page-top) (guidelines)
- [Color Palette](../foundations/best-practices/ui-elements/charts-vizframe/color-palettes.md#page-top) (guidelines)
- [Chart Types](../foundations/best-practices/ui-elements/charts-vizframe/chart-types.md#page-top) (guidelines)

<a id="usage-implementation"></a>

#### Implementation

- [Area Micro Chart](https://ui5.sap.com/#/entity/sap.suite.ui.microchart.AreaMicroChart) (SAPUI5 samples)
- [Area Micro Chart](https://ui5.sap.com/#/api/sap.suite.ui.microchart.AreaMicroChart) (SAPUI5 API reference)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/area-micro-chart/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/area-micro-chart": {"": "page-top", "area-micro-chart": "page-top", "sapsuiteuimicrochartareamicrochart": "page-sapsuiteuimicrochartareamicrochart", "usage": "tab-usage", "intro": "usage-intro", "use-the-area-micro-chart-if": "usage-use-the-area-micro-chart-if", "do-not-use-the-area-micro-chart-if": "usage-do-not-use-the-area-micro-chart-if", "responsiveness": "usage-responsiveness", "maximum-and-minimum-sizes": "usage-maximum-and-minimum-sizes", "layout": "usage-layout", "components": "usage-components", "actual-and-target-values": "usage-actual-and-target-values", "thresholds": "usage-thresholds", "labels": "usage-labels", "guidelines": "usage-guidelines", "resources": "usage-resources", "elements-and-controls": "usage-elements-and-controls", "implementation": "usage-implementation"}, "/design-system/fiori-design-web/v1-154/ui-elements/area-micro-chart/usage": {"": "tab-usage", "intro": "usage-intro", "usage": "usage-usage", "use-the-area-micro-chart-if": "usage-use-the-area-micro-chart-if", "do-not-use-the-area-micro-chart-if": "usage-do-not-use-the-area-micro-chart-if", "responsiveness": "usage-responsiveness", "maximum-and-minimum-sizes": "usage-maximum-and-minimum-sizes", "layout": "usage-layout", "components": "usage-components", "actual-and-target-values": "usage-actual-and-target-values", "thresholds": "usage-thresholds", "labels": "usage-labels", "guidelines": "usage-guidelines", "resources": "usage-resources", "elements-and-controls": "usage-elements-and-controls", "implementation": "usage-implementation"}} -->
