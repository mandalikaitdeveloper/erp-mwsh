# Treemap Chart

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/treemap-chart)

Treemaps are used to display hierarchical data.

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/treemap-chart/usage)

<a id="usage-intro"></a>

## Intro

Treemaps are used to display hierarchical data. The information is displayed as a cluster of rectangles varying in size and color, depending on their data value. The size of each rectangle represents a quantity, while the color can represent a number value or a category. Treemaps are economical in that they can be used within a limited space and yet display a large number of items simultaneously. Treemaps allow you to view trends and make comparisons quickly.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/treemap-chart/media_1f3805fe7c9043deea0280e4d12a19bd782cfc617.png?width=750&format=png&optimize=medium)

*Treemap chart*

<a id="usage-usage"></a>

## Usage

Treemaps are one of the most compact and space-efficient options for displaying hierarchies and are also great for comparing the proportions between categories via their size. When there is a correlation between color and size in the tree structure, the user is able to see patterns that would be difficult to spot in other charts.

<a id="usage-use-the-treemap-if"></a>

### Use the treemap if:

- Space is limited and you want to give users an overview of a large amount of hierarchical data.
- You cannot use conventional graphs, such as bar charts, because there are too many items to represent as bars in a single graph or in a series of graphs on one screen.
- You want to offer a quick, high level summary of the similarities and anomalies within one category, as well as between multiple categories.
- You want to enable part-to-whole comparisons.
- You want to enable rough comparisons between top-level categories, as well as comparisons within categories at a lower level.

<a id="usage-do-not-use-the-treemap-if"></a>

### Do not use the treemap if:

- You want to enable precise quantitative comparisons. In this case, use the bar chart instead.
- The dataset contains only a small number of categories. In this case, we recommend using the bar chart.
- There is a big difference in the magnitude of the measure values.
- You would like to display negative values. They cannot be displayed in treemaps.

<a id="usage-responsiveness"></a>

## Responsiveness

The treemap chart is fully responsive. When the size of the screen gets smaller, the labels start to truncate and hide if there is not enough space.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/treemap-chart/media_1f3805fe7c9043deea0280e4d12a19bd782cfc617.png?width=750&format=png&optimize=medium)

*Treemap chart \- Size L*

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/treemap-chart/media_167e561229cb2693d1cecbaff9b292f74b0c01fe7.png?width=750&format=png&optimize=medium)

*Treemap chart \- Size M*

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/treemap-chart/media_10066ab24bf6892a2dec3bb697c4aa778232a5604.png?width=750&format=png&optimize=medium)

*Treemap chart \- Size S*

<a id="usage-color-palette"></a>

## Color Palette

The treemap chart supports sequential and semantic color palettes.

- Use the [sequential palette](../foundations/best-practices/ui-elements/charts-vizframe/color-palettes.md#usage-sequential-palette) to visualize high-to-low values using six shades for up to three measures.
- Use the [semantic palette](../foundations/best-practices/ui-elements/charts-vizframe/color-palettes.md#usage-semantic-palette) to show good, bad, and critical values.

<a id="usage-legend"></a>

## Legend

The treemap chart supports both the legend and value-based legend.

- Use the [legend](../foundations/best-practices/ui-elements/charts-vizframe/legend.md#page-top) if you are using semantic colors.
- Use the [value-based legend](../foundations/best-practices/ui-elements/charts-vizframe/chart-value-based-legend.md#page-top) if you are using the sequential color palette.

<a id="usage-drilldown"></a>

## Drilldown

You can let users drill down through the hierarchical data. This is done by selecting a rectangle and pressing the *Drill Down* button in the chart toolbar.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/treemap-chart/media_1bf43594bec03caa5450600647b2f98b4326a9860.png?width=750&format=png&optimize=medium)

*Drilldown in a treemap chart*

<a id="usage-selection-and-popover"></a>

## Selection and Popover

When the user clicks on a rectangle, all the associated values are displayed in a [popover](../foundations/best-practices/ui-elements/charts-vizframe/pop-over.md#page-top). You can also customize the popover to display other information and actions.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/treemap-chart/media_16f8c682df2885d847fe7a036eae6e5ac062b8bcc.png?width=750&format=png&optimize=medium)

<a id="usage-resources"></a>

## Resources

Want to dive deeper? Follow the links below to find out more about related controls, the SAPUI5 implementation, and the visual design.

<a id="usage-elements-and-controls"></a>

#### Elements and Controls

- [Chart – Color Palettes](../foundations/best-practices/ui-elements/charts-vizframe/color-palettes.md#page-top) (guidelines)
- [Legend](../foundations/best-practices/ui-elements/charts-vizframe/legend.md#page-top) (guidelines)
- [Value-Based Legend](../foundations/best-practices/ui-elements/charts-vizframe/chart-value-based-legend.md#page-top) (guidelines)
- [Popover](../foundations/best-practices/ui-elements/charts-vizframe/pop-over.md#page-top) (guidelines)

<a id="usage-implementation"></a>

#### Implementation

- [Treemap](https://ui5.sap.com/?demokit_smartlink_example_01_SemanticObjectName#/sample/sap.viz.sample.Treemap/preview) (SAPUI5 samples)

<a id="usage-visual-design"></a>

#### Visual Design

- [Chart colors](https://wiki.one.int.sap/wiki/pages/viewpage.action?pageId=2698922090) (visual design specification)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/treemap-chart/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/treemap-chart": {"": "page-top", "treemap-chart": "page-top", "usage": "tab-usage", "intro": "usage-intro", "use-the-treemap-if": "usage-use-the-treemap-if", "do-not-use-the-treemap-if": "usage-do-not-use-the-treemap-if", "responsiveness": "usage-responsiveness", "color-palette": "usage-color-palette", "legend": "usage-legend", "drilldown": "usage-drilldown", "selection-and-popover": "usage-selection-and-popover", "resources": "usage-resources", "elements-and-controls": "usage-elements-and-controls", "implementation": "usage-implementation", "visual-design": "usage-visual-design"}, "/design-system/fiori-design-web/v1-154/ui-elements/treemap-chart/usage": {"": "tab-usage", "intro": "usage-intro", "usage": "usage-usage", "use-the-treemap-if": "usage-use-the-treemap-if", "do-not-use-the-treemap-if": "usage-do-not-use-the-treemap-if", "responsiveness": "usage-responsiveness", "color-palette": "usage-color-palette", "legend": "usage-legend", "drilldown": "usage-drilldown", "selection-and-popover": "usage-selection-and-popover", "resources": "usage-resources", "elements-and-controls": "usage-elements-and-controls", "implementation": "usage-implementation", "visual-design": "usage-visual-design"}} -->
