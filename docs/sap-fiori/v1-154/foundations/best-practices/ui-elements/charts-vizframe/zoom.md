# Chart – Zoom

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/zoom)

The user can change the scale of an axis on a chart by using the zoom function. This function spreads or shrinks the scale of the horizontal or vertical axis. Both the categorical and continuous axes can be zoomed.

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/zoom/usage)

<a id="usage-intro"></a>

## Intro

The user can change the scale of an axis on a chart by using the zoom function. This function spreads or shrinks the scale of the horizontal or vertical axis. Both the categorical and continuous axes can be zoomed.

![Example of zoom on a horizontal categorical axis](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/zoom/media_1b4ef8c75b9aec7af5ed658391669db9121165a01.png?width=750&format=png&optimize=medium)

*Example of zoom on a horizontal categorical axis*

![Example of zoom on a horizontal continuous axis](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/zoom/media_1ab1d35bef768cbdaed0fea93c6b69e47341bad90.png?width=750&format=png&optimize=medium)

*Example of zoom on a horizontal continuous axis*

This type of zoom is called **scale zoom** (as opposed to **optical zoom**) because when the user zooms, only the scale and the encoding objects, such as bars, bubbles, and lines are changed, but all the text, the axis line, the legend, and icons remain identical.

Note that semantic zoom is not yet supported. Semantic zoom is only applicable if one dimension is hierarchical. It changes the level of the hierarchy currently displayed and aggregates data accordingly.

<a id="usage-zooming-direction"></a>

## Zooming Direction

The zooming direction depends on the scrolling direction of the chart. The zooming direction cannot be changed since it is defined individually for each chart type.

For charts that scroll horizontally, the zoom changes the scale of the horizontal axis.

![Zoom of a chart that scrolls horizontally](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/zoom/media_1b0a045374520cf2d72a8adbd237b8459e60d0ed6.png?width=750&format=png&optimize=medium)

*Zoom of a chart that scrolls horizontally*

For charts that scroll vertically, the zoom changes the scale of the vertical axis.

![Zoom of a chart that scrolls vertically](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/zoom/media_1ad6d503c52d943192f58c38d77fe4201a0e8dea0.png?width=750&format=png&optimize=medium)

*Zoom of a chart that scrolls vertically*

For charts that do not have a specific scrolling direction, the zoom changes the scale of both axes.

![Zoom of a chart that scrolls in both directions](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/zoom/media_1d6e1f45190825d0039f1c1634e2c801cd5affdf4.png?width=750&format=png&optimize=medium)

*Zoom of a chart that scrolls in both directions*

<a id="usage-how-to-zoom"></a>

## How To Zoom

There are four ways of zooming:

- **Toolbar**: Use the zoom icons in the chart toolbar.
- **Mouse wheel**: Use **Ctrl** plus the mouse wheel to zoom in and out.
- **Gesture**: On a touch screen, use the pinch and spread gesture.
- **Keyboard**: Use the \[\+\] and \[-\] keys to zoom in and out.

<a id="usage-toolbar-zoom-icons"></a>

## Toolbar Zoom Icons

The charts cannot be zoomed by default. This must be defined explicitly.

If you define the chart as zoomable, you must also declare the two zoom icons in the chart toolbar. These icons are correctly positioned in the toolbar and automatically pilot the zooming feature in the chart.

![Zoom icons in the chart toolbar](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/zoom/media_1be47d2f54b1962c9c3a5f6a89615969e9d30604c.png?width=750&format=png&optimize=medium)

*Zoom icons in the chart toolbar*

<a id="usage-zoom-settings"></a>

## Zoom Settings

The user can control the zoom scale by defining the following settings:

- Whether the zoom is enabled (property:interaction.zoom.enablement).
- The initial range to be displayed (property:plotArea.window.start and property:plotArea.window.end).

<a id="usage-no-initial-range"></a>

### No Initial Range

**Zoomable Chart**

This is the default setting of the charts.

The display starts with the first data point of the dataset, and the initial scale is calculated to avoid data points that are too small. A scrollbar is used if necessary. The user can zoom in to see more details or zoom out to see an overview of the dataset.

**Non-Zoomable Chart**

The first data point of the dataset is displayed. The scale is fixed and cannot be changed. A scrollbar is used if necessary.

![Chart with no initial range](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/zoom/media_1b454deecff926fb31b78f9d86dd75c37def3bb03.png?width=750&format=png&optimize=medium)

*Chart with no initial range*

<a id="usage-initial-range--entire-dataset"></a>

### Initial Range \= Entire Dataset

**Zoomable Chart**

The chart is initialized to display the entire dataset, but the user can zoom in to see more details of the data points.

**Non-Zoomable Chart**

The chart always displays the entire overview of the dataset even when the chart is resized. The user cannot zoom the chart manually.

![Chart with no initial range](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/zoom/media_14f5fe568cba98d0a0bf67f6e847861b91a7aad4f.png?width=750&format=png&optimize=medium)

*Chart with no initial range*

<a id="usage-initial-range--subset-of-dataset"></a>

### Initial Range \= Subset of Dataset

**Zoomable Chart**

The chart is initialized to display the defined range. A scrollbar appears.

The user can zoom in to see more details of the data points or zoom out to see an overview of the dataset.

**Non-Zoomable Chart**

The chart is initialized to display the range. A scrollbar appears. As the user cannot zoom, the scale cannot be changed.

You must ensure that the data points are large enough to work on a touch screen. Therefore, this setting is only recommended if you know the size of the chart container in advance.

![Chart with no initial range](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/zoom/media_168f6e7c3695db0bbf7a09c146bfdcf54e151cad4.png?width=750&format=png&optimize=medium)

*Chart with no initial range*

<a id="usage-resources"></a>

## Resources

<a id="usage-elements-and-controls"></a>

#### Elements and Controls

- [Chart](../../../../ui-elements/chart.md#page-top) (guidelines)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/zoom/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/zoom": {"": "page-top", "chart--zoom": "page-top", "usage": "tab-usage", "intro": "usage-intro", "zooming-direction": "usage-zooming-direction", "how-to-zoom": "usage-how-to-zoom", "toolbar-zoom-icons": "usage-toolbar-zoom-icons", "zoom-settings": "usage-zoom-settings", "no-initial-range": "usage-no-initial-range", "initial-range--entire-dataset": "usage-initial-range--entire-dataset", "initial-range--subset-of-dataset": "usage-initial-range--subset-of-dataset", "resources": "usage-resources", "elements-and-controls": "usage-elements-and-controls"}, "/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/zoom/usage": {"": "tab-usage", "intro": "usage-intro", "zooming-direction": "usage-zooming-direction", "how-to-zoom": "usage-how-to-zoom", "toolbar-zoom-icons": "usage-toolbar-zoom-icons", "zoom-settings": "usage-zoom-settings", "no-initial-range": "usage-no-initial-range", "initial-range--entire-dataset": "usage-initial-range--entire-dataset", "initial-range--subset-of-dataset": "usage-initial-range--subset-of-dataset", "resources": "usage-resources", "elements-and-controls": "usage-elements-and-controls"}} -->
