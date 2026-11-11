# Gantt Chart

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/gantt-chart)

The Gantt chart enables you to present time-dependent data in an intuitive graphical manner, from a hierarchical and/or resource-oriented viewpoint.

<a id="page-sapganttganttchartcontainer"></a>

#### sap.gantt.GanttChartContainer

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/gantt-chart/usage)

<a id="usage-intro"></a>

## Intro

The Gantt chart enables you to present time-dependent data in an intuitive graphical manner, from a hierarchical and/or resource-oriented viewpoint. It shows the user the sequence in which various activities occur and the dependencies between these activities. The user can easily see the start and end of a particular activity.

The Gantt chart control provides the basis for creating such a Gantt chart and is a generic tool. Applications can consume the control in order to implement their use cases, and if necessary, they may even enhance the control.

It consists of three areas: a chart area, a table area, and a global toolbar.

Another feature is the option to have a split screen that includes two or more views next to one another, each view consisting of one table and one chart. These views can be arranged vertically or horizontally, and they share a common (global) toolbar.

![Gantt chart control – Overview](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/gantt-chart/media_182607306f0ec9c8750541a3ff9cd5c21c5bc4a94.png?width=750&format=png&optimize=medium)

*Gantt chart control – Overview*

![Gantt chart control – Dual view](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/gantt-chart/media_18da81232564c12137d153e421a6b67b557411ef9.png?width=750&format=png&optimize=medium)

*Gantt chart control – Dual view*

<a id="usage-usage"></a>

## Usage

<a id="usage-use-the-gantt-chart-if"></a>

### Use the Gantt chart if:

- You want to build an interactive and complex planning application involving activities, resources, hierarchical project structures, relationships, and other basic shapes such as diamonds, utilization line charts, or bar charts.
- You want to build a simple application which may be read-only or which does not have a table component.
- You want to build a simple application that is also capable of evolving into a more powerful application later on.

<a id="usage-do-not-use-the-gantt-chart-if"></a>

### Do not use the Gantt chart if:

- Your application needs to run on a smartphone. Consider using the [planning calendar](planning-calendar.md#page-top) control instead.\
- You need to show less than 100 rows. You can still use a Gantt chart, but consider using the [planning calendar](planning-calendar.md#page-top) control instead.
- You want to show only a simple graphical representation based on rectangles (in other words, without relationships, milestones, and so on). Consider using the [planning calendar](planning-calendar.md#page-top) control instead.

<a id="usage-responsiveness"></a>

## Responsiveness

The Gantt chart is responsive in principle. It can be displayed in a small window (size M) and preserve its layout without needing to create multiple levels of scrollbars nested in one another in the browser window. However, the control is **not** available in smartphone size (size S).

The Gantt chart control can be used to display data in tablet (size M).

<a id="usage-types"></a>

## Types

Like all SAP Fiori controls, the Gantt Chart is shown in compact mode on a desktop and in cozy mode on tablets.

For desktop devices, you can fit even more rows onto the screen by using the condensed mode together with the compact mode. This renders less white space for each item.

The condensed content density must always be set in addition to the compact mode. Do not use the condensed mode on its own. Do not mix condensed with cozy. Doing so could lead to unpredictable or unwanted results, such as cozy-sized controls in condensed-sized containers, missing padding, and so on.

Note that neither compact mode nor condensed mode support touch interaction. Even on a desktop with a touch screen, users will have difficulty selecting rows or using controls inside the cells with their fingers.

Furthermore, condensed mode is not available for Internet Explorer 9\. If you plan to use condensed mode, please provide a fallback.

For more information on cozy and compact modes, see [content density](../foundations/visual/cozy-compact.md#page-top).

<a id="usage-layout"></a>

## Layout

The buttons contained in the optional global toolbar can control the behavior of the entire Gantt chart across multiple views. Each view can contain a local toolbar. This local toolbar is optional and is located above the tree table.

The buttons contained in the local toolbar can only control the behavior of its corresponding view. Each view can contain a tree table to the left and a chart to the right. However, the tree table is optional and the chart area can stand on its own.

![Schematic visualization of the Gantt chart](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/gantt-chart/media_1497d4adfafc38392487c375cd8f321a5c51883a8.png?width=750&format=png&optimize=medium)

*Schematic visualization of the Gantt chart*

<a id="usage-components"></a>

## Components

The Gantt chart consists of three areas: a global toolbar, a table area, and a chart area. There can be more than two table and chart areas in a split-screen layout.

<a id="usage-global-toolbar"></a>

### Global Toolbar

The global toolbar provides standard functions, which are required by several applications. However, app teams can add extra functions. The user can also hide certain standard functions.

The following standard functions are available:

- **Legend** (see details below)
- **Settings** (see details below)
- **Zooming** (see details below)
- **View combination switch**: This dropdown menu is shown only if the consuming application provides more than one view combination.
- **View arrangement:** Hide one of multiple views; add views; switch between vertical and horizontal alignment of the views. This can be skipped by the consuming application.
- **Overflow behavior:** The global toolbar has the same overflow behavior as the SAPUI5 toolbars. For more information, see [toolbar overview](toolbar-overview.md#page-top).

![Gantt chart global toolbar](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/gantt-chart/media_1e361abfc5ea29009aa43e5b1b6ecb0c5e76643e3.png?width=750&format=png&optimize=medium)

*Gantt chart global toolbar*

<a id="usage-legend"></a>

#### Legend

For the legend, we provide two templates to address fast implementation in most use cases:

- **List template**: Displays a list of shapes and their corresponding texts. You can also add a [checkbox](checkbox.md#page-top) before each shape, which allows the application to control if the shape will be displayed in the chart.
- **Dimension template:** Shows a matrix of shapes and their corresponding texts for varied combinations of two dimensions.

![List legend and dimension legend](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/gantt-chart/media_1f721d7d98f47b056aec5ce86b52cd7791985eac7.png?width=750&format=png&optimize=medium)

*List legend and dimension legend*

<a id="usage-settings"></a>

#### Settings

Users can configure the display of the Gantt chart using the *Change Settings* button (:icon-action-settings ). The control offers some standard settings (such as *Indicate Current Time*, *Show Cursor Line*, *Show Divider Lines*, *Show Ad Hoc Lines*, and *Synchronize Time Scroll*). The app team can also add their own settings to the settings dialog, giving users more options to control the behavior of the Gantt chart.

You can hide the *Change Settings* button if the settings are not suitable for your use case. The Gantt Chart control provides the API setToolbarSchemes, which allows applications to override the default buttons in the chart toolbar. Other APIs also allow you to define default values for all the settings. For more information, check out the [API reference](https://sapui5nightly.int.sap.eu2.hana.ondemand.com/#/api/sap.gantt.GanttChartContainer).

![Standard settings](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/gantt-chart/media_121e41645ba5a983663909c974aa22cfb4b0a5789.png?width=750&format=png&optimize=medium)

*Standard settings*

<a id="usage-zooming"></a>

#### Zooming

The control provides a zooming function for the chart area. It consists of a *Zoom In*/*Zoom Out* magnifier buttons and a slider. You can hide the slider if there is not sufficient room for it, for example in size M. The zooming function also controls the labelling of the time axis, which determines whether you see years, months, or days. For more information, see [Time Axis](../foundations/best-practices/ui-elements/charts-vizframe/chart-time-axis.md#page-top).

![Show or hide the zooming slider](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/gantt-chart/media_1446b9a5575387cb2a6d830cb5d899424f700c53e.png?width=750&format=png&optimize=medium)

*Show or hide the zooming slider*

<a id="usage-chart-area"></a>

### Chart Area

The chart area that includes the Gantt chart comprises a time axis and rows that contain different shapes. The position of a shape on the time axis depends on the dates of the object represented by the shape.

<a id="usage-general"></a>

#### General

The chart area is closely connected to the table area. This means a line in the table corresponds to a line in the chart. Selecting a row in the table also selects this row in the chart. The height of the line is the same in both areas. If the user scrolls in one area, the other area scrolls in exactly the same manner.

<a id="usage-time-axis"></a>

#### Time Axis

The chart control can display the time axis in different time measurements as defined by the consuming application. Every time axis should have two levels. The app team can define the formatting of the labels for the times axis. The formats defined by SAPUI5 are supported. The Gantt control provides a default configuration for the time axis.

For more information, see [Time Axis](../foundations/best-practices/ui-elements/charts-vizframe/chart-time-axis.md#page-top).

![Time axis](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/gantt-chart/media_13e2044f9bb0a5d1b6a1b6880373a25585348a8ae.png?width=750&format=png&optimize=medium)

*Time axis*

![Example of possible timelines](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/gantt-chart/media_186e168fed22c58cc705887f3718198fe76f00b65.png?width=750&format=png&optimize=medium)

*Example of possible timelines*

As shown in the above examples, you can display a vertical line indicating the current date. The actual date can be displayed on the axis. It’s also possible to show non-working time frames, such as weekends, by graying out these time frames. These dates can vary from line to line.

<a id="usage-basic-shapes"></a>

#### Basic Shapes

The Gantt control offers these basic shapes:

- Rectangle
- Polygon
- Line (for example, to show notifications for rectangles)
- Triangle (for example, to represent constraints such as time windows)
- Diamond (for example, to represent milestones)
- Chevron (for example, to represent project phases)
- Cursor (for example, to represent checklist items)
- Image (for example, to place images in the chart)

![Basic shapes: rectangle, line, chevron, polygon, cursor, diamond, triangle](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/gantt-chart/media_129f0f75dc84c63d2ff534136bd219b113364a5ea.png?width=750&format=png&optimize=medium)

*Basic shapes: rectangle, line, chevron, polygon, cursor, diamond, triangle*

These shapes can also be combined. The chart control can render the shapes with different border and fill styles and border and fill colors, and use gradients. For more information, see [colors](../foundations/visual/colors/colors.md#page-top).

App teams can add their own shapes, but they must adhere to the [chart guidelines on colors](../foundations/best-practices/ui-elements/charts-vizframe/color-palettes.md#page-top). In general, you should use the qualitative palette, but if you need more colors, use the sequential palette.

When choosing the colors and hues to represent different object types, remember to select those that have a significant contrast.

The most commonly used shape is the rectangle (or bar).

Although it is technically feasible to use two bars above and below each other in one row, we do not recommend this practice. Particularly with high screen resolutions, this can lead to visual crowding so that the user cannot discern between different elements.

For example, if you want to show the degree of completion in a bar, it may be better to superimpose the finished section using a different shade over the original task.

![Example of completion in a bar](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/gantt-chart/media_1629f55ad8bdea0e696abe4ce795eaaff1a356d74.png?width=750&format=png&optimize=medium)

*Example of completion in a bar*

<a id="usage-relationships"></a>

#### Relationships

You can link two shapes with a line in various styles and colors. The exact meaning of the relationship depends on the use case and the application. However, it usually implies that one activity has to be performed or at least started before the subsequent activity can begin.

- A relationship can begin from the start or end date of a shape.
- A relationship can end at the start or end date of a shape.
- The end of a relationship is shown using an arrow.
- One shape can have multiple relationships.

The app team should define the logic of a relationship, such as rescheduling.

![Relationship between shapes](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/gantt-chart/media_19b49ad1c582752e27f69850485f86844ccfe4116.png?width=750&format=png&optimize=medium)

*Relationship between shapes*

<a id="usage-utilization-chart"></a>

#### Utilization Chart

The utilization line chart and utilization bar chart enable you to display the level of consumed capacity of a resource at a specific point in time.

The system displays the utilization curve of the selected resource in the chart panel. You are notified of low load utilization and over-capacity by predefined colors. Moreover, the [tooltip](../foundations/best-practices/ui-elements/using-tooltips.md#page-top) along the utilization curve displays the utilization of a resource in specific aspects according to your settings. You can customize it to fit your business needs, for example, to display the loading utilization of a vehicle resource in terms of volume or weight.

![Example of utilization chart](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/gantt-chart/media_19b0e84a1575c34c9ab9304ca212430cc185b2d78.png?width=750&format=png&optimize=medium)

*Example of utilization chart*

<a id="usage-recommendations"></a>

#### Recommendations

Use line widths large enough for the user to distinctly recognize the line. Avoid using dotted or dashed lines whenever possible.

<a id="usage-table-area"></a>

### Table Area

The Gantt control contains a table area that allows you to display and edit details of each line. For example, you may want to edit dates using a [date picker](date-picker.md#page-top) rather than dragging a shape into the chart area. The table used in the control is the SAPUI5 [tree table](tree-table.md#page-top).

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

Various tooltips can be shown, but you should not use them to show additional information because users cannot access this functionality on touch devices.

The Gantt chart supports various events, allowing you to build rich and interactive applications.

<a id="usage-shape-selection"></a>

### Shape Selection

When a shape (including relationships) is clicked, the shape is highlighted and an event is raised. The application can provide respective event handling to catch the event and perform tasks as needed, such as showing an [action sheet](action-sheet.md#page-top), or showing a detailed information [popover](popover.md#page-top). A parameter is provided to enable three different selection behaviors for different usage environments:

- Single selection of the shape via clicking
- Multi-selection of the shapes via clicking
- Multi-selection of the shapes by pressing the **Ctrl** key and clicking

![Multi-selection of shapes](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/gantt-chart/media_1944a74fefb4ed3cf8545081ac3931c0d6c156af1.png?width=750&format=png&optimize=medium)

*Multi-selection of shapes*

<a id="usage-shape-drag-and-drop"></a>

### Shape Drag and Drop

When you click a shape and hold the mouse in the chart area, a shadow of the shape moves along the mouse. When you release the mouse, an event is raised, and then the application can provide an event handler to catch the event and perform tasks as needed, such as moving the shape to a new position. You can also drag and drop the shape across different views inside the same Gantt chart or even outside the Gantt chart; it’s also possible to drag-and-drop multiple selected shapes.

![Shape drag and drop](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/gantt-chart/media_128b01e913a9012d02405557c9585121b23ac825e.png?width=750&format=png&optimize=medium)

*Shape drag and drop*

<a id="usage-shape-resize"></a>

### Shape Resize

When you move the mouse icon to a certain border of a shape, the mouse icon changes into a double-headed arrow, pointing left and right. This indicates that you can resize the shape. You can click and hold the mouse and then drag the shape border horizontally. Once the border reaches the expected position, release the mouse. The Gantt chart raises an event when the mouse is released. Your application can use an event handler to catch the event and then perform tasks as needed, such as changing the duration of the shape.

![Resizing a shape](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/gantt-chart/media_19d4a51c0e16d0011ebf9613d4d9a47b7800c80ce.png?width=750&format=png&optimize=medium)

*Resizing a shape*

<a id="usage-relationship-creation"></a>

### Relationship Creation

You can connect shapes in the Gantt chart. This can be used to represent the relationship between two activities.

To connect shapes:

1. Click a shape to display its connection points on the shape borders.
2. Click the connection point of the shape and then slightly drag it. This displays the connection points of all other connectable shapes.
3. Connect the shape to another one by reaching its connection point via drag and drop.

![Create a relationship](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/gantt-chart/media_1b46894ce6bb107f9c522b734e817a5cc53c19bf5.png?width=750&format=png&optimize=medium)

*Create a relationship*

<a id="usage-row-selection"></a>

### Row Selection

You can select a row the same way as in a tree table, and the corresponding row in the tree table and chart part is highlighted;

![Multi-row selection](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/gantt-chart/media_10776b790437c84bdda2780b08418fafe1c4f23e3.png?width=750&format=png&optimize=medium)

*Multi-row selection*

Here are other important events supported by Gantt control:

- Chart click
- Chart right-click
- Chart double-click
- Chart mouse over
- Horizontal scroll
- Vertical scroll
- Splitter resize

For more information, see the **[API reference](https://sapui5nightly.int.sap.eu2.hana.ondemand.com/#/api/sap.gantt.html)**.

<a id="usage-planned-features"></a>

###

<a id="usage-resources"></a>

## Resources

<a id="usage-elements-and-controls-1"></a>

#### Elements and Controls

- [Charts – Color Palettes](../foundations/best-practices/ui-elements/charts-vizframe/color-palettes.md#page-top) (guidelines)
- [Colors](../foundations/visual/colors/colors.md#page-top) (guidelines)
- [Table Toolbar](table-bar.md#page-top) (guidelines)
- [Tree Table](tree-table.md#page-top) (guidelines)

<a id="usage-implementation-1"></a>

#### Implementation

- [Gantt Chart Control](https://ui5.sap.com/#/entity/sap.gantt.simple.GanttChartWithTable) (SAPUI5 samples)
- [Gantt Chart Control](https://ui5.sap.com/#/entity/sap.gantt.simple.GanttChartContainer) (SAPUI5 API reference)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/gantt-chart/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/gantt-chart": {"": "page-top", "gantt-chart": "page-top", "sapganttganttchartcontainer": "page-sapganttganttchartcontainer", "usage": "tab-usage", "intro": "usage-intro", "use-the-gantt-chart-if": "usage-use-the-gantt-chart-if", "do-not-use-the-gantt-chart-if": "usage-do-not-use-the-gantt-chart-if", "responsiveness": "usage-responsiveness", "types": "usage-types", "layout": "usage-layout", "components": "usage-components", "global-toolbar": "usage-global-toolbar", "legend": "usage-legend", "settings": "usage-settings", "zooming": "usage-zooming", "chart-area": "usage-chart-area", "general": "usage-general", "time-axis": "usage-time-axis", "basic-shapes": "usage-basic-shapes", "relationships": "usage-relationships", "utilization-chart": "usage-utilization-chart", "recommendations": "usage-recommendations", "table-area": "usage-table-area", "behavior-and-interaction": "usage-behavior-and-interaction", "shape-selection": "usage-shape-selection", "shape-drag-and-drop": "usage-shape-drag-and-drop", "shape-resize": "usage-shape-resize", "relationship-creation": "usage-relationship-creation", "row-selection": "usage-row-selection", "planned-features": "usage-planned-features", "resources": "usage-resources", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/gantt-chart/usage": {"": "tab-usage", "intro": "usage-intro", "usage": "usage-usage", "use-the-gantt-chart-if": "usage-use-the-gantt-chart-if", "do-not-use-the-gantt-chart-if": "usage-do-not-use-the-gantt-chart-if", "responsiveness": "usage-responsiveness", "types": "usage-types", "layout": "usage-layout", "components": "usage-components", "global-toolbar": "usage-global-toolbar", "legend": "usage-legend", "settings": "usage-settings", "zooming": "usage-zooming", "chart-area": "usage-chart-area", "general": "usage-general", "time-axis": "usage-time-axis", "basic-shapes": "usage-basic-shapes", "relationships": "usage-relationships", "utilization-chart": "usage-utilization-chart", "recommendations": "usage-recommendations", "table-area": "usage-table-area", "behavior-and-interaction": "usage-behavior-and-interaction", "shape-selection": "usage-shape-selection", "shape-drag-and-drop": "usage-shape-drag-and-drop", "shape-resize": "usage-shape-resize", "relationship-creation": "usage-relationship-creation", "row-selection": "usage-row-selection", "planned-features": "usage-planned-features", "resources": "usage-resources", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}} -->
