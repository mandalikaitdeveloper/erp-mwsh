# Bullet Micro Chart

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/bullet-micro-chart)

A bullet chart is a variation of a bar graph originally developed by Stephen Few and adapted by SAP Fiori in order to fulfill additional requirements.

<a id="page-sapsuiteuimicrochartbulletmicrochart"></a>

#### sap.suite.ui.microchart.BulletMicroChart

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/bullet-micro-chart/usage)

<a id="usage-intro"></a>

## Intro

A bullet chart is a variation of a bar graph originally developed by Stephen Few and adapted by SAP Fiori in order to fulfill additional requirements. Much like the traditional thermometer charts and progress bars found in many dashboards, the bullet chart serves as a replacement for dashboard gauges and meters.

The bullet chart features a single, primary measure (for example, current year-to-date revenue). It compares that measure to one or more other measures to enrich its meaning (for example, compared to a target), and displays it in the context of qualitative ranges of performance, such as poor, satisfactory, and good.

![Bullet micro chart without forecast](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/bullet-micro-chart/media_13cb21345ac117c55c411ef54b386971a4c82c6b4.png?width=750&format=png&optimize=medium)

*Bullet micro chart without forecast*

![Bullet micro chart with forecast](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/bullet-micro-chart/media_15c8d40216fb1688acc6ea7bba7173b116fe5cf8a.png?width=750&format=png&optimize=medium)

*Bullet micro chart with forecast*

![Bullet micro chart with only delta value shown](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/bullet-micro-chart/media_16a0ed2b26ebf9bafb556e02b81c91b1c5b62b61c.png?width=750&format=png&optimize=medium)

*Bullet micro chart with only delta value shown*

The actual value is shown as a colored horizontal bar, the target value as a vertical line (marker), and the thresholds as indicators above and below the bar. The actual and target values can have a label.

Only [semantic colors](../foundations/best-practices/ui-elements/charts-vizframe/color-palettes.md#usage-semantic-palette) (good, critical, bad, neutral) can be used for the actual value.

The forecast is shown as a bar with a lighter tint of the same color as the actual value in the background.

Based on the data points you want to show, choose one of the following visualizations:

- Actual value vs. target value
- Actual value vs. target value with forecast
- The delta between the actual value and the target value. For this option, the delta is shown as a bar starting or ending at the target marker.

<a id="usage-usage"></a>

## Usage

The bullet micro chart can be embedded into a [table](../foundations/best-practices/ui-elements/tables/table-overview.md#page-top), [list](list-overview.md#page-top), [tile](tile.md#page-top), and [header](https://www.sap.com/internal/fiori-design-web/snapping-header/).

<a id="usage-responsiveness"></a>

## Responsiveness

The bullet micro chart is fully responsive. The size adjusts dynamically based on the dimensions of the parent container. In addition, there are also four fixed sizes – L, M, S and XS. Each fixed size is a snapshot of the fully responsive micro chart for specific dimensions.

![Bullet micro chart \- Size L](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/bullet-micro-chart/media_1cc25344a0b161e7af55864d07cdef3d49e7a1a28.png?width=750&format=png&optimize=medium)

*Bullet micro chart \- Size L*

![Bullet micro chart \- Size M](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/bullet-micro-chart/media_172da5f7528eebeaa383834abf1cdcc643863ab0e.png?width=750&format=png&optimize=medium)

*Bullet micro chart \- Size M*

![Bullet micro chart \- Size S](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/bullet-micro-chart/media_1059c957f7bb8b4c9f1ad05d086da2166aae831be.png?width=750&format=png&optimize=medium)

*Bullet micro chart \- Size S*

![Bullet micro chart \- Size XS](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/bullet-micro-chart/media_182a07888413a37b1345dc5999103cb5a15ee26fc.png?width=750&format=png&optimize=medium)

*Bullet micro chart \- Size XS*

You can use the smallest XS size to embed the bullet micro chart in the table cells of the [grid table](grid-table.md#page-top), [analytical table](analytical-table-alv.md#page-top), or [tree table](tree-table.md#page-top) (also in condensed mode). Left-align the bullet micro chart in the table cell.

![Bullet micro chart in size XS in a grid table](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/bullet-micro-chart/media_1fabe0cdd7d9e7bf7bae1a514bac328d18214abf8.png?width=750&format=png&optimize=medium)

*Bullet micro chart in size XS in a grid table*

<a id="usage-maximum-and-minimum-sizes"></a>

### Maximum and Minimum Sizes

The bullet micro chart can have the following dimensions:

\<div\> \<div\>\</div\> \<div\>\<strong\>Width\</strong\>\</div\> \<div\>\<strong\>Height\</strong\>\</div\> \</div\> \<div\> \<div\>Maximum\</div\> \<div\>320 px\</div\> \<div\>94 px\</div\> \</div\> \<div\> \<div\>Minimum\</div\> \<div\>64 px\</div\> \<div\>18 px\</div\> \</div\>

If the chart height is less than 56 px, the labels are hidden.

<a id="usage-related-links"></a>

## Related Links

<a id="usage-elements-and-controls"></a>

#### Elements and Controls

- [Micro Chart](https://www.sap.com/design-system/fiori-design-web/v1-145/ui-elements/micro-chart) (guidelines)
- [Color Palette](../foundations/best-practices/ui-elements/charts-vizframe/color-palettes.md#page-top) (guidelines)
- [Chart Types](../foundations/best-practices/ui-elements/charts-vizframe/chart-types.md#page-top) (guidelines)

<a id="usage-implementation"></a>

#### Implementation

- [Bullet Micro Chart](https://ui5.sap.com/#/entity/sap.suite.ui.microchart.BulletMicroChart) (SAPUI5 samples)
- [Bullet Micro Chart](https://ui5.sap.com/#/api/sap.suite.ui.microchart.BulletMicroChart) (SAPUI5 API reference)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/bullet-micro-chart/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/bullet-micro-chart": {"": "page-top", "bullet-micro-chart": "page-top", "sapsuiteuimicrochartbulletmicrochart": "page-sapsuiteuimicrochartbulletmicrochart", "usage": "tab-usage", "intro": "usage-intro", "responsiveness": "usage-responsiveness", "maximum-and-minimum-sizes": "usage-maximum-and-minimum-sizes", "related-links": "usage-related-links", "elements-and-controls": "usage-elements-and-controls", "implementation": "usage-implementation"}, "/design-system/fiori-design-web/v1-154/ui-elements/bullet-micro-chart/usage": {"": "tab-usage", "intro": "usage-intro", "usage": "usage-usage", "responsiveness": "usage-responsiveness", "maximum-and-minimum-sizes": "usage-maximum-and-minimum-sizes", "related-links": "usage-related-links", "elements-and-controls": "usage-elements-and-controls", "implementation": "usage-implementation"}} -->
