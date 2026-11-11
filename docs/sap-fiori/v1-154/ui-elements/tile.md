# Tile

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/tile)

A tile is a container that represents an app on the SAP Fiori launchpad home page.

<a id="page-sapmgenerictile"></a>

#### sap.m.GenericTile

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/tile/usage)

<a id="usage-intro"></a>

## Intro

A tile is a container that represents an app on the [SAP Fiori launchpad home page](../foundations/integration-and-services/sap-fiori-launchpad/home-page.md#page-top).

Tiles can display different types of content, which is based on data supplied by the app. They can contain an icon, a title, an informative text, KPIs, counters, and charts.

A **link** is a special representation of a tile. Links are displayed in a separate area below the tiles area and comprise a title and an optional subtitle. Most tile types can be converted to links, and links can be converted to tiles at any time.

Users can personalize their home page by selecting the tiles for the apps they want to use from the [app finder](../foundations/integration-and-services/sap-fiori-launchpad/app-finder.md#page-top). The apps available in the app finder depend on the user’s role.

The number of visible tiles on the launchpad home page depends on the screen resolution. If the tiles in a group do not fit in one row, they are wrapped to the next row.

![Tiles \- Launchpad](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/tile/media_1a221d37841913562971ccd174f4d99325212bac1.png?width=750&format=png&optimize=medium)

*Tiles \- Launchpad*

<a id="usage-responsiveness"></a>

## Responsiveness

By default, the standard tile size is responsive. The tile size is independent of the device: small screens get smaller tiles (even on a desktop device), and all larger screens (including some smartphone screens) get larger tiles.

The examples below show how the tiles render for different screen sizes.

![Tiles – Size S](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/tile/media_1835db9058117b761c546004bc072f865f2887fe0.png?width=750&format=png&optimize=medium)

*Tiles – Size S*

![Tiles – Size M](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/tile/media_11aa795d1b3bd40fc093184b65172a5d1c686d198.png?width=750&format=png&optimize=medium)

*Tiles – Size M*

<a id="usage-alternative-configuration--small-tiles-for-all-screen-sizes"></a>

#### Alternative Configuration – Small Tiles for All Screen Sizes

To fit more tiles onto the screen, customers can opt to use the smaller tile size for all screen sizes. In this case, there is no special tile size for small screens.

Key users or administrators can change the tile size for all tiles on the launchpad centrally (property: sizeBehavior, value: Small).

![2x2 tile (responsive)](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/tile/media_1c0adea0d9ba41408eb3ccc36658450ff016aca50.png?width=750&format=png&optimize=medium)

*2x2 tile (responsive)*

![2x2 tile (small)](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/tile/media_1dcf2a0f8780d88fce3cecd98ef5b455f54ef1be6.png?width=750&format=png&optimize=medium)

*2x2 tile (small)*

warning

**Do not** use this option for single tiles. Because all tiles on the launchpad need to be consistent (all responsive, or all small), the tile size should not be defined at app level.

<a id="usage-layout"></a>

## Layout

The generic tile control supports the following dimensions:

- 2×2 tile
- 4×2 tile (wide)
- 2×1 tile (flat)
- 4×1 tile (flat wide)

The layout of the generic tile is fixed, with designated areas for the header, content, and footer.

![Tile layout](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/tile/media_126dfa2706da74c76e95c47187a866c5d24562e79.png?width=750&format=png&optimize=medium)

*Tile layout*

<a id="usage-header-area"></a>

### Header Area

The header area is mandatory, and contains the title and an (optional) subtitle. The header is always in the upper left corner of the tile, except on feed tiles.

<a id="usage-title-text-required"></a>

#### Title Text (Required)

The space available for the title depends on the [tile type](tile.md#usage-types). On a regular 2×2 launch tile, the title truncates as follows:

- If the tile contains an icon or KPI, the title text truncates after 2 lines (or after 3 lines if there is no subtitle).
- If the tile is text-only tile, the title text truncates after 4 lines (or after 5 lines if there is no subtitle).

The title text supports hyphenation (property: wrappingtype \= Hyphenated). Switching on hyphenation activates it for all languages that have hyphenation support.

changes

<a id="usage-subtitle-optional"></a>

#### Subtitle (Optional)

The subtitle can have one line of text before it is truncated.

![Basic tile with hyphenated header text](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/tile/media_13a7c79d7035d9509c88a3da64902b9729837d34f.png?width=750&format=png&optimize=medium)

*Basic tile with hyphenated header text*

<a id="usage-content-area"></a>

### Content Area

The content area is optional. The content itself is defined by the apps and can be a KPI, counter, chart, text, or icon.

<a id="usage-footer-area"></a>

### Footer Area

The footer is optional, and comprises a single line of text. It is typically used to qualify the content (for example, the period and currency for a KPI), but can also contain a refresh icon and status.

<a id="usage-visual-representation"></a>

### Visual Representation

Apps can be visualized as tiles or links. While there are many types of tiles, links always have the same format: they comprise a title an optional subtitle.

For more information about links and the conversion between tiles and links, see [SAP Fiori Launchpad Home Page](../foundations/integration-and-services/sap-fiori-launchpad/home-page.md#page-top).

![Tiles and links](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/tile/media_123330e8c0afbd9ec1f83c9b3fa9527ce1057df3d.png?width=750&format=png&optimize=medium)

*Tiles and links*

<a id="usage-types"></a>

## Types

<a id="usage-kpi-tile"></a>

### KPI Tile

Key performance indicators (KPIs) are used to measure and monitor a company’s performance at a strategic and operational level.

The tile displays the KPI values as large, easy-to-recognize digits. In addition, you can show deviation arrows, negative values, and scaling factors. You can also use semantic colors to emphasize the content. The number of digits is limited by the size of the tiles.

You can use the 4×2 tile to combine the content of two tiles into one. For example, you can show a KPI next to a comparison chart (as shown on the right), or use any other combination such as KPI/KPI, chart/chart, and so on. You can show different information in both the content and status areas. However, in all other respects, the 4×2 tile behaves as one tile – with one headline, subtitle, clickable area, and target.

![2x2 KPI tile](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/tile/media_13967bf147e0fbc4bbf241d0ff8b7a0d9ce7f18dc.png?width=750&format=png&optimize=medium)

*2x2 KPI tile*

![4x2 KPI tile](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/tile/media_1d21db429b9802439fa27ba55bb500f5af559bab0.png?width=750&format=png&optimize=medium)

*4x2 KPI tile*

<a id="usage-comparison-chart-micro-chart"></a>

### Comparison Chart (Micro Chart)

You can use [comparison charts](comparison-micro-chart.md#page-top) to show detailed comparisons with semantic coloring for entries in a “Top N” list. You can choose between two different layouts:

- 2×2 tile with two or three entries
- 4×2 tile with up to four entries

![Tile with comparison micro chart](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/tile/media_1aa68046ff6d2e10ee9cf62cc5bf34171d3e69ea0.png?width=750&format=png&optimize=medium)

*Tile with comparison micro chart*

<a id="usage-bullet-chart-micro-chart"></a>

### Bullet Chart (Micro Chart)

A [bullet chart](bullet-micro-chart.md#page-top) is a variation of a bar chart. It compares a single, primary value to one or more target values. The primary value is shown in the context of qualitative ranges (thresholds) such as poor, satisfactory, and good.

See the image on the right for examples of different bullet charts:

- The chart on the left focuses on the actual value in relation to the target value and the forecast.
- The chart in the middle shows the same combination, but without the forecast.
- The chart on the right focuses on the delta between the actual value and the target value. Note that the delta visualization never shows the forecast.

All the charts show certain thresholds to give the user a sense of orientation.

![Tile with bullet micro chart](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/tile/media_1691c9fdf9e6d25b43c0c816f056d75ff5b09bf18.png?width=750&format=png&optimize=medium)

*Tile with bullet micro chart*

<a id="usage-trend-chartarea-chart-micro-chart"></a>

### Trend Chart/Area Chart (Micro Chart)

You can use [trend charts](area-micro-chart.md#page-top) (also known as area charts) to show cumulated totals over time, based on amounts or percentages. In this example, you can see a stacked trend chart. You can also use trend charts to depict trends for related attributes.

The trend chart is similar to the plot chart, except that the area below the plotted line is colored to indicate the volume.

![Tile with area micro chart](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/tile/media_158570c02acb4337aa4f856b72522f836e6c1a276.png?width=750&format=png&optimize=medium)

*Tile with area micro chart*

<a id="usage-column-chart-micro-chart"></a>

### Column Chart (Micro Chart)

You can use [column charts](column-micro-chart.md#page-top) (bar charts) to compare categories using vertical bars. One axis of the chart shows the specific categories, while the other axis represents a discrete value. You can also cluster multiple bars into groups within the column chart.

![Tile with column micro chart](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/tile/media_19d7305274d63da1c0e319c78617a38cd7eeb5f32.png?width=750&format=png&optimize=medium)

*Tile with column micro chart*

<a id="usage-basic-launch-tile"></a>

### Basic Launch Tile

The most basic launch tile contains a title, subtitle, and icon. However, you can also use it as a text-only tile.

![2x2 basic launch tile](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/tile/media_1beae7592b9faa2f6fe58111dfff06463356702a8.png?width=750&format=png&optimize=medium)

*2x2 basic launch tile*

Links are a different visual representation of a tile and always look the same: they consist of a title and an optional subtitle.

![Link tile](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/tile/media_1dd90eab317fbbdbfb930a9d423239bfd010ffb59.png?width=750&format=png&optimize=medium)

*Link tile*

On flat tiles, you can show:

- A two-line title with a subtitle or footer
- A one-line title with an icon

information

Flat tiles are not available for the SAP Smart Business framework.

![2x1 flat tile and 4x1 flat tile (wide)](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/tile/media_11ccc8cfa53c686fc85e224bf8781ee142ac26061.png?width=750&format=png&optimize=medium)

*2x1 flat tile and 4x1 flat tile (wide)*

<a id="usage-monitoring-tile"></a>

### Monitoring Tile

Use the monitoring tile when you want to display status updates or an object count.

You can also apply semantic colors to the status bar to indicate a positive, negative, or critical status.

![2x2 monitoring tile](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/tile/media_1dedd00e61915e6d35a949abebaf2abeeec60a4b0.png?width=750&format=png&optimize=medium)

*2x2 monitoring tile*

Flat monitoring tiles nearly have the same information density, but use less space. You can show:

- A one-line title
- A KPI

However, you can’t display a subtitle or footer when the numeric content is used.

information

Flat tiles are not available for the SAP Smart Business framework.

![Flat monitoring tile, 2x1 and 4x1](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/tile/media_158ac21d5c21c937742d45de8041632f663acc395.png?width=750&format=png&optimize=medium)

*Flat monitoring tile, 2x1 and 4x1*

<a id="usage-sap-jam-tile"></a>

### SAP Jam Tile

If an organization uses SAP Jam, users can also add SAP Jam tiles to the launchpad. The SAP Jam tile shows the content of new notifications in 10-second intervals. It can scroll through up to 10 new notifications. Tile content is updated every five minutes. If there are no new notifications, the tile displays the most recent notification. If the 4×2 tile does not contain an icon, the headline uses the full length of the container. For more information, see [collaboration](../foundations/best-practices/ui-elements/collaboration.md#page-top).

![SAP Jam tile](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/tile/media_138c66acf30ba261a38142be3354e8f3c039b4944.png?width=750&format=png&optimize=medium)

*SAP Jam tile*

<a id="usage-feed-tile"></a>

### Feed Tile

The feed tile is a special tile that shows a news feed. It refreshes every three to five seconds and is twice the size of a standard tile. In addition to the news headline, it comes with a background image, the news source, and a time stamp. The feed tile flips through news messages, which are configured for the tile. For accessibility reasons, the tile contains a start and pause button which can be found by hovering the mouse over the tile on desktop devices. On touch devices, the buttons are always displayed. Additionally, the number of slides contained the tile is visualized as dots on on the bottom of the tile.

![Feed/news tile](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/tile/media_100f9c90bb6926dba3004d07091722eaaafee971b.png?width=750&format=png&optimize=medium)

*Feed/news tile*

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

All tiles on the [SAP Fiori launchpad](../foundations/integration-and-services/sap-fiori-launchpad/launchpad.md#page-top) support one click event and one navigation target.

<a id="usage-open-app"></a>

### Open App

All tiles have one click area that opens the corresponding app.

![Tile \- Interaction](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/tile/media_125c0a4b31a91281b3600ccf988eec73212dba075.png?width=750&format=png&optimize=medium)

*Tile \- Interaction*

<a id="usage-styles"></a>

## Styles

<a id="usage-tile-loading"></a>

### Tile Loading

When a tile is loading, the standard loading indicator appears in the center of the tile. The tile itself is overlayed in white.

If a tile cannot be loaded, a warning icon and text appear at the bottom of the tile. Error messages should not be displayed in the status area. For each tile, the error text can be defined individually by the system administrator when preparing the tile.

![Tile loading (left) and failing to load (right)](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/tile/media_1a3732ac916f37b4109f23245fe62c731ce3cf521.png?width=750&format=png&optimize=medium)

*Tile loading (left) and failing to load (right)*

<a id="usage-guidelines"></a>

## Guidelines

<a id="usage-dos"></a>

### Do’s

- Use only [this control](https://ui5.sap.com/#/entity/sap.m.GenericTile/samples).
- Only use tiles on the [launchpad home page](../foundations/integration-and-services/sap-fiori-launchpad/home-page.md#page-top). Don’t use them anywhere else.
- In the content area, only show content types described in this guideline. For example, don’t play videos, animations, or gifs in the tiles.
- If you are not showing a KPI or a chart, try to show an icon instead to help users to distinguish the tiles.
- Use flat tiles to free up space and add variety to the [SAP Fiori launchpad](../foundations/integration-and-services/sap-fiori-launchpad/home-page.md#page-top).
- Use short tile names.

<a id="usage-donts"></a>

### Don’ts

- Do not use the standard tile (sap.m.StandardTile) or custom tile (sap.m.CustomTile). These are deprecated.
- Do not use the status area for error messages.
- Do not use the tile subtitle for explanations. Use the subtitle only if you need a differentiator (such as a specific view on the data).
- Do not use icons on KPI tiles; only use icons on basic launch tiles or monitoring tiles.
- Do not show icons next to an counter when you expect 5 digits or more.

<a id="usage-icons"></a>

### Icons

- We have decided to stop unique launch icons being created for individual apps. Creating a unique icon for every app was and is not scalable in terms of iconography and production (hinting and PNG exportation).
- Projects without a SAP Fiori ID do not get an individual icon.
- Do not develop your own icons or use custom icons.

<a id="usage-resources"></a>

## Resources

<a id="usage-elements-and-controls-1"></a>

#### Elements and Controls

- [SAP Fiori Launchpad](../foundations/integration-and-services/sap-fiori-launchpad/launchpad.md#page-top) (guidelines)

<a id="usage-implementation-1"></a>

#### Implementation

- [Generic Tile](https://ui5.sap.com/#/entity/sap.m.GenericTile) (SAPUI5 samples)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/tile/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/tile": {"": "page-top", "tile": "page-top", "sapmgenerictile": "page-sapmgenerictile", "usage": "tab-usage", "intro": "usage-intro", "responsiveness": "usage-responsiveness", "alternative-configuration--small-tiles-for-all-screen-sizes": "usage-alternative-configuration--small-tiles-for-all-screen-sizes", "layout": "usage-layout", "header-area": "usage-header-area", "title-text-required": "usage-title-text-required", "subtitle-optional": "usage-subtitle-optional", "content-area": "usage-content-area", "footer-area": "usage-footer-area", "visual-representation": "usage-visual-representation", "types": "usage-types", "kpi-tile": "usage-kpi-tile", "comparison-chart-micro-chart": "usage-comparison-chart-micro-chart", "bullet-chart-micro-chart": "usage-bullet-chart-micro-chart", "trend-chartarea-chart-micro-chart": "usage-trend-chartarea-chart-micro-chart", "column-chart-micro-chart": "usage-column-chart-micro-chart", "basic-launch-tile": "usage-basic-launch-tile", "monitoring-tile": "usage-monitoring-tile", "sap-jam-tile": "usage-sap-jam-tile", "feed-tile": "usage-feed-tile", "behavior-and-interaction": "usage-behavior-and-interaction", "open-app": "usage-open-app", "styles": "usage-styles", "tile-loading": "usage-tile-loading", "guidelines": "usage-guidelines", "dos": "usage-dos", "donts": "usage-donts", "icons": "usage-icons", "resources": "usage-resources", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/tile/usage": {"": "tab-usage", "intro": "usage-intro", "responsiveness": "usage-responsiveness", "alternative-configuration--small-tiles-for-all-screen-sizes": "usage-alternative-configuration--small-tiles-for-all-screen-sizes", "layout": "usage-layout", "header-area": "usage-header-area", "title-text-required": "usage-title-text-required", "subtitle-optional": "usage-subtitle-optional", "content-area": "usage-content-area", "footer-area": "usage-footer-area", "visual-representation": "usage-visual-representation", "types": "usage-types", "kpi-tile": "usage-kpi-tile", "comparison-chart-micro-chart": "usage-comparison-chart-micro-chart", "bullet-chart-micro-chart": "usage-bullet-chart-micro-chart", "trend-chartarea-chart-micro-chart": "usage-trend-chartarea-chart-micro-chart", "column-chart-micro-chart": "usage-column-chart-micro-chart", "basic-launch-tile": "usage-basic-launch-tile", "monitoring-tile": "usage-monitoring-tile", "sap-jam-tile": "usage-sap-jam-tile", "feed-tile": "usage-feed-tile", "behavior-and-interaction": "usage-behavior-and-interaction", "open-app": "usage-open-app", "styles": "usage-styles", "tile-loading": "usage-tile-loading", "guidelines": "usage-guidelines", "dos": "usage-dos", "donts": "usage-donts", "icons": "usage-icons", "resources": "usage-resources", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}} -->
