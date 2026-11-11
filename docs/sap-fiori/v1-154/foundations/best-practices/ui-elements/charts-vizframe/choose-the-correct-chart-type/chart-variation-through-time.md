# Chart – Variation Over Time

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-variation-through-time)

This article illustrates the different ways you can visualize changes of measures over time. The exact type of chart depends on the type of change you want to visualize and the number of time periods. Time Category and Time Axis By convention, time is represented horizontally from left to right which means it’s best to use the horizontal axis to represent the time in chart visualizations. We recommend using the time axis which has three main advantages:   It allows you to display dates and times in a responsive manner.  All the complexity involved with formatting the axis labels is automatically taken care of.  The physical spacing between the data points accurately respects the time scale, as opposed to just displaying them equidistantly.  Additional Categories In addition to the time category, there are additional categories that contain an intrinsic order and that that carry the notion of progression or trend. For example, age, time period, or a rating. As such, the rest of this article also applies to these categories. Column or Line Chart?   Use a line chart if you want to emphasise the trend over time. Use a column chart if you want to emphasise the values themselves.  In the figure below, you can see that the trend of the values immediately stands out in the line chart, while we need to make an effort to visualize the trend of the values in the column chart. At the same time, the values can be compared more easily in the column chart.

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-variation-through-time/usage)

<a id="usage-intro"></a>

## Intro

This article illustrates the different ways you can visualize changes of measures over time. The exact type of chart depends on the type of change you want to visualize and the number of time periods.

<a id="usage-time-category-and-time-axis"></a>

### Time Category and Time Axis

By convention, time is represented horizontally from left to right which means it’s best to use the horizontal axis to represent the time in chart visualizations. We recommend using the [time axis](../chart-time-axis.md#page-top) which has three main advantages:

- It allows you to display dates and times in a responsive manner.
- All the complexity involved with formatting the axis labels is automatically taken care of.
- The physical spacing between the data points accurately respects the time scale, as opposed to just displaying them equidistantly.

<a id="usage-additional-categories"></a>

### Additional Categories

In addition to the time category, there are additional categories that contain an intrinsic order and that that carry the notion of progression or trend.

For example, age, time period, or a rating.

As such, the rest of this article also applies to these categories.

<a id="usage-column-or-line-chart"></a>

### Column or Line Chart?

- Use a [line chart](https://www.sap.com/design-system/fiori-design-web/v1-145/ui-elements/line-chart) if you want to emphasise the *trend* over time.
- Use a [column chart](https://www.sap.com/design-system/fiori-design-web/v1-145/ui-elements/column-chart) if you want to emphasise the values themselves.

In the figure below, you can see that the trend of the values immediately stands out in the line chart, while we need to make an effort to visualize the trend of the values in the column chart. At the same time, the values can be compared more easily in the column chart.

![Emphasis on trend](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-variation-through-time/media_10c3f21ac2b6a4c1fa00b955e41fbac8700461a86.png?width=750&format=png&optimize=medium)

*Emphasis on trend*

![Emphasis on values](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-variation-through-time/media_170761fd7d6402188fb2b0ce6e78a7e90e58053f2.png?width=750&format=png&optimize=medium)

*Emphasis on values*

<a id="usage-one-set-of-values"></a>

## One Set of Values

<a id="usage-illustrating-the-trend"></a>

### Illustrating the Trend

As previously stated, the [line chart](../../../../../ui-elements/line-chart.md#page-top) is the best way to illustrate a trend over time.

![Trend over time](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-variation-through-time/media_1f66a611a07f66c31bfcc32b573bbf8b25ad682f4.png?width=750&format=png&optimize=medium)

*Trend over time*

Sometimes it’s difficult to see the global trend when the values vary a lot. In these circumstances you can display a moving average in the same chart as illustrated below. You can see the three month moving average of the total demand of ice cream displayed as a black line. Please note that you should avoid using a straight line to represent the global trend because the inclination depends too much on the start date and end date and is therefore misleading.

![Trend over time with a moving average](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-variation-through-time/media_14f8b59d1d756a79c9919021dd9c09e16b40ed67b.png?width=750&format=png&optimize=medium)

*Trend over time with a moving average*

<a id="usage-variation"></a>

### Variation

If you want to display how closely clustered or spread out a set of data is over time, use a line chart as illustrated below. However, as you can see the values fall within a range of 250M to 350M and the vertical axis begins at zero. This results in a small magnitude (which is not good for appreciating the variation) and a lot of wasted space below the blue value line.

![Variability over time](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-variation-through-time/media_143cb6ae0bbb51af4b4c199523ded3bf93e7db6fa.png?width=750&format=png&optimize=medium)

*Variability over time*

Now look at the chart below where we have altered the scale on the vertical axis (effectively zooming in on it), thereby increasing the magnitude of the line to emphasize the variation. Also note how we’ve started the vertical axis at 200M instead of zero to eliminate the wasted space. You can see how these improvements emphasize the variability and use the available space more effectively.

![Variability over time with a non-zero scale](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-variation-through-time/media_1b7d8e21fe615c5106f63e3f93831f2c867220fea.png?width=750&format=png&optimize=medium)

*Variability over time with a non-zero scale*

<a id="usage-multiple-sets-of-values"></a>

## Multiple Sets of Values

<a id="usage-illustrating-trends-with-multiple-measures"></a>

### Illustrating Trends with Multiple Measures

You can display multiple lines in order to compare the trend of multiple values as illustrated in the chart below.

![Trend for multiple measures](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-variation-through-time/media_1640044bf57e01ef08b73c2ae4d4ec3780edf8b1b.png?width=750&format=png&optimize=medium)

*Trend for multiple measures*

However, you can see that the measures do not have a similar magnitude in the chart below on the left. Not only is it hard to see the trend for the smallest measure (pizza), it is also difficult to compare both trends. Now look at the chart below to the right where we’ve transformed the actual sales figures into percentage figures. You will notice that it’s easier to recognize the trend for pizza, and it’s now much easier to compare trends.

Don't

![Trend for two measures with vastly different orders of magnitude](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-variation-through-time/media_192ebb3137289291dc3f46bc68b86d86cfbb858aa.png?width=750&format=png&optimize=medium)

*Trend for two measures with vastly different orders of magnitude*

Do

![Trend for the same two measures, expressed as a percentage](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-variation-through-time/media_1ce222217c6f1b6d76673adf029faeef123fe118f.png?width=750&format=png&optimize=medium)

*Trend for the same two measures, expressed as a percentage*

<a id="usage-illustrating-trends-with-different-units"></a>

### Illustrating Trends with Different Units

If you want to compare the trend of measures that have different units, it’s best to avoid using a line chart with a dual axis because they confuse the interpretation of the variation of values. It’s better use two separate line values which share the same horizontal axis as illustrated below.

![Trend for two measures with different units](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-variation-through-time/media_116f25fe12572378ab52b8e98b00d066a5a9231d3.png?width=750&format=png&optimize=medium)

*Trend for two measures with different units*

If you cannot display two separate values that share the same horizontal axis as illustrated above, but you have no option other than to display two measures in the same chart, we recommend using a combined column and line chart with a dual axis. In the chart below, the trend for Sales (in units) and the Cost (in USD) are clearly isolated from each other.

![Trend for two measures with different units \- Combined column and line](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-variation-through-time/media_16295824586d917beac02df5d2da3e9b6d1a368cf.png?width=750&format=png&optimize=medium)

*Trend for two measures with different units \- Combined column and line*

<a id="usage-example-of-what-not-to-do"></a>

### Example of What Not To Do

You may be tempted to place two lines in the same chart to show two measures which have different units. However, you can see how confusing this would be in the chart below – the lines overlap, but that has absolutely no meaning and is very misleading.

![Do not display two measures with different units in the same chart](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-variation-through-time/media_12329716cd4d79f8e0dfb5c757996ea2a994aec9f.png?width=750&format=png&optimize=medium)

*Do not display two measures with different units in the same chart*

<a id="usage-combining-trends-actual-plan-budget-and-target"></a>

### Combining Trends: Actual, Plan, Budget and Target

This section describes how to visualize the trend of values while comparing them with reference values such as plan, budget or target. The [bullet chart](../../../../../ui-elements/bullet-chart.md#page-top) below displays actual and target values for four years.

![Trend for actual values](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-variation-through-time/media_158b8faaa44c199b1130f2eda64aaebc882523837.png?width=750&format=png&optimize=medium)

*Trend for actual values*

If you want to mix actual values with values that represent a projection in the future like a forecast or estimation, you can use a hatch pattern as represented below. For more information, see [semantic patterns](../chart-semantic-pattern.md#page-top).

![Trend for actual and forecasted values](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-variation-through-time/media_10d9ac5245055985b45fa46191de396ed48174336.png?width=750&format=png&optimize=medium)

*Trend for actual and forecasted values*

Note that in the [bullet chart](../../../../../ui-elements/bullet-chart.md#page-top) above, the most prominent element is the vertical bar, which represents the actual value or forecast value. This works well if you want to emphasize the actual or forecast. However, if the trend of the target is an important thing to visualize and there are many time periods, it makes more sense to display two lines to represent the trend of the two measures. In the example below, the black dotted line represents the evolution of the target over time.

![Trend for actual and planned values](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-variation-through-time/media_1789f4cb825ccd84465e6512a74bd48b75f8763fb.png?width=750&format=png&optimize=medium)

*Trend for actual and planned values*

<a id="usage-trend-of-deviation"></a>

### Trend of Deviation

If you want to show how the deviation between two measures evolves through the time, please refer to the [deviation](chart-deviation.md#page-top) article (see: time deviation).

<a id="usage-multiple-rates-of-change"></a>

### Multiple Rates of Change

If you want to compare the rate of change of two measures over time, you can use percentages to express the rate of change and start from the initial date of the series. The chart below represents the rate of change of ice cream and the rate of change of pizza displayed in percentage from the original date.

![Rate of change, expressed in %](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-variation-through-time/media_1720a25a9675d5da90ff53df783c5de5d12c13236.png?width=750&format=png&optimize=medium)

*Rate of change, expressed in %*

<a id="usage-sum-of-values"></a>

### Sum of Values

This section shows you how to visualize the variation over time for a sum of values. One solution would be to use a stacked column chart with each measure is stacked on top of each other.

The chart below is used in Sentiment Analysis, which enables product managers to view sentiment information for multiple products by analyzing the number of mentions in social media broken down by how positive, neutral and negative they were. You can see how the sum of the positive, negative and neutral mentions provides a good indication of the “buzz” around each product, independently of how good or bad it was.

However, this approach does *not* make it easy to compare multiple values within a series. You can see how hard it is to see whether the negative mentions have increased or decreased.

![Sum of values over time](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-variation-through-time/media_17333a22a3263bf129e59d0012dd228947664e690.png?width=750&format=png&optimize=medium)

*Sum of values over time*

You can make it easier to compare multiple values within a series by using two [line charts](../../../../../ui-elements/line-chart.md#page-top) stacked on top of each other as illustrated below. The first line chart represents the total number of mentions and the second chart displays one line per type of mention. Now we can see better that the number of negative mentions has decreased.

![Sum of values over time \- Trend for each value](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-variation-through-time/media_16042fecc04fbc246941b8175ab4711c05e81c8ff.png?width=750&format=png&optimize=medium)

*Sum of values over time \- Trend for each value*

<a id="usage-part-to-whole"></a>

### Part to Whole

Check out the [Part to Whole](chart-part-to-whole.md#page-top) article.

<a id="usage-resources"></a>

## Resources

Want to dive deeper? Follow the links below to find out more about related controls, the SAPUI5 implementation, and the visual design.

<a id="usage-elements-and-controls-1"></a>

#### Elements and Controls

- [Chart](https://www.sap.com/design-system/fiori-design-web/v1-145/ui-elements/chart) (guidelines)
- [Time Axis](https://www.sap.com/design-system/fiori-design-web/v1-145/foundations/best-practices/ui-elements/charts-vizframe/chart-time-axis) (guidelines)
- [Chart – Semantic Patterns](https://www.sap.com/design-system/fiori-design-web/v1-145/foundations/best-practices/ui-elements/charts-vizframe/chart-semantic-pattern) (guidelines)
- [Line Chart](https://www.sap.com/design-system/fiori-design-web/v1-145/ui-elements/line-chart) (guidelines)
- [Column Chart](https://www.sap.com/design-system/fiori-design-web/v1-145/ui-elements/column-chart) (guidelines)

<a id="usage-implementation-1"></a>

#### Implementation

- [Time Axis](https://ui5.sap.com/?demokit_smartlink_example_01_SemanticObjectName#/sample/sap.viz.sample.TimeConfig/preview) (SAPUI5 samples)
- [All Charts with Time Axis](https://ui5.sap.com/?demokit_smartlink_example_01_SemanticObjectName#/sample/sap.viz.sample.TimeAxis/preview) (SAPUI5 samples)
- [Line Chart](https://ui5.sap.com/?demokit_smartlink_example_01_SemanticObjectName#/sample/sap.viz.sample.Line/preview) (SAPUI5 samples)
- [Column Chart](https://ui5.sap.com/?demokit_smartlink_example_01_SemanticObjectName#/sample/sap.viz.sample.Column/preview) (SAPUI5 samples)
- [Combined column and line chart](https://ui5.sap.com/?demokit_smartlink_example_01_SemanticObjectName#/sample/sap.viz.sample.CombinedColumnLine/preview) (SAPUI5 samples)
- [Bullet Chart](https://ui5.sap.com/?demokit_smartlink_example_01_SemanticObjectName#/sample/sap.viz.sample.Bullet/preview) (SAPUI5 samples)
- [Patterns](https://ui5.sap.com/?demokit_smartlink_example_01_SemanticObjectName#/sample/sap.viz.sample.Pattern/preview) (SAPUI5 samples)
- [Stacked Column Chart](https://ui5.sap.com/?demokit_smartlink_example_01_SemanticObjectName#/sample/sap.viz.sample.StackedColumn/preview) (SAPUI5 samples)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-variation-through-time/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-variation-through-time": {"": "page-top", "chart--variation-over-time": "page-top", "usage": "tab-usage", "intro": "usage-intro", "time-category-and-time-axis": "usage-time-category-and-time-axis", "additional-categories": "usage-additional-categories", "column-or-line-chart": "usage-column-or-line-chart", "one-set-of-values": "usage-one-set-of-values", "illustrating-the-trend": "usage-illustrating-the-trend", "variation": "usage-variation", "multiple-sets-of-values": "usage-multiple-sets-of-values", "illustrating-trends-with-multiple-measures": "usage-illustrating-trends-with-multiple-measures", "illustrating-trends-with-different-units": "usage-illustrating-trends-with-different-units", "example-of-what-not-to-do": "usage-example-of-what-not-to-do", "combining-trends-actual-plan-budget-and-target": "usage-combining-trends-actual-plan-budget-and-target", "trend-of-deviation": "usage-trend-of-deviation", "multiple-rates-of-change": "usage-multiple-rates-of-change", "sum-of-values": "usage-sum-of-values", "part-to-whole": "usage-part-to-whole", "resources": "usage-resources", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-variation-through-time/usage": {"": "tab-usage", "intro": "usage-intro", "time-category-and-time-axis": "usage-time-category-and-time-axis", "additional-categories": "usage-additional-categories", "column-or-line-chart": "usage-column-or-line-chart", "one-set-of-values": "usage-one-set-of-values", "illustrating-the-trend": "usage-illustrating-the-trend", "variation": "usage-variation", "multiple-sets-of-values": "usage-multiple-sets-of-values", "illustrating-trends-with-multiple-measures": "usage-illustrating-trends-with-multiple-measures", "illustrating-trends-with-different-units": "usage-illustrating-trends-with-different-units", "example-of-what-not-to-do": "usage-example-of-what-not-to-do", "combining-trends-actual-plan-budget-and-target": "usage-combining-trends-actual-plan-budget-and-target", "trend-of-deviation": "usage-trend-of-deviation", "multiple-rates-of-change": "usage-multiple-rates-of-change", "sum-of-values": "usage-sum-of-values", "part-to-whole": "usage-part-to-whole", "resources": "usage-resources", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}} -->
