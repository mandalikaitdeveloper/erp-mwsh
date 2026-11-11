# Chart – Ranking

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-ranking)

This page will help you choose the correct chart for ranking items based on numeric values. This is useful for identifying category items with the largest or smallest values.

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-ranking/usage)

<a id="usage-intro"></a>

## Intro

This page will help you choose the correct chart for ranking items based on numeric values. This is useful for identifying category items with the largest or smallest values.

<a id="usage-by-category"></a>

## By Category

We recommend using a bar chart to display a list of category items sorted by value (for example, a product ranking by revenue).

In the chart below, it is easy to:

- Understand that the category items are sorted by values.
- Identify the top-ranking countries and the lowest-ranking countries.
- See that all the countries in the middle have values that are very close together.

![Category items ranked by value](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-ranking/media_1e79394d27ee1033acbaa54a61c788ea32b4a4ce3.png?width=750&format=png&optimize=medium)

*Category items ranked by value*

If you’re also interested in seeing how the values are distributed among category items, you can display a reference line that indicates the median.

![Category items ranked by value, with median](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-ranking/media_1efe33006d9cbde5b9e47194f5459c3f5f4714102.png?width=750&format=png&optimize=medium)

*Category items ranked by value, with median*

<a id="usage-bar-chart-vs-column-chart"></a>

### Bar Chart vs. Column Chart

It’s worth noting that you can use a [column chart](../../../../../ui-elements/column-chart.md#page-top) or a bar chart, but if the category is not time-based (or does not have an intrinsic order), **we recommend using a bar chart**. If you follow this advice, you will avoid the undesirable effects that come as a result of displaying the category labels at 45°, which as well as making them hard to read, also often leads to truncation of text. See the example below with the truncated ‘Great Britain’ label.

![Bar chart with nicely displayed labels](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-ranking/media_14d35b092a3ec34bcf46551ff83cf54d29efa23dd.png?width=750&format=png&optimize=medium)

*Bar chart with nicely displayed labels*

![Column chart with truncated labels at 45°](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-ranking/media_1a0b3eca872bb0f23b4f7eed2db3402f7a5b92edf.png?width=750&format=png&optimize=medium)

*Column chart with truncated labels at 45°*

<a id="usage-within-a-hierarchy"></a>

## Within a Hierarchy

You can rank items within groups of the hierarchy.

In the example below, the countries are ranked inside their respective continents which makes it easy to compare each continent *and* each country within each continent.

![Ranked groups inside a hierachy](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-ranking/media_1c429e99ec45945e8bb417ac2fe4d26e766b41727.png?width=750&format=png&optimize=medium)

*Ranked groups inside a hierachy*

<a id="usage-flat-hierarchy"></a>

### Flat Hierarchy

When the hierarchy does not contain many items, you can flatten it and use color to identify the first level of the hierarchy.

In the chart below, you can immediately grasp which top 3 countries have the highest values and that America has the smallest values.

![Ranked items in a flat hierachy](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-ranking/media_190abb8b6a92705d31f4b05b2143a053e08099752.png?width=750&format=png&optimize=medium)

*Ranked items in a flat hierachy*

The chart below is used in the Cash Management app and displays the liquidity forecast by outcome and income. Displaying the outcome and income seperately helps to identify which income and outcome are the biggest.

![Positive and negative items ranked separately](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-ranking/media_14dfd902c68d2296eb4f36bf6d605a736577f5657.png?width=750&format=png&optimize=medium)

*Positive and negative items ranked separately*

<a id="usage-ranking-and-parts-to-whole"></a>

## Ranking and Parts to Whole

If you want to know which items have the biggest values and how much of these items contribute to the total of the values, you can use a Pareto chart which is designed to illustrate the well-known 80%/20% rule (that is, 20% of the items contribute to 80% of the total).

The chart below displays the number of defects by type of defect, and we can see that 80% of the defects come from the first four types of defect.

![Pareto chart](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-ranking/media_150951ee8051b0f0ee642ee08c373a4078f4f3573.png?width=750&format=png&optimize=medium)

*Pareto chart*

<a id="usage-resources"></a>

## Resources

<a id="usage-elements-and-controls"></a>

#### Elements and Controls

- [Chart](../../../../../ui-elements/chart.md#page-top) (guidelines)

<a id="usage-implementation"></a>

#### Implementation

- [Bar Chart](https://ui5.sap.com/?demokit_smartlink_example_01_SemanticObjectName#/sample/sap.viz.sample.Bar/preview) (SAPUI5 samples)
- [Column Chart](https://ui5.sap.com/?demokit_smartlink_example_01_SemanticObjectName#/sample/sap.viz.sample.Column/preview) (SAPUI5 samples)
- [Bar/Column Chart with Hierarchies](https://ui5.sap.com/?demokit_smartlink_example_01_SemanticObjectName#/sample/sap.viz.sample.Hierarchical/preview) (SAPUI5 samples)
- [Negative Values](https://ui5.sap.com/?demokit_smartlink_example_01_SemanticObjectName#/sample/sap.viz.sample.NegativeValues/preview) (SAPUI5 samples)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-ranking/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-ranking": {"": "page-top", "chart--ranking": "page-top", "usage": "tab-usage", "intro": "usage-intro", "by-category": "usage-by-category", "bar-chart-vs-column-chart": "usage-bar-chart-vs-column-chart", "within-a-hierarchy": "usage-within-a-hierarchy", "flat-hierarchy": "usage-flat-hierarchy", "ranking-and-parts-to-whole": "usage-ranking-and-parts-to-whole", "resources": "usage-resources", "elements-and-controls": "usage-elements-and-controls", "implementation": "usage-implementation"}, "/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-ranking/usage": {"": "tab-usage", "intro": "usage-intro", "by-category": "usage-by-category", "bar-chart-vs-column-chart": "usage-bar-chart-vs-column-chart", "within-a-hierarchy": "usage-within-a-hierarchy", "flat-hierarchy": "usage-flat-hierarchy", "ranking-and-parts-to-whole": "usage-ranking-and-parts-to-whole", "resources": "usage-resources", "elements-and-controls": "usage-elements-and-controls", "implementation": "usage-implementation"}} -->
