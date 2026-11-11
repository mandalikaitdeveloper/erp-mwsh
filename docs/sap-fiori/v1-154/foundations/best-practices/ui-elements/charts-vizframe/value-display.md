# Chart – Value Display

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/value-display)

This article describes how value labels are displayed and how to customize them.

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/value-display/usage)

<a id="usage-intro"></a>

## Intro

This article describes how value labels are displayed and how to customize them.

<a id="usage-default-value-display"></a>

## Default Value Display

By default, values of the data points are automatically displayed close to the data point, so that the user does not have to select each point to check its value.

As a general rule:

- Values never overlap.
- Text can be truncated.
- Numeric values are never truncated.

<a id="usage-columns"></a>

### Columns

Values are displayed above the bar.

![Value display in column chart](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/value-display/media_1729761e20e611b7335fc1d69d9863c49a2478ff1.png?width=750&format=png&optimize=medium)

*Value display in column chart*

<a id="usage-stacked-columns"></a>

### Stacked Columns

Values are displayed within each bar.

If the height of the bar is too small so that the bar cannot hold the value itself (bar height \< text height), the text is hidden.

<a id="usage-bars"></a>

### Bars

Values are displayed on the right side of the bars.

![Value display in bar chart](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/value-display/media_125ac46af81bda838c1caae37f39501e2d183fdf0.png?width=750&format=png&optimize=medium)

*Value display in bar chart*

<a id="usage-stacked-bars"></a>

### Stacked Bars

Values are displayed within each bar.

If the width of the bar is too small so that the bar cannot hold the value itself (bar width \< text width), the value is hidden.

<a id="usage-bubbles-with-numeric-values"></a>

### Bubbles with Numeric Values

Values are displayed within the bubbles. If the numeric value does not fit in the bubble, it is hidden.

![Value display in bubble charts](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/value-display/media_1e0c688548f1b23d3e1063c484df8f94cd5e39e0d.png?width=750&format=png&optimize=medium)

*Value display in bubble charts*

<a id="usage-bubbles-with-text"></a>

### Bubbles with Text

Text are displayed within the bubbles. If the text does not fit in the bubble, it is truncated until a minimum of 3 characters. Below 3 characters, the text is hidden.

![Value display in bubble charts](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/value-display/media_1ad229734694336e767c474d0722789bd21903221.png?width=750&format=png&optimize=medium)

*Value display in bubble charts*

<a id="usage-line-chart"></a>

### Line Chart

Values are displayed to avoid overlapping with the line and with the data point. In general, values are displayed above the data point, except when the line has a “V” shape (for example, when the values just before and after are larger than the current value). When the value is displayed above the data point, it can be slightly moved to the left or to the right to avoid overlapping.

![Value display in line charts](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/value-display/media_15a82eeff200b78360425b587edfe5d5967134d74.png?width=750&format=png&optimize=medium)

*Value display in line charts*

<a id="usage-custom-value-display"></a>

## Custom Value Display

If there are too many data points, it is possible to hide all values or to hide some values.

<a id="usage-hide-values-for-a-series-combined-chart"></a>

### Hide Values for a Series (Combined Chart)

When combining a line with bars, avoid displaying values for both series unless you are sure that both series will not overlap. Instead, please only show values for the most important series.

![Combined chart](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/value-display/media_18bca2d2cc2ca6e6e51e66587ad3e1615e12bc63a.png?width=750&format=png&optimize=medium)

*Combined chart*

<a id="usage-hide-values-of-a-series-clustered-bars"></a>

### Hide Values of a Series (Clustered Bars)

In clustered bars, when a series is not the key focus of the chart, it may be better to hide its values.

![Clustered column chart](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/value-display/media_1f6f9a1a17cdfe3d2d544d6007b3c61dbe577437b.png?width=750&format=png&optimize=medium)

*Clustered column chart*

<a id="usage-hide-values-for-a-series-multiple-lines"></a>

### Hide Values for a Series (Multiple Lines)

When multiple lines are displayed in a chart, avoid displaying values for all the lines. This leads to cluttered information. Instead, please show only values for the most important line.

![Line chart with multiple lines](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/value-display/media_1710819a373d954722e999804db9d366003167790.png?width=750&format=png&optimize=medium)

*Line chart with multiple lines*

<a id="usage-hide-values-for-categories"></a>

### Hide Values for Categories

If the focus of the chart is on one specific category and its comparison with other categories, it may be better to hide all the values except the key category.

![Column chart](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/value-display/media_1181232d3f81a07dda6a7b523e6f594a3b743a65c.png?width=750&format=png&optimize=medium)

*Column chart*

<a id="usage-hide-values-based-on-condition-min-max"></a>

### Hide Values Based on Condition (Min, Max)

It is also possible to highlight the first and last values of a series, or the minimum and maximum value of a series.

![Maximum and minimum values are highlighted](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/value-display/media_1c272caa507c2a15dde6d3d0227f90dece39599e3.png?width=750&format=png&optimize=medium)

*Maximum and minimum values are highlighted*

<a id="usage-formatting-values"></a>

## Formatting Values

<a id="usage-quantity-formatters"></a>

### Quantity Formatters

When values use quantity formatters such as short format or percentage, always display the formatters in the data point. For example, display 30M or 12% in the data point.

When appropriate, also show the formatters in the vertical or horizontal axis. For example, the vertical axis will display 10%, 20%, 30%…10%.

![Quantity formatters](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/value-display/media_13261e98a70b977cdcb4f8073785c0e72443e5193.png?width=750&format=png&optimize=medium)

*Quantity formatters*

<a id="usage-locale"></a>

### Locale

Be locale aware: Display numbers in the format corresponding to the user’s locale settings. For that purpose, use SAPUI5 number formatters.

<a id="usage-resources"></a>

## Resources

<a id="usage-elements-and-controls"></a>

#### Elements and Controls

- [Chart](../../../../ui-elements/chart.md#page-top) (guidelines)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/value-display/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/value-display": {"": "page-top", "chart--value-display": "page-top", "usage": "tab-usage", "intro": "usage-intro", "default-value-display": "usage-default-value-display", "columns": "usage-columns", "stacked-columns": "usage-stacked-columns", "bars": "usage-bars", "stacked-bars": "usage-stacked-bars", "bubbles-with-numeric-values": "usage-bubbles-with-numeric-values", "bubbles-with-text": "usage-bubbles-with-text", "line-chart": "usage-line-chart", "custom-value-display": "usage-custom-value-display", "hide-values-for-a-series-combined-chart": "usage-hide-values-for-a-series-combined-chart", "hide-values-of-a-series-clustered-bars": "usage-hide-values-of-a-series-clustered-bars", "hide-values-for-a-series-multiple-lines": "usage-hide-values-for-a-series-multiple-lines", "hide-values-for-categories": "usage-hide-values-for-categories", "hide-values-based-on-condition-min-max": "usage-hide-values-based-on-condition-min-max", "formatting-values": "usage-formatting-values", "quantity-formatters": "usage-quantity-formatters", "locale": "usage-locale", "resources": "usage-resources", "elements-and-controls": "usage-elements-and-controls"}, "/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/value-display/usage": {"": "tab-usage", "intro": "usage-intro", "default-value-display": "usage-default-value-display", "columns": "usage-columns", "stacked-columns": "usage-stacked-columns", "bars": "usage-bars", "stacked-bars": "usage-stacked-bars", "bubbles-with-numeric-values": "usage-bubbles-with-numeric-values", "bubbles-with-text": "usage-bubbles-with-text", "line-chart": "usage-line-chart", "custom-value-display": "usage-custom-value-display", "hide-values-for-a-series-combined-chart": "usage-hide-values-for-a-series-combined-chart", "hide-values-of-a-series-clustered-bars": "usage-hide-values-of-a-series-clustered-bars", "hide-values-for-a-series-multiple-lines": "usage-hide-values-for-a-series-multiple-lines", "hide-values-for-categories": "usage-hide-values-for-categories", "hide-values-based-on-condition-min-max": "usage-hide-values-based-on-condition-min-max", "formatting-values": "usage-formatting-values", "quantity-formatters": "usage-quantity-formatters", "locale": "usage-locale", "resources": "usage-resources", "elements-and-controls": "usage-elements-and-controls"}} -->
