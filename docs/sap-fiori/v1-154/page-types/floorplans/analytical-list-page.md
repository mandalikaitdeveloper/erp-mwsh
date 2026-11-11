# Analytical List Page Floorplan

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/analytical-list-page)

The Analytical List Page (ALP) provides seamless data analysis, visualization, and actionable insights in one view, enabling users to explore, identify patterns, and take action on transactional content.

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/analytical-list-page/usage)

information

This floorplan is implemented with [SAP Fiori Elements](../../discover/frameworks/sap-fiori-elements.md#page-top).

To explore the design capabilities of SAP Fiori elements for OData V4 and experiment with their behavior, see [Analytical List Report](https://sapui5.hana.ondemand.com/test-resources/sap/fe/core/fpmExplorer/index.html#/topic/floorplanListReport/analyticalListReport) in the [SAP Fiori Development Portal](https://sapui5.hana.ondemand.com/test-resources/sap/fe/core/fpmExplorer/index.html#/topic/introduction).

<a id="usage-intro"></a>

## Intro

![Analytical list page](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/analytical-list-page/media_1bce9986520016e88c27baa7a42d785b45086b71a.png?width=750&format=png&optimize=medium)

*Analytical list page*

The analytical list page (ALP) offers a unique way to analyze data step by step from different perspectives, to investigate a root cause through drilldown, and to act on transactional content. All this can be done seamlessly within one page. The purpose of the analytical list page is to identify interesting areas within datasets or significant single instances using data visualization and business intelligence.

Visualizations help users to recognize facts and situations, and reduce the number of interaction steps needed to gain insights or to identify significant single instances. Chart visualization increases the joy of use, and enables users to spot relevant data more quickly.

The main target group are users who work on transactional content. They benefit from fully transparent business object data and direct access to business actions. In addition, they have access to analytical views and functions without having to switch between systems. These include KPIs, a visual filter where filter values are enriched by measures and visualizations, and a combined table/chart view with drill-in capabilities (hybrid view). Users can interact with the chart to dig deep into the data. The visualization enables them to identify spikes, deviations and abnormalities more quickly, and to take appropriate action right away.

<a id="usage-usage"></a>

## Usage

<a id="usage-use-the-analytical-list-page-if"></a>

### Use the analytical list page if:

- Users need to extract key information to understand the current situation or identify a root cause. The way the data is presented is crucial for giving them the insights they need to take the right action.
- Users need a way to analyze data step by step from different perspectives, investigate a root cause through drilldown, and act on transactional content within one page.
- In addition to the filtered dataset, users need to see the impact of their filter settings in a chart (visual filter).
- Users need to switch between integrated chart and table views (hybrid view).
- Users need to see the impact of their action on a key performance indicator (KPI).
- Users need to find and act on relevant items out of a large set of items by searching, filtering, sorting, grouping, drilling down, and slicing and dicing.

<a id="usage-do-not-use-the-analytical-list-page-if"></a>

### Do not use the analytical list page if:

- Drilldown is rarely used, not used at all, or is only needed after navigating to another page, rather than as free or flexible drilldown within the page itself. In this case, a [list report](list-report-floorplan-sap-fiori-element.md#page-top) might be sufficient for your use case.
- Users need different visualizations for the entire dataset (for example, as a [table](../../foundations/best-practices/ui-elements/tables/table-overview.md#page-top) or [chart](../../ui-elements/smart-chart.md#page-top)), but don’t need to work with both visualizations on the same page (for example, in a reporting scenario). In this case, a list report might be sufficient.
- Users need to find and act on relevant items from within a large set of items by searching, filtering, sorting, and grouping, without using drilldown or “slice and dice”. In this case, consider using a [list report](list-report-floorplan-sap-fiori-element.md#page-top).
- Users need to work with multiple views of the same content, for example on items that are “Open”, “In Process”, or “Completed”. They want to be able to switch views using tabs, segmented buttons, or a select control. In this case, consider using a [list report](list-report-floorplan-sap-fiori-element.md#page-top).
- Users need to see or edit a single item with all its details. Use the [object page floorplan](object-page.md#page-top) instead.
- Users need to find a specific item, and the item or an identifying data point is known to the user (such as a code). In this case, use the [initial page floorplan](initial-page-floorplan.md#page-top).
- Users need to work through a comparably small set of items, one by one. In this case, use the [worklist floorplan](work-list.md#page-top).
- Users have a trivial use case that does require the use of a chart, but that do not involve identifying a root cause, analyzing data, or drilldown. Instead, use a [list report](list-report-floorplan-sap-fiori-element.md#page-top) with a table/chart switch.

<a id="usage-structure"></a>

## Structure

This section describes the basic layout of the analytical list page, as well as the different layout variants.

<a id="usage-basic-layout"></a>

### Basic Layout

The [shell bar](../../ui-elements/shell-bar.md#page-top) is above the analytical list page. The page itself uses the [dynamic page layout](../page-layouts/dynamic-page-layout.md#page-top) and has two main areas:

1. **[Analytical list page header](analytical-list-page.md#usage-analytical-list-page-header)**:\
   The page header is the filter area. Users can expand and collapse the header using the [expand/collapse header icon](../page-layouts/dynamic-page-layout.md).
2. **[Analytical list page content area](analytical-list-page.md#usage-analytical-list-page-content-area)**:\
   The content area shows the content for the chosen filters.

All elements are described in more detail in the [Components](analytical-list-page.md#usage-components) section below.

![Analytical list page \- Basic layout](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/analytical-list-page/media_1bb7d2c7787f3b141a3951641b332863f003af641.png?width=750&format=png&optimize=medium)

*Analytical list page \- Basic layout*

<a id="usage-layout-variants"></a>

### Layout Variants

The layout of the analytical list page is quite flexible. The display is determined by the header and content views chosen by the user.

- In the expanded page header, users can switch between the [visual filter bar](../../ui-elements/visual-filter-bar.md#page-top) and the [filter bar](../../ui-elements/filter-bar.md#page-top) using the [filter type switch](analytical-list-page.md#usage-filter-type-switch).
- In the content area, users can switch between a [hybrid view](analytical-list-page.md#usage-hybrid-view) (chart and table), a [chart-only view](analytical-list-page.md#usage-chart-only-view), or a [table-only view](analytical-list-page.md#usage-table-only-view) using the view switch.

**The analytical list page always offers all of the above layout options.** You cannot restrict the available views at app level. For example, you can’t offer only a visual filter (with no option to show the standard filter bar). Likewise, you can’t show only a table view (with no option to display the hybrid or chart views).

information

SAP Fiori elements for OData V4 uses the [filter bar](analytical-list-page.md#page-top) and SAP Fiori elements for OData V2 uses the [smart filter bar](../../ui-elements/smart-filter-bar-annotations.md#page-top).

<a id="usage-responsiveness"></a>

## Responsiveness

The analytical list page is responsive, except for the [KPIs](https://www.sap.com/design-system/fiori-design-web/page-types/floorplans/analytical-list-page/usage-edited#kpi-tags-and-cards). Apps with one or more KPIs are not supported on screen sizes smaller than size L (desktop).

Likewise, the analytical list page is only fully supported in the flexible column layout if no KPIs are used. If you use the analytical list page with KPIs within the flexible column layout, the column should have at least size M.

<a id="usage-size-s"></a>

### Size S

On size S, the analytical list page supports both the chart-only and table-only views. The table-only view supports only the [responsive table](../../ui-elements/responsive-table.md#page-top). If no responsive table is available, the chart-only view is displayed without a view switch toggle.

KPIs are not supported on size S.

<a id="usage-size-m"></a>

### Size M

On size M, the analytical list page supports both the chart-only and table-only views. You can use a [responsive table](../../ui-elements/responsive-table.md#page-top) or [analytical table](../../ui-elements/analytical-table-alv.md#page-top) in the table-only view.

![Chart-only view \- Size S](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/analytical-list-page/media_11251835499893bb56eb8a7aa9b5b36076199fb7c.png?width=750&format=png&optimize=medium)

*Chart-only view \- Size S*

![Table-only view \- Size S](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/analytical-list-page/media_1f4cfe4af1cd6136f3b35edef698f3a4ee5bff2e3.png?width=750&format=png&optimize=medium)

*Table-only view \- Size S*

![Chart-only view \- Size M](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/analytical-list-page/media_1880698558dfd9be6aa7d1c73b262597b92c4c811.png?width=750&format=png&optimize=medium)

*Chart-only view \- Size M*

![Table-only view \- Size M](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/analytical-list-page/media_16843e5fb6d05090c2cc4bbeb561b713302abce7f.png?width=750&format=png&optimize=medium)

*Table-only view \- Size M*

<a id="usage-components"></a>

## Components

<a id="usage-analytical-list-page-header"></a>

### Analytical List Page Header

The page header can be expanded and collapsed on click. Different content is shown in the expanded and collapsed states. For more information about the basic behavior of the header, see [Dynamic Page Header](../page-layouts/dynamic-page-layout.md#usage-dynamic-page-header).

<a id="usage-collapsed-header"></a>

#### Collapsed Header

*Collapsed analytical list page header*

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/analytical-list-page/media_1dd5fb56eef7f08c609f726e297df26b6b099d192.png?width=750&format=png&optimize=medium)

The collapsed page header contains the following elements:

- [Variant management](analytical-list-page.md#usage-variant-management) (serves as page variant) (mandatory)
- [Key performance indicator tags](https://www.sap.com/design-system/fiori-design-web/page-types/floorplans/analytical-list-page/usage-edited#kpi-tags-and-cards) (\=KPI tags) (optional)
- [Key performance indicator cards](https://www.sap.com/design-system/fiori-design-web/page-types/floorplans/analytical-list-page/usage-edited#kpi-tags-and-cards) (\=KPI cards) (optional)
- [Filter dialog](analytical-list-page.md#usage-filter-dialog) via the *Adapt Filters (x)* link. Visible only in live mode. (mandatory)
- [Header toolbar](../../ui-elements/header-toolbar.md#page-top) with global actions (optional)
- Summary of applied filters as follows:
- Either *1 filter active:* or *\<n\> filters active:*, where “n” stands for the number of applied filters.
- A comma-separated list of the currently applied filters for up to five filters. If there are more, an ellipsis (…) shows at the end of the string.

Or, if no filters have been applied, the summary text is: *No filters active*

<a id="usage-expanded-header"></a>

#### Expanded Header

Initially when the app is launched the header is expanded by default. The expanded page header contains the following elements:

- [Variant management](analytical-list-page.md#usage-variant-management) (serves as page variant) (mandatory)
- [Key performance indicator tags](https://www.sap.com/design-system/fiori-design-web/page-types/floorplans/analytical-list-page/usage-edited#kpi-tags-and-cards) (\=KPI tags) (optional)
- [Key performance indicator cards](https://www.sap.com/design-system/fiori-design-web/page-types/floorplans/analytical-list-page/usage-edited#kpi-tags-and-cards) (\=KPI cards) (optional)
- [Filter dialog](analytical-list-page.md#usage-filter-dialog) via the *Adapt Filters (x)* link (mandatory)
- [Header toolbar](../../ui-elements/header-toolbar.md#page-top) with global actions (optional)
- [Filter area](analytical-list-page.md#usage-filter-area-visual-filter-bar-and-filter-bar), including the [visual filter bar](analytical-list-page.md#usage-visual-filter-bar) and [filter bar](../../ui-elements/filter-bar.md#page-top) (mandatory)
- [Filter type switch](analytical-list-page.md#usage-filter-type-switch) ( :icon-filter-fields\| :icon-filter-analytics) (mandatory)

![Expanded analytical list page header showing the visual filter bar](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/analytical-list-page/media_12f37c76e2ab8e908106d425fb6a159965787854c.png?width=750&format=png&optimize=medium)

*Expanded analytical list page header showing the visual filter bar*

![Expanded analytical page header showing compact filters in the filter bar](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/analytical-list-page/media_1416d4f2a1fb51fce99affb2a36aa146eb7e00986.png?width=750&format=png&optimize=medium)

*Expanded analytical page header showing compact filters in the filter bar*

<a id="usage-analytical-list-page-content-area"></a>

### Analytical List Page Content Area

The [analytical list page content area](analytical-list-page.md#usage-analytical-list-page-content-area) contains the following elements:

- View switch ( :icon-chart-table-view\| :icon-vertical-bar-chart\| :icon-table-view)

- [Hybrid view](analytical-list-page.md#usage-hybrid-view): View with one chart, chart toolbar, one table, and a table toolbar

![Hybrid view](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/analytical-list-page/media_140d74351c116c69fe74916724d5905b6eafed040.png?width=750&format=png&optimize=medium)

*Hybrid view*

- [Chart-only view](analytical-list-page.md#usage-chart-only-view): View with one chart and a chart toolbar

![Chart-only view](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/analytical-list-page/media_16ded6b7a6b0acdac0633c20915a0c33e19a508b0.png?width=750&format=png&optimize=medium)

*Chart-only view*

- [Table-only view](analytical-list-page.md#usage-table-only-view): View with one table and a table toolbar

![Table-only view](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/analytical-list-page/media_13739ca931fe379e4281e37dcd3223f3e1513d078.png?width=750&format=png&optimize=medium)

*Table-only view*

<a id="usage-analytical-list-page-header-1"></a>

## Analytical List Page Header

<a id="usage-variant-management"></a>

### Variant Management

Variant management in the analytical list page allows users to save a page variant whenever there are changes in the underlying structures of the filter/content area. Variant management for the page is handled by the standard SAPUI5 page [variant management](../../ui-elements/variant-management.md#page-top).

Currently, the page variant captures the following states across the page:

- Filter view switch state: Visual filter bar or filter bar
- Filter set: The filters set in the visual filter bar and filter bar
- Filter selections: Selected values in the visual filter bar and filter bar
- Content view switch state: hybrid view :icon-chart-table-view, chart-only view :icon-vertical-bar-chart, or table-only view:icon-table-view
- Chart and table configurations, such as measures and dimensions used, sort order, or grouping
- Chart drill-down state, based on the current selections (slice \& dice)
- Table entry switch state: *Hide* ( :icon-hide) or *Show* ( :icon-show) selected table records

<a id="usage-kpi-tags-and-cards"></a>

### KPI Tags and Cards

Use a KPI tag (\=key performance indicator tag) if you would like to show a KPI related to the task in hand. The KPI value changes only if an action is executed on the transactional content. For example, the user needs to know the effect of releasing sales orders on a related KPI, or the effect of posting an accounting document on certain financial KPIs.

You can display **a maximum of three** KPIs. Clicking a KPI tag opens a [KPI card](https://www.sap.com/design-system/fiori-design-web/page-types/floorplans/analytical-list-page/usage-edited#kpi-card) that displays more details on the KPI.

The KPI tags and corresponding KPI cards are **independent of the filter area**. This means that KPI tags do not react to filters set in the visual filter bar and filter bar.

A KPI tag has four components:

- KPI label
- KPI value
- KPI color and criticality indicator

![4 KPI tags including KPI labels, KPI values, KPI color, and criticality indicator](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/analytical-list-page/media_1ce4dfb21a8371517617c309592ce03381f0ec307.png?width=750&format=png&optimize=medium)

*4 KPI tags including KPI labels, KPI values, KPI color, and criticality indicator*

<a id="usage-kpi-label"></a>

#### KPI Label

The KPI label is an abbreviation of the complete KPI title. It is formed using the first three letters of the first three words of the KPI title.\
Examples: *AMR* for *Actual Monthly Revenue*, *TAR* for *Total Advertising Revenue*, or *LPC* for *Landing Page Conversation Rates*

If there is only one word in the KPI title, the first three letters of the word are displayed. Example: *CON* for *Contracts*

If the KPI title has only two words, only the first letters of these two words are displayed. Examples: *AC* for *Actual Costs*, *SG* for *Sales Growth*

![KPI label abbreviation: AC](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/analytical-list-page/media_167bc9b4e9fe5b04e5b423dda8f75bb5ad3b2a696.png?width=750&format=png&optimize=medium)

*KPI label abbreviation: AC*

<a id="usage-kpi-value"></a>

#### KPI Value

The KPI value is displayed using a semantic color and a scaling factor. Relative values are shown with a percentage sign and one decimal place.\
Examples: 0.3%, 82.9%\
Absolute values are shown without decimal places, a currency, or a unit of measure.\
Examples: 2K, 75K, 30M, 14B

![KPI values: 157.3M and 0.3%](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/analytical-list-page/media_16027b29af91b7311f620384cd9320b05e01fc755.png?width=750&format=png&optimize=medium)

*KPI values: 157.3M and 0.3%*

<a id="usage-kpi-color-and-criticality-indicator"></a>

#### KPI Color and Criticality Indicator

The color of the KPI value is based on the thresholds defined for the particular KPI in the annotation. The KPI tag also uses a line to indicate the criticality. The color of the line is the same as that of the KPI value.

![KPI color and criticality indicator](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/analytical-list-page/media_1f167f44db24bed448f0576bbf60c534f105226fc.png?width=750&format=png&optimize=medium)

*KPI color and criticality indicator*

<a id="usage-kpi-card"></a>

#### KPI Card

Clicking the KPI tag opens the [analytical card](../../ui-elements/analytical-card.md#page-top), which displays more information about the current value of the KPI, the KPI target, the deviation from the target, and how the KPI has evolved over time.

![Global KPI card](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/analytical-list-page/media_120686368d0a7d554ba8ba94ec19313cb8508ef28.png?width=750&format=png&optimize=medium)

*KPI card*

<a id="usage-filter-area-visual-filter-bar-and-filter-bar"></a>

### Filter Area: Visual Filter Bar and Filter Bar

The filter area allows users to filter the result set, which feeds the main content area. The analytical list page comes with two filter types: compact filters in the [filter bar](../../ui-elements/filter-bar.md#page-top), and the [visual filter bar](../../ui-elements/visual-filter-bar.md#page-top). Always **design both** visual filters and compact filters ([filter bar](../../ui-elements/filter-bar.md#page-top)) for your app. **We recommend setting the visual filter bar as the default,** but this is no longer mandatory. You can opt to use the (compact) [filter bar](../../ui-elements/filter-bar.md#page-top) as the default if your app has the required parameter values, if your main use case involves date ranges, or if your users often need to combine multiple filters in different ways.

Currently, any visual filter configured in the visual filter bar must always be displayed as a compact filter in the [filter bar](../../ui-elements/filter-bar.md#page-top) as well. By contrast, a filter configured as a compact filter in the filter bar may or may not be configured for display as a visual filter. This means that it’s possible to have a smaller set of visual filters and a larger set of compact filters.

Both filter types supports two different modes: **live update** and **manual update**. Use the **live update mode** for both filter types **as the default** whenever possible. Apply the same mode to both filter types: the [visual filter bar](../../ui-elements/visual-filter-bar.md#page-top) and the [filter bar](../../ui-elements/filter-bar.md#page-top). For example, if you use the live update mode in the visual filter bar, you should also use the live update mode for the filter bar.

information

SAP Fiori elements for OData V4 uses the [filter bar](analytical-list-page.md#page-top) and SAP Fiori elements for OData V2 uses the [smart filter bar](../../ui-elements/smart-filter-bar-annotations.md#page-top).

![Visual filter bar](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/analytical-list-page/media_1b9670e1d27ce9da4f1f43686c69e4dcc7b4ed0cc.png?width=750&format=png&optimize=medium)

*Visual filter bar*

![Filter bar](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/analytical-list-page/media_15281bca9cf1e063388974e3bb57ebea8eca02712.png?width=750&format=png&optimize=medium)

*Filter bar*

<a id="usage-filter-type-switch"></a>

### Filter Type Switch

Users can toggle between the compact filters :icon-filter-fields([filter bar](../../ui-elements/filter-bar.md#page-top)) and :icon-filter-analytics([visual filter bar](../../ui-elements/visual-filter-bar.md#page-top)) in the upper-right area of the page header. The filter type switch is a core feature of the analytical list page and is **mandatory**. The switch is only displayed when the page header is expanded. Once the header collapses, it disappears.

![Filter type switch](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/analytical-list-page/media_1ee047c4fd9dd3f6dc8ace79bbf0850124a5cfb57.png?width=750&format=png&optimize=medium)

*Filter type switch*

<a id="usage-carrying-forward-filter-selections"></a>

#### Carrying Forward Filter Selections

*Visual Filter to Compact Filter*

Any values selected in the visual filters are always carried forward to the corresponding compact filters.

*Compact Filter to Visual Filter*

Filter dimensions that are part of a visual filter are synced to the visual filter. If the dimension value(s) chosen in the compact filter are part of a visual filter, they are shown as selected chart dimensions in the visual filter (single or multiple selections).

Filter dimensions that are not part of the visual filter, parameter values, and interval-based dimensions are applied to the filter query and the content is refreshed.

To show complex conditions, click the link for the number of selected items at the top of the visual filter.

<a id="usage-visual-filter-bar"></a>

### Visual Filter Bar

The visual filter bar combines measures or item counts with filter values. The visual filter bar becomes more powerful if you match measures to the filter dimension instead of just item counts. Use the visual filter bar if you would like to give the user a condensed overview of the data in the dataset. Chart visualization increases the joy of use, and enables users to spot relevant data more quickly.

<a id="usage-chart-types-in-the-visual-filter-bar"></a>

#### Chart Types in the Visual Filter Bar

Currently, the visual filter bar supports three [interactive chart](../../ui-elements/interactive-chart.md#page-top) types:

- [Interactive donut chart](../../ui-elements/interactive-donut-chart.md#page-top)
- [Interactive line chart](../../ui-elements/interactive-line-chart.md#page-top)
- [Interactive bar chart](../../ui-elements/interactive-bar-chart.md#page-top)

These interactive charts are also referred to as *visual filters.*

<a id="usage-interactive-donut-chart"></a>

#### Interactive Donut Chart

The [interactive donut chart](../../ui-elements/interactive-donut-chart.md#page-top) in the visual filter bar is used for non-time-related data (for example, categories) and displays only the top or bottom two values. The rest are aggregated into the “Other” section.

![Interactive donut chart](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/analytical-list-page/media_18a96f7de7fa4112155e0ae1b59f5141da96b2c11.png?width=750&format=png&optimize=medium)

*Interactive donut chart*

![Interactive donut chart with semantic colors](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/analytical-list-page/media_1635d4f5570c1d02246939f0247461103fdb421dc.png?width=750&format=png&optimize=medium)

*Interactive donut chart with semantic colors*

<a id="usage-interactive-line-chart"></a>

#### Interactive Line Chart

The [interactive line chart](../../ui-elements/interactive-line-chart.md#page-top) is used **exclusively** for displaying **time series data**, and can show a maximum of six data points. Always show the first or last six data points (for example, last six days, last six months, first six days, and so on).

![Interactive line chart](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/analytical-list-page/media_16a2373525a96b3971ba869a4fa31613ef83e18cf.png?width=750&format=png&optimize=medium)

*Interactive line chart*

![Interactive line chart with semantic colors](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/analytical-list-page/media_10013552ab61e2f4d350bd3fb9708138a2e07e3b2.png?width=750&format=png&optimize=medium)

*Interactive line chart with semantic colors*

<a id="usage-interactive-bar-chart"></a>

#### Interactive Bar Chart

The [interactive bar chart](../../ui-elements/interactive-bar-chart.md#page-top) can be used for non-time-related data (for example, categories) and has a maximum of three filter values. These filter values show the top three or bottom three entries.

![Interactive bar chart](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/analytical-list-page/media_1638084cefe7d48c56f28fc0fd99adf71231b08c8.png?width=750&format=png&optimize=medium)

*Interactive bar chart*

![Interactive bar chart with semantic colors](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/analytical-list-page/media_1d08005f73ce5e2e234b8d037b3451c8a5a6f70d8.png?width=750&format=png&optimize=medium)

*Interactive bar chart with semantic colors*

<a id="usage-using-interactive-charts"></a>

#### Using Interactive Charts

The interactive charts come with the following features and rules:

- **Minimum number of interactive charts**: Show at least three visual filters and try to use different chart types.
- **Filter title:**

  - Use the following naming convention for the filter title, using title case:\
    \[Measure Name\] by \[Dimension Name\] \| \[Scale Factor\] \[Unit of Measure\]\
    *Examples:*\
    Project Costs by Project \| K EUR\
    Sales Volume by Commodity \| M PC
  - For an item count, use the following naming convention for the filter title, using title case:\
    Number of \[Dimension\] \| \[Scale Factor\] \[Unit of Measure\]\
    *Examples:*\
    Number of Products \| PC\
    Number of Contracts by Month
  - Note that for some use cases, it might be appropriate to replace “Number” with a different expression. Bear in mind that the space for displaying the filter title is limited. If the measure and/or dimension names are longer than the predefined space, the text will be truncated.

![Filter title with truncation](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/analytical-list-page/media_1339d9cbb3d47ba9e4b19b8848346d39ea5396793.png?width=750&format=png&optimize=medium)

*Filter title with truncation*

![Filter title without truncation](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/analytical-list-page/media_1f0bd580c6fabfb490e366a3b601d2390e8c97dd7.png?width=750&format=png&optimize=medium)

*Filter title without truncation*

- **Filter-to-filter dependencies:** Ideally, the filters depend on each other. By selecting one or several chart data points, users can perform a quick analysis of the dataset.\
  Examples: Supplier with the lowest supplier performance this year, product with the highest sales volume in March in the EMEA region
- **Adding additional filter values:** All charts have a maximum number of filter values that can be displayed within the chart itself. More filter values can be selected using the [value help](../../ui-elements/value-help-dialog.md#page-top) or the select popover.
- **Selected values:** Any data point or segment that is selected in the visual filter’s interactive charts will remain selected even when the user changes the measure, chart type, or sort order in any of the charts. If a selected record falls outside the top/bottom three records being displayed, the number of selected records is shown in parentheses at the top right of the chart.
- **Semantic colouring**: All interactive charts support semantic colors to indicate the criticality of filter values.
- **How to design a visual filter:** To design a visual filter, choose a meaningful measure out of the dataset and match it to a filter dimension. If no measures or no meaningful measures are available, use an item count instead. Have a look at the [visual filter bar article](../../ui-elements/visual-filter-bar.md#page-top) for more information.

<a id="usage-filter-dialog"></a>

### Filter Dialog

In the filter dialog, the user can switch between the visual filter bar and the compact filters using a toggle button, and also manage the filters. For more about the standard filter dialog, see [Filter Bar](../../ui-elements/filter-bar.md). Visual filters are explained in more detail below.

<a id="usage-filter-dialog-for-visual-filters"></a>

#### Filter Dialog for Visual Filters

The filter dialog is launched by clicking the *Adapt Filters (\[number of applied filters\])* link in the page header area. In the filter dialog for visual filters, the user can choose which filter fields are shown in the visual filter bar, and make the following changes:

- Add visual filters
- Delete visual filters
- Hide visual filters in the visual filter bar
- Search for visual filters
- Change the sort order :icon-sort-descending : of each visual filter
- Change the chart type :icon-horizontal-bar-chart-2 : of each visual filter
- Switch to other measures :icon-measure : in the visual filter display

<a id="usage-analytical-list-page-content-area-1"></a>

## Analytical List Page Content Area

The content area shows different visualizations of the selected data. In the hybrid view, users can interact with both the chart and table visualizations at the same time. In addition, the analytical list page supports a chart-only view and a table-only view. The analytical list page **always** comes with **all three views**. Offering additional views or even tabs would add too much complexity, and is neither supported nor recommended.

Check out the following sections for more details on the hybrid view, chart-only view, and table-only view.

<a id="usage-hybrid-view"></a>

#### Hybrid View

The hybrid view uses both chart and table visualizations at the same time. It enables users to analyze data step by step from different perspectives. Users can interact with both the chart and the table, and drill down through either the [smart chart](../../ui-elements/smart-chart.md#page-top) or table entries to investigate a root cause. They can also act directly on transactional content. In the initial view of the chart, **visualize the most important aspects of the whole dataset** in the chart.

**Example:** The view shows all the suppliers the user is responsible for, organized by value. By drilling down the material to the plant with the highest/lowest volume, the user can see if materials need to be shifted from one plant to another. The corresponding transactional data is shown in an analytical table below the chart, which might also offer an action for shifting the material.

![Analytical list page \- Hybrid view](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/analytical-list-page/media_1bce9986520016e88c27baa7a42d785b45086b71a.png?width=750&format=png&optimize=medium)

*Analytical list page \- Hybrid view*

<a id="usage-chart-only-view"></a>

#### Chart-Only View

The chart-only view enables users to analyze data step by step from different perspectives, and to investigate a root cause through drilldown, without direct access to transactional content. The [smart chart](../../ui-elements/smart-chart.md#page-top) control provides the chart visualization in the chart-only and hybrid views: it is used to display the dataset as a chart. The smart chart drilldown functionality provides a convenient way to analyze the dataset. In addition, the smart chart offers detailed information on the chart data and a breadcrumb that shows the drilldown path. Ensure that you **show the most important aspects of the dataset** in the chart.

This mode is perfect for applications with analytical data that can easily be represented visually using charts, but doesn’t need to be linked to the transactional dataset.

![Analytical list page \- Chart-only view](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/analytical-list-page/media_168a260ce82d98f69f647b35c793bc19006f5d6b9.png?width=750&format=png&optimize=medium)

*Analytical list page \- Chart-only view*

<a id="usage-table-only-view"></a>

#### Table-Only View

The table view provides access to transactional content. The user can act on single or multiple objects, and navigate to the object details or to other applications.

Depending on the use case, you can opt to use either the [analytical table](../../ui-elements/analytical-table-alv.md#page-top) or the [responsive table](../../ui-elements/responsive-table.md#page-top).

Snapping or scrolling is not available for desktop-focused tables, such as the [analytical table](../../ui-elements/analytical-table-alv.md#page-top). Scrolling is only available when the responsive table is used. The pin is enabled by default. The table entries are loaded using lazy loading.

Users can apply filters at table level using the *Settings* button (:icon-action-settings ). For analytical tables, filtering is also available at column level. For more information, see [Analytical Table (ALV) – Filter](../../ui-elements/analytical-table-alv.md#usage-filter).

![Analytical list page \- Table-only view](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/analytical-list-page/media_195c0cd7a66f4edd492166b671b5a8776b69370c0.png?width=750&format=png&optimize=medium)

*Analytical list page \- Table-only view*

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

The expand/collapse header and pin/unpin header features work as in the [dynamic page](../page-layouts/dynamic-page-layout.md#usage-behavior-and-interaction).

<a id="usage-initial-focus"></a>

### Initial Focus

When the analytical list page is loaded, set the initial focus as follows:

- If the compact filter is visible by default, set the focus on the first filter field (for live update mode) or on the *Go* button (for manual update mode).
- If the header contains empty mandatory fields, set the focus on the first empty mandatory field.
- If the visual filter bar is visible by default, set the focus on the first chart container.
- If the header is collapsed (visual or compact filter), set the focus on the first chart data point or the first table row (depending on the selected view).

<a id="usage-open-and-view-the-kpi-card-via-the-kpi-tag"></a>

### Open and View the KPI Card via the KPI Tag

Clicking a KPI tag opens the KPI card, which shows the details for the particular KPI.

<a id="usage-select-filters-in-the-visual-filter"></a>

### Select Filters in the Visual Filter

Unlike [micro charts](../../ui-elements/micro-chart.md#page-top), the visual filter charts are interactive. In live search mode, selecting a filter value triggers data filtering in the content area. Both single and multiple selection are supported.

To select a filter value, the user clicks on a value in the chart. The filter can be removed by either clicking on the value help link, or by clicking on the same value in the chart again. The user can [select](../../ui-elements/visual-filter-bar.md#usage-selecting-filters) more filter values using the [value help](../../ui-elements/value-help-dialog.md#page-top) or select popover.

Any data point that is selected in a chart still remains selected when the user selects a data point in another chart. Filter values react on each other. If a selected record falls outside the top/bottom three records being displayed, the number of selected records is shown in parentheses at the top right of the chart.

<a id="usage-switch-views-hybrid-chart-only-and-table-only"></a>

### Switch Views: Hybrid, Chart-Only, and Table-Only

Users can switch between the hybrid view, chart-only view, and table-only view.

If the user selects values and then switches the view, the selection remains intact. See the table below for more details.

\<div\> \<div\>Switch\</div\> \<div\>Description\</div\> \</div\> \<div\> \<div\>Hybrid view to table view\</div\> \<div\>Table selection remains intact\</div\> \</div\> \<div\> \<div\>Hybrid view to chart view\</div\> \<div\>Chart selection remains intact\</div\> \</div\> \<div\> \<div\>Chart view to hybrid view\</div\> \<div\>Chart selection remains intact; corresponding table selections are displayed\</div\> \</div\> \<div\> \<div\>Table view to hybrid view\</div\> \<div\>Table selection remains intact\</div\> \</div\>

<a id="usage-showhide-table-entries-in-hybrid-view-and-table-view"></a>

### Show/Hide Table Entries in Hybrid View and Table View

The table toolbar for the analytical list page offers a *Show* :icon-show and *Hide* :icon-hide table entries feature as a toggle switch in the hybrid and table views:

- If the ***Show*** **icon** is active, the table shows all items. These include highlighted entries (where values are selected in the chart) and non-highlighted entries.
- If the ***Hide*** **icon** is active, the table shows only items that are selected in the chart.

For example, if the user selects *SAP’s Sales Revenue for 2012* as *Customer* in the chart, all records relating to *SAP’s Sales Revenue for 2012* are highlighted (but not selected) in the table. Note that the record is still highlighted even if *Customer* not displayed as a column in the table. If the table rows are grouped, the entire grouping is highlighted, even if only one record within the grouped set is affected by the chart selection. All values that are not selected in the chart are “hidden” and are not shown in this table mode.

<a id="usage-guidelines"></a>

## Guidelines

<a id="usage-show-the-filter-dimension-with-one-measure-in-the-visual-filter-not-multiple-measures"></a>

#### Show the filter dimension with one measure in the visual filter, not multiple measures

Filter dimensions in the compact filters ([filter bar](../../ui-elements/filter-bar.md#page-top)) have **exactly one** representation in the visual filter bar.\
Do not show the same filter dimension with two or more different measures at the same time in the visual filter bar. The example shows the filter Dimension *Year* with two different measures *Revenue* and *Quantity*. Showing the filter dimension *Year* twice is not in sync with the compact filter, where it is shown only once. Furthermore, matching between the two filter types will not work.

If the use case requires you to show a dimension with different measures, consider using an [overview page](overview-page.md#page-top) instead.

Do

![For each dimension display exactly one representation in the visual filter bar.](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/analytical-list-page/media_1fbbda34300cbb0f7be05fcbeef9576d19ddf1217.png?width=750&format=png&optimize=medium)

*For each dimension display exactly one representation in the visual filter bar.*

Don't

![Do not use the same filter dimension with different measures](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/analytical-list-page/media_1745d5d32c79f7c1e4223d636e4ed573f8ccebbe6.png?width=750&format=png&optimize=medium)

*Do not use the same filter dimension with different measures*

<a id="usage-internal_onlyinternal_only"></a>

### ​

<a id="usage-tips-for-design-gates"></a>

### Tips for Design Gates

<a id="usage-filter-area"></a>

#### Filter Area

- Always configure both a visual filter bar and a compact filter bar.
- It is preferable to use the visual filter as the default, but not mandatory. Consider using the compact filter bar as the default if:

  - Parameter values are required
  - Data range selection is the main use case
  - Users often need a large set of filters
- Use the live search as the default for both filter types (except when parameter values are required).
- Every visual filter must have a corresponding compact filter, but not all compact filters need a corresponding visual filter.
- Filter dimensions in the compact filter bar have exactly one representation in the visual filter.

<a id="usage-visual-filter-bar-1"></a>

#### Visual Filter Bar

- Always use a line chart to show a time series. Do not use a line chart to show categories; use a bar chart instead.
- If you expect the user to work with a large number of datasets, consider using the bar chart.
- If your scenario involves filtering a small number of datasets by parts of a whole, consider using the donut chart.
- If your scenario involves filtering 200 or more filter values, consider using value help. For filtering less than 200 values, we recommend using the select popover.
- Use the following naming convention for the filter title, using title case: \[Measure Name\] by \[Dimension Name\] in \[Scaling Factor\] \[Unit of Measure\]. For example, *Project Costs by Project in K EUR, Sales Volume by Commodity in M PC.*
- **It is mandatory** that all visual filters are connected and react to each other. If a user interacts with a certain visual filter, the others must react to the selection.

<a id="usage-hybrid-view--chart-only-view"></a>

#### Hybrid View / Chart-Only View

- Show the most important aspects of the dataset in the main chart.

<a id="usage-tabs"></a>

#### Tabs

- Do not use tabs in the analytical list page.

<a id="usage-resources"></a>

## Resources

<a id="usage-elements-and-controls-1"></a>

#### Elements and Controls

- [Visual Filter Bar](../../ui-elements/visual-filter-bar.md#page-top) (guidelines)
- [Analytical Card](../../ui-elements/analytical-card.md#page-top) (guidelines)
- [Interactive Charts](../../ui-elements/interactive-chart.md#page-top) (guidelines)
- [Interactive Bar Chart](../../ui-elements/interactive-bar-chart.md#page-top) (guidelines)
- [Interactive Donut Chart](../../ui-elements/interactive-donut-chart.md#page-top) (guidelines)
- [Interactive Line Chart](../../ui-elements/interactive-line-chart.md#page-top) (guidelines)
- [Value Help Dialog](../../ui-elements/value-help-dialog.md#page-top) (guidelines)
- [Smart Chart](../../ui-elements/smart-chart.md#page-top) (guidelines)
- [Smart Table](../../ui-elements/smart-table.md#page-top) (guidelines)
- [Analytical Table](../../ui-elements/analytical-table-alv.md#page-top) (guidelines)
- [Responsive Table](../../ui-elements/responsive-table.md#page-top) (guidelines)

<a id="usage-implementation-1"></a>

#### Implementation

- [SAP Fiori Elements Feature Map](https://help.sap.com/viewer/DRAFT/96880755e4e64fcd96c12694f430fece/Internal/en-US/62d3f7c2a9424864921184fd6c7002eb.html) (internal)
- [Analytical List Page](https://help.sap.com/viewer/DRAFT/96880755e4e64fcd96c12694f430fece/Internal/en-US/3d33684b08ca4490b26a844b6ce19b83.html) (developer guide)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/page-types/floorplans/analytical-list-page/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/page-types/floorplans/analytical-list-page": {"": "page-top", "analytical-list-page-floorplan": "page-top", "usage": "tab-usage", "intro": "usage-intro", "use-the-analytical-list-page-if": "usage-use-the-analytical-list-page-if", "do-not-use-the-analytical-list-page-if": "usage-do-not-use-the-analytical-list-page-if", "structure": "usage-structure", "basic-layout": "usage-basic-layout", "layout-variants": "usage-layout-variants", "responsiveness": "usage-responsiveness", "size-s": "usage-size-s", "size-m": "usage-size-m", "components": "usage-components", "analytical-list-page-header": "usage-analytical-list-page-header", "collapsed-header": "usage-collapsed-header", "expanded-header": "usage-expanded-header", "analytical-list-page-content-area": "usage-analytical-list-page-content-area", "analytical-list-page-header-1": "usage-analytical-list-page-header-1", "variant-management": "usage-variant-management", "kpi-tags-and-cards": "usage-kpi-tags-and-cards", "kpi-label": "usage-kpi-label", "kpi-value": "usage-kpi-value", "kpi-color-and-criticality-indicator": "usage-kpi-color-and-criticality-indicator", "kpi-card": "usage-kpi-card", "filter-area-visual-filter-bar-and-filter-bar": "usage-filter-area-visual-filter-bar-and-filter-bar", "filter-type-switch": "usage-filter-type-switch", "carrying-forward-filter-selections": "usage-carrying-forward-filter-selections", "visual-filter-bar": "usage-visual-filter-bar", "chart-types-in-the-visual-filter-bar": "usage-chart-types-in-the-visual-filter-bar", "interactive-donut-chart": "usage-interactive-donut-chart", "interactive-line-chart": "usage-interactive-line-chart", "interactive-bar-chart": "usage-interactive-bar-chart", "using-interactive-charts": "usage-using-interactive-charts", "filter-dialog": "usage-filter-dialog", "filter-dialog-for-visual-filters": "usage-filter-dialog-for-visual-filters", "analytical-list-page-content-area-1": "usage-analytical-list-page-content-area-1", "hybrid-view": "usage-hybrid-view", "chart-only-view": "usage-chart-only-view", "table-only-view": "usage-table-only-view", "behavior-and-interaction": "usage-behavior-and-interaction", "initial-focus": "usage-initial-focus", "open-and-view-the-kpi-card-via-the-kpi-tag": "usage-open-and-view-the-kpi-card-via-the-kpi-tag", "select-filters-in-the-visual-filter": "usage-select-filters-in-the-visual-filter", "switch-views-hybrid-chart-only-and-table-only": "usage-switch-views-hybrid-chart-only-and-table-only", "showhide-table-entries-in-hybrid-view-and-table-view": "usage-showhide-table-entries-in-hybrid-view-and-table-view", "guidelines": "usage-guidelines", "show-the-filter-dimension-with-one-measure-in-the-visual-filter-not-multiple-measures": "usage-show-the-filter-dimension-with-one-measure-in-the-visual-filter-not-multiple-measures", "internal_onlyinternal_only": "usage-internal_onlyinternal_only", "tips-for-design-gates": "usage-tips-for-design-gates", "filter-area": "usage-filter-area", "visual-filter-bar-1": "usage-visual-filter-bar-1", "hybrid-view--chart-only-view": "usage-hybrid-view--chart-only-view", "tabs": "usage-tabs", "resources": "usage-resources", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/page-types/floorplans/analytical-list-page/usage": {"": "tab-usage", "intro": "usage-intro", "usage": "usage-usage", "use-the-analytical-list-page-if": "usage-use-the-analytical-list-page-if", "do-not-use-the-analytical-list-page-if": "usage-do-not-use-the-analytical-list-page-if", "structure": "usage-structure", "basic-layout": "usage-basic-layout", "layout-variants": "usage-layout-variants", "responsiveness": "usage-responsiveness", "size-s": "usage-size-s", "size-m": "usage-size-m", "components": "usage-components", "analytical-list-page-header": "usage-analytical-list-page-header", "collapsed-header": "usage-collapsed-header", "expanded-header": "usage-expanded-header", "analytical-list-page-content-area": "usage-analytical-list-page-content-area", "analytical-list-page-header-1": "usage-analytical-list-page-header-1", "variant-management": "usage-variant-management", "kpi-tags-and-cards": "usage-kpi-tags-and-cards", "kpi-label": "usage-kpi-label", "kpi-value": "usage-kpi-value", "kpi-color-and-criticality-indicator": "usage-kpi-color-and-criticality-indicator", "kpi-card": "usage-kpi-card", "filter-area-visual-filter-bar-and-filter-bar": "usage-filter-area-visual-filter-bar-and-filter-bar", "filter-type-switch": "usage-filter-type-switch", "carrying-forward-filter-selections": "usage-carrying-forward-filter-selections", "visual-filter-bar": "usage-visual-filter-bar", "chart-types-in-the-visual-filter-bar": "usage-chart-types-in-the-visual-filter-bar", "interactive-donut-chart": "usage-interactive-donut-chart", "interactive-line-chart": "usage-interactive-line-chart", "interactive-bar-chart": "usage-interactive-bar-chart", "using-interactive-charts": "usage-using-interactive-charts", "filter-dialog": "usage-filter-dialog", "filter-dialog-for-visual-filters": "usage-filter-dialog-for-visual-filters", "analytical-list-page-content-area-1": "usage-analytical-list-page-content-area-1", "hybrid-view": "usage-hybrid-view", "chart-only-view": "usage-chart-only-view", "table-only-view": "usage-table-only-view", "behavior-and-interaction": "usage-behavior-and-interaction", "initial-focus": "usage-initial-focus", "open-and-view-the-kpi-card-via-the-kpi-tag": "usage-open-and-view-the-kpi-card-via-the-kpi-tag", "select-filters-in-the-visual-filter": "usage-select-filters-in-the-visual-filter", "switch-views-hybrid-chart-only-and-table-only": "usage-switch-views-hybrid-chart-only-and-table-only", "showhide-table-entries-in-hybrid-view-and-table-view": "usage-showhide-table-entries-in-hybrid-view-and-table-view", "guidelines": "usage-guidelines", "show-the-filter-dimension-with-one-measure-in-the-visual-filter-not-multiple-measures": "usage-show-the-filter-dimension-with-one-measure-in-the-visual-filter-not-multiple-measures", "internal_onlyinternal_only": "usage-internal_onlyinternal_only", "tips-for-design-gates": "usage-tips-for-design-gates", "filter-area": "usage-filter-area", "visual-filter-bar-1": "usage-visual-filter-bar-1", "hybrid-view--chart-only-view": "usage-hybrid-view--chart-only-view", "tabs": "usage-tabs", "resources": "usage-resources", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}} -->
