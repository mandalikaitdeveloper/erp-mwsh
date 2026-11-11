# Chart – Deviation

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-deviation)

This article explains how to visualize the deviation (difference or variance) between two measures, such as the difference between the product revenue streams over two years, or the difference between actual expenses and target expenses for different cost centers. The first two sections address deviations within a non-time category. The last two sections are dedicated to time-category. All figures that represent a deviation should include a + or – sign. They can appear in the value axis, close to the data points in the plot area, and in popovers.

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-deviation/usage)

<a id="usage-intro"></a>

## Intro

This article explains how to visualize the deviation (difference or variance) between two measures, such as the difference between the product revenue streams over two years, or the difference between actual expenses and target expenses for different cost centers.

The first two sections address deviations within a non-time category. The last two sections are dedicated to time-category.

All figures that represent a deviation should include a **\+** or **–** sign. They can appear in the value axis, close to the data points in the plot area, and in [popovers](../pop-over.md#page-top).

<a id="usage-deviation-only"></a>

## Deviation Only

This section explains how to visualize the deviation (difference) between two measures, and only the deviation. The chart below shows the difference between the actual cost and budgeted cost for multiple cost centers.

![Bar chart \- Deviation between two measures](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-deviation/media_1fb40387eff29f19b08c93690be2b0e54b1294a5f.png?width=750&format=png&optimize=medium)

*Bar chart \- Deviation between two measures*

<a id="usage-deviation-in-percentage"></a>

### Deviation in Percentage

It’s a good idea to consider whether the actual value can be given as a percentage when displaying a deviation. The chart below displays the same information as the chart above, but the deviation is expressed in percentage.

![Bar chart \- Deviation in percent between 2 measures](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-deviation/media_13e520463e788e1c32e7f2a3f01d4188428618622.png?width=750&format=png&optimize=medium)

*Bar chart \- Deviation in percent between 2 measures*

If the order is not important, you can also rank items to make the values easy to compare, as illustrated below.

![Bar chart \- Ranked deviation in % between 2 measures](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-deviation/media_1ce97866928105a68ea4efb0697ba60a1433785fa.png?width=750&format=png&optimize=medium)

*Bar chart \- Ranked deviation in % between 2 measures*

<a id="usage-deviation-and-measures"></a>

## Deviation and Measures

Sometimes you may want to display two measures and the variance (deviation) between them.

The best way to achieve this is by displaying two charts side-by-side: a [bullet chart](../../../../../ui-elements/bullet-chart.md#page-top) to display the two measures, and a bar chart to display the deviation. Placing the variance (deviation) in a separate chart makes it easy to compare the variance.

The chart below displays the variance between actual expenses and planned expenses for different cost centers and the deviation between them.

![Actual and budget values and their deviations](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-deviation/media_10fc5c02b7b715191feef41db89b6f553b8bb574a.png?width=750&format=png&optimize=medium)

*Actual and budget values and their deviations*

For the same reason mentioned above, you should consider displaying the deviation in percentages as illustrated below:

![Actual and budget values and their deviations in %](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-deviation/media_1c203bd71a707d04c2d9f1fbd5cfa098cc3fa5f84.png?width=750&format=png&optimize=medium)

*Actual and budget values and their deviations in %*

<a id="usage-time-deviation-only"></a>

## Time Deviation Only

This section explains how to show the deviation over time between two measures, and only the deviation. If you want to show the measures as well, please proceed to the the next section called ‘Time Deviation and Measures’.

<a id="usage-focus-on-value"></a>

#### Focus on Value

You can use a [column chart](../../../../../ui-elements/column-chart.md#page-top) when the value of the variance is more important than the trend of the variance.

![Deviation over time in a column chart](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-deviation/media_1d874a8dd6a7f3cb2a7051683288e21884dc481d9.png?width=750&format=png&optimize=medium)

*Deviation over time in a column chart*

<a id="usage-focus-on-trend"></a>

### Focus on Trend

Use a [line chart](../../../../../ui-elements/line-chart.md#page-top) if you want to focus on the trend of the variation, as illustrated below.

![Trend of a deviation over time using actual values](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-deviation/media_1260f177a5f86b9bfabe67ad332e48660aa24a179.png?width=750&format=png&optimize=medium)

*Trend of a deviation over time using actual values*

Sometimes, it’s better to see the deviation as a percentage. In these circumstances, choose one measure as the reference and express the deviation as a percentage of the reference. The chart below contains the same information as the chart above, but with the variation expressed in percentage. You can now see that the deviation in March and June were very high.

![Trend of the deviation over time given as a percentage](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-deviation/media_18eed3b0900f443b8aadc57551d91eb4b08cdcab9.png?width=750&format=png&optimize=medium)

*Trend of the deviation over time given as a percentage*

<a id="usage-time-deviation-and-measures"></a>

## Time Deviation and Measures

If you want to display two measures *and* the deviation in the same visualization, you can use two charts one above the other. And, if the trend of the measures *and* the variation is important, or if there are many data points, you can use two line charts as illustrated below.

![Deviation and measures over time \- Deviation in a line](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-deviation/media_1db44eb90093f1f8f8de5602d54e9e91447e641cd.png?width=750&format=png&optimize=medium)

*Deviation and measures over time \- Deviation in a line*

When the value of the variance is more important than the trend of the variance, you can use a [bullet chart](../../../../../ui-elements/bullet-chart.md#page-top) and a [column chart](../../../../../ui-elements/column-chart.md#page-top) side by side. The chart below displays actual and target values over time, as well as the deviation for each time period.

![Actual and target values over time \- Deviation in columns](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-deviation/media_14fd7101c9327a8ef1621fdcd6408b276af0057bf.png?width=750&format=png&optimize=medium)

*Actual and target values over time \- Deviation in columns*

<a id="usage-not-yet-available"></a>

##

<a id="usage-resources"></a>

## Resources

<a id="usage-elements-and-controls"></a>

#### Elements and Controls

- [Chart](../../../../../ui-elements/chart.md#page-top) (guidelines)
- [Line Chart](../../../../../ui-elements/line-chart.md#page-top) (guidelines)
- [Bullet Chart](../../../../../ui-elements/bullet-chart.md#page-top) (guidelines)
- [Column Chart](../../../../../ui-elements/column-chart.md#page-top) (guidelines)

<a id="usage-implementation"></a>

#### Implementation

- [Bar Chart](https://ui5.sap.com/?demokit_smartlink_example_01_SemanticObjectName#/sample/sap.viz.sample.Bar/preview) (SAPUI5 samples)
- [Bullet Chart](https://ui5.sap.com/?demokit_smartlink_example_01_SemanticObjectName#/sample/sap.viz.sample.VerticalBullet/preview) (SAPUI5 samples)
- [Line Chart](https://ui5.sap.com/?demokit_smartlink_example_01_SemanticObjectName#/sample/sap.viz.sample.Line/preview) (SAPUI5 samples)
- [Negative Values](https://ui5.sap.com/?demokit_smartlink_example_01_SemanticObjectName#/sample/sap.viz.sample.NegativeValues/preview) (SAPUI5 samples)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-deviation/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-deviation": {"": "page-top", "chart--deviation": "page-top", "usage": "tab-usage", "intro": "usage-intro", "deviation-only": "usage-deviation-only", "deviation-in-percentage": "usage-deviation-in-percentage", "deviation-and-measures": "usage-deviation-and-measures", "time-deviation-only": "usage-time-deviation-only", "focus-on-value": "usage-focus-on-value", "focus-on-trend": "usage-focus-on-trend", "time-deviation-and-measures": "usage-time-deviation-and-measures", "not-yet-available": "usage-not-yet-available", "resources": "usage-resources", "elements-and-controls": "usage-elements-and-controls", "implementation": "usage-implementation"}, "/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-deviation/usage": {"": "tab-usage", "intro": "usage-intro", "deviation-only": "usage-deviation-only", "deviation-in-percentage": "usage-deviation-in-percentage", "deviation-and-measures": "usage-deviation-and-measures", "time-deviation-only": "usage-time-deviation-only", "focus-on-value": "usage-focus-on-value", "focus-on-trend": "usage-focus-on-trend", "time-deviation-and-measures": "usage-time-deviation-and-measures", "not-yet-available": "usage-not-yet-available", "resources": "usage-resources", "elements-and-controls": "usage-elements-and-controls", "implementation": "usage-implementation"}} -->
