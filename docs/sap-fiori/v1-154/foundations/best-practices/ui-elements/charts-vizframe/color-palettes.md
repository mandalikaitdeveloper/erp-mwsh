# Chart Color Palettes

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/color-palettes)

SAP Fiori uses qualitative, sequential, and semantic color palettes for chart visualization.This article explains what the three color palettes are designed to do and how you can leverage their unique properties.

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/color-palettes/usage)

<a id="usage-intro"></a>

## Intro

SAP Fiori uses **qualitative**, **sequential**, and **semantic** color palettes for chart visualization.

This article explains what the three color palettes are designed to do and how you can leverage their unique properties.

<a id="usage-palette-overview"></a>

## Palette Overview

For color names and HEX values, see [Chart Color Palettes – Values and Names](values-and-names.md#page-top).

<a id="usage-qualitative-color-palette"></a>

### Qualitative Color Palette

Designed to provide visual differentiation between data points using a specific order of colors.

![Qualitative colors](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/color-palettes/media_1656c66dd3f07b84c128115b113b0934701e82ac2.png?width=750&format=png&optimize=medium)

*Qualitative colors*

<a id="usage-sequential-color-palette"></a>

### Sequential Color Palette

There are 12 colors with 9 tints and shades for each, which are designed to visualize high to low values.

![Sequential chart colors](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/color-palettes/media_176d1a85f04c8a1e93604e33448aa2b66963ad7dc.png?width=750&format=png&optimize=medium)

*Sequential chart colors*

guideline

It is not recommended to use more than six sequential tints and shades for different measures.

<a id="usage-semantic-color-palette"></a>

### Semantic Color Palette

Designed to communicate good (positive), bad (negative), critical and neutral values. The naming of the semantic values is generic and application teams determine the contextual usage of semantics within the charts.

![Semantic colors](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/color-palettes/media_1788219865281c4338d8ea9c7ddab2791d3867b5b.png?width=750&format=png&optimize=medium)

*Semantic colors*

<a id="usage-rules"></a>

## Rules

1. **Only use colors contained in the SAP chart palettes.** To ensure that we maintain visual design consistency across all charts used in all SAP applications, you should only use colors from the SAP color palettes.
2. **Only use one palette per chart.** Don’t combine colors from different palettes in the same chart. Each palette has been carefully designed to serve a distinct purpose.
3. **Ensure chart color token names are referenced in the code – not HEX values!** To support consistent color implementation across SAP UI technologies, as well as our theming capabilities, colors are defined by token names. This means that the HEX values of the colors may not be exactly the same in past, present, and future SAP visual design themes. This flexibility is made possible by the fact that the color token names will stay the same across all past, present and future SAP themes. You can get the color names and corresponding HEX values from the article on [color palette values and names](values-and-names.md#page-top).
4. **Don’t use color to distinguish between forecast, actual, and target values.** Use [semantic patterns](chart-semantic-pattern.md#page-top) instead.

<a id="usage-default-colors"></a>

## Default Colors

By default, every chart type comes with built-in colors that are applied automatically, based on your dataset. Here are three examples:

1\. When only one series is displayed, the first color from the qualitative palette is automatically applied to each item.

![Column chart: One series](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/color-palettes/media_1751d3f0e48df754ed5c6d62bbebec3f29206c0fa.png?width=750&format=png&optimize=medium)

*Column chart: One series*

2\. When multiple series are displayed, more colors from the qualitative palette are automatically applied to each item in the predetermined sequence.

![Column chart: Three series](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/color-palettes/media_120a30c2368c0504efe8365b811b6836dbf9fd6b4.png?width=750&format=png&optimize=medium)

*Column chart: Three series*

3\. Colors from the sequential palette are automatically applied to the [heatmap](choose-the-correct-chart-type/chart-comparison.md#usage-two-categories-containing-many-items).

![Default colors in a heatmap](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/color-palettes/media_1e3ace60e15c67ce8002b824503d17636986cf069.png?width=750&format=png&optimize=medium)

*Default colors in a heatmap*

<a id="usage-changing-the-colors"></a>

## Changing the Colors

There are three ways to change the colors in charts:

<a id="usage-by-category-item"></a>

### By Category Item

In the example below, one category has been highlighted using the second color from the qualitative palette.

![Column chart with a highlighted category](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/color-palettes/media_16a359c75ef7e0574e9dc64de1bab042aafe46294.png?width=750&format=png&optimize=medium)

*Column chart with a highlighted category*

<a id="usage-by-series"></a>

### By Series

In the example below, the series use different shade of the same color because one series must be more visible than the other.

![Column chart: Two series](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/color-palettes/media_168defcc9c4f2b37e263e8726d5f80d145d6f9027.png?width=750&format=png&optimize=medium)

*Column chart: Two series*

<a id="usage-based-on-value"></a>

### Based on Value

In the semantic color example below, the data points are red if their value is below a certain threshold, green if their value is above another threshold, and orange if their value is between the two.

![Column chart with encoded values](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/color-palettes/media_1d31026962eb9ed55941107d413c5b2be5f9261a1.png?width=750&format=png&optimize=medium)

*Column chart with encoded values*

hint

- You can customize chart colors using the property: plotArea.dataPointStyle.
- When you customize the colors, you must define colors for all your data points.
- If no color has been assigned to a particular data point, the chart component automatically assigns the color black to indicate that no color has been assigned.
- If for some reason multiple colors are assigned to the same data point, the last assigned color is applied.
- You must manually define the labels that are associated with the colors in the legend. The chart components can’t do this automatically.

<a id="usage-qualitative-palette"></a>

## Qualitative Palette

The colors in the qualitative palette don’t carry semantic meaning. The palette has been designed to provide visual differentiation between data points by virtue of the fact that each color is visually distinct.

guideline

- We recommend using the colors in the sequence illustrated, as opposed to using any colors simply because you prefer them.
- It is not recommended to overload charts with additional colors. Nevertheless, for edge cases, you can apply darker shades of the same colors using the sequence palette, as shown in this example.

*Qualitative palette*

*Qualitative palette \- additional colors*

For color names and HEX values, see [Chart Color Palettes – Values and Names](values-and-names.md#page-top). Darker shades shown are taken from the sequence palette. Example: sapChart\_Sequence\_**1\_Minus2**, sapChart\_Sequence\_**2\_Minus2**, sapChart\_Sequence\_**3\_Minus2,** etc.

<a id="usage-highlight-category-items"></a>

### Highlight Category Items

By default, all the categories use the first color from the qualitative palette. However, you can use other colors from the qualitative palette if you want to highlight category items.

![Using the qualitative palette to focus on a category item](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/color-palettes/media_18bfeffa9ab08cb80fe71f02d254dc2c006aeb578.png?width=750&format=png&optimize=medium)

*Using the qualitative palette to focus on a category item*

<a id="usage-group-items-by-color"></a>

### Group Items by Color

You can use the qualitative palette to group items into categories. In this example, we use green for Europe, blue for America, and orange for Asia.

![Using the qualitative palette to show a hierarchy](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/color-palettes/media_1bfa2365475b035b2be67e01e6fc416415cb9ad06.png?width=750&format=png&optimize=medium)

*Using the qualitative palette to show a hierarchy*

<a id="usage-semantic-palette"></a>

## Semantic Palette

The semantic palette is designed to communicate bad (negative), critical, good (positive), and neutral values.

To maximize flexibility for chart design application teams, the semantic palette contains a selection of 9 tints and shades in each of the 4 main semantic colors.

guideline

We recommend reducing the number of colors to five or six shades to visualize each semantic level.

*Semantic palette*

For the full set of color options, including color names and HEX values, see [Chart Color Palettes – Values and Names](values-and-names.md#page-top).

<a id="usage-using-the-semantic-palette"></a>

### Using the Semantic Palette

Here are some ways you can use the semantic palette:

<a id="usage-illustrate-the-top-three-values"></a>

#### Illustrate the Top Three Values

This column chart uses the semantic palette to display the sales revenue per month. The color green is used to highlight the top three months with the highest revenue.

![Column chart: Top three values](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/color-palettes/media_10a2ec8f6147b9c1334ac78b6b6235e9e55c26fa5.png?width=750&format=png&optimize=medium)

*Column chart: Top three values*

<a id="usage-show-positive-and-negative-series"></a>

#### Show Positive and Negative Series

These stacked bars represent the availability of materials. The available series is green, the inspection series is orange, and the blocked series is red.

![Stacked bars: Good and bad values](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/color-palettes/media_1d110ee208e7883edf4b86f0c74f64a19b3b45bc6.png?width=750&format=png&optimize=medium)

*Stacked bars: Good and bad values*

<a id="usage-denote-good-or-bad-values"></a>

#### Denote Good or Bad Values

Each data point has a color based on its value. Data points are red if their value is below a certain threshold, green if their value is above another threshold, and orange if their value is between the two.

![Column chart: Good and bad values](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/color-palettes/media_1e7ea489fee6ecdcb1afd02f1c140b22f73e0a6d3.png?width=750&format=png&optimize=medium)

*Column chart: Good and bad values*

<a id="usage-visualize-different-levels"></a>

#### Visualize Different Levels

In this geomap, green is used to indicate states with good performance, and red for states with bad performance. The different shades express different levels of good and bad performance.

![Geomap: Levels of performance](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/color-palettes/media_1f4cc1422dc5c199023eecbfe6118168be9035167.png?width=750&format=png&optimize=medium)

*Geomap: Levels of performance*

<a id="usage-default-color-shade-names"></a>

### Default Color Shade Names

The default color shade names in the semantic palette are:

- **sapChart\_Sequence\_Bad**
- **sapChart\_Sequence\_Critical**
- **sapChart\_Sequence\_Good**
- **sapChart\_Sequence\_Neutral**

![Column chart: Level 1 of the semantic palette](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/color-palettes/media_1d31026962eb9ed55941107d413c5b2be5f9261a1.png?width=750&format=png&optimize=medium)

*Column chart: Level 1 of the semantic palette*

<a id="usage-selecting-the-correct-combination-of-shades-semantic-palette"></a>

### Selecting the Correct Combination of Shades (Semantic Palette)

There are 4 semantic colors with 9 tints and shades for each that are used to maximize flexibility for chart design application teams. For the full set of color options, see [Chart Color Palettes – Values and Names](values-and-names.md#page-top).

The table below gives an example of how to combine shades for **bad** (negative) values. You can apply the same principle to **critical, neutral,** and **good** (positive) values.

<a id="usage-no-of-levels"></a>

#### No. of Levels

<a id="usage-shades-to-use"></a>

#### Shades to Use

<a id="usage-color-token-names"></a>

#### Color Token Names

1 level

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/color-palettes/media_1f221f471dd7071e9d52d95650a3cf957bc94e193.png?width=750&format=png&optimize=medium)

**sapChart\_Sequence\_Bad**

2 levels

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/color-palettes/media_1d66b1119e1f195d2273227b7def35f169e4e167a.png?width=750&format=png&optimize=medium)

sapChart\_Sequence\_Bad\_Plus2\
**sapChart\_Sequence\_Bad**

3 levels

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/color-palettes/media_18a01c074a0345aa464a8a407bf87794bf0f69690.png?width=750&format=png&optimize=medium)

sapChart\_Sequence\_Bad\_Plus2\
**sapChart\_Sequence\_Bad**\
sapChart\_Sequence\_Bad\_Minus2

4 levels

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/color-palettes/media_1cd9008b1518e6a7c879fcf807a2868225d4c9fd0.png?width=750&format=png&optimize=medium)

sapChart\_Sequence\_Bad\_Plus2\
sapChart\_Sequence\_Bad\_Plus1\
**sapChart\_Sequence\_Bad**\
sapChart\_Sequence\_Bad\_Minus1

5 levels

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/color-palettes/media_1d70e8f5ad714998b345e648ab99c6e0ad2e1b3d6.png?width=750&format=png&optimize=medium)

sapChart\_Sequence\_Bad\_Plus2\
sapChart\_Sequence\_Bad\_Plus1\
**sapChart\_Sequence\_Bad**\
sapChart\_Sequence\_Bad\_Minus1\
sapChart\_Sequence\_Bad\_Minus2

6 levels

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/color-palettes/media_109b56e077b3d508bb8d9126883c9bb31d4a475a8.png?width=750&format=png&optimize=medium)

sapChart\_Sequence\_Bad\_Plus3\
sapChart\_Sequence\_Bad\_Plus2\
sapChart\_Sequence\_Bad\_Plus1\
**sapChart\_Sequence\_Bad**\
sapChart\_Sequence\_Bad\_Minus1\
sapChart\_Sequence\_Bad\_Minus2

guideline

- We recommend reducing the number of colors to five or six shades to visualize each semantic level.
- It’s important to select the correct combination of shades according to the number of levels you want to express, as in the best-practice example above.

<a id="usage-sequential-palette"></a>

## Sequential Palette

The sequential color palette is designed to visualize high to low values for different measures.

Generally speaking, the lighter the shade, the lower the value. The darker the shade, the higher the value.

![Sequential palette](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/color-palettes/media_176d1a85f04c8a1e93604e33448aa2b66963ad7dc.png?width=750&format=png&optimize=medium)

*Sequential palette*

For color names and HEX values, see [Chart Color Palettes – Values and Names](values-and-names.md#page-top).

<a id="usage-using-the-sequential-palette"></a>

### Using the Sequential Palette

Here are some ways you can use the sequential palette:

<a id="usage-distinguish-between-past-and-present"></a>

#### Distinguish between Past and Present

These two series use different shades of the same color to distinguish between last year and the current year.

![Column chart: Two series](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/color-palettes/media_168defcc9c4f2b37e263e8726d5f80d145d6f9027.png?width=750&format=png&optimize=medium)

*Column chart: Two series*

<a id="usage-show-time-gradation"></a>

#### Show Time Gradation

These stacked bars represent payable aging by country. The different gradations of brightness are used to represent different time periods.

![Stacked bars: Time gradation](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/color-palettes/media_145109cb9bdaafd69b90da6e412a0efdad743a453.png?width=750&format=png&optimize=medium)

*Stacked bars: Time gradation*

<a id="usage-visualize-different-levels-1"></a>

#### Visualize Different Levels

This bullet chart shows direct costs in a dark shade and indirect costs in a light shade.

![Bullet chart: Different levels](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/color-palettes/media_192f022909e47d5e21fdf724b401599727b6bdd5e.png?width=750&format=png&optimize=medium)

*Bullet chart: Different levels*

This geomap contains two measures. Shades of blue are used to visualize high and low values for one measure while shades of orange are used to visualize high and low values for the other measure.

![Geomap: Multiple levels in two groups](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/color-palettes/media_1675d4ba229a42c79126b69eaf98564e5fb227d39.png?width=750&format=png&optimize=medium)

*Geomap: Multiple levels in two groups*

<a id="usage-ranked-values"></a>

#### Ranked Values

In this bubble chart, the size of the bubbles represents future sales deals. The probability of converting these deals is expressed using different shades of blue.

![Bubble chart: Ranked values](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/color-palettes/media_1dd4ed69c86b347a9fbd280ba0f260f63cd5d8941.png?width=750&format=png&optimize=medium)

*Bubble chart: Ranked values*

<a id="usage-selecting-the-correct-combination-of-shades-sequential-palette"></a>

### Selecting the Correct Combination of Shades (Sequential Palette)

There are 12 colors with 9 tints and shades for each that are used to maximize flexibility for chart design application teams.

The table below gives an example of how to combine shades for the default category item color (**sapChart\_Sequence\_1**). You can apply the same principle to the other colors in the palette.

<a id="usage-no-of-values"></a>

#### No. of Values

<a id="usage-shades-to-use-1"></a>

#### Shades to Use

<a id="usage-color-token-names-1"></a>

#### Color Token Names

1 level

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/color-palettes/media_12a7bd2b880088d0f02496e565d0bd96d5c2c4c6f.png?width=750&format=png&optimize=medium)

**sapChart\_Sequence\_1**

2 levels

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/color-palettes/media_196f7549a86e04aec830b7959f1f062c5bd5e6821.png?width=750&format=png&optimize=medium)

sapChart\_Sequence\_1\_Plus2\
**sapChart\_Sequence\_1**

3 levels

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/color-palettes/media_12dd811ddd3093f1da20518040c028dbdbf1ccbb8.png?width=750&format=png&optimize=medium)

sapChart\_Sequence\_1\_Plus2\
**sapChart\_Sequence\_1**\
sapChart\_Sequence\_1\_Minus2

4 levels

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/color-palettes/media_1f4a0f157806a868481af95ebd2b0b2c6a18cdc7a.png?width=750&format=png&optimize=medium)

sapChart\_Sequence\_1\_Plus2\
sapChart\_Sequence\_1\_Plus1\
**sapChart\_Sequence\_1**\
sapChart\_Sequence\_1\_Minus1

5 levels

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/color-palettes/media_1cf07de795429f38dfe6274baa2f85d3ef56f9e27.png?width=750&format=png&optimize=medium)

sapChart\_Sequence\_1\_Plus2\
sapChart\_Sequence\_1\_Plus1\
**sapChart\_Sequence\_1**\
sapChart\_Sequence\_1\_Minus1\
sapChart\_Sequence\_1\_Minus2

6 levels

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/color-palettes/media_13f639abb23588955a890db1f3ddb99504df72b7b.png?width=750&format=png&optimize=medium)

sapChart\_Sequence\_1\_Plus3\
sapChart\_Sequence\_1\_Plus2\
sapChart\_Sequence\_1\_Plus1\
**sapChart\_Sequence\_1**\
sapChart\_Sequence\_1\_Minus1\
sapChart\_Sequence\_1\_Minus2

guideline

- We recommend reducing the number of colors to five or six shades to visualize each semantic level.
- It’s important to select the correct combination of shades according to the number of levels you want to express, as in the best-practice example above.

<a id="usage-resources"></a>

## Resources

<a id="usage-elements-and-controls-1"></a>

#### Elements and Controls

- [Chart](https://www.sap.com/design-system/fiori-design-web/v1-145/ui-elements/chart) (guidelines)
- [Chart – Color Palette – Values and Names](https://www.sap.com/design-system/fiori-design-web/v1-145/foundations/best-practices/ui-elements/charts-vizframe/values-and-names) (guidelines)
- [Design-Tokens](https://www.sap.com/design-system/fiori-design-web/v1-145/foundations/visual/design-tokens) (guidelines)
- [Theming](https://www.sap.com/design-system/fiori-design-web/v1-145/foundations/visual/theming) (guidelines)

<a id="usage-implementation-1"></a>

#### Implementation

[SAP Theming Base Content](https://github.com/SAP/theming-base-content)\
Chart tokens and technology-specific variables are provided as part of the GitHub repository of SAP themes.

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/color-palettes/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/color-palettes": {"": "page-top", "chart-color-palettes": "page-top", "usage": "tab-usage", "intro": "usage-intro", "palette-overview": "usage-palette-overview", "qualitative-color-palette": "usage-qualitative-color-palette", "sequential-color-palette": "usage-sequential-color-palette", "semantic-color-palette": "usage-semantic-color-palette", "rules": "usage-rules", "default-colors": "usage-default-colors", "changing-the-colors": "usage-changing-the-colors", "by-category-item": "usage-by-category-item", "by-series": "usage-by-series", "based-on-value": "usage-based-on-value", "qualitative-palette": "usage-qualitative-palette", "highlight-category-items": "usage-highlight-category-items", "group-items-by-color": "usage-group-items-by-color", "semantic-palette": "usage-semantic-palette", "using-the-semantic-palette": "usage-using-the-semantic-palette", "illustrate-the-top-three-values": "usage-illustrate-the-top-three-values", "show-positive-and-negative-series": "usage-show-positive-and-negative-series", "denote-good-or-bad-values": "usage-denote-good-or-bad-values", "visualize-different-levels": "usage-visualize-different-levels", "default-color-shade-names": "usage-default-color-shade-names", "selecting-the-correct-combination-of-shades-semantic-palette": "usage-selecting-the-correct-combination-of-shades-semantic-palette", "no-of-levels": "usage-no-of-levels", "shades-to-use": "usage-shades-to-use", "color-token-names": "usage-color-token-names", "sequential-palette": "usage-sequential-palette", "using-the-sequential-palette": "usage-using-the-sequential-palette", "distinguish-between-past-and-present": "usage-distinguish-between-past-and-present", "show-time-gradation": "usage-show-time-gradation", "visualize-different-levels-1": "usage-visualize-different-levels-1", "ranked-values": "usage-ranked-values", "selecting-the-correct-combination-of-shades-sequential-palette": "usage-selecting-the-correct-combination-of-shades-sequential-palette", "no-of-values": "usage-no-of-values", "shades-to-use-1": "usage-shades-to-use-1", "color-token-names-1": "usage-color-token-names-1", "resources": "usage-resources", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/color-palettes/usage": {"": "tab-usage", "intro": "usage-intro", "palette-overview": "usage-palette-overview", "qualitative-color-palette": "usage-qualitative-color-palette", "sequential-color-palette": "usage-sequential-color-palette", "semantic-color-palette": "usage-semantic-color-palette", "rules": "usage-rules", "default-colors": "usage-default-colors", "changing-the-colors": "usage-changing-the-colors", "by-category-item": "usage-by-category-item", "by-series": "usage-by-series", "based-on-value": "usage-based-on-value", "qualitative-palette": "usage-qualitative-palette", "highlight-category-items": "usage-highlight-category-items", "group-items-by-color": "usage-group-items-by-color", "semantic-palette": "usage-semantic-palette", "using-the-semantic-palette": "usage-using-the-semantic-palette", "illustrate-the-top-three-values": "usage-illustrate-the-top-three-values", "show-positive-and-negative-series": "usage-show-positive-and-negative-series", "denote-good-or-bad-values": "usage-denote-good-or-bad-values", "visualize-different-levels": "usage-visualize-different-levels", "default-color-shade-names": "usage-default-color-shade-names", "selecting-the-correct-combination-of-shades-semantic-palette": "usage-selecting-the-correct-combination-of-shades-semantic-palette", "no-of-levels": "usage-no-of-levels", "shades-to-use": "usage-shades-to-use", "color-token-names": "usage-color-token-names", "sequential-palette": "usage-sequential-palette", "using-the-sequential-palette": "usage-using-the-sequential-palette", "distinguish-between-past-and-present": "usage-distinguish-between-past-and-present", "show-time-gradation": "usage-show-time-gradation", "visualize-different-levels-1": "usage-visualize-different-levels-1", "ranked-values": "usage-ranked-values", "selecting-the-correct-combination-of-shades-sequential-palette": "usage-selecting-the-correct-combination-of-shades-sequential-palette", "no-of-values": "usage-no-of-values", "shades-to-use-1": "usage-shades-to-use-1", "color-token-names-1": "usage-color-token-names-1", "resources": "usage-resources", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}} -->
