# Chart – Distribution

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-distribution)

This page will help you choose an appropriate chart for visualizing how values are distributed within a set.For example: You want to visualize how the number of employees are distributed across different salary ranges, or you want to compare the distribution of salaries across different job levels.

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-distribution/usage)

<a id="usage-intro"></a>

## Intro

This page will help you choose an appropriate chart for visualizing how values are distributed within a set.

For example: You want to visualize how the number of employees are distributed across different salary ranges, or you want to compare the distribution of salaries across different job levels.

<a id="usage-single-distribution"></a>

## Single Distribution

You can use a histogram or a frequency polygon to visualize how values are distributed within one set of values.

<a id="usage-histogram"></a>

### Histogram

A histogram is used to display a number of values distributed across a series of ranges. Histograms are extremely useful for emphasizing the number of values.

The convention for a histogram is to remove the gaps between the bars or columns. However, as this chart is not yet available in SAP Fiori, you can use a classic [column chart](../../../../../ui-elements/column-chart.md#page-top) or bar chart instead.

The chart below shows how the rating of a product is distributed.

![Histogram with vertical bars](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-distribution/media_11f2e64a2949ceeba1cfc58926884bd6f842d7fa5.png?width=750&format=png&optimize=medium)

*Histogram with vertical bars*

If the labels of the ranges are long compared to the width of the chart, it’s better to use horizontal bars as illustrated below. If you follow this advice, you will avoid the undesirable effects that come as a result of displaying the category labels at 45°, making them hard to read and frequently leading to truncation of text.

![Histogram with horizontal bar](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-distribution/media_1054a44262bb6fc171291e9b131e1fe31aefb940d.png?width=750&format=png&optimize=medium)

*Histogram with horizontal bar*

<a id="usage-frequency-polygon"></a>

### Frequency Polygon

If you want to emphasize the shape of the distribution more than the number of values, then use a ‘frequency polygon’ which is really just a [line chart](../../../../../ui-elements/line-chart.md#page-top) that shows the distribution of a frequency of something. The chart below shows how salaries are distributed within a company.

![Frequency polygon](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-distribution/media_17aa563735ecaa2664aec47fa6667e8bed1c00845.png?width=750&format=png&optimize=medium)

*Frequency polygon*

<a id="usage-multiple-distribution"></a>

## Multiple Distribution

You can use a frequency polygon with multiple lines if you want to compare the distribution of multiple sets of values. The chart below compares the distribution of salaries between two countries.

![Frequency polygon with two series](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-distribution/media_1eee43257bfbcf842c1fbaf89d7f3c76f2b125f7a.png?width=750&format=png&optimize=medium)

*Frequency polygon with two series*

You can use a ‘stacked histogram’ if you want to split the distribution into multiple parts, as illustrated below.

![Stacked histogram with two series](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-distribution/media_19d08723fc111140238ac09395289cad9987754a7.png?width=750&format=png&optimize=medium)

*Stacked histogram with two series*

<a id="usage-box-plot"></a>

### Box Plot

The Box plot is an ideal chart if you want to display how a distribution changes over time, or you want to compare many distributions. The example below illustrates a typical box plot with the median including the lower and higher quartiles and the highest and lowest value.

Please note that the box plot is **not yet available** in the SAP Fiori chart library.

![Box plot](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-distribution/media_1565393729db1a2e4229540560acb55a505f86b15.png?width=750&format=png&optimize=medium)

*Box plot*

<a id="usage-resources"></a>

## Resources

<a id="usage-elements-and-controls"></a>

#### Elements and Controls

- [Chart](../../../../../ui-elements/chart.md#page-top) (guidelines)
- [Line Chart](../../../../../ui-elements/line-chart.md#page-top) (guidelines)

<a id="usage-implementation"></a>

#### Implementation

- [Line Chart](https://ui5.sap.com/?demokit_smartlink_example_01_SemanticObjectName#/sample/sap.viz.sample.Line/preview) (SAPUI5 samples)
- [Column Chart](https://ui5.sap.com/?demokit_smartlink_example_01_SemanticObjectName#/sample/sap.viz.sample.Column/preview) (SAPUI5 samples)
- [Stacked Column Chart](https://ui5.sap.com/?demokit_smartlink_example_01_SemanticObjectName#/sample/sap.viz.sample.StackedColumn/preview) (SAPUI5 samples)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-distribution/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-distribution": {"": "page-top", "chart--distribution": "page-top", "usage": "tab-usage", "intro": "usage-intro", "single-distribution": "usage-single-distribution", "histogram": "usage-histogram", "frequency-polygon": "usage-frequency-polygon", "multiple-distribution": "usage-multiple-distribution", "box-plot": "usage-box-plot", "resources": "usage-resources", "elements-and-controls": "usage-elements-and-controls", "implementation": "usage-implementation"}, "/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-distribution/usage": {"": "tab-usage", "intro": "usage-intro", "single-distribution": "usage-single-distribution", "histogram": "usage-histogram", "frequency-polygon": "usage-frequency-polygon", "multiple-distribution": "usage-multiple-distribution", "box-plot": "usage-box-plot", "resources": "usage-resources", "elements-and-controls": "usage-elements-and-controls", "implementation": "usage-implementation"}} -->
