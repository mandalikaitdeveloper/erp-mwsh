# Micro Chart

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/micro-chart)

Micro charts help you visualize a small number of data points in a small, non-interactive way.

<a id="page-sapsuiteuimicrochartareamicrochart--sapsuiteuimicrochartbulletmicrochart--sapsuiteuimicrochartcolumnmicrochart--sapsuiteuimicrochartcomparisonmicrochart--sapsuiteuimicrochartdeltamicrochart--sapsuiteuimicrochartharveyballmicrochart--sapsuiteuimicrochartlinemicrochart--sapsuiteuimicrochartradialmicrochart--sapsuiteuimicrochartstackedbarmicrochart"></a>

#### sap.suite.ui.microchart.AreaMicroChart \| sap.suite.ui.microchart.BulletMicroChart \| sap.suite.ui.microchart.ColumnMicroChart \| sap.suite.ui.microchart.ComparisonMicroChart \| sap.suite.ui.microchart.DeltaMicroChart \| sap.suite.ui.microchart.HarveyBallMicroChart \| sap.suite.ui.microchart.LineMicroChart \| sap.suite.ui.microchart.RadialMicroChart \| sap.suite.ui.microchart.StackedBarMicroChart

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/micro-chart/usage)

<a id="usage-intro"></a>

## Intro

Micro charts help you visualize a small number of data points in a small, non-interactive way. They can be embedded in tiles, [SAP Smart Business](../discover/frameworks/analytical-frameworks/smart-business-drilldown-app.md#page-top) drilldowns, and any SAPUI5 container (such as SAPUI5 tables).

<a id="usage-usage"></a>

## Usage

<a id="usage-use-the-micro-chart-if"></a>

### Use the micro chart if:

- You want to provide tracking at a glance.
- You want to display changes in the data in an easy and condensed way.

<a id="usage-do-not-use-the-micro-chart-if"></a>

### Do not use the micro chart if:

- You are looking for interactive analytics. Use the [analytical card](analytical-card.md#page-top) instead.
- You want to display extensive data. Use the [vizFrame chart](chart.md#page-top) instead.

<a id="usage-responsiveness"></a>

## Responsiveness

All micro charts are fully responsive. The size of the control adapts automatically to the size of the parent container and does not have a defined width or height.

<a id="usage-types"></a>

## Types

The following micro charts are currently available:

[Area Micro Chart](area-micro-chart.md#page-top)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/micro-chart/media_135126c4446480f0d6139c38850655552b155fb70.png?width=750&format=png&optimize=medium)

[Bullet Micro Chart](bullet-micro-chart.md#page-top)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/micro-chart/media_1a145c9ccd89f2000a22ff753fb42fee752e43403.png?width=750&format=png&optimize=medium)

[Column Micro Chart](column-micro-chart.md#page-top)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/micro-chart/media_167c9555674704aab160ec80ba72d01135d1f11d3.png?width=750&format=png&optimize=medium)

[Comparison Micro Chart](comparison-micro-chart.md#page-top)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/micro-chart/media_176570ba6693a31cd1db95b1ff09634763b42d08a.png?width=750&format=png&optimize=medium)

[Delta Micro Chart](delta-micro-chart.md#page-top)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/micro-chart/media_166f2cd02dc99c7128056c30084f0a300d52044a3.png?width=750&format=png&optimize=medium)

[Harvey Ball Micro Chart](harvey-ball-micro-chart.md#page-top)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/micro-chart/media_1cf358aea1bfd1128e2dcfb149fda15afe2b188a6.png?width=750&format=png&optimize=medium)

[Line Micro Chart](line-micro-chart.md#page-top)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/micro-chart/media_1ce2c934f09eee34e7a7f065f517741937f20b93d.png?width=750&format=png&optimize=medium)

[Radial Micro Chart](radial-micro-chart.md#page-top)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/micro-chart/media_119949c4ef41bedbfe87129af8a95d28601e66a68.png?width=750&format=png&optimize=medium)

[Stacked Bar Micro Chart](stacked-bar-micro-chart.md#page-top)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/micro-chart/media_1216048c523b5ad0e3d0acb3eba664f14f449892f.png?width=750&format=png&optimize=medium)

<a id="usage-choosing-the-correct-chart-type"></a>

## Choosing the Correct Chart Type

Charts are used to visually represent the relationships between numeric values. In order to choose the correct chart type, it’s important to define the type of relationship you want to illustrate.

**Ranking**

If you want to rank items from highest to lowest, or vice versa, we recommend using the [comparison (bar) micro chart](comparison-micro-chart.md#page-top). For time-based categories, the [column micro chart](column-micro-chart.md#page-top) is more appropriate.

![Micro charts for ranking](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/micro-chart/media_1d7891ca44099c08b07a2225abcc37984e3503721.png?width=750&format=png&optimize=medium)

*Micro charts for ranking*

**Comparison**

To compare items that don’t have a particular order, you can use the [comparison micro chart](comparison-micro-chart.md#page-top) (offering category and value labels for each part) or the [column micro chart](column-micro-chart.md#page-top).

Sometimes it can also be useful to show when a certain value reaches or exceeds a reference point (for example, when an actual value is compared to a target or forecast). In such cases, use a [bullet micro chart](bullet-micro-chart.md#page-top). Keep in mind that the bullet micro chart shows data points for given points in time. Do not use it to show a time series.

To compare value totals within and across different categories, you can use the [stacked bar micro chart](stacked-bar-micro-chart.md#page-top).

![Micro charts for comparison](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/micro-chart/media_16775b492101db3bec8589a83019aad20e8ddbaae.png?width=750&format=png&optimize=medium)

*Micro charts for comparison*

**Variation over Time**

By convention, time is represented horizontally from left to right which means it’s best to use the horizontal axis to represent the time in chart visualizations.

To show changes in measures over time, you can use the [line micro chart](line-micro-chart.md#page-top), the [column micro chart](column-micro-chart.md#page-top), and the [area micro chart](area-micro-chart.md#page-top). The exact chart type depends on the type of change you want to visualize.

If you want to emphasize the trend over time, use the [area micro chart](area-micro-chart.md#page-top) (which provides information for actual and target values, visualized and compared to threshold areas) or the [line micro chart](line-micro-chart.md#page-top). If you want to emphasize the values themselves, use the [column micro chart](column-micro-chart.md#page-top).

![Micro charts for variation over time](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/micro-chart/media_102d0e5500668782161d368f7f37eee683f82c659.png?width=750&format=png&optimize=medium)

*Micro charts for variation over time*

**Part to Whole**

You can use several chart types that depict the contribution of individual values to a whole.

The typical chart for visualizing part of a whole is the [Harvey ball micro chart](harvey-ball-micro-chart.md#page-top). This is most suitable if you want to display a single value compared to its total. To show a single percentage value, use the [radial micro chart](radial-micro-chart.md#page-top).

The [stacked bar micro chart](stacked-bar-micro-chart.md#page-top) works best for visualizing different values as part of one whole; its bars are shown next to each other. The [comparison micro chart](comparison-micro-chart.md#page-top) is better if you want to compare parts to each other and display category labels and value labels associated with each part.

![Micro charts for part to whole](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/micro-chart/media_10b1914b8f102af6d0916f3685fc19fbcfda2de49.png?width=750&format=png&optimize=medium)

*Micro charts for part to whole*

**Deviation**

These chart types visualize the difference or variance between two values (or two sets of values).

To show a time-related deviation between sets of values, use the [area micro chart](area-micro-chart.md#page-top) (for example, to show the difference between actual expenses and target expenses), or the [line micro chart](line-micro-chart.md#page-top).

If you want to emphasize the deviating values, use the [column micro chart](column-micro-chart.md#page-top) (suitable for showing variances), or the [comparison micro chart](comparison-micro-chart.md#page-top) (offering category and value labels).

The [bullet micro chart](bullet-micro-chart.md#page-top) shows the difference between two values (actual and target) or three values (actual, target, and forecast) at a given point in time.

The [delta micro chart](delta-micro-chart.md#page-top) helps to visualize a delta value (difference) between two main key figures, which can be time-related or category-based.

![Micro charts for deviation](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/micro-chart/media_19e4f954eba8ed5263db0cb8689deae3d6fde6f97.png?width=750&format=png&optimize=medium)

*Micro charts for deviation*

**Distribution**

To visualize how values are distributed within a set, we recommend using the [column micro chart](column-micro-chart.md#page-top) or the [comparison micro chart](comparison-micro-chart.md#page-top) (offering category and value labels). The [stacked bar micro chart](stacked-bar-micro-chart.md#page-top) shows the distribution of values as part of a whole.

If you want to emphasize the shape of the distribution over time, use the [line micro chart](line-micro-chart.md#page-top).

![Micro charts for distribution](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/micro-chart/media_12980e7ff86e82549ad1f7832e73ad14b175450a0.png?width=750&format=png&optimize=medium)

*Micro charts for distribution*

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

<a id="usage-clicking-optional"></a>

### Clicking (Optional)

The micro charts include one interaction: a click event that can be switched on or off.

<a id="usage-no-data-text"></a>

### “No data” Text

When data is missing, a white rectangular placeholder with the text “No data” is shown instead of the chart. The size of the placeholder depends on the size of the chart. No labels and tooltips are shown. The “No data” placeholder can be focused, but it’s not possible to attach a click event to it.

![Area micro chart without data](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/micro-chart/media_107d937a27c7358cbb07e85d1a3450bef047442ed.png?width=750&format=png&optimize=medium)

*Area micro chart without data*

![Comparison micro chart without data](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/micro-chart/media_173d67d714ca21b0480510b9c7c9726a6f2fef1ed.png?width=750&format=png&optimize=medium)

*Comparison micro chart without data*

![Line micro chart without data](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/micro-chart/media_1bb134efd9e2ff84accefa19d4e59d63b567786d6.png?width=750&format=png&optimize=medium)

*Line micro chart without data*

![Bullet micro chart without data](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/micro-chart/media_199453e63533aa83d2ba83a27b17f127b7098e4aa.png?width=750&format=png&optimize=medium)

*Bullet micro chart without data*

![Delta micro chart without data](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/micro-chart/media_168e31811c0ec162fda7c9536e17654a7d0cf02bf.png?width=750&format=png&optimize=medium)

*Delta micro chart without data*

![Radial micro chart without data](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/micro-chart/media_18bc23edeaf73dd797d251215e71bac05685b8891.png?width=750&format=png&optimize=medium)

*Radial micro chart without data*

![Column micro chart without data](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/micro-chart/media_1d11e3b884c75d201e0546dc060efd29e1d8ecb36.png?width=750&format=png&optimize=medium)

*Column micro chart without data*

![Harvey Ball micro chart without data](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/micro-chart/media_1987af7cc34f67521622f41f58b4b0e1b5e2cf4ab.png?width=750&format=png&optimize=medium)

*Harvey Ball micro chart without data*

![Stacked bar micro chart without data](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/micro-chart/media_12c9ad4f92a347f354a2d0833cf28d10f14767081.png?width=750&format=png&optimize=medium)

*Stacked bar micro chart without data*

<a id="usage-guidelines"></a>

## Guidelines

<a id="usage-truncation"></a>

### Truncation

Never truncate numeric labels, as this could be misleading for the user. If there is not enough space for the label, hide it.

<a id="usage-no-data-text-1"></a>

### “No data” Text

If the micro chart is placed in the cell of a [table](responsive-table.md#page-top) and there is no data for the chart, leave the cell blank (empty).

![Micro charts without data in table cells](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/micro-chart/media_160c363a63e5c315e0642d13e958ce9fa7d1149fa.png?width=750&format=png&optimize=medium)

*Micro charts without data in table cells*

If the chart is used in the micro chart facet of the [object page header](../page-types/floorplans/object-page.md) and data is missing, make sure the footer of the facet is removed as well if it doesn’t add any value for the user.

![Micro charts without data in the object page header](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/micro-chart/media_16d9efa2bd9e277f2af4a5955a88337f5e534e368.png?width=750&format=png&optimize=medium)

*Micro charts without data in the object page header*

<a id="usage-resources"></a>

## Resources

<a id="usage-elements-and-controls"></a>

#### Elements and Controls

- [Color Palettes](../foundations/best-practices/ui-elements/charts-vizframe/color-palettes.md#page-top) (guidelines)
- [Choosing the Correct Chart Type](../foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type.md#page-top) (guidelines)
- [Area Micro Chart](area-micro-chart.md#page-top) (guidelines)
- [Bullet Micro Chart](bullet-micro-chart.md#page-top) (guidelines)
- [Column Micro Chart](column-micro-chart.md#page-top) (guidelines)
- [Comparison Micro Chart](comparison-micro-chart.md#page-top) (guidelines)
- [Delta Micro Chart](delta-micro-chart.md#page-top) (guidelines)
- [Harvey Ball Micro Chart](harvey-ball-micro-chart.md#page-top) (guidelines)
- [Line Micro Chart](line-micro-chart.md#page-top) (guidelines)
- [Radial Micro Chart](radial-micro-chart.md#page-top) (guidelines)
- [Stacked Bar Micro Chart](stacked-bar-micro-chart.md#page-top) (guidelines)

<a id="usage-implementation"></a>

#### Implementation

- [Area Micro Chart](https://ui5.sap.com/#/entity/sap.suite.ui.microchart.AreaMicroChart) (SAPUI5 samples)
- [Bullet Micro Chart](https://ui5.sap.com/#/entity/sap.suite.ui.microchart.BulletMicroChart) (SAPUI5 samples)
- [Column Micro Chart](https://ui5.sap.com/#/entity/sap.suite.ui.microchart.ColumnMicroChart) (SAPUI5 samples)
- [Comparison Micro Chart](https://ui5.sap.com/#/entity/sap.suite.ui.microchart.ComparisonMicroChart) (SAPUI5 samples)
- [Delta Micro Chart](https://ui5.sap.com/#/entity/sap.suite.ui.microchart.DeltaMicroChart) (SAPUI5 samples)
- [Harvey Ball Micro Chart](https://ui5.sap.com/#/entity/sap.suite.ui.microchart.HarveyBallMicroChart) (SAPUI5 samples)
- [Line Micro Chart](https://ui5.sap.com/#/entity/sap.suite.ui.microchart.LineMicroChart) (SAPUI5 samples)
- [Radial Micro Chart](https://ui5.sap.com/#/entity/sap.suite.ui.microchart.RadialMicroChart) (SAPUI5 samples)
- [Stacked Bar Micro Chart](https://ui5.sap.com/#/entity/sap.suite.ui.microchart.StackedBarMicroChart) (SAPUI5 samples)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/micro-chart/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/micro-chart": {"": "page-top", "micro-chart": "page-top", "sapsuiteuimicrochartareamicrochart--sapsuiteuimicrochartbulletmicrochart--sapsuiteuimicrochartcolumnmicrochart--sapsuiteuimicrochartcomparisonmicrochart--sapsuiteuimicrochartdeltamicrochart--sapsuiteuimicrochartharveyballmicrochart--sapsuiteuimicrochartlinemicrochart--sapsuiteuimicrochartradialmicrochart--sapsuiteuimicrochartstackedbarmicrochart": "page-sapsuiteuimicrochartareamicrochart--sapsuiteuimicrochartbulletmicrochart--sapsuiteuimicrochartcolumnmicrochart--sapsuiteuimicrochartcomparisonmicrochart--sapsuiteuimicrochartdeltamicrochart--sapsuiteuimicrochartharveyballmicrochart--sapsuiteuimicrochartlinemicrochart--sapsuiteuimicrochartradialmicrochart--sapsuiteuimicrochartstackedbarmicrochart", "usage": "tab-usage", "intro": "usage-intro", "use-the-micro-chart-if": "usage-use-the-micro-chart-if", "do-not-use-the-micro-chart-if": "usage-do-not-use-the-micro-chart-if", "responsiveness": "usage-responsiveness", "types": "usage-types", "choosing-the-correct-chart-type": "usage-choosing-the-correct-chart-type", "behavior-and-interaction": "usage-behavior-and-interaction", "clicking-optional": "usage-clicking-optional", "no-data-text": "usage-no-data-text", "guidelines": "usage-guidelines", "truncation": "usage-truncation", "no-data-text-1": "usage-no-data-text-1", "resources": "usage-resources", "elements-and-controls": "usage-elements-and-controls", "implementation": "usage-implementation"}, "/design-system/fiori-design-web/v1-154/ui-elements/micro-chart/usage": {"": "tab-usage", "intro": "usage-intro", "usage": "usage-usage", "use-the-micro-chart-if": "usage-use-the-micro-chart-if", "do-not-use-the-micro-chart-if": "usage-do-not-use-the-micro-chart-if", "responsiveness": "usage-responsiveness", "types": "usage-types", "choosing-the-correct-chart-type": "usage-choosing-the-correct-chart-type", "behavior-and-interaction": "usage-behavior-and-interaction", "clicking-optional": "usage-clicking-optional", "no-data-text": "usage-no-data-text", "guidelines": "usage-guidelines", "truncation": "usage-truncation", "no-data-text-1": "usage-no-data-text-1", "resources": "usage-resources", "elements-and-controls": "usage-elements-and-controls", "implementation": "usage-implementation"}} -->
