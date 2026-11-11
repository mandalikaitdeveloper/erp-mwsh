# Cumulation (Waterfall Chart)

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/waterfall-chart)

Waterfall charts are used to analyze a cumulative value. They show how the cumulative value changes from an initial state to a final state by representing the accumulation of successive values.

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/waterfall-chart/usage)

<a id="usage-intro"></a>

## Intro

Waterfall charts are used to analyze a cumulative value. They show how the cumulative value changes from an initial state to a final state by representing the accumulation of successive values.

<a id="usage-examples"></a>

### Examples

<a id="usage-profit-and-loss"></a>

#### Profit and Loss

The margin is a cumulative value equal to the sum of all revenues (positive) and all costs (negative).

![Waterfall chart \- Profit and loss](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/waterfall-chart/media_1d444588a5bc8f29e93b49618ebd274d1a48745ab.png?width=750&format=png&optimize=medium)

*Waterfall chart \- Profit and loss*

<a id="usage-inventory-over-time"></a>

#### Inventory over Time

The stock level is equal to the sum of all incoming stocks (positive) and outgoing stocks (negative).

![Waterfall chart \- Stock level over time](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/waterfall-chart/media_133a459efb30c0883ba76e6322596cb027393cd3e.png?width=750&format=png&optimize=medium)

*Waterfall chart \- Stock level over time*

<a id="usage-chart-types"></a>

## Chart Types

The orientation of the waterfall chart (horizontal or vertical) should follow best practices of the business area from which the application is designed.

<a id="usage-waterfall-chart-without-time-dimension"></a>

### Waterfall Chart Without Time Dimension

If the chart does not represent changes over time, use a horizontal waterfall chart with horizontal bars. This way, you will avoid unnecessarily truncating the category labels.

![Horizontal waterfall chart](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/waterfall-chart/media_1d444588a5bc8f29e93b49618ebd274d1a48745ab.png?width=750&format=png&optimize=medium)

*Horizontal waterfall chart*

<a id="usage-waterfall-chart-with-time-dimension"></a>

### Waterfall Chart with Time Dimension

If the chart represents the change of a cumulative value over time, use a vertical waterfall chart with vertical bars, with the horizontal axis representing the temporal dimension.

For the horizontal axis, you can choose between a categorical axis or a time axis:

- Choose a categorical axis if you need to display the total and subtotal. But be aware that the dates might be displayed at a 45° angle in the categorical axis, and that you must manage the localization of the date and time by yourself.

![Horizontal waterfall chart with categorical time axis](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/waterfall-chart/media_133a459efb30c0883ba76e6322596cb027393cd3e.png?width=750&format=png&optimize=medium)

*Horizontal waterfall chart with categorical time axis*

- Choose the [time axis](../foundations/best-practices/ui-elements/charts-vizframe/chart-time-axis.md#page-top) if you do not need to display the total and subtotal. With the time axis, the dates will be correctly displayed in the horizontal axis and correctly localized. Also, with the time axis, the physical spacing between your data points accurately respects the time scale being displayed, as opposed to just rendering all your data points equidistantly.

![Waterfall chart with time axis](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/waterfall-chart/media_106ddc2349b7aeb3bb3b8cec5a607406da7314b09.png?width=750&format=png&optimize=medium)

*Waterfall chart with time axis*

- With the time axis, you can also display multiple measures in the so-called “periodic waterfall chart”. In the periodic waterfall chart, all measures are cumulated for each period.

![Periodic waterfall chart](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/waterfall-chart/media_142ec85d8c3cd847b3430e21d7d5213f810a69753.png?width=750&format=png&optimize=medium)

*Periodic waterfall chart*

<a id="usage-total-and-subtotal"></a>

## Total and Subtotal

warning

Total and subtotal are not supported when using a time axis.

The initial and the final values are usually represented by an entire column starting from the zero axis. An intermediate total can be added.

![Waterfall chart with an intermediate total](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/waterfall-chart/media_10f495ca60a1cb5b8fe80b96c5afbe0931d43f468.png?width=750&format=png&optimize=medium)

*Waterfall chart with an intermediate total*

You can also add intermediate subtotals that are the sum of previous values.

![Waterfall chart with an intermediate subtotal](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/waterfall-chart/media_1e73ebb0c32d0feccbe2f80795d72339b934c176c.png?width=750&format=png&optimize=medium)

*Waterfall chart with an intermediate subtotal*

<a id="usage-colors"></a>

## Colors

<a id="usage-default-colors"></a>

### Default Colors

By default, the chart use three colors based on the following semantic:

- Positive values use a color defined by the property: **plotArea.dataPoint.color.positive**.
- Negative values use a color defined by the property: **plotArea.dataPoint.color.negative**
- Totals use a color defined by the property: **plotArea.dataPoint.color.total**

By default, these three colors are:

- **Blue** (@sapUiChartPaletteSequentialHue1Light1)
- **Orange** (@sapUiChartPaletteSequentialHue2Light1)
- **Gray** (@sapUiChartPaletteSequentialNeutral)

These colors are defined by the [sequential palette](../foundations/best-practices/ui-elements/charts-vizframe/color-palettes.md#usage-sequential-palette), but can be customized.

![Waterfall chart with default colors](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/waterfall-chart/media_1d444588a5bc8f29e93b49618ebd274d1a48745ab.png?width=750&format=png&optimize=medium)

*Waterfall chart with default colors*

<a id="usage-custom-colors"></a>

### Custom Colors

You can customize the colors in two ways:

- Change the colors, or
- Use your own rules.

<a id="usage-changing-colors"></a>

#### Changing Colors

The colors *color.positive, color.negative* and *color.total* can be changed to any color from the chart palette. The chart will use these three colors based on the rules defined above.

**Example:** Positive and negative are blue, and total by gray.

![Waterfall chart with custom colors](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/waterfall-chart/media_168e64efedc54b18e96e84c73a7cabecffecf3a5b.png?width=750&format=png&optimize=medium)

*Waterfall chart with custom colors*

**Example:** Positive are green and negative are red. Total is gray.

![Waterfall chart with semantic colors](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/waterfall-chart/media_180a8b8674907ac869070ae35edd66c898271e56b.png?width=750&format=png&optimize=medium)

*Waterfall chart with semantic colors*

<a id="usage-using-your-own-rules"></a>

#### Using your Own Rules

You can set any color to any bar based on your own rules. To define the rules, use the property **dataPointStyle:rules**.

Use **dataPointStyle:others** to define the colors for all data points that are not covered by the rules. If the color of a data point is not defined, the data point will be displayed with a black color to indicate that no color has been defined.

**Example:** Direct costs and indirect costs use different shades of orange from the sequential palette.

![Waterfall chart with colors based on business rules](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/waterfall-chart/media_11c8b55416135560cc9ca9f3a2ad84a5b6b67015b.png?width=750&format=png&optimize=medium)

*Waterfall chart with colors based on business rules*

<a id="usage-resources"></a>

## Resources

<a id="usage-elements-and-controls"></a>

#### Elements and Controls

- [Chart](chart.md#page-top) (guidelines)
- [Chart – Color Palettes](../foundations/best-practices/ui-elements/charts-vizframe/color-palettes.md#page-top) (guidelines)
- [Chart – Time Axis](../foundations/best-practices/ui-elements/charts-vizframe/chart-time-axis.md#page-top) (guidelines)

<a id="usage-implementation"></a>

#### Implementation

- [Horizontal Waterfall Chart](https://ui5.sap.com/#/sample/sap.viz.sample.Waterfall/preview) (SAPUI5 samples)
- [Vertical Waterfall Chart](https://ui5.sap.com/#/sample/sap.viz.sample.VerticalWaterfall/preview) (SAPUI5 samples)
- [Charts with Time Axis](https://ui5.sap.com/#/sample/sap.viz.sample.TimeAxis/preview) (SAPUI5 samples)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/waterfall-chart/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/waterfall-chart": {"": "page-top", "cumulation-waterfall-chart": "page-top", "usage": "tab-usage", "intro": "usage-intro", "examples": "usage-examples", "profit-and-loss": "usage-profit-and-loss", "inventory-over-time": "usage-inventory-over-time", "chart-types": "usage-chart-types", "waterfall-chart-without-time-dimension": "usage-waterfall-chart-without-time-dimension", "waterfall-chart-with-time-dimension": "usage-waterfall-chart-with-time-dimension", "total-and-subtotal": "usage-total-and-subtotal", "colors": "usage-colors", "default-colors": "usage-default-colors", "custom-colors": "usage-custom-colors", "changing-colors": "usage-changing-colors", "using-your-own-rules": "usage-using-your-own-rules", "resources": "usage-resources", "elements-and-controls": "usage-elements-and-controls", "implementation": "usage-implementation"}, "/design-system/fiori-design-web/v1-154/ui-elements/waterfall-chart/usage": {"": "tab-usage", "intro": "usage-intro", "examples": "usage-examples", "profit-and-loss": "usage-profit-and-loss", "inventory-over-time": "usage-inventory-over-time", "chart-types": "usage-chart-types", "waterfall-chart-without-time-dimension": "usage-waterfall-chart-without-time-dimension", "waterfall-chart-with-time-dimension": "usage-waterfall-chart-with-time-dimension", "total-and-subtotal": "usage-total-and-subtotal", "colors": "usage-colors", "default-colors": "usage-default-colors", "custom-colors": "usage-custom-colors", "changing-colors": "usage-changing-colors", "using-your-own-rules": "usage-using-your-own-rules", "resources": "usage-resources", "elements-and-controls": "usage-elements-and-controls", "implementation": "usage-implementation"}} -->
