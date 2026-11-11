# Interactive Line Chart

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/interactive-line-chart)

The interactive line chart is a type of interactive chart used for visual-based filtering in the visual filter bar (VFB) within the analytical list page (ALP).

<a id="page-sapsuiteuimicrochartinteractivelinechart"></a>

#### sap.suite.ui.microchart.InteractiveLineChart

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/interactive-line-chart/usage)

<a id="usage-intro"></a>

## Intro

The interactive line chart is a type of [interactive chart](interactive-chart.md#page-top) used for visual-based filtering in the visual filter bar (VFB) within the [analytical list page (ALP)](../page-types/floorplans/analytical-list-page.md#page-top).

It allows the user to filter large sets of data by time period. The user can see both the time period and the measure at the same time, where the period is always the horizontal (X) axis of the chart.

<a id="usage-usage"></a>

## Usage

<a id="usage-use-the-interactive-line-chart-if"></a>

### Use the interactive line chart if:

- You want to give the user the possibility to visually filter data in the [analytical list page](../page-types/floorplans/analytical-list-page.md#page-top).
- You want the user to gain insights before filtering large datasets with the visual filter bar.
- You want to measure trends and changes over time when filtering.

<a id="usage-do-not-use-the-interactive-line-chart-if"></a>

### Do not use the interactive line chart if:

- You want to visualize data without using it for filtering.
- You are not using the visual filter bar.
- You have scenarios that do not depict time periods.
- You want to visualize data for more complex scenarios. In this case, use the [VizFrame chart](chart.md#page-top) instead.

<a id="usage-responsiveness"></a>

## Responsiveness

The interactive chart is fully responsive and supports both [cozy and compact content density](../foundations/visual/cozy-compact.md#page-top).

<a id="usage-layout"></a>

## Layout

The interactive line chart consists of two mandatory areas – a filter label and an area containing the measure and visualization of the chart. The control itself doesn’t contain an axis title.

![Interactive line chart \- Layout](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/interactive-line-chart/media_1c264951696f0a9e7f652472d8e7260d8780c0f73.png?width=750&format=png&optimize=medium)

*Interactive line chart \- Layout*

<a id="usage-filter-labels"></a>

### Filter Labels

The filter labels contain the filter criteria and are left-aligned. They may be truncated if not enough space is available. To avoid this, we highly recommend using the [short format](../foundations/best-practices/ui-elements/formatting/formatting-time.md#page-top) for time-related filter labels. For example:

- Year: 2017
- Half Year: H1, H2
- Months: Jan, Feb, Mar, Apr, May, Jun, Jul, Aug, Sep, Oct, Nov, Dec
- Quarters: Q1, Q2, Q3, Q4
- Week: W1-W52
- Weekdays: Mon, Tue, Wed, Thu, Fri, Sat, Sun
- Days: Jan 1, Jan 2 … Dec 31

<a id="usage-measure-and-visualization"></a>

### Measure and Visualization

The interactive line chart can display percentage and actual values as a measure, but never a mix of both at the same time. Always display measures using one decimal point. Measures should always be visible and never truncated.

The interactive line chart does not support coloring, and the default color of the bars should not be customized.

Do

![Do: Display measures in either actual or percentage values](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/interactive-line-chart/media_1bf8e65fe460a873d651eca94ef4ec4374947e6e6.png?width=750&format=png&optimize=medium)

*Do: Display measures in either actual or percentage values*

Don't

![Don't: Display a mix of both actual and percentage values](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/interactive-line-chart/media_1d1b4314d144f701e0cc8222c224c8007a6f9c8de.png?width=750&format=png&optimize=medium)

*Don't: Display a mix of both actual and percentage values*

<a id="usage-values"></a>

### Values

The interactive line chart can display positive, negative and mixed (positive and negative) values.

The time axis line serves as the zero line, which can be displayed accordingly to indicate different relations between the positive and negative values.

![Example: Positive and negative values](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/interactive-line-chart/media_1eb387377808d4ca92c03e420ca8f3a2e767ae714.png?width=750&format=png&optimize=medium)

*Example: Positive and negative values*

<a id="usage-semantic-colors"></a>

### Semantic Colors

The interactive line chart supports semantic colors, which are shown as color dots. Since interactive charts are used to filter content visually, these colors give users even greater clarity when evaluating the information.

Use semantic colors when you want to make users aware of critical thresholds or categories.

![Example: Showing a critical line chart data point using a semantic color](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/interactive-line-chart/media_11ae452b23ed7c638d12fda61fd53129391eaa7e2.png?width=750&format=png&optimize=medium)

*Example: Showing a critical line chart data point using a semantic color*

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

Selecting and deselecting a section resembles toggle-like behavior. If the user clicks on a selected section, it becomes deselected, and vice versa. By default, the interactive line chart supports multiple selection, allowing the user to select more than one filter value.

![Interactive line chart \- Interaction](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/interactive-line-chart/media_109d02cb512c4dc7d100444f6a5b610786154027c.png?width=750&format=png&optimize=medium)

*Interactive line chart \- Interaction*

<a id="usage-guidelines"></a>

## Guidelines

Use the interactive line chart in the visual filter bar if you would like to have a filter for the highest or lowest values of a filter dimension. For example, to filter for the highest or lowest margin, revenue, or cost related to a project.

In the visual filter bar, the interactive line chart only displays the first or last six data points (such as last six days, last six months, and so on).

In general:

- Display the measure labels with one decimal point.
- Do not display an axis title.
- Do not display any scrollbars.

<a id="usage-resources"></a>

## Resources

<a id="usage-elements-and-controls-1"></a>

#### Elements and Controls

- [Interactive Chart](interactive-chart.md#page-top) (guidelines)
- [Interactive Bar Chart](interactive-bar-chart.md#page-top) (guidelines)
- [Interactive Donut Chart](interactive-donut-chart.md#page-top) (guidelines)
- [Analytical List Page](../page-types/floorplans/analytical-list-page.md#page-top) (guidelines)

<a id="usage-implementation-1"></a>

#### Implementation

- [Interactive Line Chart](https://ui5.sap.com/#/sample/sap.suite.ui.microchart.sample.InteractiveLineChart/preview) (SAPUI5 samples)
- [Interactive Line Chart](https://ui5.sap.com/#/api/sap.suite.ui.microchart.InteractiveLineChart.html) (SAPUI5 API reference)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/interactive-line-chart/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/interactive-line-chart": {"": "page-top", "interactive-line-chart": "page-top", "sapsuiteuimicrochartinteractivelinechart": "page-sapsuiteuimicrochartinteractivelinechart", "usage": "tab-usage", "intro": "usage-intro", "use-the-interactive-line-chart-if": "usage-use-the-interactive-line-chart-if", "do-not-use-the-interactive-line-chart-if": "usage-do-not-use-the-interactive-line-chart-if", "responsiveness": "usage-responsiveness", "layout": "usage-layout", "filter-labels": "usage-filter-labels", "measure-and-visualization": "usage-measure-and-visualization", "values": "usage-values", "semantic-colors": "usage-semantic-colors", "behavior-and-interaction": "usage-behavior-and-interaction", "guidelines": "usage-guidelines", "resources": "usage-resources", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/interactive-line-chart/usage": {"": "tab-usage", "intro": "usage-intro", "usage": "usage-usage", "use-the-interactive-line-chart-if": "usage-use-the-interactive-line-chart-if", "do-not-use-the-interactive-line-chart-if": "usage-do-not-use-the-interactive-line-chart-if", "responsiveness": "usage-responsiveness", "layout": "usage-layout", "filter-labels": "usage-filter-labels", "measure-and-visualization": "usage-measure-and-visualization", "values": "usage-values", "semantic-colors": "usage-semantic-colors", "behavior-and-interaction": "usage-behavior-and-interaction", "guidelines": "usage-guidelines", "resources": "usage-resources", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}} -->
