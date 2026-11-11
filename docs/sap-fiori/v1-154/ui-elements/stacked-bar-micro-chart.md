# Stacked Bar Micro Chart

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/stacked-bar-micro-chart)

The stacked bar micro chart is designed to be embedded into a list, table, or object page header as a way to represent related values atop one another in order to visualize the single values as part of a whole.

<a id="page-sapsuiteuimicrochartstackedbarmicrochart"></a>

#### sap.suite.ui.microchart.StackedBarMicroChart

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/stacked-bar-micro-chart/usage)

<a id="usage-intro"></a>

## Intro

The stacked bar micro chart is designed to be embedded into a [list](list-overview.md#page-top), [table](../foundations/best-practices/ui-elements/tables/table-overview.md#page-top), or [object page header](../page-types/floorplans/object-page.md#usage-dynamic-page-header-mandatory) as a way to represent related values atop one another in order to visualize the single values as part of a whole. These values can be displayed in two different ways:

<a id="usage-percentage-compared-to-100"></a>

#### Percentage compared to 100%

- Use percentage values if your goal is to see each value in the composition as a percentage of the whole. In this case, the sum of the bars is always 100%.

![Percentage values (without labels)](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/stacked-bar-micro-chart/media_1f6e1797ce8f968c47f0a4352e9acde73b4c4c4f2.png?width=750&format=png&optimize=medium)

*Percentage values (without labels)*

<a id="usage-values-compared-to-a-maximum-value"></a>

#### Values compared to a maximum value

- Use this option in a [list](list-overview.md#page-top) or [table](../foundations/best-practices/ui-elements/tables/table-overview.md#page-top) if your goal is to compare the sum of the values to a maximum value (for example, the maximum of all data shown in the list or table), whilst still displaying the relative value of each to its local maximum.

![Absolute values (without labels)](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/stacked-bar-micro-chart/media_1cd783635744c522bdf2e8f29e95d6fe054dad365.png?width=750&format=png&optimize=medium)

*Absolute values (without labels)*

Please note: The stacked bar micro chart does not support negative values.

<a id="usage-usage"></a>

## Usage

<a id="usage-use-the-stacked-bar-micro-chart-if"></a>

### Use the stacked bar micro chart if:

- You want to visualize a part-to-whole relationship embedded in a list or [table](../foundations/best-practices/ui-elements/tables/table-overview.md#page-top), with all the features described above.

![Chart embedded in a table \- Percentage values (without labels)](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/stacked-bar-micro-chart/media_1f6e1797ce8f968c47f0a4352e9acde73b4c4c4f2.png?width=750&format=png&optimize=medium)

*Chart embedded in a table \- Percentage values (without labels)*

![Chart embedded in a table \- Absolute values (without labels)](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/stacked-bar-micro-chart/media_1cd783635744c522bdf2e8f29e95d6fe054dad365.png?width=750&format=png&optimize=medium)

*Chart embedded in a table \- Absolute values (without labels)*

- You want to visualize a part-to-whole relationship in an [object page header](https://www.sap.com/internal/fiori-design-web/snapping-header/), with all the features described above.

Also consider using a [Harvey Ball micro chart](harvey-ball-micro-chart.md#page-top) as an alternative visualization for a part-to-whole relationship.

![Chart embedded in an object header \- Percentage values (with labels)](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/stacked-bar-micro-chart/media_1784279e9a263b837be2cc34103b0ee71094e03fa.jpg?width=750&format=jpg&optimize=medium)

*Chart embedded in an object header \- Percentage values (with labels)*

![Chart embedded in an object header \- Absolute values (with labels)](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/stacked-bar-micro-chart/media_1e1e77573587a4a343eb44a16d4975f1542d6a1e7.jpg?width=750&format=jpg&optimize=medium)

*Chart embedded in an object header \- Absolute values (with labels)*

<a id="usage-do-not-use-the-stacked-bar-micro-chart-if"></a>

### Do not use the stacked bar micro chart if:

- You want to visualize a part-to-whole relationship on a SAP Fiori tile. The stacked bar micro chart is not designed to be embedded into an SAP Fiori [tile](tile.md#page-top) and is therefore not supported. Consider using a [Harvey Ball micro chart](harvey-ball-micro-chart.md#page-top) instead.

<a id="usage-responsiveness"></a>

## Responsiveness

The stacked bar micro chart is fully responsive. The size adjusts dynamically based on the dimensions of the parent container. In addition, there are also four fixed sizes – L, M, S and XS. Each fixed size is a snapshot of the fully responsive micro chart for specific dimensions.

![Stacked bar micro chart \- Size L](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/stacked-bar-micro-chart/media_1c32eef74bb2290201ab3b025805d54131b3e86f4.png?width=750&format=png&optimize=medium)

*Stacked bar micro chart \- Size L*

![Stacked bar micro chart \- Size M](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/stacked-bar-micro-chart/media_19cd5790d71cae41d378bf5764754633775de7e62.png?width=750&format=png&optimize=medium)

*Stacked bar micro chart \- Size M*

![Stacked bar micro chart \- Size S](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/stacked-bar-micro-chart/media_103fbb18f5d02163fb1ed5b0c3b9e0d1e248fd3ab.png?width=750&format=png&optimize=medium)

*Stacked bar micro chart \- Size S*

![Stacked bar micro chart \- Size XS](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/stacked-bar-micro-chart/media_1cd4a80ee9d0c0db5df84eeebba87a0f3b16bdd03.png?width=750&format=png&optimize=medium)

*Stacked bar micro chart \- Size XS*

You can use the smallest XS size to embed the stacked bar micro chart in the table cells of the [grid table](grid-table.md#page-top), [analytical table](analytical-table-alv.md#page-top), or [tree table](tree-table.md#page-top) (also in condensed mode). Left-align the stacked bar micro chart in the table cell.

![Stacked bar micro chart in XS size in the grid table](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/stacked-bar-micro-chart/media_1eab2f98a61b826ed6e27b698a074df1d1624259b.jpg?width=750&format=jpg&optimize=medium)

*Stacked bar micro chart in XS size in the grid table*

<a id="usage-maximum-and-minimum-sizes"></a>

### Maximum and Minimum Sizes

The stacked bar micro chart can have the following dimensions:

\<div\> \<div\>\</div\> \<div\>\<strong\>Width\</strong\>\</div\> \<div\>\<strong\>Height\</strong\>\</div\> \</div\> \<div\> \<div\>Maximum\</div\> \<div\>320 px\</div\> \<div\>94 px\</div\> \</div\> \<div\> \<div\>Minimum\</div\> \<div\>64 px\</div\> \<div\>18 px\</div\> \</div\>

If the label is too long to fit inside the bar, it is hidden. With the minimum chart height, the labels are not shown.

<a id="usage-components"></a>

## Components

<a id="usage-maximum-value"></a>

### Maximum Value

The chart is scaled relative to the maximum value. This means if a maximum value (*maxValue)* is set, then the width of the stacked chart represents the maximum value and each value within the chart is scaled relative to this maximum.

If the maximum value is not set, then the width of the chart represents 100% and each value is displayed as a relative percentage.

<a id="usage-precision"></a>

### Precision

By setting a specific value for the precision, an application developer can influence rounding calculations by defining how many digits are displayed. By default this value is 1\.

<a id="usage-display-value"></a>

### Display Value

By default, the control displays percentage values on the bars. However, application developers can also set a display property to show absolute values, or to show only bars (by entering a blank space).

<a id="usage-color"></a>

### Color

An application developer can set any color for the chart either by using names of [semantic colors](../foundations/best-practices/ui-elements/charts-vizframe/color-palettes.md#usage-semantic-palette), or by using names from the [qualitative palette](../foundations/best-practices/ui-elements/charts-vizframe/color-palettes.md#usage-qualitative-palette) (sapUiChartPaletteQualitativeHue1…11).

**Please note**: A legend is currently not available for the stacked bar micro chart. Since the use of multiple colors is not self-explanatory, we highly recommend using semantic colors and an explanatory title for the chart.

<a id="usage-resources"></a>

## Resources

<a id="usage-elements-and-controls"></a>

#### Elements and Controls

- [Micro Chart](micro-chart.md#page-top) (guidelines)
- [Color Palette](../foundations/best-practices/ui-elements/charts-vizframe/color-palettes.md#page-top) (guidelines)
- [Choosing the Correct Chart Type](../foundations/best-practices/ui-elements/charts-vizframe/choose-the-correct-chart-type.md#page-top) (guidelines)

<a id="usage-implementation"></a>

#### Implementation

- [Stacked Bar Micro Chart](https://ui5.sap.com/#/entity/sap.suite.ui.microchart.StackedBarMicroChart) (SAPUI5 samples)
- [Stacked Bar Micro Chart](https://ui5.sap.com/#/api/sap.suite.ui.microchart.StackedBarMicroChart) (SAPUI5 API reference)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/stacked-bar-micro-chart/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/stacked-bar-micro-chart": {"": "page-top", "stacked-bar-micro-chart": "page-top", "sapsuiteuimicrochartstackedbarmicrochart": "page-sapsuiteuimicrochartstackedbarmicrochart", "usage": "tab-usage", "intro": "usage-intro", "percentage-compared-to-100": "usage-percentage-compared-to-100", "values-compared-to-a-maximum-value": "usage-values-compared-to-a-maximum-value", "use-the-stacked-bar-micro-chart-if": "usage-use-the-stacked-bar-micro-chart-if", "do-not-use-the-stacked-bar-micro-chart-if": "usage-do-not-use-the-stacked-bar-micro-chart-if", "responsiveness": "usage-responsiveness", "maximum-and-minimum-sizes": "usage-maximum-and-minimum-sizes", "components": "usage-components", "maximum-value": "usage-maximum-value", "precision": "usage-precision", "display-value": "usage-display-value", "color": "usage-color", "resources": "usage-resources", "elements-and-controls": "usage-elements-and-controls", "implementation": "usage-implementation"}, "/design-system/fiori-design-web/v1-154/ui-elements/stacked-bar-micro-chart/usage": {"": "tab-usage", "intro": "usage-intro", "percentage-compared-to-100": "usage-percentage-compared-to-100", "values-compared-to-a-maximum-value": "usage-values-compared-to-a-maximum-value", "usage": "usage-usage", "use-the-stacked-bar-micro-chart-if": "usage-use-the-stacked-bar-micro-chart-if", "do-not-use-the-stacked-bar-micro-chart-if": "usage-do-not-use-the-stacked-bar-micro-chart-if", "responsiveness": "usage-responsiveness", "maximum-and-minimum-sizes": "usage-maximum-and-minimum-sizes", "components": "usage-components", "maximum-value": "usage-maximum-value", "precision": "usage-precision", "display-value": "usage-display-value", "color": "usage-color", "resources": "usage-resources", "elements-and-controls": "usage-elements-and-controls", "implementation": "usage-implementation"}} -->
