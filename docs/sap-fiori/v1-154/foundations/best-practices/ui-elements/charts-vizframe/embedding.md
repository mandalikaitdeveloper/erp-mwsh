# Chart – Embedding

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/embedding)

This article explains how to embed an SAP Fiori chart in an app in such a way that it has the correct size and scrolling behavior.

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/embedding/usage)

<a id="usage-intro"></a>

## Intro

This article explains how to embed an SAP Fiori chart in an app in such a way that it has the correct size and scrolling behavior.

hint

The ChartContainer toolbar and FixFlex SAPUI5 control help you support these guidelines. See the “Resources” section at the end of this page.

<a id="usage-page-vs-frame"></a>

## Page vs. Frame

The optimal way to embed a chart component in an app depends on the layout pattern of the app. Embedding a chart component in a split-screen layout is different from embedding one in a full screen layout. Two main layout patterns must be considered: vertically-scrolled page and frame.

<a id="usage-vertically-scrolling-page"></a>

### Vertically Scrolling Page

In this layout pattern, the page scrolls vertically. If the page content cannot be seen in full, a vertical scrollbar appears.

**Layout examples:**

Split-screen layout with object below the chart:

![Chart embedded in a detail view](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/embedding/media_1daaa2d3d3e7ee9067a9c8ba8e7cdfd760cf4bb15.png?width=750&format=png&optimize=medium)

*Chart embedded in a detail view*

Object page or dashboard:

![Chart embedded in an object page or dashboard](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/embedding/media_13e32d5a43c145b66fff8e0c78364430f2054abd2.png?width=750&format=png&optimize=medium)

*Chart embedded in an object page or dashboard*

Full-width page:

![Chart embedded in a full-width page](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/embedding/media_1e4261ffb69fd052ccf194336ea2c6c00d2c0121e.png?width=750&format=png&optimize=medium)

*Chart embedded in a full-width page*

<a id="usage-frame"></a>

### Frame

In this layout pattern, the page contains multiple frames and does not scroll horizontally or vertically. If the page content cannot be seen in full, the frames are resized so that they remain visible. Some frames may remain with a fixed size, while other frames are resized. When a chart is embedded in a frame, the frame is generally resized.

**Layout examples:**

Split-screen layout with the chart as the last object in the detail view:

![Chart embedded in a detail view](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/embedding/media_1b3c54f0a96b0ea7bb9cd1d741eabc280fc591a6a.png?width=750&format=png&optimize=medium)

*Chart embedded in a detail view*

SAP Smart Business apps, full-screen app, analysis floorplan, list report floorplan:

![Chart embedded in a frame](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/embedding/media_1fefa323b21ad4ebeb77a7e8e544c4915f9ebd365.png?width=750&format=png&optimize=medium)

*Chart embedded in a frame*

Apps with multiple frames:

![Two charts embedded in two frames](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/embedding/media_1240093edd5eb5d1506f0c6efc514f8eca10d04d9.png?width=750&format=png&optimize=medium)

*Two charts embedded in two frames*

<a id="usage-embedding-in-a-page"></a>

## Embedding in a Page

How you embed a chart component in a vertically-scrolled page depends on its scrolling direction. Embedding a chart that scrolls horizontally is different from embedding one that scrolls vertically.

<a id="usage-horizontally-scrolling-charts"></a>

### Horizontally Scrolling Charts

Charts that scroll horizontally are charts that might contain a horizontal scrollbar when the width of the chart cannot display the entire set of values. Typical examples are the line chart or column chart.

When a chart that scrolls horizontally is embedded in a page, the height of the chart component must be defined by the app developer and remains fixed, even when the height of the page changes. That means we can have together the vertical scrollbar of the page and the horizontal scrollbar of the chart control.

![Height of a horizontally scrolled chart](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/embedding/media_19ffd14023165444cfdaaee401c91444d9a3bab19.png?width=750&format=png&optimize=medium)

*Height of a horizontally scrolled chart*

<a id="usage-vertically-scrolling-charts"></a>

### Vertically Scrolling Charts

Charts that scroll vertically are charts that might have a vertical scrollbar when the height of the chart cannot display the entire set of values. Typical examples are bar chart or stacked bars.

When a chart that scrolls vertically is embedded in a page, avoid having together the vertical scrollbar of the page and the vertical scrollbar of the chart control. A good way to avoid the vertical scrollbar within the chart is to choose a height for the chart component relatively big to see all data points or to set a specific zoom in order to see all data point (use window.start and window.end properties).

![Height of a vertically scrolled chart](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/embedding/media_174681e102eb7e5beca450fe0a57ac5e30b12103b.png?width=750&format=png&optimize=medium)

*Height of a vertically scrolled chart*

<a id="usage-charts-scrolling-in-both-directions"></a>

### Charts Scrolling in Both Directions

Charts that have no main scrolling direction should be managed on a case-by-case basis.

<a id="usage-embedding-in-a-frame"></a>

## Embedding in a Frame

In this layout pattern, the screen contains multiple frames and does not scroll horizontally or vertically. The scrolling is instead managed by each of the frames. When the chart component is embedded in a frame, it is resized to occupy the full height and width of the frame.

The chart component manages the scrollbars as necessary and displays the appropriate data point correctly.

![Charts embedded in a frame](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/embedding/media_125e37ad65d4821cb003ca6266d69f05484cc84f5.png?width=750&format=png&optimize=medium)

*Charts embedded in a frame*

<a id="usage-related-links"></a>

## Related Links

<a id="usage-elements-and-controls"></a>

#### Elements and Controls

- [Chart](https://www.sap.com/design-system/fiori-design-web/v1-145/ui-elements/chart) (guidelines)
- [Size of the Chart Container](size-of-the-chartcontainer.md#page-top) (guidelines)

<a id="usage-implementation"></a>

#### Implementation

- [Chart Container](https://ui5.sap.com/#/entity/sap.suite.ui.commons.ChartContainer/samples) (SAPUI5 samples)
- [FixFlex](https://ui5.sap.com/#/entity/sap.ui.layout.FixFlex/samples) (SAPUI5 samples)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/embedding/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/embedding": {"": "page-top", "chart--embedding": "page-top", "usage": "tab-usage", "intro": "usage-intro", "page-vs-frame": "usage-page-vs-frame", "vertically-scrolling-page": "usage-vertically-scrolling-page", "frame": "usage-frame", "embedding-in-a-page": "usage-embedding-in-a-page", "horizontally-scrolling-charts": "usage-horizontally-scrolling-charts", "vertically-scrolling-charts": "usage-vertically-scrolling-charts", "charts-scrolling-in-both-directions": "usage-charts-scrolling-in-both-directions", "embedding-in-a-frame": "usage-embedding-in-a-frame", "related-links": "usage-related-links", "elements-and-controls": "usage-elements-and-controls", "implementation": "usage-implementation"}, "/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/embedding/usage": {"": "tab-usage", "intro": "usage-intro", "page-vs-frame": "usage-page-vs-frame", "vertically-scrolling-page": "usage-vertically-scrolling-page", "frame": "usage-frame", "embedding-in-a-page": "usage-embedding-in-a-page", "horizontally-scrolling-charts": "usage-horizontally-scrolling-charts", "vertically-scrolling-charts": "usage-vertically-scrolling-charts", "charts-scrolling-in-both-directions": "usage-charts-scrolling-in-both-directions", "embedding-in-a-frame": "usage-embedding-in-a-frame", "related-links": "usage-related-links", "elements-and-controls": "usage-elements-and-controls", "implementation": "usage-implementation"}} -->
