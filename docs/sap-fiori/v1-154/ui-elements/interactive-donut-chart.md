# Interactive Donut Chart

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/interactive-donut-chart)

The interactive donut chart is a type of interactive chart used for visual-based filtering in the visual filter bar (VFB) within the analytical list page (ALP).

<a id="page-sapsuiteuimicrochartinteractivedonutchart"></a>

#### sap.suite.ui.microchart.InteractiveDonutChart

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/interactive-donut-chart/usage)

<a id="usage-intro"></a>

## Intro

The interactive donut chart is a type of [interactive chart](interactive-chart.md#page-top) used for visual-based filtering in the visual filter bar (VFB) within the [analytical list page (ALP)](../page-types/floorplans/analytical-list-page.md#page-top).

The interactive donut chart allows the user to filter by parts of a whole – depending on the sorting this would be the biggest or the smallest filter values by measure.

<a id="usage-usage"></a>

## Usage

<a id="usage-use-the-interactive-donut-chart-if"></a>

### Use the interactive donut chart if:

- You want to give the user the possibility to visually filter data in the [analytical list page](../page-types/floorplans/analytical-list-page.md#page-top).
- You want the user to gain insights before filtering large datasets with the visual filter bar.

<a id="usage-do-not-use-the-interactive-donut-chart-if"></a>

### Do not use the interactive donut chart if:

- You want to visualize data without using it for filtering.
- You are not using the visual filter bar.
- You want to visualize data for more complex scenarios. In this case, use the [VizFrame chart](chart.md#page-top) instead.

<a id="usage-responsiveness"></a>

## Responsiveness

The interactive chart is fully responsive and supports both [cozy and compact content density](../foundations/visual/cozy-compact.md#page-top).

<a id="usage-layout"></a>

## Layout

The interactive donut chart consists of two mandatory areas – a visualization and an area containing the filter label and measure of the chart. The control itself doesn’t contain an axis title.

![Interactive donut chart \- Layout](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/interactive-donut-chart/media_10c8876040cce436535875ba3019bee29e997dfb5.png?width=750&format=png&optimize=medium)

*Interactive donut chart \- Layout*

<a id="usage-filter-labels"></a>

### Filter Labels

The filter labels are left-aligned and may be truncated if not enough space is available.

<a id="usage-measure-and-visualization"></a>

### Measure and Visualization

The interactive donut chart can display percentage and actual values as a measure but never a mix of both at the same time. Always display measures using one decimal point. Measures should always be visible and never truncated.

The interactive donut chart does not support coloring, and the default color of the bars should not be customized.

Both areas (visualization and filter label/measure) should be aligned and be displayed at the same height.

The visualization is always displayed on the left side, and should not appear in a different position relative to the labels, such as above or below them.

Do

![Do: Align both areas (visualization and filter label and measure) and show them at the same height](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/interactive-donut-chart/media_14217b0a0bd4ceb4461e318ca11ebefecba167b93.png?width=750&format=png&optimize=medium)

*Do: Align both areas (visualization and filter label and measure) and show them at the same height*

Don't

![Don't: Leave both areas (visualization and filter label and measure) unaligned](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/interactive-donut-chart/media_1c833352a79509c65d3a903786c289c17833f7069.png?width=750&format=png&optimize=medium)

*Don't: Leave both areas (visualization and filter label and measure) unaligned*

<a id="usage-values"></a>

### Values

The interactive donut chart cannot display a mix of positive and negative measure values. It should be used for displaying only positive or only negative values (parts of a whole).

<a id="usage-semantic-colors"></a>

### Semantic Colors

The interactive donut chart supports semantic colors that are shown as color markers. Since interactive charts are used to filter content visually, these markers give users even greater clarity when evaluating the information.

Use semantic colors when you want to make users aware of critical thresholds or categories.

![Example of semantic colors](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/interactive-donut-chart/media_1368609c8c94a84837d32c2bd023e8878937e2f4d.png?width=750&format=png&optimize=medium)

*Example of semantic colors*

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

Selecting and deselecting a section resembles toggle-like behavior. If the user clicks a selected section, it becomes deselected, and vice versa. By default, the interactive donut chart supports multiple selection, allowing the user to select more than one filter value.

![Interactive donut chart \- Interaction](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/interactive-donut-chart/media_10becaaea2fb787f3e576789d5c7a4de8531f48a7.png?width=750&format=png&optimize=medium)

*Interactive donut chart \- Interaction*

<a id="usage-guidelines"></a>

## Guidelines

Use the interactive donut chart in the visual filter bar if you would like to have a filter for the highest or lowest values of a filter dimension. For example, to filter for the highest or lowest margin, revenue, or cost related to a project.

Within the visual filter bar, only the two biggest or smallest values (depending on the sorting order) are shown, while the rest are aggregated into the “Others” section.

In general:

- Display the measure labels using one decimal point.
- Do not display an axis title.
- Do not display any scrollbars.

<a id="usage-resources"></a>

## Resources

<a id="usage-elements-and-controls-1"></a>

#### Elements and Controls

- [Interactive Chart](interactive-chart.md#page-top) (guidelines)
- [Interactive Bar Chart](interactive-bar-chart.md#page-top) (guidelines)
- [Interactive Line Chart](interactive-line-chart.md#page-top) (guidelines)
- [Analytical List Page](../page-types/floorplans/analytical-list-page.md#page-top) (guidelines)

<a id="usage-implementation-1"></a>

#### Implementation

- [Interactive Donut Chart](https://ui5.sap.com/#/sample/sap.suite.ui.microchart.sample.InteractiveDonutChart/preview) (SAPUI5 samples)
- [Interactive Donut Chart](https://ui5.sap.com/#/api/sap.suite.ui.microchart.InteractiveDonutChart.html) (SAPUI5 API reference)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/interactive-donut-chart/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/interactive-donut-chart": {"": "page-top", "interactive-donut-chart": "page-top", "sapsuiteuimicrochartinteractivedonutchart": "page-sapsuiteuimicrochartinteractivedonutchart", "usage": "tab-usage", "intro": "usage-intro", "use-the-interactive-donut-chart-if": "usage-use-the-interactive-donut-chart-if", "do-not-use-the-interactive-donut-chart-if": "usage-do-not-use-the-interactive-donut-chart-if", "responsiveness": "usage-responsiveness", "layout": "usage-layout", "filter-labels": "usage-filter-labels", "measure-and-visualization": "usage-measure-and-visualization", "values": "usage-values", "semantic-colors": "usage-semantic-colors", "behavior-and-interaction": "usage-behavior-and-interaction", "guidelines": "usage-guidelines", "resources": "usage-resources", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/interactive-donut-chart/usage": {"": "tab-usage", "intro": "usage-intro", "usage": "usage-usage", "use-the-interactive-donut-chart-if": "usage-use-the-interactive-donut-chart-if", "do-not-use-the-interactive-donut-chart-if": "usage-do-not-use-the-interactive-donut-chart-if", "responsiveness": "usage-responsiveness", "layout": "usage-layout", "filter-labels": "usage-filter-labels", "measure-and-visualization": "usage-measure-and-visualization", "values": "usage-values", "semantic-colors": "usage-semantic-colors", "behavior-and-interaction": "usage-behavior-and-interaction", "guidelines": "usage-guidelines", "resources": "usage-resources", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}} -->
