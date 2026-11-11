# Chart – Semantic Patterns

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/chart-semantic-pattern)

This article explains how to use patterns like dashes, dots or hatches in order to distinguish:                     Actual Values: What values are (solid pattern).                     Projected Values: What values might be (dashed line, hatched areas).                     Reference Values: What values should be (dotted line with empty circles, empty areas).

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/chart-semantic-pattern/usage)

<a id="usage-intro"></a>

## Intro

This article explains how to use patterns like dashes, dots or hatches in order to distinguish:

- **Actual Values**: What values *are* (solid pattern).
- **Projected Values**: What values *might* be (dashed line, hatched areas).
- **Reference Values**: What values *should* be (dotted line with empty circles, empty areas).

<a id="usage-actual-values"></a>

## Actual Values

Actual values register facts that happened in the past and utilize the solid pattern for areas and lines, as illustrated below.

![Line chart with actual values](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/chart-semantic-pattern/media_14c5e08af7a9c2a17d3a6598b6b1656b28b8eb732.png?width=750&format=png&optimize=medium)

*Line chart with actual values*

![Column chart with actual values](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/chart-semantic-pattern/media_11f9e21a8be744507febe7685eaca2065b9d6781a.png?width=750&format=png&optimize=medium)

*Column chart with actual values*

<a id="usage-projected-values"></a>

## Projected Values

Projected values are estimates of what might happen in the future such as a forecast, estimation or prediction. They indicate what the actual values will be in the future, and the projection can be calculated by the system, extrapolated from previous time periods, or entered manually by a user.

Example:

- Revenue forecast calculated from previous months.
- Adjusted revenue forecast that has been manually adjusted based on the current context.
- Cost for projects that are committed, but not yet delivered.

<a id="usage-dashed-line"></a>

### Dashed Line

Use dashed lines to show projected values as illustrated below.

![Line chart with actual and forecast values](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/chart-semantic-pattern/media_159f7fd35faf4a3b46103c51c42e9922028491d5e.png?width=750&format=png&optimize=medium)

*Line chart with actual and forecast values*

A line can change from solid to dashed when the line needs to display actual values followed by projected values. In the example below, the line connecting the last actual value (2015) to the first projected value (2016) is dashed to indicate that the line is a projection.

![Line chart with actual values followed by forecast values](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/chart-semantic-pattern/media_181003a5812b44a5499449a00b904835c873c076e.png?width=750&format=png&optimize=medium)

*Line chart with actual values followed by forecast values*

<a id="usage-hatched-area"></a>

### Hatched Area

Use the hatched pattern in columns and bars to display projected values, as illustrated below.

![Column chart with actual and forecast values](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/chart-semantic-pattern/media_1d11d8563ba53cb1b9a3da0a6ecacc6af0f54e269.png?width=750&format=png&optimize=medium)

*Column chart with actual and forecast values*

![Stacked bar chart with actual and forecast values](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/chart-semantic-pattern/media_11cef6905e677c7e78beb825af146d3f639ed7da7.png?width=750&format=png&optimize=medium)

*Stacked bar chart with actual and forecast values*

A series of columns with the solid pattern can be followed by a series of columns with the hatched pattern when a series displays actual values followed by projected values, as illustrated below.

![Column chart with actual values followed by forecast values](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/chart-semantic-pattern/media_137a7f40756f9b5ad70a2cf87a7cb793ef69a7b9f.png?width=750&format=png&optimize=medium)

*Column chart with actual values followed by forecast values*

![Bullet chart with actual values followed by forecast values](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/chart-semantic-pattern/media_1f95cbf0b443a9e890c1e931a4df14c6c1ec4ae36.png?width=750&format=png&optimize=medium)

*Bullet chart with actual values followed by forecast values*

<a id="usage-reference-values"></a>

## Reference Values

Some values represent a reference for other values (such as a threshold that should be reached or should not be reached) depending on the use case. Here are some examples:

- A target revenue that must be reached.
- An expense budget that should not be exceeded.
- The share price of a competitor to use as a benchmark.
- The number of new customers acquired last year that needs to be exceeded this year.

The bullet chart is the ideal chart to compare values with reference values. The reference value is displayed by the black horizontal lines as illustrated in the chart below.

![Bullet chart with actual and target values](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/chart-semantic-pattern/media_10b77aa59ab534a8d23b7b4a1d958116ab77dfa60.png?width=750&format=png&optimize=medium)

*Bullet chart with actual and target values*

<a id="usage-dotted-line-and-empty-circle"></a>

### Dotted Line and Empty Circle

Reference values displayed as a line should use a dotted line and empty circles for the data points as illustrated below.

![Line chart with actual and target values](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/chart-semantic-pattern/media_1e806e41b2923f745eb5cfd26d75d229557b5350e.png?width=750&format=png&optimize=medium)

*Line chart with actual and target values*

When there are many data points, the circles are automatically hidden, as illustrated below.

![Line chart with plenty of actual and target values](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/chart-semantic-pattern/media_150bf9db045fcb114711c393e83becd6505f7f24f.png?width=750&format=png&optimize=medium)

*Line chart with plenty of actual and target values*

When the chart contains one actual value and one reference value (such as a target), you should use color sapUiChartPaletteSequentialNeutralDark2 for the reference line and the first color from the [qualitative palette](color-palettes.md#usage-qualitative-palette) for the actual value, as illustrated below.

![Colors used in a line chart with actual and target values](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/chart-semantic-pattern/media_1e806e41b2923f745eb5cfd26d75d229557b5350e.png?width=750&format=png&optimize=medium)

*Colors used in a line chart with actual and target values*

When the chart combines a single reference value (such as a target) with multiple actual values, you should use color sapUiChartPaletteSequentialNeutralDark2 for the reference line and colors from the [qualitative palette](color-palettes.md#usage-qualitative-palette) for the actual values, as illustrated below.

![Line chart with one single target value for multiple actual values](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/chart-semantic-pattern/media_1f5fb82182c4b83b3bc3fa166a1983fb945143485.png?width=750&format=png&optimize=medium)

*Line chart with one single target value for multiple actual values*

When the chart contains multiple pairs of actual values and reference values, you should use the same color for each pairs. The pattern will make the difference. Use the first colors of the [qualitative palette](color-palettes.md#usage-qualitative-palette):

sapUiChartPaletteQualitativeHue1, sapUiChartPaletteQualitativeHue2, sapUiChartPaletteQualitativeHue3…

![Line chart with multiple pairs of actual and target values](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/chart-semantic-pattern/media_1fb719bdae1d2639b84f1b2ed089bde635c6ccacf.png?width=750&format=png&optimize=medium)

*Line chart with multiple pairs of actual and target values*

When the reference values and the actual values do not have a direct relationship, you should use colors from the [qualitative palette](color-palettes.md#usage-qualitative-palette) and all the lines should all have different colors, as illustrated below.

![Line chart with multiple actual values and multiple target values](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/chart-semantic-pattern/media_12e966b3b8cbc836d72b55dfe671a41f9158b1f57.png?width=750&format=png&optimize=medium)

*Line chart with multiple actual values and multiple target values*

<a id="usage-empty-area"></a>

### Empty Area

When columns or bars are used to display reference values (such as a target, plan or budget), you should use the empty pattern. You should also use the color sapUiChartPaletteSequentialNeutralDark2 for the reference value and the first color from the [qualitative palette](color-palettes.md#usage-qualitative-palette) for the actual value as illustrated below.

![Column chart with actual values and target values](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/chart-semantic-pattern/media_15958fec1090c8563cc20e626cbcdad2e866722e5.png?width=750&format=png&optimize=medium)

*Column chart with actual values and target values*

When the chart contains a reference value (like a target) for multiple actual values, you should use color sapUiChartPaletteSequentialNeutralDark2 for the reference value and colors from the [qualitative palette](color-palettes.md#usage-qualitative-palette) for the actual values, as illustrated below.

![Column chart with one single target value for multiple actual values](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/chart-semantic-pattern/media_118e34657cef9834cd81c356c621e57e05b5f4fc2.png?width=750&format=png&optimize=medium)

*Column chart with one single target value for multiple actual values*

When the chart contains multiple sets of linked actual values and reference values, you should use the same color for each pairs. The pattern will make the difference. Use the first colors of the qualitative palette: sapUiChartPaletteQualitativeHue1, sapUiChartPaletteQualitativeHue2, sapUiChartPaletteQualitativeHue3…

![Column chart with multiple pairs of actual and target values](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/chart-semantic-pattern/media_176e0ba3b428e5a25632aec8f03a7ec1d3eb0f47d.png?width=750&format=png&optimize=medium)

*Column chart with multiple pairs of actual and target values*

When multiple reference values and multiple actual values do not have a direct relationship, you should use colors from the [qualitative palette](color-palettes.md#usage-qualitative-palette). Columns for the reference values and columns for the actual values should all have different colors, as illustrated below.

![Column char with multiple actual vales and multiple target values](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/chart-semantic-pattern/media_158275889ae6bc9a8e4056805db289fbb2c0d7e64.png?width=750&format=png&optimize=medium)

*Column char with multiple actual vales and multiple target values*

<a id="usage-resources"></a>

## Resources

<a id="usage-elements-and-controls"></a>

#### Elements and Controls

- [Chart](../../../../ui-elements/chart.md#page-top) (guidelines)

<a id="usage-implementation"></a>

#### Implementation

- [Pattern](https://ui5.sap.com/#/sample/sap.viz.sample.Pattern/preview) (SAPUI5 samples)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/chart-semantic-pattern/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/chart-semantic-pattern": {"": "page-top", "chart--semantic-patterns": "page-top", "usage": "tab-usage", "intro": "usage-intro", "actual-values": "usage-actual-values", "projected-values": "usage-projected-values", "dashed-line": "usage-dashed-line", "hatched-area": "usage-hatched-area", "reference-values": "usage-reference-values", "dotted-line-and-empty-circle": "usage-dotted-line-and-empty-circle", "empty-area": "usage-empty-area", "resources": "usage-resources", "elements-and-controls": "usage-elements-and-controls", "implementation": "usage-implementation"}, "/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/chart-semantic-pattern/usage": {"": "tab-usage", "intro": "usage-intro", "actual-values": "usage-actual-values", "projected-values": "usage-projected-values", "dashed-line": "usage-dashed-line", "hatched-area": "usage-hatched-area", "reference-values": "usage-reference-values", "dotted-line-and-empty-circle": "usage-dotted-line-and-empty-circle", "empty-area": "usage-empty-area", "resources": "usage-resources", "elements-and-controls": "usage-elements-and-controls", "implementation": "usage-implementation"}} -->
