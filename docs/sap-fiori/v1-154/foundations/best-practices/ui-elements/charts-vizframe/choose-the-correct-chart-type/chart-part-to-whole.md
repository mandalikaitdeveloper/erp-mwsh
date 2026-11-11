# Chart – Part to Whole

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-part-to-whole)

This article explains how to use charts to visualize the different parts of a whole (expressed as a percentage).Example use case: The regional sales revenue contribution shown in comparison to the total sales revenue of a company.

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-part-to-whole/usage)

<a id="usage-intro"></a>

## Intro

This article explains how to use charts to visualize the different parts of a whole (expressed as a percentage).

Example use case: The regional sales revenue contribution shown in comparison to the total sales revenue of a company.

information

For more information about the different charts mentioned in this article, see [chart types](../chart-types.md#page-top).

<a id="usage-bar-charts"></a>

## Bar Charts

When designers think about visualising parts of a whole, they are invariably drawn toward the trusty pie chart. However, in many cases **simple bars** are in fact a far better option because you can:

- Compare parts to each other.
- Display category labels and value labels associated with each part.
- Display multiple values.
- Display small values in a better way.
- Avoid having to use multiple colors and a corresponding legend.

The first chart in this example below represents the cash position by currency.

If the order of the category items is not important, you should rank the items from the biggest value to the lowest value as illustrated below. This makes it easy to compare items and see the highest values and smallest values.

![Part to whole shown using bars](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-part-to-whole/media_12648d45de197bf6cadb9d84dbb6cb83a9d14e0e2.png?width=750&format=png&optimize=medium)

*Part to whole shown using bars*

![Part to whole in bars, ranked by percentage](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-part-to-whole/media_16400157d3b2b4dd4c9e63d89f789cd246aaa1013.png?width=750&format=png&optimize=medium)

*Part to whole in bars, ranked by percentage*

<a id="usage-pie-charts"></a>

## Pie Charts

The pie chart (donut chart) is best used when there are only two or three slices to display, and when it’s not important to immediately have the exact value of each slice. Note that the values are ranked from the largest to the smallest to make reading and comparison easier, although you can use a different order if it’s important in the context of your application.

![Part to whole in a pie chart](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-part-to-whole/media_1881c01db4febd67dc0886b893cbf09e579d25173.png?width=750&format=png&optimize=medium)

*Part to whole in a pie chart*

Pie charts are great to use if you’re primarily interested in seeing how much the largest values compare to the rest in percentage. In the chart below, a company has ten stores, but we are most interested in seeing how much percentage the three biggest stores represent. The rest of the stores have been grouped under a slice called ‘Other’. You can easily see that the first three stores represent approximatively 75-80%.

![Pie chart with a slice “Other”](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-part-to-whole/media_119c7a7845904017625abd324b13ebc649c08d496.png?width=750&format=png&optimize=medium)

*Pie chart with a slice “Other”*

<a id="usage-variations-over-time"></a>

## Variations Over Time

If you want to show how a part to whole evolves over time, you can use a [line chart](../../../../../ui-elements/line-chart.md#page-top), multiple bar charts, or stacked columns. Generally speaking, the line chart is the best solution where you can use one line for each part of the whole as illustrated below.

![Part to whole over time \- Line chart](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-part-to-whole/media_19af449bdb9ad2f63e85bf0204e1519a0ba8c6eb5.png?width=750&format=png&optimize=medium)

*Part to whole over time \- Line chart*

When there are a small number of time periods (between 2 and 4), you can use bar charts side by side as illustrated below. In this example, the chart represents the contribution of six product lines to the total revenue of a company over a period of four years. Because the first chart is ranked by percentage, you can easily identify when the shape of the different parts changes over time. You can see the contribution made by ‘Flat Screen TVs’ has increased over the last two years compared to the other product lines.

![Part to whole over time, with few time periods](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-part-to-whole/media_1060a8162ca4a6be747fdc9939fa5e22d0b03e6c5.png?width=750&format=png&optimize=medium)

*Part to whole over time, with few time periods*

If there are only two parts in the whole, you can use a stacked column as illustrated below. Here the evolution of each part is immediately visible.

![Part to whole over time \- Stacked bar with 2 bars](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-part-to-whole/media_1c62f8f8377085b1c22e4f8b3f93c155fc6431c88.png?width=750&format=png&optimize=medium)

*Part to whole over time \- Stacked bar with 2 bars*

If there are more than two parts in the whole, the first and last values are easy to compare. However, it’s hard to grasp the evolution of parts that exist between the first and last parts. In the chart below the ‘neutral mentions’ are less important so it’s acceptable not to be able to compare them very easily, and only have a rough approximation of their evolution.

![Part to whole over time \- Stacked bar with 3 bars](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-part-to-whole/media_1fbc756c48819e9c7d06b739b2c6af735f32e4552.png?width=750&format=png&optimize=medium)

*Part to whole over time \- Stacked bar with 3 bars*

<a id="usage-comparison"></a>

## Comparison

If you want to compare the composition of a whole between few items, use bar charts side by side. The chart below illustrates the contribution that five product lines make to the total revenue of three sales regions. Note that the first sales region is ranked by percentage, which makes easy to compare the shape of each chart.

![Part to whole comparison between few category items](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-part-to-whole/media_182993cd668298e46a32fd7c170a061ceab0e1fb5.png?width=750&format=png&optimize=medium)

*Part to whole comparison between few category items*

Stacked bars work well when you have only two parts. The chart below is used in the Cash Management app and displays the import status of bank statements for some banks expressed in percentages.

![Part to whole comparison \- 2 parts](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-part-to-whole/media_1775112195d52951f521da9c72ca15e6919c913f6.png?width=750&format=png&optimize=medium)

*Part to whole comparison \- 2 parts*

If there is no reason to display the items in a specific order, you can rank by one of the measures. The chart below contains the same information as the chart above, except now the banks have been ranked according to the successful import rate.

![Part to whole comparison \- 2 ranked parts](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-part-to-whole/media_187cf21029210af5e75b4fd5ebc1908530258fafd.png?width=750&format=png&optimize=medium)

*Part to whole comparison \- 2 ranked parts*

If there are more than two parts in the whole, the first and last values are easy to compare. However, it’s hard to grasp the evolution of parts that exist between the first and last parts.

The chart below displays the revenue contribution made by three sales regions of each for five product lines. In the context of the application, the ‘Asia’ sales region is less important so it’s acceptable not to be able to compare the values very easily, and only have a rough approximation of their evolution. The American sales region is also the most important, so it is displayed first in order to rank the product lines.

![Part to whole comparison \- 3 parts](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-part-to-whole/media_17096613efc3e5e2ceb584680636a66ba3ac75c15.png?width=750&format=png&optimize=medium)

*Part to whole comparison \- 3 parts*

If you want to know which items have the biggest values and how many of these items contribute to the total of the values, you can use a Pareto chart which is designed to illustrate the well-known 80%/20% rule. That is, 20% of the items contribute to 80% of the total.

The chart below displays the number of defects by type of defect, and we can see that 80% of the defects come from the first four types of defect.

![Part to whole \- Pareto chart](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-part-to-whole/media_10ea90ffa4a16774f30a9cbc2643983f350cca82c.png?width=750&format=png&optimize=medium)

*Part to whole \- Pareto chart*

<a id="usage-tree-map"></a>

##

<a id="usage-resources"></a>

## Resources

<a id="usage-elements-and-controls"></a>

#### Elements and Controls

- [Chart](../../../../../ui-elements/chart.md#page-top) (guidelines)
- [Line Chart](../../../../../ui-elements/line-chart.md#page-top) (guidelines)

<a id="usage-implementation"></a>

#### Implementation

- [Bar Chart](https://ui5.sap.com/?demokit_smartlink_example_01_SemanticObjectName#/sample/sap.viz.sample.Bar/preview) (SAPUI5 samples)
- [Stacked Bar Chart](https://ui5.sap.com/?demokit_smartlink_example_01_SemanticObjectName#/sample/sap.viz.sample.StackedBar/preview) (SAPUI5 samples)
- [Pie Chart](https://ui5.sap.com/?demokit_smartlink_example_01_SemanticObjectName#/sample/sap.viz.sample.Pie/preview) (SAPUI5 samples)
- [Stacked Column Chart](https://ui5.sap.com/?demokit_smartlink_example_01_SemanticObjectName#/sample/sap.viz.sample.StackedColumn/preview) (SAPUI5 samples)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-part-to-whole/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-part-to-whole": {"": "page-top", "chart--part-to-whole": "page-top", "usage": "tab-usage", "intro": "usage-intro", "bar-charts": "usage-bar-charts", "pie-charts": "usage-pie-charts", "variations-over-time": "usage-variations-over-time", "comparison": "usage-comparison", "tree-map": "usage-tree-map", "resources": "usage-resources", "elements-and-controls": "usage-elements-and-controls", "implementation": "usage-implementation"}, "/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-part-to-whole/usage": {"": "tab-usage", "intro": "usage-intro", "bar-charts": "usage-bar-charts", "pie-charts": "usage-pie-charts", "variations-over-time": "usage-variations-over-time", "comparison": "usage-comparison", "tree-map": "usage-tree-map", "resources": "usage-resources", "elements-and-controls": "usage-elements-and-controls", "implementation": "usage-implementation"}} -->
