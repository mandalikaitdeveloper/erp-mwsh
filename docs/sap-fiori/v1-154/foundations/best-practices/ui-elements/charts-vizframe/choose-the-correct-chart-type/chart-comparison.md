# Chart – Comparison

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-comparison)

This page will help you choose the correct chart when you want to compare items that do not need to be displayed in a particular order. This type of comparison is also called nominal comparison, category comparison, or structure analysis. These chart types can be used to compare items such as revenues in a list of products, or transaction volumes in a list of banks. If the items you want to compare have an intrinsic order such as dates, age, or time periods, please see the Chart – Variation Over Time page.

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-comparison/usage)

<a id="usage-intro"></a>

## Intro

This page will help you choose the correct chart when you want to compare items that do not need to be displayed in a particular order. This type of comparison is also called nominal comparison, category comparison, or structure analysis. These chart types can be used to compare items such as revenues in a list of products, or transaction volumes in a list of banks.

If the items you want to compare have an **intrinsic order** such as dates, age, or time periods, please see the [Chart – Variation Over Time](chart-variation-through-time.md#page-top) page.

<a id="usage-one-set-of-values"></a>

## One Set of Values

If you want to compare items based on one type of value, we recommend using a bar chart as shown in the example below.

![Bar chart used for comparison](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-comparison/media_1317d408c6e8a2f0529139aa4a011a2f634dbbd06.png?width=750&format=png&optimize=medium)

*Bar chart used for comparison*

You can make it easy to compare items by ranking them in order of the largest value to the smallest value as illustrated below, or vice versa if you wish. Learn more about ranking on the [Chart – Ranking](chart-ranking.md#page-top) page.

![Countries ranked by value](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-comparison/media_1ac0443b0079c8947df8a2048b396fccb6a55d56f.png?width=750&format=png&optimize=medium)

*Countries ranked by value*

<a id="usage-why-we-recommend-using-a-bar-chart-instead-of-a-column-chart"></a>

### Why we recommend using a bar chart instead of a column chart

It’s worth noting that you can use a [column chart](../../../../../ui-elements/column-chart.md#page-top) or a bar chart, but if you use a bar chart you will avoid the undesirable effects that come as a result of displaying the category labels at 45°, making them hard to read and frequently leading to truncation of text.

![Column chart with truncated labels at 45°](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-comparison/media_18d82c39f1af3021fe6b3c72e2683536be1596b08.png?width=750&format=png&optimize=medium)

*Column chart with truncated labels at 45°*

<a id="usage-hierarchical-categories"></a>

## Hierarchical Categories

You can compare items within groups of the hierarchy.

In the example below, the countries are ranked inside their respective continents which makes it easy to compare each continent *and* each country within each continent.

![Items grouped in hierarchical categories, with items ranked within each category](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-comparison/media_1acea2683565a60c856a06660046888120f77a0fd.png?width=750&format=png&optimize=medium)

*Items grouped in hierarchical categories, with items ranked within each category*

<a id="usage-multiple-sets-of-values"></a>

## Multiple Sets of Values

<a id="usage-compare-values-individually"></a>

### Compare Values Individually

We recommend using a bar chart to compare values within item categories. If one of the values acts as a point of reference, please refer to the section below on comparison with a point of reference.

The chart below compares the revenues of USA and Germany for nine product lines.

![Two sets of values compared in a bar chart](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-comparison/media_14c387263b38eec1ca41321a658babead9fc14af8.png?width=750&format=png&optimize=medium)

*Two sets of values compared in a bar chart*

As previously stated, you can make it easy to compare items by ranking them in order of the largest value to the smallest value as illustrated below, or vice versa if you wish.

In the example below, the ranking allows us to clearly see that the top three products in USA are also the top three products in Germany.

![Two sets of values in a bar chart, ranked by value](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-comparison/media_1625c6536a4e6183395c74c6c03672dc8bf356842.png?width=750&format=png&optimize=medium)

*Two sets of values in a bar chart, ranked by value*

<a id="usage-comparing-with-a-reference-point"></a>

### Comparing with a Reference Point

Sometimes you might want to see how close a value is to reaching or exceeding a reference point. Typical examples of reference points are target, plan and budget. A benchmark or a value from the previous year can also be considered as reference points.

The chart below compares actual and planned costs for four lines of business.

![Actual and planned costs displayed in a bullet chart](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-comparison/media_11a44954c8d30a369e23522c3520b9319d11fc236.png?width=750&format=png&optimize=medium)

*Actual and planned costs displayed in a bullet chart*

<a id="usage-comparing-two-entire-sets-of-values"></a>

### Comparing Two Entire Sets of Values

If you need to compare two entire sets of values, we recommend using two bar charts side by side. You can order the items in one of the datasets in order to better highlight the differences between the two datasets.

In the example below, we can easily see that the margin for ‘Servers’ is much higher than other product lines that have a similar revenue.

![Comparison between two sets of values in bar chart](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-comparison/media_1dc88648eaa45c409e5219f93cd0e8648a6b776b4.png?width=750&format=png&optimize=medium)

*Comparison between two sets of values in bar chart*

If there are many items within categories, you could also use a scatter plot or a bubble chart which are designed to illustrate [correlation](https://www.sap.com/design-system/fiori-design-web/ui-elements/chart-vizframe/choosing-the-correct-chart-type/chart-correlation) between datasets.

<a id="usage-comparing-values-that-have-different-units"></a>

### Comparing Values that have Different Units

If the values being compared have different units, you can either convert the values to a common unit such as the percentage, or you can use multiple charts side by side.

The example below displays two sets of values, the transaction volume and the transaction amount for four banks. With this type of visualization, it’s easy to spot that Bank C is the odd one out when comparing the bars.

![Good example of comparison between two sets of values with different units](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-comparison/media_164df643bc1704ea3c382b8a10a264297d0abf104.png?width=750&format=png&optimize=medium)

*Good example of comparison between two sets of values with different units*

**What Not to do:** Take a look at the chart below. It contains the same information as the two charts above, but with a dual axis. It looks like the Transaction Amounts for Bank C and Bank D are bigger than their Transaction Volumes, but this is meaningless because the axes use completely different scales.

![Bad example of comparison between two sets of values with different units](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-comparison/media_1df41a1ed7f7baab12b2a90d8c062900eca346871.png?width=750&format=png&optimize=medium)

*Bad example of comparison between two sets of values with different units*

<a id="usage-comparing-sum-of-values-stacked-bars"></a>

### Comparing Sum of Values (Stacked Bars)

The following section illustrates how to visualize the sum of values inside *and* across different category items using a stacked chart. In the example below the number of ‘imported successfully’ bank accounts are stacked on top of number of ‘imported with errors’ bank accounts. However, please notice that this approach does *not* make it easy to compare the number of ‘Imported with Errors’.

![Comparison chart showing sum of values in a stacked bar](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-comparison/media_1e00b785f0c915c2a7ebec37f37aa860629b57e0e.png?width=750&format=png&optimize=medium)

*Comparison chart showing sum of values in a stacked bar*

The chart below is used in the *Analyze Sentiments* app which enables product managers to view sentiment information for multiple products by analyzing the number of mentions in social media broken down by how positive, neutral and negative they were. You can see how the sum of the positive, negative and neutral mentions provides a good indication of the “buzz” around each product, independently of how good or bad it was.

![Chart comparing sum of values in a stacked bar](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-comparison/media_1654cecbf6066f40abc70565c8e5853b827967649.png?width=750&format=png&optimize=medium)

*Chart comparing sum of values in a stacked bar*

If you want to see which products received the most mentions overall, as well as the most positive, negative, and neutral mentions, then an ideal solution would be to split this information into four separate charts. However, you need to make sure that the four charts use the same horizontal scale.

In the example below, you can easily see that the product line ‘PDAs \& Organizers’ received a lot of mentions, although a large percentage of them were actually negative.

![Sum of multiple sets of values \- bar chart side by side](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-comparison/media_1692bf986af3969de8286fcc3acecf424e6a1a02a.png?width=750&format=png&optimize=medium)

*Sum of multiple sets of values \- bar chart side by side*

An alternative solution would be to use a table with bars inside each column.

<a id="usage-two-categories"></a>

## Two Categories

You can use bar charts placed side by side if you want to compare values across two categories, such as revenue by products and by region. You do not need to repeat the list of category items on the vertical axis. However, you must make sure that all the charts use the same horizontal scale!

Please be aware that this layout only works well:

- for a limited number of charts (between 2 and 5),
- when vertical scrolling is not required,
- on large screens.

The chart below shows the revenue of each product line for three different regions. You can easily see that the revenue for ‘computer system accessories’ is exceptional high in Asia and you can easily compare values within each business area, although you *cannot* easily compare values between different business areas.

![This chart compares values among two categories and uses few category items](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-comparison/media_161cf21ae4b80e85b3f34edec2a92ce25d68091ee.png?width=750&format=png&optimize=medium)

*This chart compares values among two categories and uses few category items*

<a id="usage-two-categories-containing-many-items"></a>

### Two Categories Containing Many Items

You can use a heatmap if the categories you’re comparing contain many items, and you’re just interested in showing approximate values. The heatmap is a two-dimensional representation of data where values are represented just by color. The heatmap below visualises gross sales of products items by month.

![Heatmap with sequential colors ranked by value](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-comparison/media_1ae26cf0e81bc11074f8dff4633634278b8c72c97.png?width=750&format=png&optimize=medium)

*Heatmap with sequential colors ranked by value*

In the example below, a heatmap is used by an IT department to visualize response times in ms throughout the weekdays and working hours using semantic colors to differentiate between response times.

![Heatmap with sequential colors ranked by value](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-comparison/media_19af77c7064d3864ae9396c263845cf2c4e468730.png?width=750&format=png&optimize=medium)

*Heatmap with sequential colors ranked by value*

If you have a lot of categories, be aware that the heatmap might not render correctly on small devices. This is because all content on the screen will be resized proportionally and the category labels may by hidden due to lack of space.

<a id="usage-three-categories"></a>

## Three Categories

If you want to compare three categories such as product, region and quarter, we recommend displaying multiple charts in a matrix. All you need to do is make sure the charts all use the same scale.

Be aware that this layout only works well:

- with a limited number of charts,
- on large screens

The chart below shows the percentage deviation of actual revenue versus target revenue, by region and product line, for the last four quarters. It’s immediately obvious that the first quarters have frequently fallen below target, and that ‘graphic cards’ did not perform well in all the regions.

![Matrix comparing 3 categories](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-comparison/media_1892f5045620cf96005c32b32d031e9e397d757b9.png?width=750&format=png&optimize=medium)

*Matrix comparing 3 categories*

<a id="usage-resources"></a>

## Resources

<a id="usage-elements-and-controls"></a>

#### Elements and Controls

- [Chart](https://www.sap.com/design-system/fiori-design-web/v1-145/ui-elements/chart) (guidelines)
- [Chart – Variation Over Time](https://www.sap.com/design-system/fiori-design-web/v1-145/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-variation-through-time) (guidelines)

<a id="usage-implementation"></a>

#### Implementation

- [Bar Chart](https://ui5.sap.com/?demokit_smartlink_example_01_SemanticObjectName#/sample/sap.viz.sample.Bar/preview) (SAPUI5 samples)
- [Stacked Bar Chart](https://ui5.sap.com/?demokit_smartlink_example_01_SemanticObjectName#/sample/sap.viz.sample.StackedBar/preview) (SAPUI5 samples)
- [Column Chart](https://ui5.sap.com/?demokit_smartlink_example_01_SemanticObjectName#/sample/sap.viz.sample.Column/preview) (SAPUI5 samples)
- [Bar/Column Chart with Hierarchies](https://ui5.sap.com/?demokit_smartlink_example_01_SemanticObjectName#/sample/sap.viz.sample.Hierarchical/preview) (SAPUI5 samples)
- [Bullet Chart](https://ui5.sap.com/?demokit_smartlink_example_01_SemanticObjectName#/sample/sap.viz.sample.Bullet/preview) (SAPUI5 samples)
- [Scatter Chart](https://ui5.sap.com/?demokit_smartlink_example_01_SemanticObjectName#/sample/sap.viz.sample.Scatter/preview) (SAPUI5 samples)
- [Bubble Chart](https://ui5.sap.com/?demokit_smartlink_example_01_SemanticObjectName#/sample/sap.viz.sample.Bubble/preview) (SAPUI5 samples)
- [Heatmap Chart](https://ui5.sap.com/?demokit_smartlink_example_01_SemanticObjectName#/sample/sap.viz.sample.Heatmap/preview) (SAPUI5 samples)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-comparison/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-comparison": {"": "page-top", "chart--comparison": "page-top", "usage": "tab-usage", "intro": "usage-intro", "one-set-of-values": "usage-one-set-of-values", "why-we-recommend-using-a-bar-chart-instead-of-a-column-chart": "usage-why-we-recommend-using-a-bar-chart-instead-of-a-column-chart", "hierarchical-categories": "usage-hierarchical-categories", "multiple-sets-of-values": "usage-multiple-sets-of-values", "compare-values-individually": "usage-compare-values-individually", "comparing-with-a-reference-point": "usage-comparing-with-a-reference-point", "comparing-two-entire-sets-of-values": "usage-comparing-two-entire-sets-of-values", "comparing-values-that-have-different-units": "usage-comparing-values-that-have-different-units", "comparing-sum-of-values-stacked-bars": "usage-comparing-sum-of-values-stacked-bars", "two-categories": "usage-two-categories", "two-categories-containing-many-items": "usage-two-categories-containing-many-items", "three-categories": "usage-three-categories", "resources": "usage-resources", "elements-and-controls": "usage-elements-and-controls", "implementation": "usage-implementation"}, "/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type/chart-comparison/usage": {"": "tab-usage", "intro": "usage-intro", "one-set-of-values": "usage-one-set-of-values", "why-we-recommend-using-a-bar-chart-instead-of-a-column-chart": "usage-why-we-recommend-using-a-bar-chart-instead-of-a-column-chart", "hierarchical-categories": "usage-hierarchical-categories", "multiple-sets-of-values": "usage-multiple-sets-of-values", "compare-values-individually": "usage-compare-values-individually", "comparing-with-a-reference-point": "usage-comparing-with-a-reference-point", "comparing-two-entire-sets-of-values": "usage-comparing-two-entire-sets-of-values", "comparing-values-that-have-different-units": "usage-comparing-values-that-have-different-units", "comparing-sum-of-values-stacked-bars": "usage-comparing-sum-of-values-stacked-bars", "two-categories": "usage-two-categories", "two-categories-containing-many-items": "usage-two-categories-containing-many-items", "three-categories": "usage-three-categories", "resources": "usage-resources", "elements-and-controls": "usage-elements-and-controls", "implementation": "usage-implementation"}} -->
