# Chart – Legend

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/legend)

The legend explains the meaning of all the visual elements contained in the plot area.

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/legend/usage)

<a id="usage-intro"></a>

## Intro

The legend explains the meaning of all the visual elements contained in the plot area.

<a id="usage-layout"></a>

## Layout

You can decide where you want to legend to be positioned. By default, it is displayed to the right of the plot area, but it can also be displayed below it when the chart scrolls horizontally. However, we recommend displaying to the right of the plot area when you have many legend items.

![Legend at the bottom](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/legend/media_1d4d66e014cd8ef7a5674059b2c06e03f25752ab0.png?width=750&format=png&optimize=medium)

*Legend at the bottom*

![Legend on the right](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/legend/media_199e8ae11dca46aad926506e3a64bc6b21a7da70a.png?width=750&format=png&optimize=medium)

*Legend on the right*

<a id="usage-responsiveness"></a>

## Responsiveness

When the legend is displayed to the right of the plot area, it automatically moves to the bottom when the horizontal space is reduced as illustrated below.

![Responsive legend](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/legend/media_16d8d051089b3ff0840a42613ba7b3440a15368ad.png?width=750&format=png&optimize=medium)

*Responsive legend*

![Responsive legend 2](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/legend/media_1642dc00594c597b3f969ba42fb225101593d6ecc.png?width=750&format=png&optimize=medium)

*Responsive legend 2*

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

<a id="usage-showhide-legend"></a>

### Show/Hide Legend

The legend can be hidden or shown via a dedicated standard [button](../../../../ui-elements/button.md#page-top) in the [chart toolbar](../../../../ui-elements/chart-toolbar.md#page-top) (not a toggle button). The visibility of the legend changes each time the button is pressed.

<a id="usage-select-legend-item"></a>

### Select Legend Item

Clicking a legend item selects or deselects all the associated data points. It does not show or hide them, although this functionality is in the roadmap for this control.

<a id="usage-custom-legend-items"></a>

## Custom Legend Items

By default, the chart component displays a legend based on the dataset and the colors used by the chart. All colors displayed in the chart are listed in the legend.

By default, the order of the legend item is the same as the order used to render the dataset, although the order and labels of legend items can be customized.

<a id="usage-order"></a>

### Order

The order of the legend items can be customized to help users read it. In the example below, the default order does not respect the chronological order (which makes the legend difficult to read). Changing the order helps users recognize the information better.

![Legend with default order](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/legend/media_18a8238b5c72415af74e6bbaad769a81110674f1f.png?width=750&format=png&optimize=medium)

*Legend with default order*

![Legend with new order](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/legend/media_1f6c16c25e43cbe39ba937c6a241566b07bcb7f37.png?width=750&format=png&optimize=medium)

*Legend with new order*

<a id="usage-text"></a>

### Text

It is not possible to customize the legend labels when colors are automatically assigned by the chart component. When the colors are set programmatically (such as by using value-based colors), it’s possible to customize the legend items in order to clearly describe the meaning of the color.

![Legend with custom texts](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/legend/media_1050c8348037d8f6adae013956b6ea144310f0caf.jpg?width=750&format=jpg&optimize=medium)

*Legend with custom texts*

<a id="usage-titles"></a>

### Titles

By default, the legend does not display a title, although a title can be displayed manually on top of the legend. However, we recommend only displaying a title if doing so will help users understand the legend items or make the legend item labels shorter.

<a id="usage-resources"></a>

## Resources

<a id="usage-elements-and-controls"></a>

#### Elements and Controls

- [Chart](../../../../ui-elements/chart.md#page-top) (guidelines)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/legend/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/legend": {"": "page-top", "chart--legend": "page-top", "usage": "tab-usage", "intro": "usage-intro", "layout": "usage-layout", "responsiveness": "usage-responsiveness", "behavior-and-interaction": "usage-behavior-and-interaction", "showhide-legend": "usage-showhide-legend", "select-legend-item": "usage-select-legend-item", "custom-legend-items": "usage-custom-legend-items", "order": "usage-order", "text": "usage-text", "titles": "usage-titles", "resources": "usage-resources", "elements-and-controls": "usage-elements-and-controls"}, "/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/legend/usage": {"": "tab-usage", "intro": "usage-intro", "layout": "usage-layout", "responsiveness": "usage-responsiveness", "behavior-and-interaction": "usage-behavior-and-interaction", "showhide-legend": "usage-showhide-legend", "select-legend-item": "usage-select-legend-item", "custom-legend-items": "usage-custom-legend-items", "order": "usage-order", "text": "usage-text", "titles": "usage-titles", "resources": "usage-resources", "elements-and-controls": "usage-elements-and-controls"}} -->
