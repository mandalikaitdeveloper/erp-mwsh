# SAP Smart Business Framework

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/frameworks/analytical-frameworks/smart-business-drilldown-app)

<a id="page-intro"></a>

## Intro

SAP Smart Business drilldown is an analytical app. It enables the user to view and analyze the data of one key performance indicator (KPI).

![SAP Smart Business drilldown](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/frameworks/analytical-frameworks/media_1ecb91f0f1bd4289bf7fac15dd7b5ecfdb6191c73.png?width=750&format=png&optimize=medium)

*SAP Smart Business drilldown*

<a id="page-responsiveness"></a>

## Responsiveness

SAP Smart Business pages are responsive, but work best on either desktop or tablet devices.

![SAP Smart Business drilldown on desktop](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/frameworks/analytical-frameworks/media_1a50500bfbf1325ddd2c976ba97a744078f8951fd.png?width=750&format=png&optimize=medium)

*SAP Smart Business drilldown on desktop*

![SAP Smart Business drilldown on tablet](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/frameworks/analytical-frameworks/media_186d76f53e224cd4291663ac82381252b2b13bdd1.png?width=750&format=png&optimize=medium)

*SAP Smart Business drilldown on tablet*

![SAP Smart Business drilldown on phone](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/frameworks/analytical-frameworks/media_14d6edc1b5e0a5e2c5775fa8dea8476c48831764c.png?width=750&format=png&optimize=medium)

*SAP Smart Business drilldown on phone*

<a id="page-layout"></a>

## Layout

The page consists of a header and a chart area.

<a id="page-behavior-and-interaction"></a>

## Behavior and Interaction

The header area (light blue bar) at the top contains a smart filter bar with KPI information and the facet filters. The facet filters act as a cross filter secondary to smart filters providing multiple dimensions. By clicking on the blue bar, you can open or close the filter area.

![SAP Smart Business drilldown \- Filter selection](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/frameworks/analytical-frameworks/media_16d001cf15ee2031ec1ef78629aec366697f70dc8.png?width=750&format=png&optimize=medium)

*SAP Smart Business drilldown \- Filter selection*

![SAP Smart Business drilldown after filter selection](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/frameworks/analytical-frameworks/media_1c479a2ce38d8352345bc46ae6bfb857a5f87d3d6.png?width=750&format=png&optimize=medium)

*SAP Smart Business drilldown after filter selection*

If the user clicks on the *Show Mini Tiles* button in the top right corner, the header expands and displays a set of tiles that contain KPIs and their corresponding micro charts. Tiles of the same KPI open a popover with KPI details as well as tiles with associated KPIs when clicked navigate to another dashboard.

![SAP Smart Business drilldown with message popover on a KPI tile](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/frameworks/analytical-frameworks/media_1ac762b7ac2577bce2a4812754bdb521ef3a7bcb9.png?width=750&format=png&optimize=medium)

*SAP Smart Business drilldown with message popover on a KPI tile*

![](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/frameworks/analytical-frameworks/media_15a95f318412cb798e736188bf7e54acab9a14fb7.jpg?width=750&format=jpg&optimize=medium)

When the header is collapsed and all the filters are set, maximum real estate is available for analysis of the content in the chart area below. The [chart toolbar](../../../ui-elements/chart-toolbar.md#page-top) provides a number of standard interactions. You can switch between different views, chart types, and a table view. The chart can also be enlarged to full screen size.

![SAP Smart Business drilldown with one selected data point](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/frameworks/analytical-frameworks/media_1cdcf252192fd556090a054caead3c0dc5a4d11e5.png?width=750&format=png&optimize=medium)

*SAP Smart Business drilldown with one selected data point*

![SAP Smart Business drilldown with two selected data points](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/frameworks/analytical-frameworks/media_1c791e21ff433c6f01ef3f9e31161ce26b24f8ab6.png?width=750&format=png&optimize=medium)

*SAP Smart Business drilldown with two selected data points*

<a id="page-resources"></a>

## Resources

<a id="page-elements-and-controls-1"></a>

#### Elements and Controls

- [Object Header](https://www.sap.com/internal/fiori-design-web/object-header/) (guidelines)
- [Generic Tiles](../../../ui-elements/tile.md#page-top) (guidelines)
- [Chart Container](../../../ui-elements/chart.md#page-top) (guidelines)

<a id="page-implementation-1"></a>

#### Implementation

- [Object Header](https://ui5.sap.com/#/sample/sap.m.sample.ObjectHeaderTitleSel/preview) (SAPUI5 samples)
- [Tiles](https://ui5.sap.com/#/entity/sap.suite.ui.commons.GenericTile/samples) (SAPUI5 samples)
- [Chart Container](https://ui5.sap.com/#/entity/sap.suite.ui.commons.ChartContainer) (SAPUI5 samples)

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/discover/frameworks/analytical-frameworks/smart-business-drilldown-app": {"": "page-top", "sap-smart-business-framework": "page-top", "intro": "page-intro", "responsiveness": "page-responsiveness", "layout": "page-layout", "behavior-and-interaction": "page-behavior-and-interaction", "resources": "page-resources", "elements-and-controls-1": "page-elements-and-controls-1", "implementation-1": "page-implementation-1"}} -->
