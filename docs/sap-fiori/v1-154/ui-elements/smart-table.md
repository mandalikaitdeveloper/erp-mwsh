# Smart Table

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/smart-table)

The smart table creates a responsive table, grid table, tree table, or analytical table based on an OData (Open Data Protocol) service and its annotations. The table toolbar comes with additional built-in features, such as personalization, export to spreadsheet, and variant management.

<a id="page-sapuicompsmarttablesmarttable"></a>

#### sap.ui.comp.smarttable.SmartTable

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/smart-table/usage)

<a id="usage-intro"></a>

## Intro

The smart table creates a [responsive table](responsive-table.md#page-top), [grid table](grid-table.md#page-top), [tree table](tree-table.md#page-top), or [analytical table](analytical-table-alv.md#page-top) based on an OData (Open Data Protocol) service and its annotations. The [table toolbar](table-bar.md#page-top) comes with additional built-in features, such as [personalization](https://www.sap.com/internal/fiori-design-web/p13n-dialog/), [export to spreadsheet](export-to-spreadsheet.md#page-top), and [variant management](variant-management.md#page-top).

<a id="usage-when-to-use"></a>

## When to Use

<a id="usage-use-the-smart-table-if"></a>

### Use the smart table if:

- You use an OData service for your app (OData version 2 only).
- The feature set of the smart table fits for your app. In this case, the smart table is faster to implement.
- You need more than one of the major features of the smart table. Otherwise, you might not benefit from a shorter implementation time. For example, if you just need the [export to spreadsheet](export-to-spreadsheet.md#page-top) feature, creating a [responsive table](responsive-table.md#page-top) directly is usually faster than using the smart table.

<a id="usage-do-not-use-the-smart-table-if"></a>

### Do not use the smart table if:

- You use a different technology to OData version 2\. Use the corresponding [table](../foundations/best-practices/ui-elements/tables/table-overview.md#page-top) control directly.
- You need more flexibility in the content design, such as several different row templates or less complex personalization features. Use the [responsive table](responsive-table.md#page-top) directly.
- You do not have complex data. Another control like a [select](select.md#page-top), [combo box](combo-box.md#page-top), [list](list-overview.md#page-top), [grid list](grid-list.md#page-top), [tree](tree.md#page-top), or smart list might do the job better.
- You have very complex data. Did you check the [chart](chart.md#page-top)?
- Users need to switch between a [chart](chart.md#page-top) and [table](../foundations/best-practices/ui-elements/tables/table-overview.md#page-top). The smart table is not designed to work inside an existing chart container. In this case, use either the [smart chart](smart-chart.md#page-top) or the corresponding [table](../foundations/best-practices/ui-elements/tables/overview-table-personalization.md#page-top) directly.
- You need to layout different controls in a table-like grid. Use a [flexible grid](../page-types/page-layouts/flexible-grid.md#page-top) instead.
- You need to layout different input fields with labels. Use a [form, simple form](form.md#page-top), or smart form.

<a id="usage-components"></a>

## Components

The smart table consists of a [table toolbar](table-bar.md#page-top) (1), an [infobar](toolbar-overview.md#usage-infobar) (2), and a [table](../foundations/best-practices/ui-elements/tables/table-overview.md#page-top) (3).

![The components of a smart table](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/smart-table/media_15a3d63fb7b794f9c62f68538c7cf4329b3c06339.png?width=750&format=png&optimize=medium)

*The components of a smart table*

<a id="usage-table-toolbar"></a>

### Table Toolbar

![Toolbar with all features provided by the smart table out-of-the-box](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/smart-table/media_19f0e6003ebfd47145b5a7926bc957a1f4fe25995.png?width=750&format=png&optimize=medium)

*Toolbar with all features provided by the smart table out-of-the-box*

The [table toolbar](table-bar.md#page-top) is generated automatically. The following toolbar content is provided by the smart table out-of-the box:

1. [Title](smart-table.md#usage-title)
2. [Item counter](smart-table.md#usage-item-counter)
3. [Variant management](smart-table.md#usage-variant-management)
4. [*Show Details* / *Hide Details*](smart-table.md)
5. *[View Settings](smart-table.md#usage-view-settings)*
6. *[Export to Spreadsheet](smart-table.md#usage-export-to-spreadsheet)*
7. [*Maximize* / *Minimize*](smart-table.md)

In addition, you can add [app-specific actions](smart-table.md#usage-app-specific-actions).

<a id="usage-title"></a>

#### Title

Displaying a [title](title.md#page-top) is optional (property: header).

guideline

- Add a [title](title.md#page-top) whenever the title is not indicated in the surrounding area.
- If you don’t display a title, ensure that you still provide a table title for screen reader users.

hint

If there is no title [title](title.md#page-top), support screen reader users as follows: create a simple [table](../foundations/best-practices/ui-elements/tables/table-overview.md#page-top) in the XML view, use ariaLabelledBy to point to the corresponding text, and add this [table](../foundations/best-practices/ui-elements/tables/table-overview.md#page-top) to the smart table. Make sure that the table type within the smart table is set accordingly. The smart table will take care of the rest (creating columns, and so on).

<a id="usage-item-counter"></a>

#### Item Counter

The [item counter](table-bar.md#usage-title) is optional and only available if you show a title (property: showRowCount).

guideline

Show the [item counter](table-bar.md#usage-title) together with the [table title](table-bar.md#usage-title), unless:

- You expect this to cause performance problems.
- You use a [responsive table](responsive-table.md#page-top) and use the [*More* button](responsive-table.md#usage-load-items) for loading additional items. Use the [item counter](table-bar.md#usage-title) on the [*More* button](responsive-table.md#usage-load-items) instead.

<a id="usage-variant-management"></a>

#### Variant Management

[Variant management](variant-management.md#page-top) is optional (properties: persistencyKey, useVariantManagement, currentVariantID, association: smartVariant).

guideline

Use [variant management](variant-management.md#page-top) only if really needed.

<a id="usage-show-details--hide-details"></a>

#### Show Details / Hide Details

The [*Show Details* / *Hide Details*](table-bar.md) button is mandatory with and only available for the [responsive table](responsive-table.md#page-top). Columns with a low priority (low or medium priority on phones) are hidden in the pop-in area (properties: demandPopin, enableAutoColumnWidth, showDetailsButton, annotation: UI.Importance).

You can define which priority levels cause the columns to be hidden (property: detailsButtonSettings). The [button](button.md#page-top) only appears if there are columns that belong in the pop-in area. Columns disappear from right to left but columns with the priority “High”, are never hidden. They are shown in the pop-in area if they do not fit on the current screen size

![Details hidden](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/smart-table/media_1f5ce58da95bfdbfa665d528c7c81d82c13b3a8d5.png?width=750&format=png&optimize=medium)

*Details hidden*

![Details shown](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/smart-table/media_17e10b568a3e633154534cb40228e1318819ff534.png?width=750&format=png&optimize=medium)

*Details shown*

<a id="usage-view-settings"></a>

#### View Settings

*View Settings* are optional. The [button](button.md#page-top) triggers a [P13n Dialog](p13n-dialog-popup.md#page-top) (property: useTablePersonalisation). The *View Settings* dialog can also be opened with the shortcut **Ctrl\+Comma**.

guideline

Offer [view settings](https://www.sap.com/internal/fiori-design-web/p13n-dialog/) only if they are really needed. [Tables](../foundations/best-practices/ui-elements/tables/table-overview.md#page-top) with just a few columns and rows do not need to be sorted, filtered, or grouped.

<a id="usage-sort-and-filter"></a>

##### *Sort and Filter*

Sorting, filtering, and column settings are automatically available for all columns in all [tables](../foundations/best-practices/ui-elements/tables/table-overview.md#page-top). For single columns, you can remove the sort and filter settings (annotations: SortRestrictions, FilterRestrictions).

- The current sort state and sort order is displayed as an icon in the column header of the sorted columns.
- The current filter state is displayed as follows:

  - In the [responsive table,](responsive-table.md#page-top) an [infobar](toolbar-overview.md#usage-infobar) is shown if filters have been set in the table personalization settings.
  - For all other tables, filtering is indicated by an icon in the column header of each filtered column.

When amounts with different currencies appear in a single column, you can change the sort behavior to sort these columns first by currency, then by amount (annotation: ApplyMulitUnitBehaviorForSortingAndFiltering). This behavior is applied for all such columns in the smart table. It cannot be defined per column.

guideline

- Do not turn off the [info bar](infobar.md#page-top) (property: useInfoBar).
- In the default delivery, sort items in a meaningful order. This works only for the [grid table](grid-table.md#page-top), [tree table](tree-table.md#page-top), and [analytical table](analytical-table-alv.md#page-top). You can also provide default filter settings (all tables) and grouping ([responsive table](responsive-table.md#page-top) and [analytical table](analytical-table-alv.md#page-top) only) (annotation:\
  PresentationVariant).
- If the smart table is used together with a [filter bar](filter-bar.md#page-top) (property:\
  smartFilterId), do not offer filtering for the smart table itself.

hint

The smart table can be linked to a [smart filter bar](smart-filter-bar-annotations.md#page-top). If linked, the [filter bar](filter-bar.md#page-top) settings are automatically applied to the smart table (sap.ui.comp.smarttable,SmartTable, property: smartFilterId).

<a id="usage-group"></a>

##### *Group*

Group settings are only available for the [responsive table](responsive-table.md#page-top) (all columns, one level only) and the [analytical table](analytical-table-alv.md#page-top) (dimension columns only, multiple levels).

The following text is usually shown on the group header:\
\[Label of the grouped column\]: \[Grouping value\]

Within the [analytical table](analytical-table-alv.md#page-top), the grouped column remains visible by default if it is grouped using the [P13n Dialog](p13n-dialog-popup.md#page-top). The column is hidden if it is grouped using the column header menu.

guideline

In some cases, the group header text may not be shown automatically as described. This applies to special cases in the [analytical table](analytical-table-alv.md#page-top) (for example, if the displayed text is not taken directly from the data source), as well as custom columns in both responsive and analytical tables. In such cases, you must set and format the group header text yourself.

<a id="usage-column-settings"></a>

##### *Column Settings*

Column settings are used to show and hide columns. For the [grid table](grid-table.md#page-top), [tree table](tree-table.md#page-top), and [analytical table](analytical-table-alv.md#page-top), the column settings automatically enable resizing via the column header and size-to-fit for text-only columns (double-click on column separator line).

guideline

If sorting, grouping, and/or filtering are needed, also show the column settings (sap.ui.comp.smarttable.SmartTable, property: useTablePersonalisation).

hint

Only offer column settings if you need more columns than a tablet screen can display at a time (usually more than five).

<a id="usage-export-to-spreadsheet"></a>

#### Export to Spreadsheet

*Export to Spreadsheet* is optional. The [button](button.md#page-top) triggers either a front-end export using the [export to spreadsheet](export-to-spreadsheet.md#page-top) utility, or a back-end export via Gateway (properties: useExportToExcel, exportType). The front-end export allows for additional settings and can also be triggered with the shortcut **Ctrl\+Shift\+E**.

guideline

- Only offer the *[Export to Spreadsheet](export-to-spreadsheet.md#page-top)* option if your end users typically export the data shown in the [table](../foundations/best-practices/ui-elements/tables/table-overview.md#page-top) to work with it in a spreadsheet application.

  - This is usually the case if data is collected from several systems and analyzed in the spreadsheet application.
  - This is not usually the case for [worklists](../page-types/floorplans/work-list.md#page-top), attachment lists, [tables](../foundations/best-practices/ui-elements/tables/table-overview.md#page-top) with only a few items, shopping carts, or data that does not need to be analyzed.
- If you offer the *Export to Spreadsheet* button, use the front-end export.
- If your table has columns with non-textual content, provide a textual equivalent for those columns. Non-textual content is not exported.

warning

With both methods, the file size is limited by the available browser memory. As a result, exporting large [tables](../foundations/best-practices/ui-elements/tables/table-overview.md#page-top) can lead to memory overflows and crash the export process.

Apply the following size restrictions as a rule-of-thumb:

- For the front-end export, do not export more than 2 million table cells on desktop browsers or 100,000 table cells on tablets and phones.
- For the back-end export, do not export more than 100,000 table cells.

For larger [tables](../foundations/best-practices/ui-elements/tables/table-overview.md#page-top), consider using custom-built, specialized export solutions instead.

<a id="usage-maximize--minimize"></a>

#### Maximize / Minimize

[*Maximize* / *Minimize*](table-bar.md) is optional. It allows users to show the [table](../foundations/best-practices/ui-elements/tables/table-overview.md#page-top) in full screen mode and to exit full screen mode (property: showFullScreenButton).

guideline

- Use *Maximize / Minimize* only if really needed.
- Do not use it in [list reports](../page-types/floorplans/list-report-floorplan-sap-fiori-element.md#page-top), [worklists](../page-types/floorplans/work-list.md#page-top), [analytical list pages,](../page-types/floorplans/analytical-list-page.md#page-top) and [initial pages](../page-types/floorplans/initial-page-floorplan.md#page-top). We recommend it in [object pages](../page-types/floorplans/object-page.md#page-top) with multiple grid tables in one tab.
- Do not use it for [responsive tables](responsive-table.md#page-top) with a [*More* button](responsive-table.md#usage-load-items).
- Do not use it if the table is in a [dialog](dialog.md#page-top) or [popover](popover.md#page-top).

<a id="usage-app-specific-actions"></a>

#### App-Specific Actions

[App-specific actions](table-bar.md) can only be added using a custom toolbar (aggregation: customToolbar).

hint

- If additional [actions](../foundations/best-practices/global-patterns/action-placement.md#page-top) are needed, use a custom [toolbar](table-bar.md#page-top) for the [table](../foundations/best-practices/ui-elements/tables/table-overview.md#page-top). The smart table can also add integrated functionality, such as a [table title](table-bar.md#usage-title), [item counter](table-bar.md#usage-title), [variant management](variant-management.md#page-top), [view settings](https://www.sap.com/internal/fiori-design-web/p13n-dialog/), and [export to spreadsheet](export-to-spreadsheet.md#page-top) to the custom [toolbar](table-bar.md#page-top) (aggregation: customToolbar).
- If you are using a custom [toolbar](../discover/frameworks/sap-fiori-elements/tables-and-lists/tables-toolbar.md#page-top) in a [responsive table](responsive-table.md#page-top), show the bottom border of the [toolbar](../discover/frameworks/sap-fiori-elements/tables-and-lists/tables-toolbar.md#page-top). For all other [tables](../foundations/best-practices/ui-elements/tables/table-overview.md#page-top), do not show it (property: style, value: clear).
- The property placeToolbarInTable adds the [toolbar](table-bar.md#page-top) to the corresponding aggregation of the inner SAPUI5 [table](../foundations/best-practices/ui-elements/tables/table-overview.md#page-top). In most cases, set this to “true”, especially when you are using the custom toolbar with the [responsive table](responsive-table.md#page-top). Otherwise, the [table toolbar](table-bar.md#page-top) cannot stick to the top of the surrounding layout container.

<a id="usage-infobar"></a>

### Infobar

![Infobar with filter information](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/smart-table/media_1f9b21fbab78105547ffcd11a6df7ebb8d40b9231.png?width=750&format=png&optimize=medium)

*Infobar with filter information*

The [infobar](infobar.md#page-top) is only available for the [responsive table](responsive-table.md#page-top). It indicates which filter settings are currently active. If no filters are set, the [infobar](infobar.md#page-top) is hidden (property: useInfoToolbar, value: Auto).

guideline

- For the [responsive table](responsive-table.md#page-top), the [info bar](infobar.md#page-top) is mandatory.
- For all other tables, do not show the [info bar](infobar.md#page-top).

<a id="usage-table"></a>

### Table

![Responsive table within a smart table](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/smart-table/media_13a95e6faadad5548da08c57666aae244c2538260.png?width=750&format=png&optimize=medium)

*Responsive table within a smart table*

The table is generated automatically. The sections below describe the behavior and different possibilities:

- [Table](smart-table.md#usage-table)
- [Column Visibility](smart-table.md#usage-column-visibility)
- [Column Layout](smart-table.md#usage-column-layout)
- [Column Headers](smart-table.md#usage-column-headers)
- [Column Content](smart-table.md)

<a id="usage-table-1"></a>

#### Table

The [table](../foundations/best-practices/ui-elements/tables/table-overview.md#page-top) provides the following features:

- You can use the [responsive table](responsive-table.md#page-top), [grid table](grid-table.md#page-top), [tree table](tree-table.md#page-top), or [analytical table](analytical-table-alv.md#page-top) within the smart table (property: tableType).

guideline

- The analytical table, tree table and grid table are not fully responsive. They are available only for desktops and tablets, so you will need to take an [adaptive approach](../discover/sap-design-system/vision-and-mission/responsiveness-adaptiveness.md) by offering an additional UI for smartphones.
- For the [responsive table](responsive-table.md#page-top), the smart table initially loads 20 items and shows a *More* button for loading additional items. Change this behavior if:

  - You expect fewer than 200 items. Load all items from the start (sap.m.Table, property: growing).
  - You expect more than 200 items. Adapt the number of items initially loaded to cater for large screens, and load additional items automatically when the user scrolls down (sap.m.Table, property: growingScrolllToLoad).

hint

To change the growing behavior, create a [responsive table](responsive-table.md#page-top) with just the settings for the growing behavior, and hand it over to the smart table. The smart table then takes care of the rest (such as adding columns, and so on).

hint

- The property tableBindingPath defines the path from which the data is fetched.
- The property enableAutoBinding fetches the data automatically as soon as the corresponding OData model is initialized and the smart table is created.

- While the [grid table](grid-table.md#page-top), [analytical table](analytical-table-alv.md#page-top), and [tree table](tree-table.md#page-top) support multi-selection by default within the smart table, the [responsive table](responsive-table.md#page-top) does not offer any kind of selection. The selection mode can be changed.

hint

To change the selection mode, add a navigation indicator to single rows, or add a highlight to specific rows, you need to create a [table](../foundations/best-practices/ui-elements/tables/table-overview.md#page-top) with the corresponding settings. You do not need to define anything else. Hand this [table](../foundations/best-practices/ui-elements/tables/table-overview.md#page-top) over to the smart table. The smart table then takes care of the rest (such as adding columns, and so on). This method allows you to use the multi-selection plug-in with the [grid table](grid-table.md#page-top), [tree table](tree-table.md#page-top), and [analytical table](analytical-table-alv.md#page-top).

<a id="usage-column-visibility"></a>

#### Column Visibility

- Columns are created automatically. Items are rendered based on the properties and metadata of the underlying OData service (annotation: LineItem, properties: entitySet, tableBindingPath, initiallyVisibleFields, ignoreFields). A column is generated for each OData entity property.

hint

If a column needs to be in the model but should not be shown, you can hide it from both the [table](../foundations/best-practices/ui-elements/tables/table-overview.md#page-top) and the [P13n dialog](p13n-dialog-popup.md#page-top) (property: ignoredFields, annotation: UI.Hidden).

Use this option if:

- A column is needed to provide an ID that is used for navigation purposes only. However, you only want to display the corresponding text on the UI, and not the ID.
- The values of a column are needed to perform calculations, but only the results are shown on the UI.

You can use the property requestAtLeastFields to request additional (technical) columns with every request, regardless of whether these columns are currently visible. This does not work with the [analytical table](analytical-table-alv.md#page-top).

The property ignoreFromPersonalization is only available with the [analytical table](analytical-table-alv.md#page-top). It loads additional key fields that are needed for aggregations but are never visible.

hint

Columns can be removed at runtime. This is useful if the same [table](../foundations/best-practices/ui-elements/tables/table-overview.md#page-top) is used for similar, but slightly different objects. For one of the objects, specific columns need to be shown, for others they must be hidden, and users must not be able to add them in the personalization settings (function: deactivateColumn).

- You can define which columns are initially visible when the app is first launched. All other columns are initially hidden (annotation: PresentationVariant/ LineItem, property: initiallyVisibleFields).

guideline

- Keep the number of initially visible columns to a minimum. Avoid pop-in behavior ([responsive table](responsive-table.md#page-top)) or horizontal scrolling (all other tables) on a tablet screen size in the default delivery (annotation: PresentationVariant/ LineItem).
- Also keep the number of additional columns offered in the personalization settings to a minimum. You can use the [P13n dialog](p13n-dialog-popup.md#page-top) to let users show/hide the columns. Select the columns offered in the [P13n dialog](p13n-dialog-popup.md#page-top) carefully. Do not just show all columns available in the backend tables (annotation: sap:visible, value: false).

- For each column that is initially visible, the LineItem annotation includes a DataField record, which allows you to influence the content rendering of the smart table.\
  For columns that are initially invisible, the content rendering can also be influenced via the annotation DataFieldDefault.

hint

If the same column is defined via LineItem and via DataFieldDefault, LineItem wins.

<a id="usage-column-layout"></a>

#### Column Layout

- A default column width can be calculated for each column based on the data type, the column label, the edit/read-only state, and the annotations: textArrangement, MaxLength for strings, Precision and Scale for numeric data (property: enableAutoColumnWidth).\
  The calculated width is between 3 rem and 20 rem. Apps can change this default width if needed (annotation: CSSDefaults).\
  If the combined width of all the columns is less than the width of the table, the remaining space stays empty.

guideline

Choose a column width that avoids truncation for the initial data and (if feasible) for the column header label. If the default column width doesn’t fit, change it.

hint

For the [responsive table](responsive-table.md#page-top), enableAutoColumnWidth also applies the following changes:

- The smart table property demandPopin is set to true.
- The [responsive table](responsive-table.md#page-top) property fixedLayout is set to Strict.
- The [responsive table](responsive-table.md#page-top) property contextualWidth is set to Auto.
- Column resizing is enabled for all columns (including custom columns).
- [Labels](label.md#page-top) in the column headers no longer wrap. If there is not enough space, they truncate.

In this case, the properties above must not be managed by the app.

- Columns can be [resized](grid-table.md#usage-column-header) by dragging the column separator. If the combined width of all columns is less than the width of the table, the remaining space stays empty. The smart table provides column resizing automatically in the following cases:

  - [Grid table](grid-table.md#page-top) / [tree table](tree-table.md#page-top) / [analytical table](analytical-table-alv.md#page-top): Column resizing is automatically enabled with the [column settings](smart-table.md#usage-column-settings).
  - [Responsive table](responsive-table.md#page-top): Column resizing is automatically enabled with the [automatically calculated default column width](smart-table.md#usage-column-layout).

![Responsive table with automatically calculated column widths, resizing, and remaining space](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/smart-table/media_153b1e5ac522be1da47c75c174d890cb03910d356.png?width=750&format=png&optimize=medium)

*Responsive table with automatically calculated column widths, resizing, and remaining space*

- If the automatically generated content does not fit for your use case, you can override the automatic behavior with your own column template.\
  You can also add further columns. This allows you to provide columns with app-specific or inline [actions](../foundations/best-practices/global-patterns/action-placement.md#page-top), columns which show calculated values (based on more than one OData entity property), or – for [responsive tables](responsive-table.md#page-top) – columns that show more than one control.

hint

To add or override columns (“custom columns”):

- Use an XML view to define the underlying [table](../foundations/best-practices/ui-elements/tables/table-overview.md#page-top) with just the columns to be added/overridden.
- To override columns, provide the column key of the column you want to exchange.
- Add this “unfinished” [table](../foundations/best-practices/ui-elements/tables/table-overview.md#page-top) to the smart table. The smart table adds all the automatically generated columns and additional features.

Make sure that the sortProperty and the filterProperty are set (define p13nData via the aggregation CustomData). If you offer the [export to spreadsheet](export-to-spreadsheet.md#page-top) option, ensure that it works as expected.

If you are using a [responsive table](responsive-table.md#page-top), also make sure that the responsive behavior for this column works as expected (sap.m.Column, property: importance).

<a id="usage-column-headers"></a>

#### Column Headers

- You can specify a column header text for each column (annotation: sap:label).
- **SAP S/4HANA Only:**\
  Tooltips are available by default for smart table column headers.\
  In smart tables, texts that exceed the column width always truncate (see [Column Layout](smart-table.md#usage-column-layout)). The tooltip allows users to read the full column header text without resizing.

guideline

Provide a column header text for each column. (annotation: sap:label).

- The column headers contain the following settings:

  - *Sort Ascending*, *Sort Descending*
  - *Filter:* Opens the [P13n Dialog](p13n-dialog-popup.md#page-top). If this does not fit for your use case, exchange this menu item (property: enableCustomFilter)
  - *Group* (only [analytical table](analytical-table-alv.md#page-top), only on dimension columns)
  - *Total* (only [analytical table](analytical-table-alv.md#page-top), only on measure columns): This setting is not persisted (annotation: sap:aggregation-role, value: measure).\
    If a column contains entries with different units of measurement, a *Show Details* link appears instead of the total. Clicking the link opens a popover showing the subtotals per unit of measurement.
  - *Freeze* (only available for [grid table](grid-table.md#page-top), [tree table](tree-table.md#page-top), and [analytical table](analytical-table-alv.md#page-top)): Must be added manually.

guideline

Offer column totals by default for all columns where totals make sense (annotation: PresentationVariant).

hint

To add a *Freeze* option manually, declare the corresponding [table](../foundations/best-practices/ui-elements/tables/table-overview.md#page-top) inside the smart table in the XML view, and use the corresponding settings for this inner table.

<a id="usage-clicking-the-column-header-reveals-sort-and-filter-options-responsive-table"></a>

#### Clicking the column header reveals sort and filter options (responsive table)

![Smart Table \- Column Header \- 1.90](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/smart-table/media_1dd9d3745a6bb78bab7a0ce20db7a77347975e3e9.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/smart-table/media_1b5522473ef0c4629f9b7e46df6dc9dd401c2f4c4.png?width=750&format=png&optimize=medium)

![Column header menu for a dimension column of an analytical table within a smart table](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/smart-table/media_1f944f74cefec6937bd6668a6d52fb3df2db40f1a.png?width=750&format=png&optimize=medium)

*Column header menu for a dimension column of an analytical table within a smart table*

![Column header menu for a measure column of an analytical table within a smart table](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/smart-table/media_1f5b0b9605c0f3bcac8ddea0b4e4e3dd2621cd3b8.png?width=750&format=png&optimize=medium)

*Column header menu for a measure column of an analytical table within a smart table*

<a id="usage-content"></a>

#### Content

The smart table offers the following options for creating columns automatically:

1. You can render the smart table in either read-only or edit mode (with no option to switch), or allow users to switch between the two modes (properties: editable, useSmartToggle).
2. In read-only or edit mode, the smart table renders the controls as listed in the table below, or uses the [smart field](smart-field.md#page-top) for both modes. If you use [smart fields](smart-field.md#page-top) together with the option to switch between read-only and edit mode, the smart table renders the read-only controls as in the list below, but uses the [smart field](smart-field.md#page-top) for edit mode. The [smart field](smart-field.md#page-top) limits the rendering options (aggregation: customData, key: useSmartField), but also allows for:

   - Better control of the visibility of a field per row ([smart field](smart-field.md#page-top), annotation: FieldControl)
   - Use of value help for input fields

hint

From a performance perspective, using the [smart field](smart-field.md#page-top) is more expensive than using the controls provided by the smart table directly. With this in mind, follow the rules below:

- For read-only tables, use the controls provided by the smart table.
- For simple editing cases with no need for FieldControl or [value help](value-help-dialog.md#page-top) on [input fields](input-field.md#page-top), use the controls provided by the smart table.
- For more complex editing cases, use [smart fields](smart-field.md#page-top).
- For switching between read-only and edit modes:

  - In read-only mode, use the controls provided by the smart table.
  - In edit mode, use either [smart fields](smart-field.md#page-top) or the controls provided by the smart table, based on the guidance above.

In cases where the controls are rendered by the smart table, the following controls are used:

\<div\> \<div\>\</div\> \<div\>Read-only\</div\> \<div\>Edit\</div\> \<div\>Annotations / Edm type\</div\> \<div\>Comment\</div\> \</div\> \<div\> \<div\>Static text\</div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Ftext%2F"\>Text\</a\>\</div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Finput-field%2F"\>Input field\</a\>\</div\> \<div\>Edm.String\</div\> \<div\>\</div\> \</div\> \<div\> \<div\>Decimal numbers\</div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Ftext%2F"\>Text\</a\>\</div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Finput-field%2F"\>Input field\</a\>\</div\> \<div\>Precision, Scale, Edm.Byte, Edm.Decimal, Edm.Double, Edm.Int16, Edm.Int32, Edm.Int64, Edm.SByte, Edm.Single\</div\> \<div\>\</div\> \</div\> \<div\> \<div\>Status information\</div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Fobject-display-elements%2F"\>Object status\</a\> or Icon\</div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Finput-field%2F"\>Input field\</a\>\</div\> \<div\>Criticality, CriticalityType,\<br\>CriticalityRepresentationType\</div\> \<div\>Do not use editable status information.\</div\> \</div\> \<div\> \<div\>Key identifier\</div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Fobject-display-elements%2F"\>Object identifier\</a\> (responsive table)\<br\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Ftext%2F"\>Text\</a\>\<br\>(all other tables)\</div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Finput-field%2F"\>Input field\</a\> for the ID\</div\> \<div\>SemanticKey,\<br\>Common.EditableFieldFor\</div\> \<div\>\</div\> \</div\> \<div\> \<div\>Text and ID\</div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Ftext%2F"\>Text\</a\>, \<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Fobject-display-elements%2F"\>object status\</a\>, or \<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Fobject-display-elements%2F"\>object identifier\</a\>\</div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Finput-field%2F"\>Input field\</a\> for the ID\</div\> \<div\>TextArrangement\</div\> \<div\> \<p\>Use together with the annotation mentioned above for static text, status information, or key identifier.\</p\> \<p\>Sorting, filtering, and grouping only works for the ID, even if the ID is not displayed.\</p\> \</div\> \</div\> \<div\> \<div\>Links with/without quick view\</div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Fsmart-link%2F"\>Smart link\</a\>\</div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Fsmart-link%2F"\>Smart link\</a\>\</div\> \<div\>SemanticObject\</div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Fsmart-link%2F"\>Smart links\</a\> can be customized using the aggregation: \<code\>semanticObjectController\</code\>\</div\> \</div\> \<div\> \<div\>Dates\</div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Ftext%2F"\>Text\</a\>\</div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Fdate-picker%2F"\>Date picker\</a\>\</div\> \<div\>Edm.DateTime, sap:display-format, value: date, IsCalendarDate\</div\> \<div\>\</div\> \</div\> \<div\> \<div\>Dates and times\</div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Ftext%2F"\>Text\</a\>\</div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Fdatetime-picker%2F"\>Date/time picker\</a\>\</div\> \<div\>Edm.DateTime, Edm.DateTimeOffset\</div\> \<div\>\</div\> \</div\> \<div\> \<div\>Times\</div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Ftext%2F"\>Text\</a\>\</div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Ftime-picker%2F"\>Time picker\</a\>\</div\> \<div\>Edm.Time\</div\> \<div\>\</div\> \</div\> \<div\> \<div\>Fiscal periods\</div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Ftext%2F"\>Text\</a\>\</div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Finput-field%2F"\>Input field\</a\>\</div\> \<div\>IsFiscalYear, IsFiscalPeriod, IsFiscalYearPeriod, IsFiscalQuarter, IsFiscalYearQuarter, IsFiscalWeek, IsFiscalYearWeek, IsDayOfFiscalYear\</div\> \<div\>\</div\> \</div\> \<div\> \<div\>Amounts with currencies\</div\> \<div\>Two \<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Ftext%2F"\>text\</a\> controls\</div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Finput-field%2F"\>Input field\</a\> for the amount\</div\> \<div\>sap:semantics, value: currency-code\</div\> \<div\>In edit mode, the currency is shown as static text next to the \<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Finput-field%2F"\>input field\</a\>.\</div\> \</div\> \<div\> \<div\>Phone numbers\</div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Flink%2F"\>Link\</a\>\</div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Finput-field%2F"\>Input field\</a\>\</div\> \<div\>IsPhoneNumber\</div\> \<div\>Opens the system application for making phone calls.\</div\> \</div\> \<div\> \<div\>Email\</div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Flink%2F"\>Link\</a\>\</div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Finput-field%2F"\>Input field\</a\>\</div\> \<div\>IsEmailAddress\</div\> \<div\>Opens the system application for writing emails.\</div\> \</div\> \<div\> \<div\>Pictures\</div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Fimage%2F"\>Image\</a\>\</div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Fimage%2F"\>Input field\</a\>\</div\> \<div\>IsImageURL\</div\> \<div\>Only available for the \<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Fresponsive-table%2F"\>responsive table\</a\>. In edit mode, the input field contains the URL to the image.\</div\> \</div\> \<div\> \<div\>Boolean\</div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Ftext%2F"\>Text\</a\>\</div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Fcheckbox%2F"\>Checkbox\</a\>\</div\> \<div\>Edm.Boolean\</div\> \<div\>For read-only, the displayed text is \<em\>Yes\</em\> or \<em\>No\</em\>.\</div\> \</div\>

In all cases, the smart table automatically takes care of the content alignment and formatting (except for custom columns).

[Input fields](input-field.md#page-top) can be accompanied by a [value help dialog](value-help-dialog.md#page-top) (annotation: ValueList). If annotated, triggering the value help button opens a [value help dialog](value-help-dialog.md#page-top). Within this dialog, you can provide a [search field](search.md#page-top) (annotation: ValueList, property: SearchSupported).

If no ValueList annotation is provided, you can restrict the number of characters for an [input field](input-field.md#page-top) (annotation: MaxLength).

You can provide additional controls, such as [micro charts](micro-chart.md#page-top), [rating indicators](rating-indicator.md#page-top), [progress indicators](progress-indicator.md#page-top), and [buttons](button.md#page-top), as custom columns (using an XML view). For custom columns, you must provide any read-only and editable content manually.

guideline

For inline actions, use a text-only or an icon-only [button](button.md#page-top). Make sure the icon communicates the function clearly enough. Otherwise, use a text-only [button](button.md#page-top).

If the smart table is used with the [responsive table](responsive-table.md#page-top), you can show the status of an item by displaying a [highlight indicator](responsive-table.md#usage-highlight-items) on the left of the item (property: highlight).

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

The behavior is generally inherited from the underlying [table](../foundations/best-practices/ui-elements/tables/table-overview.md#page-top), [toolbar](toolbar-overview.md#page-top), [variant management](variant-management.md#page-top), [export to spreadsheet](export-to-spreadsheet.md#page-top), and [P13n dialog](p13n-dialog-popup.md#page-top) (see the corresponding articles for details.) Note that the smart table provides limited options and not all settings of the underlying controls are available.

<a id="usage-empty-tables"></a>

### Empty Tables

If there is no data to show, the smart table renders a default text. This text can be overwritten by the app development team. The default texts are:

- If a [table](../foundations/best-practices/ui-elements/tables/table-overview.md#page-top) is initially empty:\
  *No items available.*\
  Overwrite this whenever a hint can be provided on how to fill the [table](../foundations/best-practices/ui-elements/tables/table-overview.md#page-top) with data.\
  (property: initialNoDataText, value: $NO\_FILTERBAR)
- If a [table](../foundations/best-practices/ui-elements/tables/table-overview.md#page-top) is used together with a [filter bar](filter-bar.md#page-top) (as in the [list report](../page-types/floorplans/list-report-floorplan-sap-fiori-element.md#page-top)), and is initially empty, use the following text:\
  *To start, set the relevant filters.*(property: initialNoDataText, value: $FILTERBAR)
- If a [table](../foundations/best-practices/ui-elements/tables/table-overview.md#page-top) is used together with a [filter bar](filter-bar.md#page-top) and the filter does not return results, use the following text:\
  *No data found. Try adjusting the filter settings.*\
  (aggregation: noData, changeable at runtime)
- If the user has hidden all of the columns in the [personalization](https://www.sap.com/internal/fiori-design-web/p13n-dialog/) settings, the following text is shown:\
  *Right now, there are no visible columns in the table. Please select the columns you need in the table settings.* This text cannot be changed.

guideline

- For all other cases, provide instructions on how to fill the [table](../foundations/best-practices/ui-elements/tables/table-overview.md#page-top) with data (aggregation: noData).
- The “no data” text can be exchanged at runtime. Use specific texts for different situations.
- Avoid displaying a [table](../foundations/best-practices/ui-elements/tables/table-overview.md#page-top) without any items, especially when the app is initially loaded.

![An empty smart table](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/smart-table/media_1ac2578b5f39b490791e573a745f0550bbd926947.png?width=750&format=png&optimize=medium)

*An empty smart table*

<a id="usage-errors-and-warnings"></a>

### Errors and Warnings

To indicate that the table contains items with errors or warnings, the smart table can show a [message strip](message-strip.md#page-top) above the [table](../foundations/best-practices/ui-elements/tables/table-overview.md#page-top) (aggregation: dataStateIndicator). On the [message strip](message-strip.md#page-top), information about errors or warnings is provided, as well as the possibility to filter down the table to the corresponding rows. When issues are solved or when new issues appear, the [message strip](message-strip.md#page-top) is updated accordingly.

For details on displaying errors, warnings, and other messages, see [Message Handling](../foundations/best-practices/global-patterns/messaging/messaging.md#page-top).

![Table containing warnings](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/smart-table/media_198bb1bfe3de7b7549cfd7424b695b07771a26709.png?width=750&format=png&optimize=medium)

*Table containing warnings*

![Table containing errors and warnings](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/smart-table/media_1ce9a76f91864c2df5cc1a97b89e6a0f07e1a685d.png?width=750&format=png&optimize=medium)

*Table containing errors and warnings*

guideline

To show that an item contains an error,

- [Highlight](responsive-table.md#usage-highlight-items) the row accordingly.
- Add the string (contains errors) and place it at the bottom of the [column that identifies the line item](responsive-table.md#usage-item-states) (responsive table) or in the *[Editing Status](grid-table.md#usage-item-states)* column (all other tables).

hint

Binding-related messages are shown automatically.

<a id="usage-responsiveness"></a>

## Responsiveness

The smart table acts exactly like the embedded controls. For details see:

- [Toolbar Overview](toolbar-overview.md#page-top)
- [Infobar](infobar.md#page-top)
- [Responsive Table](responsive-table.md#page-top) via [auto pop-in mode](responsive-table.md)\
  (sap.ui.comp.smarttable.SmartTable, property: demandPopin, value: true).\
  You can use the UI.Importance annotation to influence the priority of each column.\
  You can provide a *Show Details* button to let users show/hide columns with low importance (property: showDetailsButton).
- [Grid Table](grid-table.md#page-top), [Tree Table](tree-table.md#page-top), [Analytical Table](analytical-table-alv.md#page-top) are not fully responsive. They are available **only for desktops and tablets**. For smartphones, you need to take an [adaptive approach](../discover/sap-design-system/vision-and-mission/responsiveness-adaptiveness.md) by offering an additional UI.

guideline

If used with the [responsive table](responsive-table.md#page-top), enable the pop-in behavior (sap.ui.comp.smarttable.SmartTable, property: demandPopin, value: true). Ensure that the most important columns stay in the tabular layout as long as possible (annotation: UI.Importance). The most important columns are those that contain the following information:

- The column that identifies the line item.
- The column that contains the key attribute.

hint

- To change the layout of the pop-in area (Block, GridSmall, GridLarge), you need to create a [responsive table](responsive-table.md#page-top) with the corresponding settings (property: popinLayout). You do not need to define anything else. Hand this [responsive table](responsive-table.md#page-top) over to the smart table. The smart table then takes care of the rest (such as adding columns, and so on).
- Do not use the annotation UI.Importance together with the [grid table](grid-table.md#page-top), [tree table](tree-table.md#page-top), or [analytical table](analytical-table-alv.md#page-top). It hides columns with low priority on phones or narrow-width screens, without the possibility to show them again.

<a id="usage-examples"></a>

## Examples

![Responsive table within a smart table](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/smart-table/media_14628c7e38ab602dc00abf1eb1ee8bf6277f30bee.png?width=750&format=png&optimize=medium)

*Responsive table within a smart table*

![Grid table within a smart table](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/smart-table/media_1f82c72beb21b7dfe248f024e0e86ec2bda0d6699.png?width=750&format=png&optimize=medium)

*Grid table within a smart table*

<a id="usage-top-tips"></a>

## Top Tips

- If you are using the responsive table, enable and configure the [auto pop-in mode](responsive-table.md) and use the *Show Details* / *Hide Details* [button](button.md#page-top).
- For custom columns, follow the guidelines of the respective [table](../foundations/best-practices/ui-elements/tables/table-overview.md#page-top). If needed, use responsive paddings for aligning the content.
- Enable only the features that are needed for your use case. Very small [tables](../foundations/best-practices/ui-elements/tables/table-overview.md#page-top) do not need to be sorted, filtered, grouped, and rarely exported. Don’t just add unnecessary features for consistency purposes.
- If the page has a [filter bar](filter-bar.md#page-top), don’t offer filtering for the [table](../foundations/best-practices/ui-elements/tables/table-overview.md#page-top).
- If you are using custom columns, make sure that any export and personalization features you are using also work for these columns.

<a id="usage-properties"></a>

## Properties

The following properties are available for sap.ui.comp.smarttable.SmartTable:

- The property: toolbarStyleClass is deprecated. Do not use it.
- The property: useOnlyOneSolidToolbar is deprecated. Do not use it.

<a id="usage-related-links"></a>

## Related Links

<a id="usage-elements-and-controls-1"></a>

#### Elements and Controls

- [Responsive Table](responsive-table.md#page-top) (guidelines)
- [Grid Table](grid-table.md#page-top) (guidelines)
- [Analytical Table](analytical-table-alv.md#page-top) (guidelines)
- [Tree Table](tree-table.md#page-top) (guidelines)
- [Table Overview](../foundations/best-practices/ui-elements/tables/table-overview.md#page-top) (guidelines)
- [Table Toolbar](table-bar.md#page-top) (guidelines)
- [Variant Management](variant-management.md#page-top) (guidelines)
- [P13n Dialog](p13n-dialog-popup.md#page-top) (guidelines)
- [Export to Spreadsheet](export-to-spreadsheet.md#page-top) (guidelines)
- [Action Placement](../foundations/best-practices/global-patterns/action-placement.md#page-top) (guidelines)

<a id="usage-implementation-1"></a>

#### Implementation

- [Smart Table](https://ui5.sap.com/#/entity/sap.ui.comp.smarttable.SmartTable) (SAPUI5 samples)
- [Smart Table](https://ui5.sap.com/#/api/sap.ui.comp.smarttable.SmartTable) (SAPUI5 API reference)
- [Smart Table](https://ui5.sap.com/#/topic/bed8274140d04fc0b9bcb2db42d8bac2) (Developer Guide)
- [Toolbar](https://ui5.sap.com/#/entity/sap.m.Toolbar) (SAPUI5 samples)
- [Smart Field](https://ui5.sap.com/#/entity/sap.ui.comp.smartfield.SmartField) (SAPUI5 samples)
- [Smart Field](https://ui5.sap.com/#/api/sap.ui.comp.smartfield.SmartField) (SAPUI5 API reference)
- [Smart Field](https://ui5.sap.com/#/topic/4864403f08c64ca08a2b0ee1fa9cb5e2) (SAPUI5 Developer Guide)
- [Variant Management](https://ui5.sap.com/#/entity/sap.ui.comp.tutorial.smartControls/sample/sap.ui.comp.tutorial.smartControls.07) (SAPUI5 samples)
- [P13n Dialog](https://ui5.sap.com/#/entity/sap.m.p13n.Popup/sample/sap.m.sample.p13n.Popup) (SAPUI5 samples)
- [P13n Dialog](https://ui5.sap.com/#/api/sap.m.p13n.Popup) (SAPUI5 API reference)
- [Spreadsheet Export](https://ui5.sap.com/#/entity/sap.ui.export.Spreadsheet) (SAPUI5 samples)
- [Spreadsheet Export](https://ui5.sap.com/#/api/sap.ui.export.Spreadsheet) (Developer Guide)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/smart-table/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/smart-table": {"": "page-top", "smart-table": "page-top", "sapuicompsmarttablesmarttable": "page-sapuicompsmarttablesmarttable", "usage": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "use-the-smart-table-if": "usage-use-the-smart-table-if", "do-not-use-the-smart-table-if": "usage-do-not-use-the-smart-table-if", "components": "usage-components", "table-toolbar": "usage-table-toolbar", "title": "usage-title", "item-counter": "usage-item-counter", "variant-management": "usage-variant-management", "show-details--hide-details": "usage-show-details--hide-details", "view-settings": "usage-view-settings", "sort-and-filter": "usage-sort-and-filter", "group": "usage-group", "column-settings": "usage-column-settings", "export-to-spreadsheet": "usage-export-to-spreadsheet", "maximize--minimize": "usage-maximize--minimize", "app-specific-actions": "usage-app-specific-actions", "infobar": "usage-infobar", "table": "usage-table", "table-1": "usage-table-1", "column-visibility": "usage-column-visibility", "column-layout": "usage-column-layout", "column-headers": "usage-column-headers", "clicking-the-column-header-reveals-sort-and-filter-options-responsive-table": "usage-clicking-the-column-header-reveals-sort-and-filter-options-responsive-table", "content": "usage-content", "behavior-and-interaction": "usage-behavior-and-interaction", "empty-tables": "usage-empty-tables", "errors-and-warnings": "usage-errors-and-warnings", "responsiveness": "usage-responsiveness", "examples": "usage-examples", "top-tips": "usage-top-tips", "properties": "usage-properties", "related-links": "usage-related-links", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/smart-table/usage": {"": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "use-the-smart-table-if": "usage-use-the-smart-table-if", "do-not-use-the-smart-table-if": "usage-do-not-use-the-smart-table-if", "components": "usage-components", "table-toolbar": "usage-table-toolbar", "title": "usage-title", "item-counter": "usage-item-counter", "variant-management": "usage-variant-management", "show-details--hide-details": "usage-show-details--hide-details", "view-settings": "usage-view-settings", "sort-and-filter": "usage-sort-and-filter", "group": "usage-group", "column-settings": "usage-column-settings", "export-to-spreadsheet": "usage-export-to-spreadsheet", "maximize--minimize": "usage-maximize--minimize", "app-specific-actions": "usage-app-specific-actions", "infobar": "usage-infobar", "table": "usage-table", "table-1": "usage-table-1", "column-visibility": "usage-column-visibility", "column-layout": "usage-column-layout", "column-headers": "usage-column-headers", "clicking-the-column-header-reveals-sort-and-filter-options-responsive-table": "usage-clicking-the-column-header-reveals-sort-and-filter-options-responsive-table", "content": "usage-content", "behavior-and-interaction": "usage-behavior-and-interaction", "empty-tables": "usage-empty-tables", "errors-and-warnings": "usage-errors-and-warnings", "responsiveness": "usage-responsiveness", "examples": "usage-examples", "top-tips": "usage-top-tips", "properties": "usage-properties", "related-links": "usage-related-links", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}} -->
