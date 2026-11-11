# Analytical Card

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/analytical-card)

The analytical card is used for data visualization. It consists of two areas – a header area (either a standard header or a KPI header) and a chart area with a visual representation of the data.

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/analytical-card/usage)

<a id="usage-intro"></a>

## Intro

The analytical card is used for data visualization. It consists of two areas – a header area (either a standard header or a KPI header) and a chart area with a visual representation of the data. The analytical card is a single object card and does not contain a footer area. It can only be used in the [overview page (OVP)](../page-types/floorplans/overview-page.md#page-top). In the [resizable card layout](../page-types/floorplans/overview-page-ovp/resizable-card-layout-overview-page.md#page-top), users can show more content/insights by resizing the card.

<a id="usage-responsiveness"></a>

## Responsiveness

The analytical card has a uniform horizontal width of either 20 or 25 rem, depending on the screen size. The height is flexible.

The cards can be used in both the [fixed card layouts](../page-types/floorplans/overview-page-ovp/overview-page-fixed-card-layout.md#page-top) and [resizable card layouts](../page-types/floorplans/overview-page-ovp/resizable-card-layout-overview-page.md#page-top). For the fixed card layout, we recommend using a limited number of data points (up to 4\) or series (up to 2). For the [resizable card layout](../page-types/floorplans/overview-page-ovp/resizable-card-layout-overview-page.md), you can add more data points for larger card sizes, but still try to keep the series limited (up to 2).

The VizFrame charts within the cards are fully responsive.

<a id="usage-header-area"></a>

## Header Area

You can use two header types for the analytical card, depending on the use case:

<a id="usage-standard-header"></a>

### Standard Header

- **Title (mandatory):** The title provides the most important information. We recommend using a single-line text, but you can also wrap the title to two lines.
- **Subtitle (optional):** The subtitle can wrap to two lines and gets truncated at the end of the second line. If the subtitle contains multiple qualifiers, separate them with comma. Do not repeat the chart title.

![Standard header](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/analytical-card/media_1cf3b2a03c15829e3870762aff9ba6be554e78852.png?width=750&format=png&optimize=medium)

*Standard header*

<a id="usage-kpi-header"></a>

### KPI Header

- **Title (mandatory):** The title provides the most important information. We recommend using a single-line text, but you can also wrap the title to two lines.
- **Subtitle (mandatory):** The subtitle can wrap to two lines, and gets truncated at the end of the second line. The unit of measure is shown at the end of the subtitle. We therefore recommend keeping the subtitle short and within one line. If the subtitle contains multiple qualifiers, separate them with comma. Do not repeat the chart title.
- **KPI area**, containing the following elements:

  - Trend arrow (optional)
  - KPI value (mandatory): The KPI value uses semantic colors.
  - Percentage symbol (optional)
  - Value selection information (optional): Manually-entered text to provide a better description of the key value (for example, *Number of Products*). Use this element if the sorting information and the filters do not provide enough information to properly describe the value. This text truncates after one line.
  - Sorting information (mandatory): Describes the KPI/value.
  - Filters (optional): Can be modified to show meaningful texts.
  - Target and deviation (both mandatory). Can be relative or absolute values.

![KPI header](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/analytical-card/media_1385047c5712c36592472c031ac5ea32637e38433.png?width=750&format=png&optimize=medium)

*KPI header*

![KPI header](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/analytical-card/media_11091b0c6c46941ac76e29249056cfaaa95b0e798.png?width=750&format=png&optimize=medium)

*KPI header*

<a id="usage-types"></a>

## Types

8 chart types are currently supported by the analytical card:

- [Line](analytical-card.md#usage-line-chart)
- [Bubble](analytical-card.md#usage-bubble-chart)
- [Column](analytical-card.md#usage-column-chart)
- [Stacked column](analytical-card.md#usage-stacked-column-chart)
- [Vertical bullet](analytical-card.md#usage-vertical-bullet-chart)
- [Donut](analytical-card.md#usage-donut-chart)
- [Combined](analytical-card.md)
- [Scatter plot](analytical-card.md#usage-scatter-plot-chart)
- [Waterfall](analytical-card.md#usage-waterfall-chart)

information

For additional information about the different chart types, as well as tips for choosing the correct chart type, see the following articles:

- [Choose the Correct Chart Type](https://www.sap.com/design-system/fiori-design-web/ui-elements/chart-vizframe/choose-the-correct-chart-type)
- [Explore Available Chart Types](https://www.sap.com/design-system/fiori-design-web/ui-elements/chart-vizframe/chart-types)

<a id="usage-line-chart"></a>

### Line Chart

In general, the line chart is the most efficient chart for showing the evolution of a trend over a period of time. You can choose between two line types: linear (default), and spline interpolation.

<a id="usage-line-chart---linear-vs-spline-interpolation"></a>

#### Line Chart \- Linear vs. Spline Interpolation

![Linear line chart](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/analytical-card/media_14014924eecc89e57d9583a8d186250fbed51e851.png?width=750&format=png&optimize=medium)

![Spline line chart](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/analytical-card/media_1be5f49cc7c8d45b0fdbd4437930cf8015816f4fc.png?width=750&format=png&optimize=medium)

- Avoid showing more than four lines on the same card.
- When showing more than one line in the chart, do not use different units. All the lines should use the same unit, such as “EUR”.
- You can use a line chart with both a time axis and another color dimension.

![Line chart with time axis \+ color dimension](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/analytical-card/media_1d3295faa38e8b50249713a4e86b2e577f62f9678.png?width=750&format=png&optimize=medium)

*Line chart with time axis \+ color dimension*

<a id="usage-use-the-line-chart-if"></a>

#### Use the line chart if…

- You want to emphasize the evolution of a trend over a period of time.
- You want to visualize data that has an intrinsic order, such as age, ranges, or ratings (but **excluding time)**.

<a id="usage-do-not-use-the-line-chart-if"></a>

#### Do not use the line chart if…

- You want to emphasize the values themselves. Use a column chart instead.
- The data does not have an intrinsic order.

**Note:** For time series, we recommend using the [time axis](analytical-card.md#usage-time-axis).

![Analytical card with line chart and view switch](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/analytical-card/media_1a0767250e2f2f0002ea300c9fff333afa87d2b44.png?width=750&format=png&optimize=medium)

*Analytical card with line chart and view switch*

<a id="usage-bubble-chart"></a>

### Bubble Chart

A bubble chart displays the correlation between three sets of numerical values. One set is represented by the horizontal axis, another set is represented by the vertical axis, and the third set is encoded in the size of the bubbles.

We recommend showing only one or two series. Because series are represented by specific bubble colors, having too many series/colors can make the chart hard to read.

The sizes of the bubbles are determined by the values in the third data series. The measure that is represented by the bubble size is defined below the chart.

Bubble charts are often used to facilitate the understanding of social, economic, medical, and scientific relationships.

<a id="usage-color"></a>

#### Color

- If the goal is to **isolate outliers** within a cloud of other bubbles, use the same color for all bubbles.
- If the goal is to **group bubbles** that have the same characteristic, use one color per group. *Warning:* Too many colors can make the chart hard to read.
- If the goal is to **compare bubbles** individually, use one color per bubble. Only use this option if there are very few bubbles.

<a id="usage-use-the-bubble-chart-if"></a>

#### Use the bubble chart if…

- You need a rough approximation of the values encoded in the bubble size.
- You want to represent data with three dimensions on a 2D chart.
- You want to compare and show the relationships between labeled/categorized circles using positioning and proportions.
- You want to display the correlation between three sets of numerical values.

<a id="usage-do-not-use-the-bubble-chart-if"></a>

#### Do not use the bubble chart if…

- You need to represent information with only two dimensions.

**Note:** For time series, we recommend using the [time axis](analytical-card.md#usage-time-axis).

![Analytical card with bubble chart](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/analytical-card/media_1bd1d11208d4ef736902c592e455c7375914f7479.png?width=750&format=png&optimize=medium)

*Analytical card with bubble chart*

<a id="usage-column-chart"></a>

### Column Chart

Column charts are used to compare multiple values over time, or values that have an intrinsic order (such as age).

Columns are clustered side-by-side along the horizontal axis and are color-coded by series.

- We recommend using no more than two series and a maximum of four category items.
- If you want to show the trend over time for two series, you can use the line chart with two lines instead of two series of columns.

<a id="usage-use-the-column-chart-if"></a>

#### Use the column chart if…

- Category items represent a time series. The natural orientation for time is from left to right.
- Category items have an intrinsic order (such as age, range, or ranking).
- You want to emphasize the values themselves, rather than the trend.

<a id="usage-do-not-use-the-column-chart-if"></a>

#### Do not use the column chart if…

- Your data is not related to a time category or to a category with an intrinsic order.
- You want to emphasize the trend. In this case, use the line chart instead.

**Note:** For time series, we recommend using the [time axis](analytical-card.md#usage-time-axis).

For more detailed information, see [column chart](column-chart.md#page-top).

![Analytical card with column chart](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/analytical-card/media_1a2fe11f41d612fd0b1107df085dc491e75bc9727.png?width=750&format=png&optimize=medium)

*Analytical card with column chart*

<a id="usage-stacked-column-chart"></a>

### Stacked Column Chart

This type of visualization depicts items stacked on top of one other in columns, with the item categories differentiated by colored bars or strips.

This chart works only for time series and categories with an intrinsic order.

<a id="usage-use-the-stacked-column-chart-if"></a>

#### Use the stacked column chart if…

- You want to display the variation of a sum of measures over a period of time.
- The sum of the values is as important as the individual items.

<a id="usage-do-not-use-the-stacked-column-chart-if"></a>

#### Do not use the stacked column chart if…

- Accuracy or comparisons are of primary importance. In this case, a line graph might be the better option.

**Note:** For time series, we recommend using the [time axis](analytical-card.md#usage-time-axis).

![Analytical card with stacked column chart](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/analytical-card/media_1654f068a4bf8d3936f25f170f422b010970f3e6d.png?width=750&format=png&optimize=medium)

*Analytical card with stacked column chart*

<a id="usage-vertical-bullet-chart"></a>

### Vertical Bullet Chart

The bullet chart is used to compare a primary value to a secondary value over time, or for a category that has an intrinsic order (such as age, range, or ranking).

The bullet chart supports primary values, secondary/comparison values, and additional values. For more information, see [bullet chart](bullet-chart.md#page-top).

<a id="usage-use-the-bullet-chart-if"></a>

#### Use the bullet chart if…

- You want to compare a primary value to a secondary value using a reference point (for example, if you want to compare actual and planned costs per quarter).
- The category items represent a time series. The natural orientation for time is from left to right.
- The category items have an intrinsic order.

<a id="usage-do-not-use-the-bullet-chart-if"></a>

#### Do not use the bullet chart if…

- Your data does not have an intrinsic order.
- You have only one series of data.
- There is no data series that can act as a reference point for the other data series.

![Analytical card with bullet chart](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/analytical-card/media_1c3a08b39d511c81d5229a19f09c1ff80746bd8ee.png?width=750&format=png&optimize=medium)

*Analytical card with bullet chart*

<a id="usage-donut-chart"></a>

### Donut Chart

The donut chart represents parts of a whole, where the whole is always 100%. The data is displayed in rings. Each ring represents a distinct data series.

The donut chart can display absolute values (default) or relative values (%). To make the values easier to read, we recommend showing a maximum of 2 decimal places.

- If *NumberOfFractionalDigits* is not specified in the annotation, the default is to display a single decimal place.
- If *NumberOfFractionalDigits* is specified in the annotation, the chart shows the values with the defined number of decimal places (0, 1, 2, 3, and so on).

We recommend using a maximum of four sections in the donut chart. If there are more than four sections in the chart, you can use an *Other* section, which merges several sections into one. The number of sections included in the *Other* section is mentioned in the legend item.

<a id="usage-use-the-donut-chart-if"></a>

#### Use the donut chart if…

- You want to visualize the part as a percentage of the whole.
- You have one or more category items that you want to plot.

<a id="usage-do-not-use-the-donut-chart-if"></a>

#### Do not use the donut chart if…

- You want to plot negative or zero values.
- You have more than four categories or sections.
- You want to compare data over time. You can use the column chart, line chart, stacked column chart, or bullet chart instead.

**Note:** If you are using donut chart in the [resizable card layout](../page-types/floorplans/overview-page-ovp/resizable-card-layout-overview-page.md#page-top), users will be able to see more of the sections that were grouped in the *Other* section as they increase the size of the card.

![Analytical card with donut chart](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/analytical-card/media_17d7d7eea69bbbe17305a5814e438099f0b658b06.png?width=750&format=png&optimize=medium)

*Analytical card with donut chart*

<a id="usage-combined-column-and-line-chart"></a>

### Combined Column and Line Chart

Combined column and line charts are used to compare two sets of values over time, or for a category that has an intrinsic order (such as age, range, or ranking).

You could also use a column chart or a line chart instead, but using a combined column and line chart is the better choice if you want to clearly distinguish between the two sets of values, or if the values represent different measures, such as revenue and profit.

<a id="usage-use-the-combined-column-and-line-chart-if"></a>

#### Use the combined column and line chart if…

- You want to compare values in different categories.
- You want to give a clear view of which category is higher or lower.
- You want to use more than one measure.

<a id="usage-do-not-use-the-combined-column-and-line-chart-if"></a>

#### Do not use the combined column and line chart if…

- The combination of the data shown in the line and columns is not logical.

**Note:** For time series, we recommend using the [time axis](analytical-card.md#usage-time-axis).

![Analytical card with combined column and line chart](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/analytical-card/media_147e7999354348d7a84297ac32692ba9cd79293fd.png?width=750&format=png&optimize=medium)

*Analytical card with combined column and line chart*

<a id="usage-scatter-plot-chart"></a>

### Scatter Plot Chart

A scatter plot chart displays the correlation between two sets of numerical values. The data is displayed as a set of points plotted on a horizontal and vertical axis.

We recommend showing only one or two series. Because bubbles in a series are color-coded, having too many series/bubbles can make the chart hard to read.

While the scatter plot chart can support different shapes, we recommend that you only use bubbles to make the chart easier to read.

If you need to increase or decrease the size of the bubbles, you can adjust the plotArea.markerSize property. The available range is from “4” to “32”. The default value of the bubbles is “10”.

<a id="usage-use-the-scatter-plot-chart-if"></a>

#### Use the scatter plot chart if…

- You want to show the correlation between two sets of numerical values (for example, the correlation between age and income).

<a id="usage-do-not-use-the-scatter-plot-chart-if"></a>

#### Do not use the scatter plot chart if…

- You want to show the correlation between three sets of numerical values. Use the bubble chart instead.

![Analytical card with scatter plot chart](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/analytical-card/media_128bc90606a9d3a57ed286af113662b5555846b43.png?width=750&format=png&optimize=medium)

*Analytical card with scatter plot chart*

<a id="usage-waterfall-chart"></a>

### Waterfall Chart

A waterfall chart is a form of data visualization that helps users to understand the cumulative effect of a sequence of positive or negative values.

This type of chart is helpful for a variety of different scenarios. For example, it could be used to visualize financial statements or changes in performance, or to navigate data on population, births and deaths.

In the fixed card layout, we recommend showing only the subtotal and total information (up to 4 columns).

The waterfall chart can be used with categorical axis, time axis and semantic colors.

**Use the waterfall chart if…**

- You want to show intermediate totals along the way before showing the final cumulative total.
- You want to show the net value, by breaking down the cumulative effect of positive and negative contributions.

**Do not use the waterfall chart if…**

- You want to compare multiple values over time, or for values that have an intrinsic order (such as age). In this case, use the column chart instead.

**Note:** For time series, we recommend using the [time axis](analytical-card.md#usage-time-axis). Note that totals and subtotals are not supported when using a time axis.

For more information, see [Waterfall Chart](waterfall-chart.md#page-top).

![Analytical card with waterfall chart](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/analytical-card/media_184ff0b84aa8f598aa5cae3d83e5a496e678874ec.png?width=750&format=png&optimize=medium)

*Analytical card with waterfall chart*

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

The entire header area of the card is clickable. From there, the user can navigate to the specific app or view from which the card content originates. If you need to show detailed information about a specific data point, you can use single selection mode. In this case, it is up to the app developer to provide meaningful navigation. For example, clicking a section from the donut chart could lead to an object page that provides more information.

Analytical cards support 3 navigation modes. In all modes, clicking a blank area on the chart does not trigger any actions.

**No navigation**

If navigation is not defined in the identification annotation, clicking the header or the chart does not trigger any actions.

**Data point navigation**

If data point navigation is enabled, navigation within the chart is available only for data points. This is the default behavior: users can navigate from the header and from the individual data points.

For this header and chart navigation, set the navigation property to “dataPointNav”.

**Header navigation**

If you only need to offer header navigation without chart navigation, set the navigation property to “headerNav”.

<a id="usage-guidelines"></a>

## Guidelines

<a id="usage-number-of-data-points"></a>

#### Number of Data Points

There is no technical limitation on the number of data points, but be aware that too many data points can diminish the user experience. For example, if the card is only one column wide, and there is not enough space, the labels for the horizontal axis are displayed at 45°.

With the [resizable card layout](../page-types/floorplans/overview-page-ovp/resizable-card-layout-overview-page.md), you can load more data points when the card is wider than one column.

<a id="usage-chart-title"></a>

#### Chart Title

The chart title is always visible for each chart type. It describes the axes of the chart, and is constructed using the measures and dimensions of the chart. For example, *Revenue by Quarter* indicates that the y-axis represents the revenue, and the x-axis represents the quarters. The title is truncated at the end of the line.

<a id="usage-time-axis"></a>

#### Time Axis

You can use the different chart types with either a time axis or a category axis. We recommend using the time axis when the category items represent a time series. The [time axis](https://www.sap.com/design-system/fiori-design-web/ui-elements/chart-vizframe/chart-time-axis) is more responsive and displays information in a more user-friendly manner than the category axis. Currently, the time axis is supported for the line, column, bubble, waterfall and combination charts.

The time axis has three main advantages:

- It allows you to display dates and times in a responsive manner.
- All the complexity involved with formatting the axis labels is taken care of automatically.
- The physical spacing between the data points accurately represents the time scale, as opposed to being equidistant.

The analytical cards on the overview page automatically use the time axis if the following conditions are met:

- The chart type is “Line”, “Bubble”, “Column”, “Waterfall” or “Combination”.
- The chart is configured with only one dimension.
- The data type of the dimension is either “datetime” or “edm.string”. If the data type is “edm.string”, it must contain the additional annotation in the OData metadata annotation (sap:semantics \= “yearmonthday”).
- If the chart type is “Bubble”, there must be exactly 2 measures.
- If the chart type is “Combination”, there must be at least 2 measures.

<a id="usage-axis-title"></a>

#### Axis Title

The axis titles are always hidden, except in the bubble and scatter plot charts. Where the axis titles are hidden, use the chart title of the analytical card to describe the chart content. For example, *Revenue by Quarter* indicates that the y-axis represents the revenue, and the x-axis represents the quarters.

<a id="usage-axis-scaling"></a>

#### Axis Scaling

There are 3 axis scaling options for line charts, bubble charts, and scatter charts:

- **Default:** The minimum and maximum are calculated from the dataset. 0 is always visible.
- **Adjust scale:** The minimum and maximum are calculated from the dataset. 0 is not always visible.
- **Min-max:** Manually set by the app developer.

<a id="usage-axis-labels"></a>

#### Axis Labels

Try to avoid displaying labels at 45°. Use abbreviations for time periods, such as Jan or Feb for months, or Q1 or Q2 for quarters.

<a id="usage-semantic-patterns"></a>

#### Semantic Patterns

The analytical card supports [semantic patterns](https://www.sap.com/design-system/fiori-design-web/ui-elements/chart-vizframe/chart-semantic-pattern), such as dashes, dots, or hatches, in order to distinguish:

- **Actual values**: What values *are* (solid pattern).
- **Projected values**: What values *might* be (dashed line, hatched areas).

Currently, semantic patterns are supported for the following chart types: line chart, column chart, and vertical bullet chart.

<a id="usage-semantic-colors-based-on-values"></a>

#### Semantic Colors Based on Values

Use semantic coloring based on values when you want to show data points that are positive, neutral, or negative. Based on the defined threshold values, the color of each data point could be red, green, or orange. For more information, see [colors](https://www.sap.com/design-system/fiori-design-web/ui-elements/chart-vizframe/color-palettes).

<a id="usage-legend"></a>

#### Legend

Colors are assigned automatically and cannot be customized.

<a id="usage-view-switch"></a>

#### View Switch

You can use the view switch to offer the user different views of the data on one card. It can be used for filtering, sorting, or grouping (for example, by supplier or material group). The view switch is optional.

<a id="usage-resources"></a>

## Resources

<a id="usage-elements-and-controls-1"></a>

#### Elements and Controls

- [SAP Fiori Element – Overview Page](../page-types/floorplans/overview-page.md#page-top) (guidelines)
- [Time Axis](https://www.sap.com/design-system/fiori-design-web/ui-elements/chart-vizframe/chart-time-axis) (guidelines)

<a id="usage-implementation-1"></a>

#### Implementation

- [Analytical cards](https://ui5.sap.com/#/topic/d7b0b420eccf4d50bfd1b8a75e7a0fed) (developer guide)
- [Time Axis](https://ui5.sap.com/#/entity/sap.viz.ui5.controls.VizFrame/sample/sap.viz.sample.TimeAxis) (SAPUI5 samples)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/analytical-card/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/analytical-card": {"": "page-top", "analytical-card": "page-top", "usage": "tab-usage", "intro": "usage-intro", "responsiveness": "usage-responsiveness", "header-area": "usage-header-area", "standard-header": "usage-standard-header", "kpi-header": "usage-kpi-header", "types": "usage-types", "line-chart": "usage-line-chart", "line-chart---linear-vs-spline-interpolation": "usage-line-chart---linear-vs-spline-interpolation", "use-the-line-chart-if": "usage-use-the-line-chart-if", "do-not-use-the-line-chart-if": "usage-do-not-use-the-line-chart-if", "bubble-chart": "usage-bubble-chart", "color": "usage-color", "use-the-bubble-chart-if": "usage-use-the-bubble-chart-if", "do-not-use-the-bubble-chart-if": "usage-do-not-use-the-bubble-chart-if", "column-chart": "usage-column-chart", "use-the-column-chart-if": "usage-use-the-column-chart-if", "do-not-use-the-column-chart-if": "usage-do-not-use-the-column-chart-if", "stacked-column-chart": "usage-stacked-column-chart", "use-the-stacked-column-chart-if": "usage-use-the-stacked-column-chart-if", "do-not-use-the-stacked-column-chart-if": "usage-do-not-use-the-stacked-column-chart-if", "vertical-bullet-chart": "usage-vertical-bullet-chart", "use-the-bullet-chart-if": "usage-use-the-bullet-chart-if", "do-not-use-the-bullet-chart-if": "usage-do-not-use-the-bullet-chart-if", "donut-chart": "usage-donut-chart", "use-the-donut-chart-if": "usage-use-the-donut-chart-if", "do-not-use-the-donut-chart-if": "usage-do-not-use-the-donut-chart-if", "combined-column-and-line-chart": "usage-combined-column-and-line-chart", "use-the-combined-column-and-line-chart-if": "usage-use-the-combined-column-and-line-chart-if", "do-not-use-the-combined-column-and-line-chart-if": "usage-do-not-use-the-combined-column-and-line-chart-if", "scatter-plot-chart": "usage-scatter-plot-chart", "use-the-scatter-plot-chart-if": "usage-use-the-scatter-plot-chart-if", "do-not-use-the-scatter-plot-chart-if": "usage-do-not-use-the-scatter-plot-chart-if", "waterfall-chart": "usage-waterfall-chart", "behavior-and-interaction": "usage-behavior-and-interaction", "guidelines": "usage-guidelines", "number-of-data-points": "usage-number-of-data-points", "chart-title": "usage-chart-title", "time-axis": "usage-time-axis", "axis-title": "usage-axis-title", "axis-scaling": "usage-axis-scaling", "axis-labels": "usage-axis-labels", "semantic-patterns": "usage-semantic-patterns", "semantic-colors-based-on-values": "usage-semantic-colors-based-on-values", "legend": "usage-legend", "view-switch": "usage-view-switch", "resources": "usage-resources", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/analytical-card/usage": {"": "tab-usage", "intro": "usage-intro", "responsiveness": "usage-responsiveness", "header-area": "usage-header-area", "standard-header": "usage-standard-header", "kpi-header": "usage-kpi-header", "types": "usage-types", "line-chart": "usage-line-chart", "line-chart---linear-vs-spline-interpolation": "usage-line-chart---linear-vs-spline-interpolation", "use-the-line-chart-if": "usage-use-the-line-chart-if", "do-not-use-the-line-chart-if": "usage-do-not-use-the-line-chart-if", "bubble-chart": "usage-bubble-chart", "color": "usage-color", "use-the-bubble-chart-if": "usage-use-the-bubble-chart-if", "do-not-use-the-bubble-chart-if": "usage-do-not-use-the-bubble-chart-if", "column-chart": "usage-column-chart", "use-the-column-chart-if": "usage-use-the-column-chart-if", "do-not-use-the-column-chart-if": "usage-do-not-use-the-column-chart-if", "stacked-column-chart": "usage-stacked-column-chart", "use-the-stacked-column-chart-if": "usage-use-the-stacked-column-chart-if", "do-not-use-the-stacked-column-chart-if": "usage-do-not-use-the-stacked-column-chart-if", "vertical-bullet-chart": "usage-vertical-bullet-chart", "use-the-bullet-chart-if": "usage-use-the-bullet-chart-if", "do-not-use-the-bullet-chart-if": "usage-do-not-use-the-bullet-chart-if", "donut-chart": "usage-donut-chart", "use-the-donut-chart-if": "usage-use-the-donut-chart-if", "do-not-use-the-donut-chart-if": "usage-do-not-use-the-donut-chart-if", "combined-column-and-line-chart": "usage-combined-column-and-line-chart", "use-the-combined-column-and-line-chart-if": "usage-use-the-combined-column-and-line-chart-if", "do-not-use-the-combined-column-and-line-chart-if": "usage-do-not-use-the-combined-column-and-line-chart-if", "scatter-plot-chart": "usage-scatter-plot-chart", "use-the-scatter-plot-chart-if": "usage-use-the-scatter-plot-chart-if", "do-not-use-the-scatter-plot-chart-if": "usage-do-not-use-the-scatter-plot-chart-if", "waterfall-chart": "usage-waterfall-chart", "behavior-and-interaction": "usage-behavior-and-interaction", "guidelines": "usage-guidelines", "number-of-data-points": "usage-number-of-data-points", "chart-title": "usage-chart-title", "time-axis": "usage-time-axis", "axis-title": "usage-axis-title", "axis-scaling": "usage-axis-scaling", "axis-labels": "usage-axis-labels", "semantic-patterns": "usage-semantic-patterns", "semantic-colors-based-on-values": "usage-semantic-colors-based-on-values", "legend": "usage-legend", "view-switch": "usage-view-switch", "resources": "usage-resources", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}} -->
