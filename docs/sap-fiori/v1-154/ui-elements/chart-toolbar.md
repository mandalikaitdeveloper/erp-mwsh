# Chart Toolbar

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/chart-toolbar)

The chart toolbar acts as a container for charts.

<a id="page-sapsuiteuicommonschartcontainer--sapmbar"></a>

#### sap.suite.ui.commons.ChartContainer \| sap.m.Bar

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/chart-toolbar/usage)

<a id="usage-intro"></a>

## Intro

The chart toolbar acts as a container for charts.

The width and height of the chart container are never defined by the app, but are always set by the container itself (as explained in [Size of the Chart Container](../foundations/best-practices/ui-elements/charts-vizframe/size-of-the-chartcontainer.md#page-top)).

The toolbar is mandatory. Small charts or [micro charts](https://www.sap.com/design-system/fiori-design-web/v1-145/ui-elements/micro-chart), such as dashboards, table cells, and small frames are an exception to this rule. In these cases, the developer must provide a consistent UI to enable action on the chart.

The toolbar is always placed on top of the chart. It provides actions such as multiple box selection for selecting dimensions, full screen format, personalization actions, and a toggle function for showing and hiding legends.

<a id="usage-responsiveness"></a>

## Responsiveness

The chart container uses the sap.m.OverflowToolbar control. It is a container based on sap.m.Toolbar that provides overflow when its content does not fit in the visible area. For more information, please refer to the [toolbar overview](toolbar-overview.md#usage-responsiveness) article (under Responsiveness).

![Chart toolbar – Size L](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/chart-toolbar/media_1d836296792fd447472804da0faa5f1369713c4da.png?width=750&format=png&optimize=medium)

*Chart toolbar – Size L*

![Chart toolbar – Size S](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/chart-toolbar/media_1e5e5508788f87486c0743b13f691fce751783131.png?width=750&format=png&optimize=medium)

*Chart toolbar – Size S*

<a id="usage-components"></a>

## Components

The following content can be part of the chart toolbar. Use only the content your users really need and display them in the order shown below:

- [Title](title.md#page-top)
- [Variant management](variant-management.md#page-top) or perspective switch
- Business actions (app-specific)
- Actions for content management

  - *Show Legend* / *Hide Legend*
  - *Zoom In*
  - *Zoom Out*
  - *Settings*
- *Minimize* / *Maximize*
- View switch (between different chart types or between chart and [table](../foundations/best-practices/ui-elements/tables/table-overview.md#page-top))
- Overflow

![Components of the chart toolbar](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/chart-toolbar/media_1f193c8562d83e34c14eedad369f70aac25fb8e79.png?width=750&format=png&optimize=medium)

Components of the chart toolbar

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

<a id="usage-business-actions-app-specific"></a>

### Business Actions (app-specific)

If needed, you can define your own actions for the app using transparent **text** [buttons](button.md#page-top) only. If multiple actions are required, sort them, starting with the most important action (\= primary action) on the left. You can emphasize the primary action using a ghost button.

More information:

- [Button Types](button.md#usage-types)
- [Action Placement](../foundations/best-practices/global-patterns/action-placement.md#page-top)

![Chart toolbar with business actions](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/chart-toolbar/media_1750cd4789c31d5c6d43d10e15d2e143f7483cb36.png?width=750&format=png&optimize=medium)

*Chart toolbar with business actions*

![Chart toolbar with emphasized primary business action](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/chart-toolbar/media_114547c4a1683130f92a25334e9fb1da90e64bb63.png?width=750&format=png&optimize=medium)

*Chart toolbar with emphasized primary business action*

<a id="usage-title"></a>

### Title

A title provides a short, meaningful summary of the content, often in a single word. To display a title, use the [title](title.md#page-top) control.

Use a [title](title.md#page-top) if you need the chart toolbar, and if the [title](title.md#page-top) of the [chart](chart.md#page-top) is not indicated in the surrounding area. Note that the [title](title.md#page-top) is truncated if there is not enough space.

![Chart toolbar \- Title](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/chart-toolbar/media_112384d3d7365677792063fcf77142af1c6e84141.png?width=750&format=png&optimize=medium)

*Chart toolbar \- Title*

<a id="usage-variant-management"></a>

### Variant Management

In charts, a variant stores all the settings that define the chart view (for example, the selected dimensions and the sort and filter settings). The [variant management control](variant-management.md#page-top) enables users to load, save, and change variants. In most cases, [variant management](variant-management.md#page-top) replaces the [title](title.md#page-top).

![Chart toolbar \- Variant management](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/chart-toolbar/media_182c7624b1d7e525505ed56b2c27b02e705b07f08.png?width=750&format=png&optimize=medium)

*Chart toolbar \- Variant management*

<a id="usage-title-and-variant-management"></a>

### Title and Variant Management

If you need both a [title](title.md#page-top) and [variant management](variant-management.md#page-top), place the [variant management](variant-management.md#page-top) control directly after the [title](title.md#page-top). Use a separator between the [title](title.md#page-top) and [variant management](variant-management.md#page-top).

Since using both controls often leads to truncation problems, this pattern is not recommended.

![Chart toolbar \- Title with variant management](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/chart-toolbar/media_151a19de9dbcbeab180e1a0fd7183acfd94a111d6.png?width=750&format=png&optimize=medium)

*Chart toolbar \- Title with variant management*

<a id="usage-perspective-switch"></a>

### Perspective Switch

![Chart toolbar \- Perspective switch](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/chart-toolbar/media_1b5a1b74958370572eec8ec0a91494d2a79891aa5.png?width=750&format=png&optimize=medium)

*Chart toolbar \- Perspective switch*

The perspective switch is left-aligned in the toolbar. It can be used to switch between different dimensions. We recommend using a [select control](select.md#page-top), but any other dropdown control can be used as well. The perspective switch replaces the [title](title.md#page-top) and the [variant management](variant-management.md#page-top) control.

For SAP Smart Business apps, the view incorporates and defines the chart description, the dimension, the measure, and the defaulted chart type. The various views are preconfigured and maintained by an SAP Smart Business administrator.

Ensure that all switches have a meaningful title. We recommend using a short chart description followed by the dimensions:

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/chart-toolbar/media_1b252e1a3571d3bbc2d2a3fe30d4d0e44e1f185c6.png?width=750&format=png&optimize=medium)

![Simple perspective](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/chart-toolbar/media_1b2f04cec517cacf3903a7a1dbaf815d4a5acc756.png?width=750&format=png&optimize=medium)

*Simple perspective*

You also have the option of extending the perspective switch if the app needs to switch between specific subdimensions. The number of dimensions and subdimensions that are needed depends on the app.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/chart-toolbar/media_1c9d079afabe840109b12d7c12cc090c9b2a59e18.png?width=750&format=png&optimize=medium)

![Perspective view with subdimension](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/chart-toolbar/media_103df168ebece7675fd257a3e17084a65576bf09f.png?width=750&format=png&optimize=medium)

*Perspective view with subdimension*

If the app does not need a perspective switch, use the chart title (property: title).

![Chart with title](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/chart-toolbar/media_151affbb767405846cebed5a6cd1c50b0072304ef.png?width=750&format=png&optimize=medium)

*Chart with title*

<a id="usage-legend-generic"></a>

### Legend (Generic)

![Chart toolbar with legend button](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/chart-toolbar/media_1960d0629a3a33535711244cc9672c75e419e8c63.png?width=750&format=png&optimize=medium)

*Chart toolbar with legend button*

The *Legend* button (property: ShowLegend) is the first generic action. The user clicks this button to hide or show the chart legend.

The legend also allows the user to select or deselect data points.

<a id="usage-zoom-inzoom-out"></a>

### Zoom In/Zoom Out

We recommend offering the zoom feature on the chart toolbar. Two icon buttons depicting a magnifying glass are then displayed. When the user clicks the *Zoom In* or *Zoom Out* button, the chart zooms accordingly.

![Chart with zoom in/out buttons](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/chart-toolbar/media_1afa130392425e1676981dc2188d0c12930ebd8e8.png?width=750&format=png&optimize=medium)

*Chart with zoom in/out buttons*

<a id="usage-settings"></a>

### Settings

You can add a *Settings* button to the chart toolbar to enable app-specific settings (property: ShowPersonalization). The corresponding popover or dialog must also be implemented by the app team.

We do not recommend using this feature. If you do choose to use it, exercise caution. Bear in mind that the perspective switch feature already allows preconfiguration of several combinations of dimensions, measures, and chart type selections.

When viewing charts, users do not usually want to think about which chart types, dimensions, or measures are most suitable in a particular use case. Instead, decide on the most valuable chart/dataset combinations for the end user beforehand and provide users with the most appropriate preconfigured chart view.

![Chart personalization action](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/chart-toolbar/media_16c150c4f90fd6c6a8170b7812b847c507e8a4790.png?width=750&format=png&optimize=medium)

*Chart personalization action*

<a id="usage-view-switch-generic"></a>

### View Switch (Generic)

![Chart toolbar with view switch](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/chart-toolbar/media_130344aad94d03bfd40e79370e4caa42f254ac6dc.png?width=750&format=png&optimize=medium)

*Chart toolbar with view switch*

View switches are right-aligned in the toolbar. They allow the user to switch between different chart types or table layouts. You need to offer the view switch if the chart relies on subtle color differences or color gradients. Users with visual impairments can then use the table view.

Switches are optional. The buttons can be hidden if there is no need to switch between different charts or tables.

Be careful when choosing the chart types and the number of switches. For each app, decide which chart types are best suited to visualizing data in the user’s context.

We recommend using no more than three types of visualization. The sequence of chart type switches is not fixed, but we recommend sorting them by importance and usage within the respective app.

The segmented button control is used to display the chart types. The control highlights the chart that is currently displayed.

<a id="usage-view-switch--switch-between-chart-and-table"></a>

#### View Switch – Switch Between Chart and Table

The view switch allows you to switch easily between tables and charts.

Some actions are only available in certain views. For example, the *Legend* icon is only visible in the chart view. If the user selects the table view, the *Filter* action is visible and the *Legend* icon is hidden.

<a id="usage-icon-usage"></a>

#### Icon Usage

Each visualization of a chart is represented by an icon. The [icon explorer](https://ui5.sap.com/test-resources/sap/m/demokit/iconExplorer/webapp/index.html#/overview/SAP-icons) helps you to find the most appropriate icon.

![Bar chart:](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/chart-toolbar/media_11d2cab62ab2e482532a003d2134b9e305fd2a7ca.png?width=750&format=png&optimize=medium)

*Bar chart: "SAP-icons" font \- Unicode: #e02c \- Name: horizontal-bar-chart*

![Horizontal bullet chart:](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/chart-toolbar/media_112183d1976993b3c4a7dacf33c5d22d15e348950.png?width=750&format=png&optimize=medium)

*Horizontal bullet chart: "SAP-icons" font \- Unicode: #e215*

![Vertical bullet chart:](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/chart-toolbar/media_17d9dd547700984136e5e919cf295a4e66b045488.png?width=750&format=png&optimize=medium)

*Vertical bullet chart: "SAP-icons" font \- Unicode: #e216*

![Combined column line chart:](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/chart-toolbar/media_13a8c264e33bcedad3c8ef3f5a0dce85e02f82059.png?width=750&format=png&optimize=medium)

*Combined column line chart: "SAP-icons" font \- Unicode: #e11f \- Name: business-objects-experience*

![Stacked bar chart:](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/chart-toolbar/media_178e629ee6f57d7d46a862fe483af2ba99c94f94f.png?width=750&format=png&optimize=medium)

*Stacked bar chart: "SAP-icons" font \- Unicode: #e183 \- Name: horizontal-stacked-chart*

![Stacked column 100% chart:](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/chart-toolbar/media_10d796afc643f28cf28a4d5a5e71943a25f2054ef.png?width=750&format=png&optimize=medium)

*Stacked column 100% chart: "SAP-icons" font \- Unicode: #e180 \- Name: full-stacked-column-chart*

![Bar chart:](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/chart-toolbar/media_1be3775998ff2a2c92de968bdea1726ffb323d9ca.png?width=750&format=png&optimize=medium)

*Bar chart: "SAP-icons" font \- Unicode: #e182 \- Name: horizontal-bar-chart-2*

![Column chart:](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/chart-toolbar/media_10d20c15fe446f6fc95f25ae32808db344409b6ba.png?width=750&format=png&optimize=medium)

*Column chart: "SAP-icons" font \- Unicode: #e0ef \- Name: vertical-bar-chart*

![Pie chart:](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/chart-toolbar/media_1cfe819024e90d3e9ce587cce31054b32aa6f7174.png?width=750&format=png&optimize=medium)

*Pie chart: "SAP-icons" font \- Unicode: #e015 \- Name: pie-chart*

![Stacked bar 100% chart:](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/chart-toolbar/media_14851251fb8a5c70e24faa4071867660a14e908d5.png?width=750&format=png&optimize=medium)

*Stacked bar 100% chart: "SAP-icons" font \- Unicode: #e17f \- Name: full-stacked-chart*

![Table chart:](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/chart-toolbar/media_1805eaf1c18b2e76dfe084a33d2e0614655323607.png?width=750&format=png&optimize=medium)

*Table chart: "SAP-icons" font \- Unicode: #e0bb \- Name: table-chart*

![Heatmap:](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/chart-toolbar/media_1df7b0be76e7a6051c9f2d5be01788a799edaa3b4.png?width=750&format=png&optimize=medium)

*Heatmap: "SAP-icons" font \- Unicode: #e214*

![Bubble chart:](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/chart-toolbar/media_115400e6609ed9fcb13bf8e03d56c40032b9075b4.png?width=750&format=png&optimize=medium)

*Bubble chart: "SAP-icons" font \- Unicode: #e18e \- Name: bubble-chart*

![Column chart:](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/chart-toolbar/media_199cacfa381069acb66212d5b9e85b0a53fcc2928.png?width=750&format=png&optimize=medium)

*Column chart: "SAP-icons" font \- Unicode:  \- Name: vertical-bar-chart-2*

![Donut chart:](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/chart-toolbar/media_12a16758b6b842f578e02f1edf156004c8263f593.png?width=750&format=png&optimize=medium)

*Donut chart: "SAP-icons" font \- Unicode: #e213*

![Scatter chart:](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/chart-toolbar/media_1c2abce230482cdc782d5a758bbbdeca1d04c4dac.png?width=750&format=png&optimize=medium)

*Scatter chart: "SAP-icons" font \- Unicode: \& #xe18f; \- Name: scatter-chart*

![Stacked column chart:](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/chart-toolbar/media_108a928abe14ff2ed6f78af8110a8323013c16620.png?width=750&format=png&optimize=medium)

*Stacked column chart: "SAP-icons" font \- Unicode: #e184 \- Name: vertical-stacked-chart*

![Map:](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/chart-toolbar/media_181aede8904e532e1faa89bcc66130e04cadc0ed9.png?width=750&format=png&optimize=medium)

*Map: "SAP-icons" font \- Unicode: #e185 \- Name: choropleth-chart*

<a id="usage-maximize--minimize"></a>

### Maximize / Minimize

![Chart toolbar with maximize button](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/chart-toolbar/media_122a1a7d7ed0199db43655629f3ea0986b6c607f0.png?width=750&format=png&optimize=medium)

*Chart toolbar with maximize button*

In addition to zooming, the app can use the full screen mode of the chart container (property: FullScreen).

The user can open the chart in a full screen dialog via this toggle button. When the chart is maximized, the :icon-full-screen*Maximize* button is replaced by a corresponding :icon-exitfullscreen*Minimize* button.

<a id="usage-overflow-generic"></a>

### Overflow (Generic)

See [Overflow](toolbar-overview.md#usage-overflow-generic) in the *Toolbar Overview* article.

<a id="usage-guidelines"></a>

## Guidelines

See the detailed [Guidelines](toolbar-overview.md#usage-guidelines) section in the *Toolbar Overview* article.

<a id="usage-additional-guidelines"></a>

### Additional Guidelines

- Think carefully about what actions you really need in the chart toolbar – do not overload the toolbar with actions.
- Try to put the actions as close to the content as possible.
- Use [appropriate tooltips](../foundations/writing-and-wording/ux-writing/ui-text-guidelines-for-sap-fiori.md) to label icon buttons in the chart toolbar.

<a id="usage-resources"></a>

## Resources

<a id="usage-elements-and-controls-1"></a>

#### Elements and Controls

- [Chart Overview](https://www.sap.com/design-system/fiori-design-web/v1-145/ui-elements/chart) (guidelines)
- [Chart Types](https://www.sap.com/design-system/fiori-design-web/v1-145/foundations/best-practices/ui-elements/charts-vizframe/chart-types) (guidelines)
- [Chart – Behavior and Interaction](https://www.sap.com/internal/fiori-design-web/behavior-interaction/) (guidelines)
- [Chart – Embedding](https://www.sap.com/design-system/fiori-design-web/v1-145/foundations/best-practices/ui-elements/charts-vizframe/embedding) (guidelines)
- [Chart – Color Palettes](../foundations/best-practices/ui-elements/charts-vizframe/color-palettes.md#page-top) (guidelines)

<a id="usage-implementation-1"></a>

#### Implementation

- [Bar](https://ui5.sap.com/#/api/sap.m.Bar) (SAPUI5 samples)
- [Buttons](https://ui5.sap.com/#/entity/sap.m.Button) (SAPUI5 samples)
- [Chart Container](https://ui5.sap.com/#/entity/sap.suite.ui.commons.ChartContainer) (SAPUI5 samples)
- [Overflow Toolbar](https://ui5.sap.com/#/entity/sap.m.OverflowToolbar) (SAPUI5 samples)
- [Bar](https://ui5.sap.com/#/api/sap.m.Bar) (SAPUI5 API reference)
- [Buttons](https://ui5.sap.com/#/api/sap.m.Button) (SAPUI5 API reference)
- [Chart Container](https://ui5.sap.com/#/api/sap.suite.ui.commons.ChartContainer) (SAPUI5 API reference)
- [Overflow Toolbar](https://ui5.sap.com/#/api/sap.m.OverflowToolbar) (SAPUI5 API reference)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/chart-toolbar/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/chart-toolbar": {"": "page-top", "chart-toolbar": "page-top", "sapsuiteuicommonschartcontainer--sapmbar": "page-sapsuiteuicommonschartcontainer--sapmbar", "usage": "tab-usage", "intro": "usage-intro", "responsiveness": "usage-responsiveness", "components": "usage-components", "behavior-and-interaction": "usage-behavior-and-interaction", "business-actions-app-specific": "usage-business-actions-app-specific", "title": "usage-title", "variant-management": "usage-variant-management", "title-and-variant-management": "usage-title-and-variant-management", "perspective-switch": "usage-perspective-switch", "legend-generic": "usage-legend-generic", "zoom-inzoom-out": "usage-zoom-inzoom-out", "settings": "usage-settings", "view-switch-generic": "usage-view-switch-generic", "view-switch--switch-between-chart-and-table": "usage-view-switch--switch-between-chart-and-table", "icon-usage": "usage-icon-usage", "maximize--minimize": "usage-maximize--minimize", "overflow-generic": "usage-overflow-generic", "guidelines": "usage-guidelines", "additional-guidelines": "usage-additional-guidelines", "resources": "usage-resources", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/chart-toolbar/usage": {"": "tab-usage", "intro": "usage-intro", "responsiveness": "usage-responsiveness", "components": "usage-components", "behavior-and-interaction": "usage-behavior-and-interaction", "business-actions-app-specific": "usage-business-actions-app-specific", "title": "usage-title", "variant-management": "usage-variant-management", "title-and-variant-management": "usage-title-and-variant-management", "perspective-switch": "usage-perspective-switch", "legend-generic": "usage-legend-generic", "zoom-inzoom-out": "usage-zoom-inzoom-out", "settings": "usage-settings", "view-switch-generic": "usage-view-switch-generic", "view-switch--switch-between-chart-and-table": "usage-view-switch--switch-between-chart-and-table", "icon-usage": "usage-icon-usage", "maximize--minimize": "usage-maximize--minimize", "overflow-generic": "usage-overflow-generic", "guidelines": "usage-guidelines", "additional-guidelines": "usage-additional-guidelines", "resources": "usage-resources", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}} -->
