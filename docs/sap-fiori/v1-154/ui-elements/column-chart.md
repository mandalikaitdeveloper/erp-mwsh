# Column Chart

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/column-chart)

Column charts are used to compare multiple values over time, or values that have an intrinsic order (such as age, ranges, or ratings).

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/column-chart/usage)

<a id="usage-intro"></a>

## Intro

Column charts are used to compare multiple values over time, or values that have an intrinsic order (such as age, ranges, or ratings). The idea is to convey a progression or a trend, which is best represented by showing these values on the horizontal axis.

![Column chart with a time category](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/column-chart/media_1fd9e1261fe0fa5b87da6a98e17a616ddc20fc8e3.png?width=750&format=png&optimize=medium)

*Column chart with a time category*

![Column chart with a category that has an intrinsic order](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/column-chart/media_165abed8dc8fdbd32f1baae258515e1d1631cda47.png?width=750&format=png&optimize=medium)

*Column chart with a category that has an intrinsic order*

<a id="usage-column-chart-vs-bar-chart"></a>

## Column Chart vs. Bar Chart

<a id="usage-use-a-column-chart-if"></a>

### Use a column chart if:

- Category items represent a time series. The natural orientation for time is from left to right.
- Category items have an intrinsic order.

<a id="usage-use-a-bar-chart-if"></a>

### Use a bar chart if:

- Category items do not have an intrinsic order (such as products, projects, or countries).

If you use a column chart for categories that do not have an intrinsic order, there is a high probability that the labels will be displayed at 45°, forcing truncation and making them hard to read. However, this will not happen with a bar chart, as illustrated below.

Do

![Bar chart with labels displayed correctly \- Categories that do not have an intrinsic order](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/column-chart/media_198414c15f5f7c587257de861d5fa168a90264185.png?width=750&format=png&optimize=medium)

*Bar chart with labels displayed correctly \- Categories that do not have an intrinsic order*

Don't

![Column chart with labels at 45° \- Categories that do not have an intrinsic order](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/column-chart/media_127fa1af757b9c6a68160b8debffadee5cf3891e0.png?width=750&format=png&optimize=medium)

*Column chart with labels at 45° \- Categories that do not have an intrinsic order*

<a id="usage-time-axis"></a>

## Time Axis

If the horizontal axis represents time, you can use the [time axis](../foundations/best-practices/ui-elements/charts-vizframe/chart-time-axis.md#page-top).

The time axis has three main advantages:

- It allows you to display dates and times in a responsive manner.
- All the complexity involved with formatting the axis labels is automatically taken care of.
- The physical spacing between the data points accurately represents the time scale, as opposed to being equidistant.

If you do not need the advantages offered by the time axis, you can use a horizontal categorical axis instead.

<a id="usage-labels"></a>

## Labels

When space is limited, the labels are displayed at 45°, making them difficult to read. Here’s how to avoid this:

- First, check that the category has an intrinsic order. If not, consider using a bar chart instead.
- If the category is time-based, use a time axis.
- If it is not possible to use a time axis, the only solution is to abbreviate the labels.

<a id="usage-resources"></a>

## Resources

<a id="usage-elements-and-controls"></a>

#### Elements and Controls

- [Chart](https://www.sap.com/design-system/fiori-design-web/v1-145/ui-elements/chart) (guidelines)
- [Time Axis](../foundations/best-practices/ui-elements/charts-vizframe/chart-time-axis.md#page-top) (guidelines)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/column-chart/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/column-chart": {"": "page-top", "column-chart": "page-top", "usage": "tab-usage", "intro": "usage-intro", "column-chart-vs-bar-chart": "usage-column-chart-vs-bar-chart", "use-a-column-chart-if": "usage-use-a-column-chart-if", "use-a-bar-chart-if": "usage-use-a-bar-chart-if", "time-axis": "usage-time-axis", "labels": "usage-labels", "resources": "usage-resources", "elements-and-controls": "usage-elements-and-controls"}, "/design-system/fiori-design-web/v1-154/ui-elements/column-chart/usage": {"": "tab-usage", "intro": "usage-intro", "column-chart-vs-bar-chart": "usage-column-chart-vs-bar-chart", "use-a-column-chart-if": "usage-use-a-column-chart-if", "use-a-bar-chart-if": "usage-use-a-bar-chart-if", "time-axis": "usage-time-axis", "labels": "usage-labels", "resources": "usage-resources", "elements-and-controls": "usage-elements-and-controls"}} -->
