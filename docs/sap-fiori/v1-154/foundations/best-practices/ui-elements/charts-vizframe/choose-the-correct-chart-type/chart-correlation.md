# Chart – Correlation

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-correlation)

This article explains how to visualize the relationship between two or three sets of numerical values, and how these values relate to each other.Scatter charts and bubble charts are the most frequently used charts to visualize a correlation, although using a line chart or bar chart side-by-side is also an acceptable solution.

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-correlation/usage)

<a id="usage-intro"></a>

## Intro

This article explains how to visualize the relationship between two or three sets of numerical values, and how these values relate to each other.

**Scatter charts** and **bubble charts** are the most frequently used charts to visualize a correlation, although using a **[line chart](../../../../../ui-elements/line-chart.md#page-top)** or **bar chart** side-by-side is also an acceptable solution.

<a id="usage-two-datasets"></a>

## Two Datasets

The scatter plot is the most efficient chart to show the correlation between two sets of numerical values. The chart below illustrates the correlation between age and income.

![Correlation with a scatter plot](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-correlation/media_140f3a02bd80901a0a9209a59f6ee876faa5f6e89.png?width=750&format=png&optimize=medium)

*Correlation with a scatter plot*

You can also group all the data points in ranges and display one average value per range, as illustrated below.

![Correlation with a line chart](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-correlation/media_18a6571cd721a604d9e84b3678a83662ea3c4c5c6.png?width=750&format=png&optimize=medium)

*Correlation with a line chart*

<a id="usage-few-items"></a>

### Few Items

When you have a small number of items, you can display the datasets in two sets of bars. This allows you to display the item name just once. Both sets of bars should be sorted by the first set or the second set to make the relationship easily visible by comparing the two shapes.

In the chart below, we can easily see that there is a direct correlation between Revenue and Margin, although ‘Servers’ is an outlier.

![Correlation between 2 sets of values in bar chart](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-correlation/media_110e5602bb14adc5229eaa425a9a472ee35b0bbd5.png?width=750&format=png&optimize=medium)

*Correlation between 2 sets of values in bar chart*

<a id="usage-three-datasets"></a>

## Three Datasets

You can use a bubble chart to show the correlation between three sets of numerical values. One set can be displayed in the horizontal axis, another set can be displayed in the vertical axis, and the third set can be represented by the size of the bubbles.

It’s difficult to precisely compare the size of bubbles. Therefore, it’s better to only use the Bubble chart when you want people to grasp a rough approximation of the values represented by the size of the bubbles.

The bubble chart below shows how the probability of the sales opportunty relates to the estimated close date and the expected revenue which is represented by the size of the bubble. In this context, the sales opportunity bubble usually begins in the bottom right quadrant, and moves to the top left quadrant of the chart over time.

![Correlation with a bubble chart](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-correlation/media_1b65dab79b05e480502b45bfe08b786d2fd6f343d.png?width=750&format=png&optimize=medium)

*Correlation with a bubble chart*

<a id="usage-resources"></a>

## Resources

<a id="usage-elements-and-controls"></a>

#### Elements and Controls

- [Chart](../../../../../ui-elements/chart.md#page-top) (guidelines)
- [Line Chart](../../../../../ui-elements/line-chart.md#page-top) (guidelines)

<a id="usage-implementation"></a>

#### Implementation

- [Scatter Chart](https://ui5.sap.com/?demokit_smartlink_example_01_SemanticObjectName#/sample/sap.viz.sample.Scatter/preview) (SAPUI5 samples)
- [Bubble Chart](https://ui5.sap.com/?demokit_smartlink_example_01_SemanticObjectName#/sample/sap.viz.sample.Bubble/preview) (SAPUI5 samples)
- [Line Chart](https://ui5.sap.com/?demokit_smartlink_example_01_SemanticObjectName#/sample/sap.viz.sample.Line/preview) (SAPUI5 samples)
- [Bar Chart](https://ui5.sap.com/?demokit_smartlink_example_01_SemanticObjectName#/sample/sap.viz.sample.Bar/preview) (SAPUI5 samples)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-correlation/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-correlation": {"": "page-top", "chart--correlation": "page-top", "usage": "tab-usage", "intro": "usage-intro", "two-datasets": "usage-two-datasets", "few-items": "usage-few-items", "three-datasets": "usage-three-datasets", "resources": "usage-resources", "elements-and-controls": "usage-elements-and-controls", "implementation": "usage-implementation"}, "/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-correlation/usage": {"": "tab-usage", "intro": "usage-intro", "two-datasets": "usage-two-datasets", "few-items": "usage-few-items", "three-datasets": "usage-three-datasets", "resources": "usage-resources", "elements-and-controls": "usage-elements-and-controls", "implementation": "usage-implementation"}} -->
