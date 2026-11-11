# Map

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/maps)

Maps are used to visualize data in an easy and intuitive way.

<a id="page-sapuivbmanalyticmap--sapuivbmgeomap"></a>

#### sap.ui.vbm.AnalyticMap \| sap.ui.vbm.GeoMap

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/maps/usage)

<a id="usage-intro"></a>

## Intro

Maps are used to visualize data in an easy and intuitive way. A map is a symbolic visual illustration of areas, regions, and themes. SAP Visual Business supports analytic maps and geographic maps.

The **analytic map** shows regions such as continents or countries. Another term for this kind of map is a choropleth map.

In the context of a business application, the analytic map is useful for displaying quantitative or qualitative data by coloring various regions.

The analytic map is the best choice if you want to visualize region-specific values, such as for visualizing the sales revenue for different countries.

![Analytic map](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/maps/media_15a40a5bbc700937d026f62475f1ce2ead015ff26.png?width=750&format=png&optimize=medium)

*Analytic map*

The **geomap** displays geographic elements like roads, cities, forests, and other details and is mostly used for navigation. In the context of a business application, a geomap is useful for displaying points of interest, area objects, or other charts over the map.

The geomap is the best choice if you have location-based data, and you want to show a road map, satellite map, or another specialist map in the background. For example, a geomap is good for visualizing the revenue of stores.

![Geomap](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/maps/media_11695d582d634d0d2a2087b245106a108e4968312.png?width=750&format=png&optimize=medium)

*Geomap*

In addition to the analytic map and geomap control, the [SAP UI5 map container control](https://www.sap.com/internal/fiori-design-web/map-container/) provides you with a toolbar on top of the map. It also enables you to switch between maps and charts, includes personalization, provides a full screen mode, and enables you to include a list panel stack for displaying content on top of the map.

<a id="usage-components"></a>

## Components

A map can include any of the following elements:

- Toolbar (optional)
- Navigation tools:

  - Legend (optional)
  - Navigation control (optional) and scale (optional)
- Symbols for improved visualization of use cases:

  - Spots (optional)
  - Labels (optional)
  - Circles/geocircles (optional)
  - Areas (optional)
  - Routes (optional)
  - Container (optional) – here an arbitrary SAPUI5 control or chart can be shown on a map

<a id="usage-toolbar"></a>

### Toolbar

If you need a toolbar, use the [SAP UI5 map container control](https://www.sap.com/internal/fiori-design-web/map-container/).

<a id="usage-navigation-tools"></a>

### Navigation Tools

<a id="usage-legend"></a>

#### Legend

A panel containing a legend is displayed and expanded by default. You can collapse, expand, hide, or move the legend anywhere on the map if necessary.

The legend can be used interactively, in which case you have to enable the legend click event, which is provided by the control.

![Legend](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/maps/media_12d13d14fe726b1da6638a6a3234d9c1d5459ec6a.png?width=750&format=png&optimize=medium)

*Legend*

<a id="usage-navigation-control-and-scale"></a>

#### Navigation Control and Scale

Use the navigation control only if you do not use the chart container toolbar.

The navigation control is responsive and adapts to mobile and desktop devices. For mobile devices, the zoom function is visualized by using “*\+*” and “*–*”, while an extended navigation tool is used for the desktop version.

The scale of a geomap is shown by default, although for analytic map it is not.

![Desktop navigation](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/maps/media_1823e5580505696d9a3c8513eb83bf7e8abf6bcb2.png?width=750&format=png&optimize=medium)

*Desktop navigation*

![Navigation for mobile devices](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/maps/media_132fb8d4b3634046f2d76bb91d05ce737bde5d723.png?width=750&format=png&optimize=medium)

*Navigation for mobile devices*

<a id="usage-symbols-for-improved-visualization-of-use-cases"></a>

### Symbols for Improved Visualization of Use Cases

<a id="usage-spots"></a>

#### Spots

You can use spots to visualize specific locations on the map. There are five different types of spots: the default blue spot without any semantic value and the four semantic spots with icons. Adding numbers or text to a spot will replace an existing icon on the spot.

If you want to use a number with more than one digit, or text with up to five characters, you can use the relevant predefined spots that are provided. Spots are available for numbers containing up to one, three, and five digits. For text, spots are available for up to five characters (in all five colors). Use the label for numbers or text that exceed these limits. Ensure that numbers and texts on spots are not translated; if this is necessary, use labels.

![Default spot](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/maps/media_1c5ea50e8b163416ac09318b797365bf34fb0453b.png?width=750&format=png&optimize=medium)

*Default spot*

![Spots with default icons](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/maps/media_15d6d365b2538dbd50fd6eb87e16a49e50405261f.png?width=750&format=png&optimize=medium)

*Spots with default icons*

![Spots with numbers or text](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/maps/media_1cda059d66d1e647864b8c0a487292e86d0d2b7ef.png?width=750&format=png&optimize=medium)

*Spots with numbers or text*

<a id="usage-labels"></a>

#### Labels

You can use a label to provide more information about a symbol. The label supports multiple lines and should be equally aligned for a group of symbols; for example, use the same alignment for all labels of spots.

For routes, the position of the label adapts to the map section. In other words, the label moves on the route so you can always see it at any zoom level. If a label is not sufficient, we recommend you use a container with the appropriate SAPUI5 control.

The label is available in five different colors: the default (neutral) white label and the semantic labels. The label adapts to the number of digits, and the content of the labels is translated if necessary.

In cases where a spot is insufficient, for example, if you want to include content that needs to be translated or that exceeds five characters, you can use a label instead of a spot. The label is available in four semantic colors, with or without anchors. It can be used as a standalone without any other symbols, like spots or routes.

![Default label on a route](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/maps/media_196b1567067e0b536d34382cd442e6459ff1edc5e.png?width=750&format=png&optimize=medium)

*Default label on a route*

![Standalone labels with semantic colors, with and without anchors](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/maps/media_16f3744eaf1698c744ad537beb611a58483bdf7e1.png?width=750&format=png&optimize=medium)

*Standalone labels with semantic colors, with and without anchors*

<a id="usage-circlesgeocircles"></a>

#### Circles/Geocircles

You can use circles to visualize specific, quantitative parameters, while geocircles can be used to visualize specific sizes or measures. The difference between circles and geocircles is as follows:

- Circles: Radius is given in pixels – constant screen size.
- Geocircles: Radius is given in meters – constant size in reality.

A use case for circles on a map might be to show the size of the biggest towns in a region or the revenue of a company per production location.

![Analytic map displaying two parameters](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/maps/media_14841934a59461be192fc5a2ccfd41d388c83e7d3.png?width=750&format=png&optimize=medium)

*Analytic map displaying two parameters*

![Geomap with circles](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/maps/media_1a08d9048c817ad6439519c464e3466fa5d08c0f7.png?width=750&format=png&optimize=medium)

*Geomap with circles*

<a id="usage-areas"></a>

#### Areas

You can visualize personalized areas. This can be used, for example, for visualizing regions such as countries or zip code zones.

![Analytic map with areas (based on regions)](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/maps/media_1053332e33a534d723d2153c759e5646fdb25a163.png?width=750&format=png&optimize=medium)

*Analytic map with areas (based on regions)*

![Geomap with areas](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/maps/media_17966b60e71dae619a84a1a32faffd8a9eb8e0ec9.png?width=750&format=png&optimize=medium)

*Geomap with areas*

<a id="usage-routes"></a>

#### Routes

Routes can be displayed on maps with varying levels of detail, such as a map of the world or a local/national map depicting transport networks. For both levels of detail, app developers can adjust the following properties:

- Dot width: The default dot width for a route is zero, which results in a solid line. You can adjust the dot width to enable dotted or dashed lines, or a combination of dots and dashes.
- Route width: App developers can choose an appropriate route width. We recommend a route width of 3 px.
- Color: We recommend that you use the SAP Fiori chart colors.
- Arrow head: The route does not have an arrow head by default. You can enable an arrow head for the start and end points by changing the start or end property to 1\.
- Direction indicator (only if arrow heads are enabled): The direction indicator is not set by default. If the direction of a route should always be visible, you can use the direction indicator, which displays additional arrows/triangles on the route as soon as the start or end point arrows are outside the visible area. In addition to the direction indicator, we recommend that you also use a white borderline.
- Borderline: No borderline is set by default. For accessibility reasons, we recommend that you only use a borderline to make a route more visible on the map.
- Curved route: Routes are displayed as straight by default. You can change them from straight to curved to display flight routes or bidirectional routes.

For accessibility reasons, we recommend that you use not only color, but also dot width for differentiation purposes. For example, use a solid line for planned routes and a dashed line for unplanned routes.

![Analytic map with route](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/maps/media_188708fbee33de484dc6065b55db3390120163426.png?width=750&format=png&optimize=medium)

*Analytic map with route*

![Analytic map with flight routes](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/maps/media_1cb2288f26a088a8eaca0d6c4adea7abf21bf7add.png?width=750&format=png&optimize=medium)

*Analytic map with flight routes*

![Geomap with route](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/maps/media_11f9b678bb6b455348ca75a626ddd5ff67cd8e3ca.png?width=750&format=png&optimize=medium)

*Geomap with route*

<a id="usage-container"></a>

#### Container

You can use containers to display an arbitrary SAPUI5 control on the map. The map control only provides the container. The default container is transparent without a border. The app team can personalize the container (in terms of fill, border, and size) and add an arbitrary SAPUI5 control.

![Analytic map with container containing another SAPUI5 control](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/maps/media_1ff8c54c12bdf2c42c0598ef172d3563656b8d4ee.png?width=750&format=png&optimize=medium)

*Analytic map with container containing another SAPUI5 control*

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

<a id="usage-zoom"></a>

### Zoom

There are four ways of performing a zoom:

- Navigation tool: use the navigation controls to zoom in and out.
- Mouse wheel: use the mouse wheel to zoom in and out.
- Gesture: on a touchscreen, use the ‘pinch and spread’ gestures.
- Keyboard: use the ‘\+’ and ‘-‘ keys to zoom in and out, or use the ‘Z’ key to use the rectangular zoom.

<a id="usage-thumbnail-mode-minimized-map-control"></a>

### Thumbnail Mode (Minimized Map Control)

The map control can be minimized to a thumbnail, which can be used for tiles on the [SAP Fiori launchpad](../foundations/integration-and-services/sap-fiori-launchpad/launchpad.md#page-top) or for the [object page](../page-types/floorplans/object-page.md#page-top). Note that the thumbnail is a full-scale VBI control. If you use data binding, the thumbnail is updated automatically.

The app development team can specify the size of the thumbnail.

In the minimized state, only the thumbnail click event is available; all other mouse, keyboard, and touch events are disabled.

<a id="usage-clustering"></a>

### Clustering

To avoid cluttered screens with too many objects on the map, you can use one of three cluster algorithms:

- Grid clustering: Visual objects are clustered based on a grid. You can have multiple grid-based clusters. The visualization object is placed in the center of the grid cell with a specified offset.
- Tree clustering: Complex clustering based on Voronoi diagrams. The clustering itself is based on the areas in the Voronoi diagram, and cluster objects are aggregated to a hierarchy over several levels of detail.
- Distance clustering: Visual objects are clustered based on the visible distance between them. Objects are aggregated to a cluster object as long as they are within a specified range from the start object. The start object of a cluster is not specifically defined; only the nearest object that does not belong to a cluster is taken. The visualization objects are placed in the center of gravity of the covered objects. Thus the actual distance between them may vary. This type of clustering is fast, but the results may not be very convincing.

The control for visualizing clusters provides cluster icons in the four semantic colors (four types). If no type or text has been set, the default neutral, gray cluster is used. App developers can personalize the icons provided as follows:

- Change color
- Change icon
- Add text
- Replace the cluster icons provided with their own

![Default cluster](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/maps/media_12c28c1f9ad29447bd41be4a00982986c94592f2e.png?width=750&format=png&optimize=medium)

*Default cluster*

![Cluster icons provided (four types; without text)](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/maps/media_1cdf7d157290b5244e57229f05dbfc7d766667b90.png?width=750&format=png&optimize=medium)

*Cluster icons provided (four types; without text)*

![Unclustered spots](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/maps/media_19a459b400f5cb0beaeaa86e9fc478c50aae050a8.png?width=750&format=png&optimize=medium)

*Unclustered spots*

![Example: distance clustering with personalized semantic cluster icons](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/maps/media_1a43742bce6ea70445f32c89e2f3f4ad20ac7777f.png?width=750&format=png&optimize=medium)

*Example: distance clustering with personalized semantic cluster icons*

![Example: grid clustering with personalized semantic cluster icons](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/maps/media_16a3631cbae25d808a310886cca1b75a4263ab305.png?width=750&format=png&optimize=medium)

*Example: grid clustering with personalized semantic cluster icons*

<a id="usage-select"></a>

### Select

You can choose different selection modes: single selection to select a single item, and rectangular or lasso selection to select multiple items. You can also use the Shift key to add items to an existing selection, and the **Ctrl** key to select/deselect items.

<a id="usage-single-selection"></a>

#### Single Selection

This is the default selection mode. You can click your mouse button to select an object, while at the same time deselecting a previously selected object.

<a id="usage-rectangular-selection"></a>

#### Rectangular Selection

You can switch to rectangular-selection mode by pressing the ‘R’ key. The cursor changes and you can use your left mouse button to draw a rectangle. Each object that lies within the rectangle is considered selected. Press the ‘R’ key again to leave this selection mode and return to single-selection mode.

<a id="usage-lasso-selection"></a>

#### Lasso Selection

You can switch to lasso-selection mode by pressing the ‘A’ key. The cursor changes and you can use your left mouse button to make a lasso selection. Each object that lies within the lasso is considered selected. Press the ‘A’ key again to leave this selection mode and return to single-selection mode.

<a id="usage-view-tooltip"></a>

### View Tooltip

For desktops, a tooltip is enabled to provide additional information about the symbol.

<a id="usage-keyboard-shortcuts-desktop-only"></a>

### Keyboard Shortcuts (desktop only)

\<div\> \<div\>\<strong\>Action\</strong\>\</div\> \<div\>\<strong\>Shortcut\</strong\>\</div\> \</div\> \<div\> \<div\>Lasso selection\</div\> \<div\>A\</div\> \</div\> \<div\> \<div\>Rectangular selection\</div\> \<div\>R\</div\> \</div\> \<div\> \<div\>Zoom in\</div\> \<div\>\+\</div\> \</div\> \<div\> \<div\>Zoom out\</div\> \<div\>–\</div\> \</div\> \<div\> \<div\>Rectangular zoom\</div\> \<div\>Z\</div\> \</div\> \<div\> \<div\>Move\</div\> \<div\>← ↑ → ↓\</div\> \</div\> \<div\> \<div\>Go to initial start position\</div\> \<div\>H\</div\> \</div\>

<a id="usage-styles"></a>

## Styles

<a id="usage-analytical-map"></a>

### Analytical Map

<a id="usage-colors"></a>

#### Colors

For general rules about using colors in charts, see [Chart – Color Palettes](https://www.sap.com/design-system/fiori-design-web/ui-elements/chart-vizframe/color-palettes). You can define colors programmatically for each region.

<a id="usage-default-colors"></a>

#### Default Colors

Water and regions have default colors. The color of water cannot be changed. The color of each region can be changed individually. Keep the default color if the region has no data.

![Default colors for analytic map](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/maps/media_15a40a5bbc700937d026f62475f1ce2ead015ff26.png?width=750&format=png&optimize=medium)

*Default colors for analytic map*

<a id="usage-regions-only"></a>

#### Regions Only

<a id="usage-colors-from-qualitative-palette"></a>

#### Colors from Qualitative Palette

Use colors from the qualitative palette to highlight particular regions. Use the first color of the qualitative palette. Also use colors from the qualitative palette to separate regions into distinct groups. Note that colors from the qualitative palette have no semantic value. For example, do not choose a color because it is blue or green as the hue associated to these colors may change in the future or may be customized by the customers. Start by using the first color and then the second color and so on, unless there is a good reason for not doing so. If there is no data for a region, keep the default color.

![Map with one color](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/maps/media_1bd73dc456ea429c62180170b6efd69352a278513.png?width=750&format=png&optimize=medium)

*Map with one color*

![Map with multiple qualitative colors](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/maps/media_1b0ea20d11df46efbf59165926ffcbfb441f4a89a.png?width=750&format=png&optimize=medium)

*Map with multiple qualitative colors*

<a id="usage-colors-from-sequential-palette"></a>

#### Colors from Sequential Palette

Use colors from the sequential palette to encode quantitative differences, that is, to visually represent the idea of level, progression, or graduation. If there is no data for an item, keep the default color. See the section on *How to Use the Sequential Palette* in the [Chart – Color Palettes](https://www.sap.com/design-system/fiori-design-web/ui-elements/chart-vizframe/color-palettes) article.

![Map with colors from the sequential palette](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/maps/media_1053332e33a534d723d2153c759e5646fdb25a163.png?width=750&format=png&optimize=medium)

*Map with colors from the sequential palette*

<a id="usage-colors-from-semantic-palette"></a>

#### Colors from Semantic Palette

Use colors from the semantic palette to show that data points are bad, neutral, or good. If there is no data for an item, keep the default color.

![Map with colors from the semantic palette](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/maps/media_1cff4aa2a8473841d57947ec61a22a6bee0983ed6.png?width=750&format=png&optimize=medium)

*Map with colors from the semantic palette*

<a id="usage-colors-for-symbols"></a>

#### Colors for Symbols

<a id="usage-symbols-and-regions"></a>

#### Symbols and Regions

Map with Circles/Geocircles

If you need to display circles over a map and use sequential colors for the regions, use the sequential palette with the following colors:

![Visualizing two parameters of interest](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/maps/media_14841934a59461be192fc5a2ccfd41d388c83e7d3.png?width=750&format=png&optimize=medium)

*Visualizing two parameters of interest*

\<div\> \<div\>Region\</div\> \<div\>Circle\</div\> \<div\>After\</div\> \<div\>\</div\> \</div\> \<div\> \<div\>Multiple brightness of the first hue\</div\> \<div\>sapUiChartPaletteSequentialHue2; Opacity: 60%\</div\> \<div\>@sapUiLightestBorder\</div\> \<div\>\</div\> \</div\>

See the section on *How to Use the Sequential Palette* in the [Chart – Color Palettes](https://www.sap.com/design-system/fiori-design-web/ui-elements/chart-vizframe/color-palettes) article.

<a id="usage-guidelines"></a>

## Guidelines

<a id="usage-general-guidelines"></a>

### General Guidelines

- If you want to include a toolbar and/or show additional content on a map, use the [SAP UI5 map container control](https://www.sap.com/internal/fiori-design-web/map-container/).
- Use the sequential color palette if there are no more than six different states. If you have more than three states, we recommend that you use the tooltip or legend in addition to the colors to provide detailed information. The reason for this is that the contrast of the colors for maps is too low to differentiate all colors at first glance. The sequential palette aims to highlight the most interesting states by using the darkest and the lightest color.
- Use the qualitative color palette if you want to visualize various states that are independent of each other, such as election areas.
- Use the semantic palette if you want to express good versus bad states, such as with revenue figures.
- If you want to display two regions with specific parameters, a combination of coloring the regions and using circles would be the best choice. Avoid overlaps by providing different aggregation levels at different zoom levels. Note that there could be problems with relating a parameter to the radius of a circle because a user will compare the area and not the radius. The area has a quadratic relation to the radius. Consequently, a smaller number looks very small and cannot be visually compared with other values.

<a id="usage-resources"></a>

## Resources

<a id="usage-elements-and-controls"></a>

#### Elements and Controls

- [Chart](chart.md#page-top) (guidelines)
- [Map Container](https://www.sap.com/internal/fiori-design-web/map-container/) (guidelines)
- [Chart – Color Palettes](https://www.sap.com/design-system/fiori-design-web/ui-elements/chart-vizframe/color-palettes) (guidelines)

<a id="usage-implementation"></a>

#### Implementation

- [Analytic Map](https://ui5.sap.com/#/entity/sap.ui.vbm.AnalyticMap) (SAPUI5 samples)
- [Geo Map](https://ui5.sap.com/#/entity/sap.ui.vbm.GeoMap) (SAPUI5 samples)
- [Map Container](https://ui5.sap.com/#/entity/sap.ui.vk.MapContainer) (SAPUI5 samples)
- [Best Practices](https://ui5.sap.com/test-resources/sap/ui/vbm/bestpractices.html) (SAPUI5 API reference)
- [Geo Map](https://ui5.sap.com/#/api/sap.ui.vbm.GeoMap) (SAPUI5 API reference)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/maps/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/maps": {"": "page-top", "map": "page-top", "sapuivbmanalyticmap--sapuivbmgeomap": "page-sapuivbmanalyticmap--sapuivbmgeomap", "usage": "tab-usage", "intro": "usage-intro", "components": "usage-components", "toolbar": "usage-toolbar", "navigation-tools": "usage-navigation-tools", "legend": "usage-legend", "navigation-control-and-scale": "usage-navigation-control-and-scale", "symbols-for-improved-visualization-of-use-cases": "usage-symbols-for-improved-visualization-of-use-cases", "spots": "usage-spots", "labels": "usage-labels", "circlesgeocircles": "usage-circlesgeocircles", "areas": "usage-areas", "routes": "usage-routes", "container": "usage-container", "behavior-and-interaction": "usage-behavior-and-interaction", "zoom": "usage-zoom", "thumbnail-mode-minimized-map-control": "usage-thumbnail-mode-minimized-map-control", "clustering": "usage-clustering", "select": "usage-select", "single-selection": "usage-single-selection", "rectangular-selection": "usage-rectangular-selection", "lasso-selection": "usage-lasso-selection", "view-tooltip": "usage-view-tooltip", "keyboard-shortcuts-desktop-only": "usage-keyboard-shortcuts-desktop-only", "styles": "usage-styles", "analytical-map": "usage-analytical-map", "colors": "usage-colors", "default-colors": "usage-default-colors", "regions-only": "usage-regions-only", "colors-from-qualitative-palette": "usage-colors-from-qualitative-palette", "colors-from-sequential-palette": "usage-colors-from-sequential-palette", "colors-from-semantic-palette": "usage-colors-from-semantic-palette", "colors-for-symbols": "usage-colors-for-symbols", "symbols-and-regions": "usage-symbols-and-regions", "guidelines": "usage-guidelines", "general-guidelines": "usage-general-guidelines", "resources": "usage-resources", "elements-and-controls": "usage-elements-and-controls", "implementation": "usage-implementation"}, "/design-system/fiori-design-web/v1-154/ui-elements/maps/usage": {"": "tab-usage", "intro": "usage-intro", "components": "usage-components", "toolbar": "usage-toolbar", "navigation-tools": "usage-navigation-tools", "legend": "usage-legend", "navigation-control-and-scale": "usage-navigation-control-and-scale", "symbols-for-improved-visualization-of-use-cases": "usage-symbols-for-improved-visualization-of-use-cases", "spots": "usage-spots", "labels": "usage-labels", "circlesgeocircles": "usage-circlesgeocircles", "areas": "usage-areas", "routes": "usage-routes", "container": "usage-container", "behavior-and-interaction": "usage-behavior-and-interaction", "zoom": "usage-zoom", "thumbnail-mode-minimized-map-control": "usage-thumbnail-mode-minimized-map-control", "clustering": "usage-clustering", "select": "usage-select", "single-selection": "usage-single-selection", "rectangular-selection": "usage-rectangular-selection", "lasso-selection": "usage-lasso-selection", "view-tooltip": "usage-view-tooltip", "keyboard-shortcuts-desktop-only": "usage-keyboard-shortcuts-desktop-only", "styles": "usage-styles", "analytical-map": "usage-analytical-map", "colors": "usage-colors", "default-colors": "usage-default-colors", "regions-only": "usage-regions-only", "colors-from-qualitative-palette": "usage-colors-from-qualitative-palette", "colors-from-sequential-palette": "usage-colors-from-sequential-palette", "colors-from-semantic-palette": "usage-colors-from-semantic-palette", "colors-for-symbols": "usage-colors-for-symbols", "symbols-and-regions": "usage-symbols-and-regions", "guidelines": "usage-guidelines", "general-guidelines": "usage-general-guidelines", "resources": "usage-resources", "elements-and-controls": "usage-elements-and-controls", "implementation": "usage-implementation"}} -->
