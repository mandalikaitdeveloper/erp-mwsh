# Grid Table

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-table)

A grid table contains a set of data that is structured in rows and columns. It allows users to scroll in both directions and is optimized for handling large numbers of rows and columns.

<a id="page-sapuitabletable"></a>

#### sap.ui.table.Table

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-table/usage)

<a id="usage-intro"></a>

## Intro

A grid table contains a set of data that is structured in rows and columns. It allows users to scroll in both directions and is optimized for handling large numbers of rows and columns.

<a id="usage-usage"></a>

## Usage

<a id="usage-use-the-grid-table-if"></a>

### Use the grid table if:

- The cell level and the spatial relationship between cells are more important than the line item. Examples include spreadsheet analyses and waterfall charts. Note that a grid table is not fully responsive. It is only available for desktops and tablets, so you will need to take an adaptive approach by offering an additional UI for smartphones.
- You need a table to display large amounts of complex data. The grid table can handle higher volumes more efficiently than the responsive table.

The responsive table can handle around 200 items when data is of average complexity — more items when data is less complex and fewer when data is more complex. If your scenario exceeds these data limits, use the grid table. Factors that influence the exact limit include:

- - The number of loaded rows in the table
  - The number of displayed columns
  - The complexity of the cell content (for example, simple text vs. complex charts)
  - Other elements on the page (for example, multiple pages in a flexible column layout, or several tables/elements with more complex rendering on the page)
  - The browser used
- Comparing items is a major use case. In this case, a grid table might be more appropriate than a responsive table. In the grid table, each cell contains only one data point. In contrast, the responsive table is more flexible regarding line items, including the ability to add more data points per cell and also the pop-in function. Both make comparisons more difficult.
- You’re going to implement inline creation and the sequence in which the items are created is important – the grid table creates new items at the bottom of the table.
- Your use case is for tasks performed on a desktop or tablet device. The grid table is not [fully responsive](grid-table.md#usage-responsiveness).

<a id="usage-do-not-use-the-grid-table-if"></a>

### Do not use the grid table if:

- You expect users to work with moderate amounts of data. Note that this is about the **data actually loaded** — not the items in the database or the filtered results — which includes the number of items as well as the complexity of the data displayed. In these cases, consider the [responsive table.](responsive-table.md#page-top)

Additional use cases where you might need the responsive table include:

- - The focus is on working on line items, not on cells. The **responsive table** is optimized for displaying complete items on all devices, such as file browsing and a list of documents you want to act on, like purchase orders and purchase requisitions.
  - Selecting one or several items is the main use case and details are needed to choose the correct item.
  - Line items are independent of each other and no operation across columns is needed.
  - You want to have only one implementation for all devices. However, make sure you adapt the responsive table design to offer the best solution for the tasks performed on mobile devices. Sometimes, a solution without a table is more useful and usable.
- The main use case is choosing one item from a very small number of items with no additional details. A [select](select.md#page-top) or [combo box](combo-box.md#page-top) might be more appropriate.
- The main use case is choosing one out of several items with only a few details per item. A [list](list-overview.md#page-top) might be more appropriate. Pay attention to the layout of the [list item](list-overview.md#page-top) to ensure that it has a pleasant appearance.
- Data needs to be structured in a hierarchical manner. Use a [tree table](tree-table.md#page-top) instead. Note that neither the tree table nor the grid table are responsive. You will need to take an adaptive approach by offering an additional UI for smartphones and tablets.
- You need an overview of a large amount of data. In this case, use [charts](https://www.sap.com/design-system/fiori-design-web/ui-elements/chart-vizframe/chart-types).
- You just need it for layout reasons. In this case, use a layout container such as **HBox** or **VBox**.
- You need read-only or editable field-value pairs. Use a [form](form.md#page-top) instead. The grid table is not optimized for form-like input navigation.

<a id="usage-responsiveness"></a>

## Responsiveness

A grid table is not fully responsive, but available for only desktops and tablets, and it supports touch interactions. For mobile use cases, you need to:​

- Create a new Fiori application with reduced complexity, not an exact match of the desktop application.​
- With the new application, address the most important use cases for users in a mobile context. The responsive controls ([responsive table](responsive-table.md#page-top), [list](list-overview.md#page-top) or [tree](tree.md#page-top),) or a relevant control for your use case (for example a [chart](chart.md#page-top) or the [category navigation](responsive-table/category-navigation.md#page-top) pattern) may suffice.

Or, you could create a fallback by using a [responsive table](responsive-table.md#page-top), but a completely different solution, such as showing [charts](chart-toolbar.md#page-top) in a read-only case, might be more appropriate.

![Grid table shown on a desktop](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-table/media_1e209d643e6fa81eb0619cd4955bac893f66d1f68.png?width=750&format=png&optimize=medium)

*Grid table shown on a desktop*

![Grid table shown on a tablet](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-table/media_1ab8425fea50e1beb7d0e38283cec753618a8709d.png?width=750&format=png&optimize=medium)

*Grid table shown on a tablet*

<a id="usage-layout"></a>

## Layout

1. *Select All* – The *Select All* checkbox selects or deselects all items.
2. Column header – The column header allows the user to resize and rearrange columns. It also provides access to a menu with column-specific commands.
3. Selector cells – The selector cells allow the user to select one or more items.
4. Items – The collection of items, or rows, occupies the main part of the grid table.

![Schematic visualization of the grid table](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-table/media_1c9cfba45d8ce042bc1c7856ee234e1d1e202239b.png?width=750&format=png&optimize=medium)

*Schematic visualization of the grid table*

<a id="usage-components"></a>

## Components

A grid table does not consist of other elements. However, it is common to use a [toolbar](table-bar.md#page-top) above the grid table.

The toolbar can contain entry points for the [view settings dialog](view-settings-dialog.md#page-top) and the [table personalization](table-personalization-dialog.md#page-top) **[dialog](table-personalization-dialog.md#page-top)** or for the [p13n dialog](p13n-dialog-popup.md#page-top), as well as view switches in the form of a [segmented button](button.md#page-top), and [buttons](button.md#page-top) for *Add*, *Edit*, and other actions.

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

A grid table is quite restricted in terms of its content.

<a id="usage-table-level"></a>

### Table Level

<a id="usage-scroll"></a>

#### Scroll

A grid table allows horizontal and vertical scrolling (sap.ui.table.Table, property: navigationMode, value: Scrollbar).

You can add any number of line items to the grid table, which uses “lazy loading”.

To prevent adverse side effects when scrolling vertically, all line items must have the same height (sap.ui.table.Table, property: rowHeight).

The grid table is optimized to allow faster scrolling within the first 1000 items.

<a id="usage-select"></a>

#### Select

<a id="usage-selection-mode"></a>

##### Selection Mode

Selection for a grid table depends on the chosen selection mode. The following options are available:

**No selection**: Items cannot be selected. (property: selectionMode \= None)

![A non-selection grid table](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-table/media_1ad55aa963089157be22445c1d6246f3b711d4e3d.png?width=750&format=png&optimize=medium)

*A non-selection grid table*

**Single selection**: One item in the grid table can be selected. A row selector column is shown. (property: selectionMode \= Single)

![A single-selection grid table](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-table/media_1ac65b225fdaaf5a7b80fc349f57942ba5ee9fd99.png?width=750&format=png&optimize=medium)

*A single-selection grid table*

**Multiple selection**: One or more items can be selected. The grid table provides a column with checkboxes on the left-hand side. Clicking a checkbox toggles the state of the corresponding row from deselected to selected and back. The **Shift** key can be used to select a range.

For multiple selection, you can choose between two variants.

- Multi-toggle mode (property: selectionMode \= MultiToggle)
- Multi-selection plug-in (sap.ui.table.plugins.MultiSelectionPlugin)

These variants behave differently when the user selects more items than are currently loaded in the front end.

![A multiselection grid table](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-table/media_1ee6e83cc78d8facd3e3e3179f361ab8744a4380e.png?width=750&format=png&optimize=medium)

*A multi-selection grid table*

![Using the multi-selection plug-in with a limit](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-table/media_117dbc26f52ccbad2a1cb8ae87d2a10bc9de3d89e.png?width=750&format=png&optimize=medium)

*Using the multi-selection plug-in with a limit*

<a id="usage-multi-toggle"></a>

#### Multi-toggle

In multi-toggle mode, you can offer a *Select All* checkbox to the left of the column header (property: enableSelectAll). Selecting this checkbox selects or deselects all items that are currently loaded in the front end (keyboard: **CTRL\+A**). All other items are not selected/deselected. If the application data is stored in the back end, scrolling down further can reveal additional unselected items. The same can happen with range selections if not all items in the selected range have been loaded to the front end.

<a id="usage-multi-selection-plug-in"></a>

##### Multi-selection plug-in

If you use this plug-in instead of the multi-toggle selection mode, the behavior for range selection and *Select All* changes:

- By default, a dedicated *Deselect All* button replaces the *Select All* checkbox. There is no default UI element for selecting all items.
- You can set a limit for the number of items that can be selected (sap.ui.table.plugins.MultiSelectionPlugin, property: limit). This limit has the following effect:

  - The range that can be selected using the **Shift** key is limited to the specified number of items (default \= 200). The table automatically scrolls back to the last selected item and you can display a corresponding message (sap.ui.table.plugins.MultiSelectionPlugin, property: enableNotification). Users can select more items by selecting additional ranges (the specified limit applies each time).
  - If the selection limit is set to 0, a *Select All* checkbox is shown. There is also no limit on the number of items that can be selected in a range. All selected items are loaded, which can lead to performance issues for large data sets. (Keyboard: **CTRL\+A**)
- If selected items are not already available in the front end, they are loaded automatically by the plug-in and set as selected.

information

When setting a limit for the number of items that can be selected, keep the following boundaries in mind:

- The performance of your service: How many items can be loaded at once in a reasonable time? Does this also apply if an end-user shows all available columns?
- The “minimum limit”: Internally, the grid table loads blocks of items as the user scrolls down. Because this block size (sap.ui.table.Table, property: threshold) is usually also based on the performance of the service, it should be safe to assume that the minimum selection limit is twice this size. In this case, loading the data would take as long as scrolling down and loading exactly one more block. Nevertheless, we recommend using larger limits if your service allows.

<a id="usage-selection-behavior"></a>

##### Selection Behavior

An item can be selected in different ways, depending on the configuration of the grid table (sap.ui.table.Table, property: selectionBehavior):

- *Row*: An item is selected by clicking the checkbox or the row. Use this option for multi-selection grid tables if clicking a row or a cell is not used for anything else.
- *RowSelector*: An item is selected only by clicking the checkbox in the selector cell. Use this option if clicking the row (or a cell inside the row) is used for something else, such as navigation.
- *RowOnly*: An item is selected only by clicking the row, and not using checkboxes in the selector cells. Use this for single-selection grid tables if clicking a row or a cell is not used for another purpose, such as navigation.

<a id="usage-compact-cozy-and-condensed"></a>

#### Compact, Cozy, and Condensed

Like all SAP Fiori controls, the grid table is shown in compact mode on a desktop and in cozy mode on tablets.

For a desktop, you can also display even more rows on the same screen height by adding the condensed mode in addition to the compact mode. This renders less white space for each item.

Note that the condensed content density has always to be set in addition to compact. Do not use condensed on its own. Do not mix condensed with cozy. Doing so could lead to unpredictable and / or unwanted results, e.g. cozy sized controls in condensed sized containers, missing paddings, etc.

Note that neither compact mode nor condensed mode can be interacted with via touch. Even on a desktop with a touch screen, users will have difficulty selecting rows or using controls inside the cells when using their fingers.

Furthermore, condensed mode is not available for Internet Explorer 9\. If condensed mode is to be used, please provide a fallback.

For more information on cozy and compact modes, see [content density](../foundations/visual/cozy-compact.md#page-top).

<a id="usage-column-header"></a>

### Column Header

The column header provides the label for the corresponding column and access to the column header menu.

Columns are resized as follows:

- **Mouse interaction:** The user drags the separator line between two columns (sap.ui.table.Column, property: Resizable). Double-clicking the line optimizes the column according to the length of the currently visible data and the label of the column header (sap.ui.table.Column, property: Autoresizable).
- **Touch interaction:** The user taps the column header to reveal two buttons – one to show the column header menu, and one for resizing. The user drags the latter to resize the column.
- **Keyboard interaction:** The width of the focused column header can be increased via **Shift\+Right** and decreased via **Shift\+Left**.

After resizing a column, the adaptation of the column widths depends on how the column width is set:

- If column widths are set in pixel-based units (px, em, rem), the corresponding column is adapted and the columns that follow are moved accordingly. The width of all other columns is not affected.\
  If all the columns together take up less width than the table control, an empty space is added. In case all columns together take up more width than the table control, a scrollbar appears. (sap.ui.table.Column, property: width)
- If all column widths are set in percentage or “auto”, resizing one column might also lead to the automatic resizing of some or all other columns. The position of the resized column might also be affected. This is done to ensure that the whole table width is used and no white space is added. A scrollbar appears only if all or most of the columns shrink significantly. To avoid the side effect of undersized columns, a minimum width can be set per column. Please be aware that this minimum width is only taken into account if columns are automatically resized. End users are still able to reduce the column width below the provided minimum. (sap.ui.table.Column, properties: width, minWidth)

Columns can be rearranged by dragging the column header to another position (sap.ui.table.Table, property: enableColumnReordering). Keyboard: the focused column header can be moved by one position in the corresponding direction via **Ctrl\+Left** / **Ctrl\+Right**.

![Column header](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-table/media_1edcf23d7cb4b97a6cf8e83f4878778b5e577de57.png?width=750&format=png&optimize=medium)

*Column header*

![Opening the column header menu on touch devices](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-table/media_12ce7f9a3b0c0343d8702c816524d73578b5599cf.png?width=750&format=png&optimize=medium)

*Opening the column header menu on touch devices*

![Fewer columns than space available](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-table/media_1595d12e82f4bc3f1ab909e25828f61cb493a24b8.png?width=750&format=png&optimize=medium)

*Fewer columns than space available*

<a id="usage-column-header-menu"></a>

#### Column Header Menu

For each column, a menu can contain the following menu items (sap.ui.table.ColumnMenu, property: visible):

- *Sort Ascending/Descending* (sap.ui.table.Column, property: showSortMenuEntries)
- Free text filter (sap.ui.table.Column, property: showFilterMenuEntries)
- *Freeze* from the first to the last specified column (sap.ui.table.Table, property: enableColumnFreeze)

For each column, the menu can be replaced by an app-specific menu.

![Column header menu](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-table/media_1e63950928312cd5ade7c35a76f262ef17e0fe40b.png?width=750&format=png&optimize=medium)

*Column header menu*

<a id="usage-sort"></a>

#### Sort

The column header menu can provide two sort options (sap.ui.table. Column, properties: sortProperty, showSortMenuEntry):

- *Sort Ascending*
- *Sort Descending*

The user selects one of these options to sort the corresponding column accordingly (sap.ui.table. Column, properties: sorted, sortOrder, sortProperty).

![Sort settings in column header menu](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-table/media_1a922b62df1a3435f9f275671f707559405dc11ad.png?width=750&format=png&optimize=medium)

*Sort settings in column header menu*

<a id="usage-filter"></a>

#### Filter

The column header menu can provide a search field for entering free text (sap.ui.table.Column, properties: filterProperty, showFilterMenuEntries).

If the user enters a term in the input field and triggers the search by pressing Enter when the focus is on the filter input field, the grid table is filtered by the corresponding column and value (sap.ui.table.Table, properties: filtered, filterProperty, filterValue, filterOperator, sap.ui.table.Column, property: filterType).

Note that the filter may return zero results, in which case, the table might be empty.

General recommendations for filtering:

- If filtering is a main use case, choose the [filter bar](filter-bar.md#page-top) or any other filtering UI over the built-in free text filter.
- Only use the free text filter if filtering is a secondary use case and if the filter bar is too heavy.

![Free text filter in column header menu](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-table/media_120e78093772df2055911f057864a30d7c2b1fea2.png?width=750&format=png&optimize=medium)

*Free text filter in column header menu*

<a id="usage-freeze-columns"></a>

#### Freeze Columns

The column header menu can provide the option to freeze columns (sap.ui.table.Table, property: enableColumnFreeze). Selecting *Freeze* freezes all columns up to the one in which the operation was triggered (sap.ui.table. Table, property: fixedColumnCount).

When *Freeze* is triggered, the menu item changes to *Unfreeze* for the corresponding column.

![Freeze setting in column header menu](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-table/media_162873a74f765ba9bddccd637243f71641b97bbb3.png?width=750&format=png&optimize=medium)

*Freeze setting in column header menu*

<a id="usage-line-item-level"></a>

### Line Item Level

A line item contains a set of cells and provides options for selecting the item.

To prevent adverse side effects when scrolling vertically, all line items must have the same height (sap.ui.table.Table, property: rowHeight).

![Line item](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-table/media_113c93e00d08b14b57c3bb4cd5b7713ce6138bb47.png?width=750&format=png&optimize=medium)

*Line item*

<a id="usage-drag-and-drop"></a>

#### Drag and Drop

One or several items can be repositioned within a table or moved to other UI elements using drag and drop operations (sap.ui.table.Table, aggregation: dragDropConfig). While being dragged, the items are shown as ghost elements on the mouse cursor.

Drop targets can be on items, between items, or both (sap.ui.core.dnd.DropPosition). On a drop target, the mouse cursor changes to either a “copy”, “link”, “move”, or “none” cursor. “None” indicates that the dragged item cannot be dropped in the current position (sap.ui.core.dnd.DropEffect).

Drag and drop is only available on supporting browsers.

![Drag and drop](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-table/media_142e45b26d931f2289d400041bf4fd2cd6197f724.png?width=750&format=png&optimize=medium)

*Drag and drop*

![Whole item as drop target](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-table/media_1b75043f3596d9fdce31bd9a2d00aaf3203db2c8e.png?width=750&format=png&optimize=medium)

*Whole item as drop target*

<a id="usage-context-menu"></a>

#### Context Menu

You can attach a context menu (sap.m.Menu) to a table. The context menu gives users an alternative way to modify the focused elements by giving them access to context-specific functions.

When opened, the context menu gets the row and column context, except for special columns (such as the selection column) or special rows. Context menus can be implemented for a specific table, row, or cell (not recommended for editable cells).

Context menus are opened by right-clicking (desktop), long press (mobile), the **context menu key**, or **Shift\+F10**.

Be aware that using the context menu overrides the browser context menu, which can no longer be opened.

If a control inside a table is the “click target”, and the control also provides a context menu, the control context menu “wins”.

![Grid table with a context menu](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-table/media_1077f315697f3476c71b2748db8d0efe79ae91820.png?width=750&format=png&optimize=medium)

*Grid table with a context menu*

<a id="usage-cell-level"></a>

### Cell Level

A cell provides one data point and can contain one of the following controls:

- [Button](button.md#page-top)
- [Checkbox](checkbox.md#page-top)
- [Combo box](combo-box.md#page-top)
- [Currency](currency.md#page-top)
- [Date picker](date-picker.md#page-top)
- [Icon](../foundations/visual/iconography/icons.md#page-top)
- [Input](input-field.md#page-top)
- [Label](label.md#page-top)
- [Link](link.md#page-top)
- The following micro charts size XS: [Bullet](bullet-micro-chart.md#page-top), [comparison](comparison-micro-chart.md#page-top), [stacked bar](stacked-bar-micro-chart.md#page-top)
- [Multi-combo box](multi-combobox.md#page-top)
- [Multi-input field](multiinput.md#page-top)
- [Object status](https://www.sap.com/internal/fiori-design-web/object-status/)
- [Progress indicator](progress-indicator.md#page-top)
- [Rating Indicator](rating-indicator.md#page-top)
- [Select](select.md#page-top)
- [Text](text.md#page-top)\
  Use only single-line text to keep the same row height. Truncate it if necessary to prevent adverse side effects with vertical scrolling (sap.m.Text, property: wrapping, value: false). Do not wrap.

We recommend against using other controls to prevent issues with alignment, condensed mode, screen reader support, and keyboard support.

![Cell](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-table/media_10c490fac3947c09d8f8201587ba28f075cc476b0.png?width=750&format=png&optimize=medium)

*Cell*

<a id="usage-guidelines"></a>

## Guidelines

<a id="usage-data-density-vs-complexity"></a>

### Data Density vs. Complexity

The grid table can be used to display large amounts of data. Unfortunately, the grid table has a high data density and therefore conveys an immediate feeling of complexity.

Only show tables with a lot of data as a last resort. Try the following instead:

- Break down the data into manageable chunks and allow the user to navigate or drill down between them.
- Use charts with drilldown functionality until the amount of data is more manageable.

Try to avoid horizontal scrolling in the default delivery.

Try to minimize the number of columns, especially if there is a large number of rows.

<a id="usage-table-title"></a>

### Table Title

Implement the table title by using a [title](title.md#page-top) control in a [toolbar](table-bar.md#page-top).

Use a table title only if the title of the table is not indicated in the surrounding area.

Do not use a table title if it simply repeats text that is already above the table. For example:

- A pricing conditions table is the only control on a tab labeled *Pricing Conditions*.
- A section or subsection on an object page contains only one table.

Use a table title if you need the item count, [table toolbar](table-bar.md#page-top), or [variant management](variant-management.md#page-top). To avoid repeating text, feel free to use generic text as a table title, such as *Items*.\
Exception: If the surrounding area contains the table title, and both the item count and toolbar can be added to the surrounding area, no additional table title is needed.\
Example: An object page (sub-)section contains only one table. In this case, add the item count and the table toolbar to the (sub-)section header.

If you use a table title, show either a title for the table, with or without [variant management](variant-management.md#page-top), or an item count in the following format:

*Items (2,534)*.

The item count in the table title includes all the visible items that a user can reach by scrolling.

Remove the item count in the table title if there are zero items.

hint

Assistive technologies (such as screen readers) use the title to create a hierarchical site map for faster navigation. In addition, screen readers use the title as the label for the table.

If you don’t use a title (for example, to avoid repetition), make sure that the table is connected to another meaningful on-screen text that can be used as a label for assistive technologies. You can do this using the method addAriaLabelledBy.

<a id="usage-selection"></a>

### Selection

<a id="usage-single-selection"></a>

#### Single Selection

For single-selection list-detail scenarios within the [flexible column layout](../page-types/page-layouts/flexible-column-layout.md#page-top), do not show an additional “navigated” indicator.

<a id="usage-multiple-selection"></a>

#### Multiple Selection

- We strongly recommend using the multi-selection plug-in. This ensures that all items selected using *Select All* or as part of a range are included – even if some items were not initially loaded in the front end. This is not the case if you use the multi-toggle option.
- Do not limit the range selection for the multi-selection plug-in unless you have to.

  - If the dataset is small and/or completely available in the front-end, set the limit property to 0 to enable the *Select All* option and allow users to select any range.
  - If you have a large dataset, set a limit on the number of selected items to avoid performance issues. Also bear in mind that some actions won’t be helpful if the dataset is too big (for example, a delete operation on 2 million database entries).
- If you set a limit, also display the corresponding message when the user selects more items at once than the limit allows (sap.ui.table.plugins.MultiSelectionPlugin, property: enableNotification).

information

When setting a limit for the number of items that can be selected, keep the following boundaries in mind:

- The performance of your service: How many items can be loaded at once in a reasonable time? Does this also apply if an end-user shows all available columns?
- The “minimum limit”: Internally, the grid table loads blocks of items as the user scrolls down. Because this block size is usually also based on the performance of the service, it should be safe to assume that the minimum selection limit is twice this size. In this case, loading the data would take as long as scrolling down and loading exactly one more block. Nevertheless, we recommend using larger limits if your service allows.

- In multiple selection mode (multi toggle), do not show checkboxes in the first data column in the default delivery to avoid confusion.

Don't

![Do not add checkboxes to the first data column in the default delivery](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-table/media_19dd499969038f8c07da8d35f01deb47ac1f91cd8.png?width=750&format=png&optimize=medium)

*Do not add checkboxes to the first data column in the default delivery*

- Never disable the selection checkbox. If an action can’t be performed on a specific item, inform the user after the corresponding action has been triggered. For more information, see [Enabling/Disabling Actions](../foundations/best-practices/global-patterns/messaging/processing-multiple-items.md#page-enablingdisabling-actions).

<a id="usage-loading-data"></a>

### Loading Data

To indicate that the table is currently loading items, use the [busy state](https://www.sap.com/internal/fiori-design-web/ui-components/busy-state/). (sap.ui.table.Table, property: busy). Do not show any items or text. As soon as the data is loaded, remove the busy state and show all items.

![Grid table in busy state while loading data](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-table/media_15e64b5a30cf1577bc2580b6bbf3c52d6c617e144.png?width=750&format=png&optimize=medium)

*Grid table in busy state while loading data*

<a id="usage-errors-and-warnings"></a>

### Errors and Warnings

To indicate that the table contains items with errors or warnings, show a [message strip](message-strip.md#page-top) above the table. On the [message strip](message-strip.md#page-top), provide information about errors or warnings. When issues are solved or when new issues appear, update the [message strip](message-strip.md#page-top) accordingly.

To indicate an error in a single row, see [Item States](grid-table.md#usage-item-states) below.

For details on displaying errors, warnings, and other messages, see [Message Handling](../foundations/best-practices/global-patterns/messaging/messaging.md#page-top).

hint

The sap.m.plugins.DataStateIndicator displays a message strip above the table, which shows binding-related messages.

![Table containing errors and warnings](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-table/media_10d92148ffeef3587afa8c8b986b03fa92db1593d.png?width=750&format=png&optimize=medium)

*Table containing errors and warnings*

<a id="usage-columns--best-practices"></a>

### Columns – Best Practices

Minimize the number of columns. Avoid the need to scroll horizontally in the default delivery.

The grid table assigns the same width to each column by default. It is recommended that you overwrite this default to provide optimal space for your content (sap.ui.table.Column, property: width).

If you define the column width in pixels or rems, resizing a column affects only the width of this specific column. Reducing the browser window size results in a scrollbar. After resizing a column, a scrollbar appears if the width of the table is not enough to show all columns. If the columns use less space than available, white space appears on the right side of the last column.

If you define the column width as a percentage, resizing one column affects the width of several or all columns. Text becomes truncated when the browser window size is reduced. This is done to make sure that all columns together fill the space of the table. A scrollbar appears only in case the automatic change of the column widths is not enough for showing all columns. To avoid the side effect of undersized columns, a minimum width can be set per column. Please be aware that this minimum width is only taken into account if columns are automatically resized. End users are still able to reduce the column width below the provided minimum.

If you define the column width as “auto”, the behavior is the same as for “percentage”. In contrast to percentage, “auto” distributes the columns equally.

To decide on how to set the column width (pixel / rem / em vs. percent / auto), keep the following in mind:

- For tables with only 2 to 3 columns, use pixel-based units. This ensures that on wide screens the values in the columns are not spread over the whole screen, which improves the readability of line items.
- For tables with many columns, where a horizontal scrollbar is usually needed, use pixel-based units. This avoids unintended side effects when resizing columns.
- For all other tables, use whatever fits your case better.

Be cautious with mixing columns with pixel-based and percentage-based widths. While this can be helpful in some cases, it could also cause even more unexpected side effects when resizing a column. When using percentage-based widths for one or more columns, think of the possibility to not allow end users to resize columns at all.

Optimize the column width for its initial visible content, including the column header texts. If this is not possible (for example, if showing the full texts would result in extremely wide columns), let the texts truncate. End users can change the width of the column to read the full text, as needed.

Maintain a constant column width and avoid adjusting it automatically when the content changes.

Always keep to one line of text. Do not wrap.

Don't

![Don't truncate the initial visible content in the default delivery](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-table/media_10561e0ff1bc47403cd7b0d10ab584dc9b2388ebf.png?width=750&format=png&optimize=medium)

*Don't truncate the initial visible content in the default delivery*

Don't

![Never wrap texts](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-table/media_1ff153e42bebd61e083926ae7a812500211de17f1.png?width=750&format=png&optimize=medium)

*Never wrap texts*

<a id="usage-column-headers--best-practices"></a>

### Column Headers – Best Practices

For each column, provide a label in the column header. In the default delivery, do not truncate the column header texts. Only let the text truncate if showing the full text would make the column too wide. Never wrap the text.

<a id="usage-content-alignment"></a>

### Content Alignment

For alignment of cell content, follow the guidelines below.

Left-align the following: text, IDs, phone numbers, URLs, passwords, and email addresses.

![Left-alignment of text](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-table/media_1d30a660853ed40591c6a876c22fc9f9073ec6fe6.png?width=750&format=png&optimize=medium)

*Left-alignment of text*

Right-align numbers (except IDs).

This ensures comparability of numbers and amounts.

![Right-alignment of numbers](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-table/media_15a802792492409f947b82993e84bceb317ab5dad.png?width=750&format=png&optimize=medium)

*Right-alignment of numbers*

Right-align amounts with currencies to the cell and align them in terms of their respective decimal points.

This ensures that amounts with different currencies are shown correctly, whether these currencies have 0, 2, or 3 decimals.

For aligning to the decimal point, use the sap.ui.uinified.Currency control.

![Alignment to decimal point](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-table/media_110602160f34efd77e28e683d90eb17c1cf44bfb5.png?width=750&format=png&optimize=medium)

*Alignment to decimal point*

Right-align dates and times.

This ensures comparability for most formats and locales.

![Right-alignment of dates](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-table/media_12edfe770f404a98464ee246e53c0d9c1ef3b0f79.png?width=750&format=png&optimize=medium)

*Right-alignment of dates*

Left-align status information.

![Left-align status information](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-table/media_138e43f0d6097aa5125d551cfaf337f6cce313dc5.png?width=750&format=png&optimize=medium)

*Left-align status information*

Center-align icons.

Left-align micro charts.

![XS micro charts in condensed mode](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-table/media_18944df64c05826e9e98c497e08d81ec6b70b101f.png?width=750&format=png&optimize=medium)

*XS micro charts in condensed mode*

<a id="usage-content-formatting"></a>

### Content Formatting

<a id="usage-locale-settings"></a>

#### Locale Settings

Be locale-aware: show dates, times, numbers, and so on in the format corresponding to the user’s locale settings.

<a id="usage-key-identifier"></a>

#### Key Identifier

Use a bold label or an emphasized link as the key identifier of an item. In the default delivery, show the key identifier in the first column.

![Emphasized link](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-table/media_127d364726c2377aa0334ff29e733aba3dc7c09e3.png?width=750&format=png&optimize=medium)

*Emphasized link*

For strings with IDs, show the ID together with the corresponding description whenever possible. Description fields are hidden by default, so the dialog remains clear, and key users can switch among ID only, description only, or a combined display at any time. Use a text arrangement if the metadata supports it, ensuring consistent sorting, filtering, and grouping. Only use separate ID and description columns if no text arrangement can be provided because the user cannot combine them later.

![Text and ID in two columns – Allows users to sort and filter both separately](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-table/media_16ff4450241474e527aea795c6a58e7b69716b7a6.png?width=750&format=png&optimize=medium)

*Text and ID in two columns*

![If displayed as a link, use only the text as the link, not the ID](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-table/media_1ca4383b3c19b44b3fb7529fc306a7ad5a36c3d3b.png?width=750&format=png&optimize=medium)

*If displayed as a link, use only the text as the link, not the ID*

![Text and ID in one column – Sorting and filtering is available for either the text or the ID, but not for both](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-table/media_19cec58a527d70450137a1d41fd223aeb4229fa4b.png?width=750&format=png&optimize=medium)

*Text and ID in one column – Sorting and filtering is available for either the text or the ID, but not for both*

![Text and ID in one column \- If displaying a link, show the whole string as the link (text and ID)](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-table/media_101bda667be47a8ca833e0fb6a324c0b8b7ae1647.png?width=750&format=png&optimize=medium)

*Text and ID in one column \- If displaying a link, show the whole string as the link (text and ID)*

<a id="usage-truncation"></a>

#### Truncation

Avoid truncation of typical content in the default delivery (sap.ui.table.Column, property: width). However, since the columns are resizable, do not worry too much if truncation occurs as columns can still be enlarged if necessary.

To prevent adverse side effects when scrolling vertically, all line items must also have the same height. If you need to decide between truncation and different row heights, choose truncation. Do not wrap.

![Optimize column width for typical content, not all content](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-table/media_184e08ba8ba7183a8fda10821385e9367c6bccba3.png?width=750&format=png&optimize=medium)

*Optimize column width for typical content, not all content*

<a id="usage-number-of-links"></a>

#### Number of Links

Are there too many links? Use subtle links to avoid a wall of links. Standard links are also emphasized more if they are surrounded by subtle links.

![Emphasized links, links, subtle links, and text](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-table/media_118e39cbf8c435fdcf8f37e04a5ed039be594398a.png?width=750&format=png&optimize=medium)

*Emphasized links, links, subtle links, and text*

<a id="usage-missing-value"></a>

#### Missing Value

If there is no value for a cell, leave it blank. Do not display text as *N/A*.

![Leave empty fields blank](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-table/media_1f7cf5a5390a879d7c7459ea49a321f516bbc4302.png?width=750&format=png&optimize=medium)

*Leave empty fields blank*

<a id="usage-numbering-items"></a>

#### Numbering Items

In terms of numbering items:

- If the item number is more like an ID with regard to its description, use ID formatting as described above.
- In all other cases, use a separate column for the item number.

![Add a separate column for the item number](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-table/media_1bb852808595fe0524cf17c14d1c3515235bfa566.png?width=750&format=png&optimize=medium)

*Add a separate column for the item number*

<a id="usage-status"></a>

#### Status

For status information, use semantic colors on the foreground elements.

For status information on text, use an [object status](object-display-elements.md#page-top).

![Semantic colors on text](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-table/media_120158d3f98ac145d69ca927d359fa98090c685a3.png?width=750&format=png&optimize=medium)

*Semantic colors on text*

<a id="usage-micro-charts"></a>

#### Micro Charts

Use only the following micro charts: [Bullet](bullet-micro-chart.md#page-top), [comparison](comparison-micro-chart.md#page-top), [stacked bar](stacked-bar-micro-chart.md#page-top). When using micro charts, use them in size XS.

![Micro charts in a grid table](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-table/media_1cff7dffae65dfb5bb67c26531da834bc211bf77c.png?width=750&format=png&optimize=medium)

*Micro charts in a grid table*

<a id="usage-empty-tables"></a>

#### Empty Tables

Avoid empty grid tables. If necessary, provide instructions on how to fill the grid table with data (sap.ui.table.Table, properties: noDataText, showNoData).

Examples:

- If a table is initially empty, provide at least a basic text:\
  *No items available.*\
  Overwrite this whenever a hint can be provided on how to fill the table with data.
- If a table is used together with a [filter bar](filter-bar.md#page-top) (as in the [list report](../page-types/floorplans/list-report-floorplan-sap-fiori-element.md#page-top)), and is initially empty, use the following text:\
  *To start, set the relevant filters.*
- If a table is used together with a filter bar and the filter does not return results, use the following text:\
  *No data found. Try adjusting the filter settings.*

Adapt the texts above if:

- The standard text is not precise enough for your use case (for example, a search is also offered, or only the search is offered).
- The standard text is misleading (for example, if the data is filled based on a list-detail pattern instead of filter settings).

![Provide meaningful instructions](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-table/media_1b1d97319aa5feaf680adb34ee3b667a2fd8e41aa.png?width=750&format=png&optimize=medium)

*Provide meaningful instructions*

<a id="usage-invalid-state"></a>

#### Invalid State

To show an invalid state of the grid table within the [list report floorplan](../page-types/floorplans/list-report-floorplan-sap-fiori-element.md#page-top), show an overlay on the grid table and the corresponding toolbar (sap.ui.table.Table, property: showOverlay). The overlay prevents user interactions.

Use this within the list report floorplan if filter settings have been changed but the grid table is has not yet been updated.

![Grid table with invalid data](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-table/media_1ecf5631c05beefc574e146e0510fa594377975cf.png?width=750&format=png&optimize=medium)

*Grid table with invalid data*

<a id="usage-item-states"></a>

### Item States

To show that an item has been modified, for example, within the [global edit flow](https://www.sap.com/internal/fiori-design-web/edit-page/), add the string *Modified* in an additional column with the label *Editing Status*.

In the default delivery, add a column directly behind the key identifier.

![A modified item](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-table/media_1806f1b37c2f48a4d7ce8c3fffb41861be509ac4d.png?width=750&format=png&optimize=medium)

*A modified item*

To show that a modified item contains an error, for example, within the global edit flow, add the string *Contains errors* in the *Editing Status* column and highlight the row accordingly. This string replaces the *Modified* string.

A row with errors should be highlighted in all use cases – for example when the field is visible in the row in edit mode.

![A modified item with an error](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-table/media_14d394ba2ac4b4d60d8a60145589cdb09883e17a1.png?width=750&format=png&optimize=medium)

*A modified item with an error*

To show that an item is [locked](https://www.sap.com/internal/fiori-design-web/v1-114/draft-handling/#editing-status), add a transparent-style button with the corresponding icon and the text *Locked by \[name\]* in the *Editing Status* column.

![A locked item](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-table/media_1d4a004d94c12cb4b934ed3fdd8d2b87cd22df505.png?width=750&format=png&optimize=medium)

*A locked item*

To show that an item is in [draft](../foundations/best-practices/global-patterns/object-handling/draft-handling.md#page-top) state, add a transparent-style button with the text *Draft* in the *Editing Status* column.

![Item in draft state](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-table/media_1aaf410051cb724c6035caf98568aca54282cb0a4.png?width=750&format=png&optimize=medium)

*Item in draft state*

Show only one state at a time.

<a id="usage-numbers-and-units"></a>

### Numbers and Units

Show the unit of measurement in one of the following ways:

<a id="usage-number-and-unit-in-same-cell"></a>

#### Number and Unit in Same Cell

The number and the unit are in the same cell. Do this if sorting and filtering by the unit of measurement are not needed.

For amounts, use a [currency](currency.md#page-top) control to display the concatenated string.

![Number and unit of measurement in one cell](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-table/media_110602160f34efd77e28e683d90eb17c1cf44bfb5.png?width=750&format=png&optimize=medium)

*Number and unit of measurement in one cell*

<a id="usage-number-and-unit-in-separate-columns"></a>

#### Number and Unit in Separate Columns

The number and unit are in separate columns. Do this if sorting and filtering by the unit of measurement are a common use case.

Note that this column can be hidden or moved independently of the column containing the corresponding number. Therefore, be sure to have clear labels for both columns to communicate the dependency.

![Number and unit of measurement in two columns](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-table/media_117ea32c20c2af8f0bad74426a11ddf9a8da57905.png?width=750&format=png&optimize=medium)

*Number and unit of measurement in two columns*

Show the unit of measurment on the column header, if the unit of measurement is the same for all rows. If not, show the unit of measurement within the row.

<a id="usage-drag-and-drop-1"></a>

### Drag and Drop

If you offer drag and drop for rearranging items within the table, use drop targets that are between items (sap.ui.core.dnd.DropPosition.Between). This provides better feedback on where the item will be inserted. Show the “move” mouse cursor (sap.ui.core.dnd.DropEffect.Move).

![Drop targets in between items](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-table/media_14c02f4a038b609a3e2baeb239df60c67137f5c4c.png?width=750&format=png&optimize=medium)

*Drop targets in between items*

Do not combine rearranging items and sorting. If you really need to do so, make sure that there is a dedicated sort criterion for the user-defined sort order, and only offer options for rearranging items if this sort order is set.

Don't

![Do not combine rearranging items with sorting](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-table/media_1672280046974f49c9b8ecdbe596ec40202613051.png?width=750&format=png&optimize=medium)

*Do not combine rearranging items with sorting*

Drag and drop is “invisible” on the UI: users can’t see where dragging is available and where it isn’t. In addition, there is no generic keyboard interaction. Drag and drop is also not available on all browsers. For these reasons, provide it only in addition to existing (and visible) UI elements that fulfill the same purpose. For example, offer ([toolbar](table-bar.md#page-top)) [buttons](button.md#page-top) for moving or for copying and pasting items. These are keyboard operable and available on all browsers.

![Use drag and drop only in addition to existing visible UI elements](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-table/media_1bf63217ede3a11802ec12867cc4bead4543a90cf.png?width=750&format=png&optimize=medium)

*Use drag and drop only in addition to existing visible UI elements*

<a id="usage-context-menu-1"></a>

### Context Menu

Use the context menu only as a quick way of accessing functions that are already available elsewhere (for example, as buttons in the toolbar). Don’t just offer actions in the context menu itself, as users might not realize that these actions are available at all.

The context menu can be triggered for the table, row, or cell. However, we do not recommend using context menus for cells: because the content of a cell is a different touch target than the cell itself, opening a cell context menu via touch is quite hard, even in cozy mode.

Do not combine context menus with condensed mode: editable controls fill the entire space inside a cell. Because of this, context menus cannot be opened at all with touch or mouse interaction.

<a id="usage-actions"></a>

### Actions

You can offer actions for table items in three places: in the table toolbar, inline in a table cell, or per row in a dedicated actions column.

<a id="usage-recommendations"></a>

#### Recommendations

Place actions in the **table toolbar** when:

- Actions apply to the entire table or to all items.
- Actions apply to the selected items.

Place actions inline in a **table cell** when:

- The action directly modifies the data in that cell.
- The action depends on the cell content and can vary for each item.

Use a **dedicated actions column** when:

- Actions apply to the entire item.
- Actions depend on the state of the individual item.
- Users prefer to act item by item.

<a id="usage-toolbar-actions"></a>

#### Toolbar Actions

Toolbar actions apply to the entire table, to all items, or to the selected items. For selection-based actions, the table must support multi-selection. To trigger actions on multiple items, use a mutli-selection grid table (sap.ui.table.Table, property: selectionMode, value: MultiToggle). Actions in the toolbar can be enabled or disabled based on the selection.

If the use case requires both multi-selection and item-level processing, you can also show the same actions inline or in an actions column.

<a id="usage-inline-actions"></a>

#### Inline Actions

If an action only affects a single data point in the table, it can be placed inside the table cell for each item. The action can depend on the status of the data (for example, adding or replacing an assignee). Use inline actions with care, since they increase table complexity and size.

<a id="usage-row-actions-in-actions-column"></a>

#### Row Actions in "Actions" Column

Actions that are applied to a table row can be placed in a dedicated "actions" column. In the grid table, the actions column is provided by the RowAction element. It’s rendered as the last column and remains visible when users scroll horizontally.

If the navigation indicator is used, it is always shown as the last action in the actions column. Additional row actions can be added before it. When multiple row actions are added, they are automatically moved into the overflow, while the navigation indicator always remains visible.

information

Header for "Actions" Column

When you offer a dedicated column for row actions, you don’t need to show a visible column header label. According to WCAG, it’s sufficient to provide an accessible name for the column header so assistive technologies can announce it. On the row level, actions are self-explanatory. This guidance has been validated by internal and external accessibility experts.

You can also create a custom actions column by placing actions in a separate column. Use this approach only in exceptional cases and implement it with care. **If you use the default actions column, any additional custom actions column must include a visible column header label**.

<a id="usage-navigation-action"></a>

#### Navigation Action

As mentioned above, the navigation action can be part of the actions column. Alternatively, you can render cell content as a link that triggers navigation.

**Multi-selection in a list-detail scenario:**\
When you use a multi-selection table in a list-detail scenario, it can be unclear which item was last opened (for example, which item is currently shown in the second column of a [flexible column layout](../page-types/page-layouts/flexible-column-layout.md#page-top)). In this case, you can display a "navigated" indicator to show which item is currently open.

<a id="usage-single-cell"></a>

#### Single Cell

To trigger actions on a single cell, create the corresponding click event. Do not use the cell click event if the cell contains interactive controls, such as links.

<a id="usage-add-items"></a>

#### Add Items

For adding items, place an *Add* or *Create* text [button](button.md#page-top) on the [table toolbar](table-bar.md#page-top).

- Use *Create* if the [button](button.md#page-top) adds a brand new item that doesn’t yet exist on the database.
- Use *Add* if the item already exists and is merely added or assigned to the current object.

Show new items as the first item of the table, with a visual highlight at the beginning of the row.

Enable the shortcut **Ctrl\+Enter** (and ideally **Enter** in addition) to trigger the *Add* or *Create* button.

There are three options for adding an item. In order of priority (most recommended first), these are:

1. **Add the item inline**. Create an empty, editable row as the first item of the table. Show the *Save* [button](button.md#page-top) on the [table toolbar](table-bar.md#page-top). This option is recommended for simple scenarios with just a few columns and no option to hide columns.
2. **Open a [dialog](dialog.md#page-top)** for larger tables with up to 8 editable columns. Save the new item at [dialog](dialog.md#page-top) level.
3. **Navigate to a new page**. This behavior should only be used for very complex scenarios that cannot be handled by a [dialog](dialog.md#page-top) (for example, tables with more than 8 columns). When the user presses *Save* in the [footer toolbar](footer-toolbar.md#page-top) of the [create page](https://www.sap.com/internal/fiori-design-web/create-page/), navigate back to the table.

Depending on the flow, an item can be in one of three different states:

- **New**: The item was just created inline and is in edit mode (for example, after pressing the *Create* [button](button.md#page-top)). It is highlighted with a visual indicator (information state).
- **Recent**: The item was just created and is in read-only mode (for example, if *Create* leads to a [dialog](dialog.md#page-top), and *Save* was triggered within the [dialog](dialog.md#page-top)). In this case, keep the item highlighted and display it as the first item of the table. Ignore current sort and filter criteria to keep the item visible.
- **Added**: The item has been fully added. It follows the sort and filter settings and also loses the visual highlight. This state is used after:

  - Inline creation: After *Save* was triggered on the [table toolbar](table-bar.md#page-top) or at page level.
  - Create with [dialog](dialog.md#page-top): A table showing one or several items with the state “Recent” gets updated (for example, after sorting or filtering, or when the browser is refreshed).

In the context of [draft handling,](../foundations/best-practices/global-patterns/object-handling/draft-handling.md#page-top) new items are not saved at table level, but rather with the entire draft.

For more details, see the guidelines for [managing objects](../foundations/best-practices/global-patterns/object-handling/manage-objects.md#page-top) (including subarticles).

<a id="usage-editable-content"></a>

### Editable Content

For editable content, only use the following controls, and only one control per cell:

- [Button](button.md#page-top)
- [Input](input-field.md#page-top)
- [Date picker](date-picker.md#page-top),
- [Select](select.md#page-top)
- [Combo box](combo-box.md#page-top)
- [Multi-combo box](multi-combobox.md#page-top)
- [Multi-input field](multiinput.md#page-top)
- [Checkbox](checkbox.md#page-top)
- [Rating Indicator](rating-indicator.md#page-top)

Only these controls are optimized for all viewing modes of the grid table.

If you need edit mode, change your text controls, such as label, text, link, object status, icons, and currencies, to editable controls as soon as you switch to edit mode, but not before. You can do this by exchanging the controls, for example, from sap.m.Text to sap.m.Input.

For mass editing items:

- Provide multiselection.
- Provide an *Edit* button.
- If several items are selected, clicking the *Edit* button opens a dialog in which the user edits the corresponding fields for all selected items.

For more information, see [Mass Editing](../foundations/best-practices/global-patterns/object-handling/mass-editing.md#page-top).

![Interactive controls – In line](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-table/media_1aca111e954449e9c34f65b8e3742e5eaba8a2275.png?width=750&format=png&optimize=medium)

*Interactive controls – In line*

<a id="usage-view-settings"></a>

### View Settings

There are several ways to show *Sort* and/or *Filter* settings:

- Column header menu: In all cases, show the corresponding settings in the column header menu.
- [View settings dialog](view-settings-dialog.md#page-top): Simple and more flexible with regard to filter settings. No advantage for sorting.
- [Table personalization dialog](table-personalization-dialog.md#page-top): Provides complex options for sorting items by several levels. It also provides a query-builder-like approach for filter settings. The complexity of the options is also its downside. Use the table personalization dialog for tables with a large number of items.
- If filtering is a main use case, use the filter bar. In this case, avoid offering additional filter settings on the table. If you do, the filter settings on the grid table work only on the result set provided by the filter bar.

Always be careful when synchronizing the settings in the dialog with the settings from the column header menu.

Trigger the dialogs in one of the following ways:

- **View settings dialog**: Provide several buttons, one for each of these view settings. Each button opens the view settings dialog on the corresponding page.
- **P13nDialog**: Provide a settings button, which opens the table personalization dialog containing all pages.

Use only the view settings you really need.

![Column header menu with view settings](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-table/media_154be3ff623b8d04d837f629d07cc5ac4e1f5195d.png?width=750&format=png&optimize=medium)

*Column header menu with view settings*

![Table toolbar with triggers for view settings dialog](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-table/media_1575b58b05ace55bcc07de982b2ccf1104c2a06c1.png?width=750&format=png&optimize=medium)

*Table toolbar with triggers for view settings dialog*

![Table toolbar with trigger for table personalization dialog](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-table/media_1e60f015b1c0f3f402e87d71a4e3aba8f04616376.png?width=750&format=png&optimize=medium)

*Table toolbar with trigger for table personalization dialog*

Persist the user settings: When reopening the app, show the grid table with the same sort and filter settings as last defined by this user.

<a id="usage-sort-1"></a>

#### Sort

Always sort the table in a meaningful way when it first loads. In most cases, this means sorting by the column that identifies the row. This is usually the first column in the default delivery.

To display the current sort state, an icon is shown in the column header of the most recently sorted column. This icon indicates the sort direction (sap.ui.table.Column, properties: sorted, sortOrder, sortProperty).

For the default sort settings, sort by the column that identifies the row, which is usually the first column in default delivery.

![Column, sorted ascending](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-table/media_11bff21888adce2c4aecb6cb50643f8d7cb807b15.png?width=750&format=png&optimize=medium)

*Column, sorted ascending*

![Column, sorted descending](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-table/media_158ad35d09c07f7e427fe762d4b54691814fff85b.png?width=750&format=png&optimize=medium)

*Column, sorted descending*

The descending sort order must always be the exact reverse of the ascending sort order. For each column, provide a meaningful sort order. For example:

- Sort text alphabetically
- Sort numbers by their value
- Sort status information by the severity of the status:

  - Ascending: Sort status information from positive to negative, with neutral last.
  - Descending: Sort status information from negative to positive, with neutral first.

![Object status sorted ascending, with neutral status last](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-table/media_1753f2dacd5a8664bd58a197ad8f09da12dc8dc25.png?width=750&format=png&optimize=medium)

*Object status sorted ascending, with neutral status last*

![Object status sorted descending, with neutral status first](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-table/media_142ce42bebc20ec3916d8cf8fe9bac9eed44f472c.png?width=750&format=png&optimize=medium)

*Object status sorted descending, with neutral status first*

- - Ascending with different values per severity level: Sort status information from positive to negative, with neutral last. Sort different values within a severity level (semantic color) alphabetically.
  - Descending with different values per severity level: Sort status information from negative to positive, with neutral first. Sort different values within a severity level (semantic color) alphabetically.

![Object status sorted ascending and alphabetically, from positive to negative with neutral last](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-table/media_1a338ed215916027069198992009b3f1512617b84.png?width=750&format=png&optimize=medium)

*Object status sorted ascending and alphabetically, from positive to negative with neutral last*

![Object status sorted descending and alphabetically, from negative to positive with neutral first](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-table/media_1ed94e7e072f7fb87bd11d8a5af58b39a280d3379.png?width=750&format=png&optimize=medium)

*Object status sorted descending and alphabetically, from negative to positive with neutral first*

<a id="usage-filter-1"></a>

#### Filter

To display the current filter state, an icon is shown in the column header of the filtered column (sap.ui.table.Column, properties: filtered, filterProperty, filterValue, filterOperator, defaultFilterOperator, filterType).

![Column, filtered](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-table/media_1d44b0d3fcc82528e3531e7078a6b21b7df73c446.png?width=750&format=png&optimize=medium)

*Column, filtered*

<a id="usage-personalization"></a>

### Personalization

Only offer personalization if you need more columns than those that fit on a tablet screen, which is usually five, to fulfill 80% of your main use cases.

Persist the column layout. When a user reopens the app, show the grid table with the same column layout settings as last defined by this user.

<a id="usage-add-remove-and-rearrange-columns"></a>

#### Add, Remove, and Rearrange Columns

To add, remove, or rearrange columns, use one of the following:

- The [table personalization dialog](table-personalization-dialog.md#page-top): It offers some simple settings for column layout. Use this if you have only a few columns to choose from and/or you use the [view settings dialog](view-settings-dialog.md#page-top).
- The [p13n dialog](p13n-dialog-popup.md#page-top): Besides various complex view settings, it also provides settings for column layout. Use this if you have a large number of columns to choose from and/or you use this dialog anyway for view settings.

In both cases, trigger the dialog via the settings button in the [table toolbar](table-bar.md#page-top). As short cut, use **Ctrl\+comma**.

You can also use drag and drop to rearrange columns (sap.ui.table.Table, property: enableColumnReordering). If you allow rearranging via drag and drop as well as via a dialog, keep both places in sync.

<a id="usage-resize-columns"></a>

#### Resize Columns

Resizing columns works differently on touch and non-touch devices.

- Non-touch devices: Drag and drop the column separator on the right side of the column. Double-clicking the column separator optimizes the width of the column to the data currently loaded into the front end, which is usually about 100 rows.
- Touch devices: Clicking the column header reveals two buttons: one for opening the column header menu, another one for resizing the column. Drag and drop this second button to resize the column.

<a id="usage-freeze-columns-1"></a>

#### Freeze Columns

To freeze columns, offer the setting in the column header menu (sap.ui.table.Table, property: enableColumnFreeze). Selecing *Freeze* on a column freezes all columns from the first one to the one where *Freeze* is selected. On this column, the menu entry changes from *Freeze* to *Unfreeze*.

![Frozen column](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-table/media_19656e91e70014fbc6dfa5bb3f1986c2c89d5eef3.png?width=750&format=png&optimize=medium)

*Frozen column*

<a id="usage-highlight-items"></a>

#### Highlight Items

To show that an item needs attention, a highlight indicator can be shown in front of the item. The highlight indicator can be used to indicate:

- A semantic state, such as red or orange for an error or warning. In this case, use [semantic colors](../foundations/visual/colors/colors.md#page-semantic-colors).
- Additional information, such as blue to highlight newly added items. In this case, use [semantic colors](../foundations/visual/colors/colors.md#page-semantic-colors).
- Industry-specific or process-specific states, such as “out of stock” or “excess of inventory”. In this case, use [indication colors](../foundations/visual/colors/colors.md#page-indication-colors).

Be aware that the highlight is just an indication. It does not tell users exactly what is wrong. Make sure that you provide this information within the table row, ideally in the same color.

For details on the use of highlight colors, see [How To Use Semantic Colors / Industry-Specific Colors](https://www.sap.com/design-system/fiori-design-web/foundations/visual/how-to-use-semantic-colors).

(sap.ui.table.Table, aggregation: rowSettingsTemplate)

![Highlighted items](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-table/media_15f8c98461ff5b1a36f101eeffb39a46fa395bb47.png?width=750&format=png&optimize=medium)

*Highlighted items*

<a id="usage-tables-in-object-pages"></a>

### Tables in Object Pages

In the object page, you can use a [responsive table](responsive-table.md#usage-tables-in-object-pages) or grid table and offer navigation to a [list report](../page-types/floorplans/list-report-floorplan-sap-fiori-element.md#page-top) with the table types mentioned above. In the [object page](../page-types/floorplans/object-page.md#page-top), we advise using the [analytical](analytical-table-alv.md#page-top) and [tree tables](tree-table.md#page-top) in tab mode.

For more information on the use of tables within the object page, see the [Tables](../page-types/floorplans/object-page.md#usage-tables) section of the *Object Page* article.

<a id="usage-export-to-spreadsheet"></a>

### Export to Spreadsheet

On the [table toolbar](table-bar.md#page-top), apps can provide a [menu button](button.md) for exporting table data to a spreadsheet. For the export, use the [export to spreadsheet](export-to-spreadsheet.md#page-top) function.

!['Export to Spreadsheet' menu button](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-table/media_1ac7fea51423677d14e7ac2f21e5efb03166a0c32.png?width=750&format=png&optimize=medium)

*'Export to Spreadsheet' menu button*

<a id="usage-paste"></a>

### Paste

The browser paste function can be used to paste data from the clipboard to the table if the focus is on an editable control within the table. The browser paste is triggered with the Ctrl \+ V keyboard shortcut, the table toolbar action, or actions in either the browser context menu or the table generic context menu.

The pasting of a new row or cell follows the [grid table inline creation](grid-table.md#usage-use-the-grid-table-if) paradigm, where new items are created at the bottom of the table. The same happens when the data is pasted and a cell is unselected or focused.

<a id="usage-note"></a>

##### Note

Pasting via the browser context menu is unavailable if the table has its own context menu because table context menu takes precedence over the browser context menu.

<a id="usage-paste-overwrite"></a>

#### Paste (Overwrite)

Pasting overwrites data present in the table **only** when a cell with data is selected prior to pasting. When a single cell is selected, all the data in the clipboard is pasted into the table, extending from that cell. The paste will overwrite the data contained in those additional cells, too.

<a id="usage-note-1"></a>

##### Note

If a user has selected multiple cells to overwrite, but the focus is placed outside of the selection, pasting will follow the guidelines for [inline creation](grid-table.md#usage-use-the-grid-table-if) as above. This can happen, for example, when the user uses the arrow keys on the keyboard to move the focus.

<a id="usage-clipboard-selection-behaviour"></a>

#### Clipboard Selection Behaviour

If the clipboard has larger data set than the range selected for the paste, only the cells contained within the selection are updated.

On the other hand, if the clipboard has a dataset too small to fill all the cells selected for the paste, the pasted data updates only the selected cells for which there is data.

<a id="usage-read-only"></a>

#### Read-Only

The paste action does not update read-only cells, even if there is data in the clipboard corresponding to those cells, but does update surrounding write cells.

<a id="usage-example"></a>

##### Example

If the clipboard contains a range of four columns, and that data is pasted into a table, where column 2 is read-only, only the cells in column 1, 3, and 4 are updated.

<a id="usage-properties"></a>

## Properties

sap.ui.table.Table

The following additional properties are available for the grid table:

- The property: width defines the width of the grid table.
- The property: rowHeight defines the height of each row in the grid table. Since the height required is calculated automatically by the grid table, this property is only needed rarely.
- The property: columnHeaderHeight defines the height of the column headers. Since the height required is calculated automatically by the grid table, this property is only needed rarely.
- The property: columnHeaderVisible can be used to hide the column headers. Always show the column headers.
- The property: showColumnVisibilityMenu provides an additional entry in the column header menu that allows columns to be shown or hidden. In SAP Fiori, columns are shown and hidden via the table personalization dialog or via the table personalization dialog. Do not use this property.
- The property: visibleRowCount defines the height of the grid table. Show as many rows as fit on the screen.
- The property: visibleRowCountMode defines whether the height of the grid table is fixed or automatically calculated based on the space provided by the underlying container. For automatic calculation, make sure that all rows have the same height.
- The property: minAutoRowCount defines the minimum number of rows that must be shown if the property: visibleRowCountMode is set to “auto”. Show at least three to five rows.
- The property: firstVisibleRow defines the first row shown in the visible area of the grid table. The grid table is scrolled accordingly.
- The property: allowColumnReordering is deprecated. Do not use it. Use the property: enableColumnReordering instead.
- The property: editable does not have a visible effect. Do not use it.
- The property: enableCustomFilter changes the filter entry in the column header menu from an edit box to *Filter…*. Selecting this entry throws an event to which apps can react, for example, by opening a dialog. In general, you should choose the built-in filter over your own implementation. Specifically, keep filtering via the column header menu simple, while offering more advanced options via the table personalization dialog.
- The property: enableBusyIndicator has not yet been fully implemented. Do not use it.
- The property: title adds a line of text on top of the grid table. Do not use this. To add a title to the table, use a toolbar.
- The property: footer adds a short text at the bottom of the table.
- The property: Busy sets the grid table to busy state. While in busy state, the whole table cannot be used and items cannot be read due to an overlay.
- The property: Tooltip does not have an effect. Do not use it.
- The property: alternateRowColors displays the rows with alternating background colors (“banded rows”). Do not use it.

sap.ui.table.Column

The following additional properties are available for the column:

- The property: visible defines whether a column is shown or hidden.
- The property: name defines the name shown in the column header menu for showing and hiding columns. In SAP Fiori, columns are shown and hidden via the table personalization dialog or via the table personalization dialog. Do not use this property.
- The property: headerSpan defines whether one column header is used for one or several columns. To prevent adverse side effects, always use one column header for only one single column. Do not use this property.
- The property: Tooltip does not have an effect. Do not use it.

sap.ui.table.Column

The following additional properties are available for the column:

- The property: visible defines whether a column is shown or hidden.
- The property: name defines the name shown in the column header menu for showing and hiding columns. In SAP Fiori, columns are shown and hidden via the table personalization dialog or via the table personalization dialog. Do not use this property.
- The property: headerSpan defines whether one column header is used for one or several columns. To prevent adverse side effects, always use one column header for only one single column. Do not use this property.
- The property: Tooltip does not have an effect. Do not use it.

<a id="usage-resources"></a>

## Resources

Want to dive deeper? Follow the links below to find out more about related controls, the SAPUI5 implementation, and the visual design.

<a id="usage-elements-and-controls-1"></a>

#### Elements and Controls

- [Analytical Table](analytical-table-alv.md#page-top) (guidelines)
- [Bullet Micro Chart](bullet-micro-chart.md#page-top) (guidelines)
- [Comparison Micro Chart](comparison-micro-chart.md#page-top) (guidelines)
- [Feed List Item](feedinput.md#page-top) (guidelines)
- [Link](link.md#page-top) (guidelines)
- [List Report Floorplan](../page-types/floorplans/list-report-floorplan-sap-fiori-element.md#page-top) (guidelines)
- [Multi-Input Field](multiinput.md#page-top) (guidelines)
- [Responsive Table](responsive-table.md#page-top) (guidelines)
- [Stacked Bar Micro Chart](stacked-bar-micro-chart.md#page-top)
- [Table Personalization Dialog](table-personalization-dialog.md#page-top) (guidelines)
- [Table Toolbar](table-bar.md#page-top) (guidelines)
- [Tree Table](tree-table.md#page-top) (guidelines)
- [Variant Management](variant-management.md#page-top) (guidelines)
- [View Settings Dialog](view-settings-dialog.md#page-top) (guidelines)

<a id="usage-implementation-1"></a>

#### Implementation

- [Column](https://ui5.sap.com/#/api/sap.ui.table.Column) (SAPUI5 API reference)
- [Column Menu](https://ui5.sap.com/#/api/sap.ui.table.ColumnMenu) (SAPUI5 API reference)
- [Grid Table](https://ui5.sap.com/#/api/sap.ui.table.Table) (SAPUI5 API reference)
- [Grid Table](https://ui5.sap.com/#/entity/sap.ui.table.Table) (SAPUI5 samples)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/grid-table/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/grid-table": {"": "page-top", "grid-table": "page-top", "sapuitabletable": "page-sapuitabletable", "usage": "tab-usage", "intro": "usage-intro", "use-the-grid-table-if": "usage-use-the-grid-table-if", "do-not-use-the-grid-table-if": "usage-do-not-use-the-grid-table-if", "responsiveness": "usage-responsiveness", "layout": "usage-layout", "components": "usage-components", "behavior-and-interaction": "usage-behavior-and-interaction", "table-level": "usage-table-level", "scroll": "usage-scroll", "select": "usage-select", "selection-mode": "usage-selection-mode", "multi-toggle": "usage-multi-toggle", "multi-selection-plug-in": "usage-multi-selection-plug-in", "selection-behavior": "usage-selection-behavior", "compact-cozy-and-condensed": "usage-compact-cozy-and-condensed", "column-header": "usage-column-header", "column-header-menu": "usage-column-header-menu", "sort": "usage-sort", "filter": "usage-filter", "freeze-columns": "usage-freeze-columns", "line-item-level": "usage-line-item-level", "drag-and-drop": "usage-drag-and-drop", "context-menu": "usage-context-menu", "cell-level": "usage-cell-level", "guidelines": "usage-guidelines", "data-density-vs-complexity": "usage-data-density-vs-complexity", "table-title": "usage-table-title", "selection": "usage-selection", "single-selection": "usage-single-selection", "multiple-selection": "usage-multiple-selection", "loading-data": "usage-loading-data", "errors-and-warnings": "usage-errors-and-warnings", "columns--best-practices": "usage-columns--best-practices", "column-headers--best-practices": "usage-column-headers--best-practices", "content-alignment": "usage-content-alignment", "content-formatting": "usage-content-formatting", "locale-settings": "usage-locale-settings", "key-identifier": "usage-key-identifier", "truncation": "usage-truncation", "number-of-links": "usage-number-of-links", "missing-value": "usage-missing-value", "numbering-items": "usage-numbering-items", "status": "usage-status", "micro-charts": "usage-micro-charts", "empty-tables": "usage-empty-tables", "invalid-state": "usage-invalid-state", "item-states": "usage-item-states", "numbers-and-units": "usage-numbers-and-units", "number-and-unit-in-same-cell": "usage-number-and-unit-in-same-cell", "number-and-unit-in-separate-columns": "usage-number-and-unit-in-separate-columns", "drag-and-drop-1": "usage-drag-and-drop-1", "context-menu-1": "usage-context-menu-1", "actions": "usage-actions", "recommendations": "usage-recommendations", "toolbar-actions": "usage-toolbar-actions", "inline-actions": "usage-inline-actions", "row-actions-in-actions-column": "usage-row-actions-in-actions-column", "navigation-action": "usage-navigation-action", "single-cell": "usage-single-cell", "add-items": "usage-add-items", "editable-content": "usage-editable-content", "view-settings": "usage-view-settings", "sort-1": "usage-sort-1", "filter-1": "usage-filter-1", "personalization": "usage-personalization", "add-remove-and-rearrange-columns": "usage-add-remove-and-rearrange-columns", "resize-columns": "usage-resize-columns", "freeze-columns-1": "usage-freeze-columns-1", "highlight-items": "usage-highlight-items", "tables-in-object-pages": "usage-tables-in-object-pages", "export-to-spreadsheet": "usage-export-to-spreadsheet", "paste": "usage-paste", "note": "usage-note", "paste-overwrite": "usage-paste-overwrite", "note-1": "usage-note-1", "clipboard-selection-behaviour": "usage-clipboard-selection-behaviour", "read-only": "usage-read-only", "example": "usage-example", "properties": "usage-properties", "resources": "usage-resources", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/grid-table/usage": {"": "tab-usage", "intro": "usage-intro", "usage": "usage-usage", "use-the-grid-table-if": "usage-use-the-grid-table-if", "do-not-use-the-grid-table-if": "usage-do-not-use-the-grid-table-if", "responsiveness": "usage-responsiveness", "layout": "usage-layout", "components": "usage-components", "behavior-and-interaction": "usage-behavior-and-interaction", "table-level": "usage-table-level", "scroll": "usage-scroll", "select": "usage-select", "selection-mode": "usage-selection-mode", "multi-toggle": "usage-multi-toggle", "multi-selection-plug-in": "usage-multi-selection-plug-in", "selection-behavior": "usage-selection-behavior", "compact-cozy-and-condensed": "usage-compact-cozy-and-condensed", "column-header": "usage-column-header", "column-header-menu": "usage-column-header-menu", "sort": "usage-sort", "filter": "usage-filter", "freeze-columns": "usage-freeze-columns", "line-item-level": "usage-line-item-level", "drag-and-drop": "usage-drag-and-drop", "context-menu": "usage-context-menu", "cell-level": "usage-cell-level", "guidelines": "usage-guidelines", "data-density-vs-complexity": "usage-data-density-vs-complexity", "table-title": "usage-table-title", "selection": "usage-selection", "single-selection": "usage-single-selection", "multiple-selection": "usage-multiple-selection", "loading-data": "usage-loading-data", "errors-and-warnings": "usage-errors-and-warnings", "columns--best-practices": "usage-columns--best-practices", "column-headers--best-practices": "usage-column-headers--best-practices", "content-alignment": "usage-content-alignment", "content-formatting": "usage-content-formatting", "locale-settings": "usage-locale-settings", "key-identifier": "usage-key-identifier", "truncation": "usage-truncation", "number-of-links": "usage-number-of-links", "missing-value": "usage-missing-value", "numbering-items": "usage-numbering-items", "status": "usage-status", "micro-charts": "usage-micro-charts", "empty-tables": "usage-empty-tables", "invalid-state": "usage-invalid-state", "item-states": "usage-item-states", "numbers-and-units": "usage-numbers-and-units", "number-and-unit-in-same-cell": "usage-number-and-unit-in-same-cell", "number-and-unit-in-separate-columns": "usage-number-and-unit-in-separate-columns", "drag-and-drop-1": "usage-drag-and-drop-1", "context-menu-1": "usage-context-menu-1", "actions": "usage-actions", "recommendations": "usage-recommendations", "toolbar-actions": "usage-toolbar-actions", "inline-actions": "usage-inline-actions", "row-actions-in-actions-column": "usage-row-actions-in-actions-column", "navigation-action": "usage-navigation-action", "single-cell": "usage-single-cell", "add-items": "usage-add-items", "editable-content": "usage-editable-content", "view-settings": "usage-view-settings", "sort-1": "usage-sort-1", "filter-1": "usage-filter-1", "personalization": "usage-personalization", "add-remove-and-rearrange-columns": "usage-add-remove-and-rearrange-columns", "resize-columns": "usage-resize-columns", "freeze-columns-1": "usage-freeze-columns-1", "highlight-items": "usage-highlight-items", "tables-in-object-pages": "usage-tables-in-object-pages", "export-to-spreadsheet": "usage-export-to-spreadsheet", "paste": "usage-paste", "note": "usage-note", "paste-overwrite": "usage-paste-overwrite", "note-1": "usage-note-1", "clipboard-selection-behaviour": "usage-clipboard-selection-behaviour", "read-only": "usage-read-only", "example": "usage-example", "properties": "usage-properties", "resources": "usage-resources", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}} -->
