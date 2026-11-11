# Interactive Bar Chart

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/interactive-bar-chart)

The interactive bar chart is a type of interactive chart used for visual-based filtering in the visual filter bar (VFB) within the analytical list page (ALP).

<a id="page-sapsuiteuimicrochartinteractivebarchart"></a>

#### sap.suite.ui.microchart.InteractiveBarChart

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/interactive-bar-chart/usage)

<a id="usage-intro"></a>

## Intro

The interactive bar chart is a type of [interactive chart](interactive-chart.md#page-top) used for visual-based filtering in the visual filter bar (VFB) within the [analytical list page (ALP)](../page-types/floorplans/analytical-list-page.md#page-top).

It allows the user to filter by categorical data. Depending on how the data is sorted, this would be the biggest or the smallest filter values by measure.

<a id="usage-usage"></a>

## Usage

<a id="usage-use-the-interactive-bar-chart-if"></a>

### Use the interactive bar chart if:

- You want to give the user the possibility to visually filter data in the [analytical list page](../page-types/floorplans/analytical-list-page.md#page-top).
- You want the user to gain insights before filtering large datasets with the visual filter bar.

<a id="usage-do-not-use-the-interactive-bar-chart-if"></a>

### Do not use the interactive bar chart if:

- You want to visualize data without using it for filtering.
- You are not using the visual filter bar.
- You want to visualize data for more complex scenarios. In this case, use the [VizFrame chart](chart.md#page-top) instead.

<a id="usage-responsiveness"></a>

## Responsiveness

The interactive chart is fully responsive and supports both [cozy and compact content density](../foundations/visual/cozy-compact.md#page-top).

<a id="usage-layout"></a>

## Layout

The interactive bar chart consists of two mandatory areas – a filter label and an area containing the measure and visualization of the chart. The control itself does not contain an axis title.

![Interactive bar chart \- Layout](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/interactive-bar-chart/media_1f211dc6f266b5a822c6e4af2cc9f255a15e25796.png?width=750&format=png&optimize=medium)

*Interactive bar chart \- Layout*

<a id="usage-filter-labels"></a>

### Filter Labels

The filter labels are left-aligned and may be truncated if not enough space is available.

<a id="usage-measure-and-visualization"></a>

### Measure and Visualization

The interactive bar chart can display percentage and actual values as a measure but never a mix of both at the same time. Always display measures using one decimal point. Measures should always be visible and never truncated.

The interactive bar chart does not support coloring, and the default color of the bars should not be customized.

Do

![Do: Display measures as actual or percentage values](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/interactive-bar-chart/media_1b7058aa0a508bcefd1d470c38c1dbed878920211.png?width=750&format=png&optimize=medium)

*Do: Display measures as actual or percentage values*

Don't

![Don't: Display a mix of both actual and percentage values](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/interactive-bar-chart/media_13e019cc2ee5cc6dca75bf4f848c01a22be1a28d0.png?width=750&format=png&optimize=medium)

*Don't: Display a mix of both actual and percentage values*

<a id="usage-values"></a>

### Values

The interactive bar chart can display positive, negative, and mixed (positive and negative) measure values.

![Display of positive and negative measures](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/interactive-bar-chart/media_12fcbe22bd3deeab6ed4e8b12eaac936db4910891.png?width=750&format=png&optimize=medium)

*Display of positive and negative measures*

<a id="usage-semantic-colors"></a>

### Semantic Colors

The interactive bar chart supports semantic colors that are shown as color markers. Since interactive charts are used to filter content visually, these markers give users even greater clarity when evaluating the information.

Use semantic colors when you want to make users aware of critical thresholds or categories.

![Example of a semantic color](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/interactive-bar-chart/media_135b375c513371419d6505f670b1ca46a0e304e40.png?width=750&format=png&optimize=medium)

*Example of a semantic color*

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

Selecting and deselecting a bar is toggle-like behavior – if the user clicks a selected bar, it becomes deselected, and vice versa. By default, the interactive bar chart supports multiple selections – the user can select more than one filter value.

![Interactive bar chart \- Interaction](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/interactive-bar-chart/media_1ff03f5e880bd5dfc2a3690a2630579cab5f2cbfb.png?width=750&format=png&optimize=medium)

*Interactive bar chart \- Interaction*

<a id="usage-guidelines"></a>

## Guidelines

Use the interactive bar chart in the visual filter bar if you would like to have a filter for the highest or lowest values of a filter dimension. For example, to filter for the highest or lowest margin, revenue, or cost related to a project.

The interactive bar chart used in the visual filter bar contains a maximum of three filter values with their corresponding measures.

In general:

- Display the measure labels with one decimal point.
- Do not display an axis title.
- Do not display any scrollbars.

<a id="usage-resources"></a>

## Resources

<a id="usage-elements-and-controls-1"></a>

#### Elements and Controls

- [Interactive Chart](interactive-chart.md#page-top) (guidelines)
- [Interactive Line Chart](interactive-line-chart.md#page-top) (guidelines)
- [Interactive Donut Chart](interactive-donut-chart.md#page-top) (guidelines)
- [Analytical List Page](../page-types/floorplans/analytical-list-page.md#page-top) (guidelines)

<a id="usage-implementation-1"></a>

#### Implementation

- [Interactive Bar Chart](https://ui5.sap.com/#/sample/sap.suite.ui.microchart.sample.InteractiveBarChart/preview) (SAPUI5 samples)
- [Interactive Bar Chart](https://ui5.sap.com/#/api/sap.suite.ui.microchart.InteractiveBarChart.html) (SAPUI5 API reference)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/interactive-bar-chart/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/interactive-bar-chart": {"": "page-top", "interactive-bar-chart": "page-top", "sapsuiteuimicrochartinteractivebarchart": "page-sapsuiteuimicrochartinteractivebarchart", "usage": "tab-usage", "intro": "usage-intro", "use-the-interactive-bar-chart-if": "usage-use-the-interactive-bar-chart-if", "do-not-use-the-interactive-bar-chart-if": "usage-do-not-use-the-interactive-bar-chart-if", "responsiveness": "usage-responsiveness", "layout": "usage-layout", "filter-labels": "usage-filter-labels", "measure-and-visualization": "usage-measure-and-visualization", "values": "usage-values", "semantic-colors": "usage-semantic-colors", "behavior-and-interaction": "usage-behavior-and-interaction", "guidelines": "usage-guidelines", "resources": "usage-resources", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/interactive-bar-chart/usage": {"": "tab-usage", "intro": "usage-intro", "usage": "usage-usage", "use-the-interactive-bar-chart-if": "usage-use-the-interactive-bar-chart-if", "do-not-use-the-interactive-bar-chart-if": "usage-do-not-use-the-interactive-bar-chart-if", "responsiveness": "usage-responsiveness", "layout": "usage-layout", "filter-labels": "usage-filter-labels", "measure-and-visualization": "usage-measure-and-visualization", "values": "usage-values", "semantic-colors": "usage-semantic-colors", "behavior-and-interaction": "usage-behavior-and-interaction", "guidelines": "usage-guidelines", "resources": "usage-resources", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}} -->
