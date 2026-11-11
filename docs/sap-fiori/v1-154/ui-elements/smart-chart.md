# Smart Chart

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/smart-chart)

The smart chart is a wrapper around existing chart types, and can be used together with all existing chart types within VizFrame.

<a id="page-sapuicompsmartchartsmartchart"></a>

#### sap.ui.comp.smartchart.SmartChart

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/smart-chart/usage)

warning

This guideline was written for release 1.52 and is no longer updated. For the latest design guidelines on charts, see [Chart (VizFrame)](chart.md#page-top) and [Chart Toolbar](chart-toolbar.md#page-top).

**Background:**\
As of guideline release 1.54, the SAP Fiori Design Guidelines contain only general guidelines for all implementations. These guidelines also apply for implementations using smart controls. You can still use the smart chart, but the exact features will no longer be updated in the design guidelines.

<a id="usage-intro"></a>

## Intro

The smart chart is a wrapper around existing chart types, and can be used together with all existing chart types within [VizFrame](https://ui5.sap.com/#/entity/sap.viz.ui5.controls.VizFrame/samples). The main purpose of the smart chart is to reduce development effort. However, this comes at the expense of decreased flexibility. The smart chart creates visualization based on the underlying OData service and the corresponding annotations. It also adds some generic functionality, such as a [toolbar](table-bar.md#page-top), [complex personalization settings](p13n-dialog-popup.md#page-top), [variant management](variant-management.md#page-top), [breadcrumb](breadcrumb.md#page-top), tooltip, drilldown and zoom capabilities. Everything that can be done using the smart chart can also be achieved using the standard [VizFrame Chart](chart.md#page-top), but with more development effort.

![Smart chart](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/smart-chart/media_1d283b165c7b4b9a31955c9d77df0a9f779c2a6f9.png?width=750&format=png&optimize=medium)

*Smart chart*

<a id="usage-usage"></a>

## Usage

<a id="usage-use-the-smart-chart-if"></a>

### Use the smart chart if:

- Data is fed through OData services.
- You need to reduce development effort.
- You would like to profit from drilldown and detailed information support.

<a id="usage-do-not-use-the-smart-chart-if"></a>

### Do not use the smart chart if:

- You create your own UI coding, and the data is **not** fed through OData services. In this case, use the [VizFrame chart](chart.md#page-top) instead.

<a id="usage-responsiveness"></a>

## Responsiveness

The smart chart is fully responsive It uses the [overflow toolbar control](toolbar-overview.md#usage-overflow-generic), which is a container based on sap.m.Toolbar and which provides overflow when its content does not fit in the visible area. The *Details* text button never moves into the overflow, since it has a central function.

![Size S](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/smart-chart/media_13d4dd01c87258b9d6aba37525e207b2e1536658c.png?width=750&format=png&optimize=medium)

*Size S*

![Size M](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/smart-chart/media_19858cf54294d2ad85b21d24689a50044317553b8.png?width=750&format=png&optimize=medium)

*Size M*

![Size L](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/smart-chart/media_155a11b40c435ca29fae98c2d445bacfcb023f906.png?width=750&format=png&optimize=medium)

*Size L*

<a id="usage-layout"></a>

## Layout

The header area contains the title of the smart chart, [variant management](variant-management.md#page-top), and the [toolbar](table-bar.md#page-top) itself. All of these elements are optional.\
The chart area shows the corresponding chart.

![Schematic visualization of the smart chart](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/smart-chart/media_16c926454b28c42bacf7f6914c5ccf1f8e3ccc726.png?width=750&format=png&optimize=medium)

*Schematic visualization of the smart chart*

<a id="usage-components"></a>

## Components

1. **Title and/or variant management:** The title provides a short, meaningful summary of the chart content. Use the [variant management](variant-management.md#page-top) control only if the user needs to save and load different filter settings and views of the chart.
2. **Breadcrumb:** The interactive [breadcrumb](breadcrumb.md#page-top) offers a history of the user’s drilldown path, enabling the user to return to the previous views of the chart.
3. **Details:** If one or more data points are selected, the user can see detailed information for the selection(s) using the *Details* button. In the [popover](popover.md#page-top), you can offer both global actions and actions at item level.
4. **Drilldown**: The chart provides two drilldown options:

   - The *Drill Up* / *Drill Down* arrow icon buttons that come by default with the chart.
   - The *Drill Down* button (*recommended*). If no data points are selected, the *Drill Down* button affects all the data in the chart. If one or more data points are selected, drilling down is based on the selection.
5. **Legend**: The *Toggle Legend Visibility* icon button toggles the legend on and off.
6. **Zoom in/out:** The *Zoom In* and *Zoom Out* icon buttons allow users to decrease or increase the number of data points they see in one view.
7. **Download:** The *Download* button downloads the current view of the chart.
8. **Chart personalization:** If you need to let users set the visibility of chart dimensions, or sort and filter data points, you can add a personalization dialog similar to the [P13n dialog](p13n-dialog-popup.md#page-top).
9. **Full screen:** The icon button toggles the full screen view.
10. **Chart type switch:** The *Selected Chart Type* icon button offers a [popover](popover.md#page-top) with the different available chart types.
11. **Tooltip:** Shows information about the data point on hover.

![Smart chart components](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/smart-chart/media_1575ff439215a3fce887726f1a8fe9776879c9ed5.png?width=750&format=png&optimize=medium)

*Smart chart components*

![Smart chart personalization dialog](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/smart-chart/media_1904f36c74c9b8978a605c3c73ae99e32e3be111b.png?width=750&format=png&optimize=medium)

*Smart chart personalization dialog*

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

<a id="usage-selection"></a>

### Selection

Data points can be selected by clicking or dragging. Both single selection and multiple selection are possible. Data points, labels, and legend items can be selected. Clicking into the background deselects all data points. For more information, see [Chart – Selection](../foundations/best-practices/ui-elements/charts-vizframe/selection.md#page-top).

<a id="usage-details"></a>

### Details

The *Details* [popover](popover.md#page-top) gives detailed information on each selection made in the chart. The number of selections is shown in brackets.

1. The *Details* popover shows detailed information on the selection.
2. Clicking on an item/selection in the popover shows the semantic navigation ([smart links](smart-link.md#page-top)) related to the selection. In the example below, the information is divided into two groups.
3. The third image shows the semantic navigation information for the selected group (*Name*).

<a id="usage-smart-chart---interaction-for-the-details-popover"></a>

#### Smart Chart \- Interaction for the 'Details' Popover

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/smart-chart/media_14e94171a926c9d69161a812b1a7fc3847324bfe4.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/smart-chart/media_10bceef3fd174de9a7c2f1f664a4eafda84a90c87.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/smart-chart/media_1c3a762da93a83eca85be0454dfdc43228b268560.png?width=750&format=png&optimize=medium)

<a id="usage-guidelines"></a>

## Guidelines

<a id="usage-semantic-colors"></a>

### Semantic Colors

To display chart measures, the smart chart uses semantic coloring based on the UI.DataPoint annotation.

Use semantic coloring when you want to show data points with negative, critical, positive or neutral meanings. Based on the defined threshold values, the color of each data point can be red, green, or orange. For more information on color use, see [Colors](../foundations/visual/colors/morning-horizon.md#page-top).

![Smart chart \- Semantic colors](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/smart-chart/media_1aaf629ec6c8fd984d85762b100d6ccb5505a7cda.png?width=750&format=png&optimize=medium)

*Smart chart \- Semantic colors*

<a id="usage-semantic-patterns"></a>

### Semantic Patterns

The smart chart supports [semantic patterns](../foundations/best-practices/ui-elements/charts-vizframe/chart-semantic-pattern.md#page-top), such as dashes, dots, or hatches, in order to distinguish:

- **Actual values**: What values *are* (solid pattern).
- **Projected values**: What values *might* be (dashed line, hatched areas).

<a id="usage-resources"></a>

## Resources

<a id="usage-elements-and-controls-1"></a>

#### Elements and Controls

- [Toolbar](table-bar.md#page-top) (guidelines)
- [Personalization Settings](p13n-dialog-popup.md#page-top) (guidelines)
- [Variant Management](variant-management.md#page-top) (guidelines)
- [Breadcrumb](breadcrumb.md#page-top) (guidelines)
- [VizFrame Charts](chart.md#page-top) (guidelines)

<a id="usage-implementation-1"></a>

#### Implementation

- [Smart Chart](https://ui5.sap.com/#/entity/sap.ui.comp.smartchart.SmartChart/samples) (SAPUI5 samples)
- [Smart Chart](https://ui5.sap.com/#/api/sap.ui.comp.smartchart.SmartChart.html) (SAPUI5 API reference)

<a id="usage-visual-design-1"></a>

#### Visual Design

- [Details Popover](https://wiki.wdf.sap.corp/wiki/display/visualcore/SmartChart_Popover) (visual design specification)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/smart-chart/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/smart-chart": {"": "page-top", "smart-chart": "page-top", "sapuicompsmartchartsmartchart": "page-sapuicompsmartchartsmartchart", "usage": "tab-usage", "intro": "usage-intro", "use-the-smart-chart-if": "usage-use-the-smart-chart-if", "do-not-use-the-smart-chart-if": "usage-do-not-use-the-smart-chart-if", "responsiveness": "usage-responsiveness", "layout": "usage-layout", "components": "usage-components", "behavior-and-interaction": "usage-behavior-and-interaction", "selection": "usage-selection", "details": "usage-details", "smart-chart---interaction-for-the-details-popover": "usage-smart-chart---interaction-for-the-details-popover", "guidelines": "usage-guidelines", "semantic-colors": "usage-semantic-colors", "semantic-patterns": "usage-semantic-patterns", "resources": "usage-resources", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1", "visual-design-1": "usage-visual-design-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/smart-chart/usage": {"": "tab-usage", "intro": "usage-intro", "usage": "usage-usage", "use-the-smart-chart-if": "usage-use-the-smart-chart-if", "do-not-use-the-smart-chart-if": "usage-do-not-use-the-smart-chart-if", "responsiveness": "usage-responsiveness", "layout": "usage-layout", "components": "usage-components", "behavior-and-interaction": "usage-behavior-and-interaction", "selection": "usage-selection", "details": "usage-details", "smart-chart---interaction-for-the-details-popover": "usage-smart-chart---interaction-for-the-details-popover", "guidelines": "usage-guidelines", "semantic-colors": "usage-semantic-colors", "semantic-patterns": "usage-semantic-patterns", "resources": "usage-resources", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1", "visual-design-1": "usage-visual-design-1"}} -->
