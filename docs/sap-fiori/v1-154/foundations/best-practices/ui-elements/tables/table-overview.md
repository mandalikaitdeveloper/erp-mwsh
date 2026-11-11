# Table Overview

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/tables/table-overview)

<a id="page-sapmtable"></a>

#### sap.m.Table

<a id="page-intro"></a>

## Intro

A table contains a set of line items, each displayed as a row that’s divided into columns. Line items can contain data of any kind, but also interactive controls, for example, for editing the data, navigating, or triggering actions relating to the line item.

To display data in tabular form, several table controls are provided. They belong to two groups that each share a consistent feature set:

- Fully responsive tables are the responsive table, list, and tree.\
  Use responsive tables to display a moderate amount of data. They can handle moderate amounts of data when the data is of average complexity, for example 200 items. They can handle more items when the data is less complex and fewer when the data is more complex.
- Desktop-centric tables are the analytical table, grid table, and tree table. They are optimized for handling a large data sets, but not [fully responsive](../../../../ui-elements/analytical-table-alv.md#usage-responsiveness).

<a id="page-usage"></a>

## Usage

<a id="page-use-the-responsive-table-if"></a>

### Use the responsive table if:

- You need a table to display a moderate amount of data. When your data is of average complexity, the responsive table can handle up to 200 items. However, more complex data lowers the limit, and less complex data raises it. Note that the limit is not on the number of items in the database or in the filtered results, but the volume of **data loaded at any point**. Factors that influence the exact limit include:

  - The number of loaded rows in the table
  - The number of displayed columns
  - The complexity of the cell content (for example, simple text vs. complex charts)
  - Other elements on the page (for example, multiple pages in a flexible column layout, or several tables/elements with more complex rendering on the page)
  - The browser used
- The table content should be flexible and visually appealing. The responsive table offers the most flexibility for its content because all SAPUI5 controls, and even multiple controls, can be used. In addition, different rows can be based on different item templates.
- The users focus on line items, not on individual cells.
- A main use case involves selecting one or more items, and users need details to select them correctly.
- Line items are independent of each other and no operation across columns is needed.
- You want to have only one implementation for all devices. Make sure you adapt the responsive table design to offer the best solution for mobile devices.

For more information, see the [responsive table](../../../../ui-elements/responsive-table.md#page-top) control.

<a id="page-use-the-list-if"></a>

### Use the list if:

- You want to display a simple dataset.
- A table would be too complex.
- A list of actions is to be displayed.
- Simple two-level hierarchies are required (by using grouping or navigation).
- The main use case involves selecting one of several items based on only a few details.
- You require a list for a list-detail scenario using the [flexible column layout](../../../../page-types/page-layouts/flexible-column-layout.md#page-top).

For more information, see the [list](../../../../ui-elements/analytical-table-alv.md#page-top) control.

<a id="page-use-the-tree-if"></a>

### Use the tree if:

- You want to display a simple hierarchical dataset.
- You want to use a hierarchical list for a list-detail scenario using the [flexible column layout](../../../../ui-elements/list-overview.md#page-top).
- Using a tree table would be too complex.
- The main use case involves selecting one of several hierarchical items based on only a few details.

For more information, see the [tree](https://sapui5nightly.int.sap.eu2.hana.ondemand.com/) control.

<a id="page-use-the-grid-table-if"></a>

### Use the grid table if:

- You need a table to display a large amount of complex data. The grid table is optimized for scenarios that require large amounts of complex data to be loaded to the table. The number of items in the database or the filtered results are irrelevant.
- The cell level and the spatial relationship between cells are more important than the line item, such as if users need to recognize patterns in the data, like in waterfall charts.
- Comparing items is a major use case. The grid table layout remains stable irrespective of the screen width. In addition, a cell only ever contains one control.
- The sequence of the items in the table is important.
- Your use case is for tasks performed on desktop and tablet devices.

For more information, see the [grid table](../../../../ui-elements/chart.md#page-top).

<a id="page-use-the-tree-table-if"></a>

### Use the tree table if:

- Data needs to be displayed in a hierarchical manner.

For more information see the [tree table](../../../../ui-elements/list-overview.md#page-top).

<a id="page-use-the-analytical-table-if"></a>

### Use the analytical table if:

- You need multilevel grouping as well as grand totals and subtotals.

For more information, see the [analytical table](../../../../ui-elements/grid-table.md#page-top).

<a id="page-responsiveness"></a>

## Responsiveness

<a id="page-fully-responsive-tables"></a>

### Fully Responsive Tables

The fully responsive tables adjust their appearance to the to the screen size so you can use it on all devices.

Make sure you design the best responsive table solution for the tasks performed on each device type. Sometimes, a solution without a table is more useful and useable for mobile devices.

<a id="page-desktop-centric-tables"></a>

### Desktop-Centric Tables

The desktop-centric tables are not fully responsive, but available for only desktops and tablets, and they support touch interactions.

For mobile use cases, you need to:​

- Create a new Fiori application with reduced complexity, not an exact match of the desktop application.​
- With the new application, address the most important use cases for users in a mobile context. The responsive controls ([responsive table](../../../../ui-elements/responsive-table/category-navigation.md#page-top), [list](../../../../ui-elements/grid-table.md#page-top) or [tree](../../../../ui-elements/tree.md#page-top),) or a relevant control for your use case (for example a [chart](../../../../ui-elements/responsive-table.md#page-top) or the [category navigation](../../../../ui-elements/list-overview.md#page-top) pattern) may suffice.

<a id="page-types"></a>

## Types

<a id="page-fully-responsive-tables-1"></a>

### Fully Responsive Tables

guideline

Always consider ways to reduce the amount of data loaded in the responsive table with, for example, filters, graphics, aggregation of information, and navigation.

Keep in mind that you should use the responsive table only to display moderate amounts of data, including factors like number of items and content complexity.

<a id="page-responsive-table-sapmtable"></a>

#### Responsive Table (sap.m.Table)

Based on the [list](../../../../ui-elements/analytical-table-alv.md#page-top), the [responsive table](../../../../ui-elements/tree-table.md#page-top) provides:

- An optimized view of a line item at a glance without any horizontal scrolling, regardless of the screen width.
- Full flexibility for table content:

  - Any SAPUI5 control can be used in a cell, including [micro charts](../../../../ui-elements/tree.md#page-top) and [forms](../../../../ui-elements/list-overview.md#page-top).
  - Using layout containers, such as a [grid layout](../../../../ui-elements/responsive-table.md#page-top), allows more than one control to be used in a cell. Consequently, the cell shows more than one data point.
  - Templates with multiple rows are supported, so different items can have different layouts. For example, this can be used to show editable items and read-only items in the same table without switching modes. In this case, the editable items could have a completely different layout than the read-only items.
  - Items with different heights are supported. This allows for more dynamic content in cells, for example, to show lists or use text controls that wrap instead of truncate.
- Smooth scrolling. This is done by rendering all items on the application background. Thus, the [responsive table](https://www.sap.com/internal/fiori-design-web/grid-layout/) does not have its own scrollbar but uses the scrollbar for the whole page.
- A very lightweight design.
- Touch interaction support.

![Responsive table](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/tables/media_107217f2f7767be3a21c2af8878d32a1590596cbf.png?width=750&format=png&optimize=medium)

*Responsive table*

<a id="page-list-sapmlist"></a>

#### List (sap.m.List)

The [list](../../../../ui-elements/grid-table.md#page-top) is the basis for the [responsive table](https://www.sap.com/internal/fiori-design-web/grid-layout/). It should be used whenever a table is too complex.

The [list](../../../../page-types/page-layouts/flexible-column-layout.md#page-top) provides:

- Full flexibility in regards to its content:

  - There are various specializations for specific list types.
  - With a custom list item, all SAPUI5 controls can be used inside a list. Using layout containers allows more than one control to be used in a custom list item.
  - Templates with multiple rows are supported, so different items can be shown in the same list.
  - Items with different heights are supported.
- Smooth scrolling. This is done by rendering all items on the application background. Thus, the list doesn’t have its own scrollbar but uses the scrollbar for the entire page.
- A very lean and lightweight design.
- Touch interaction support.

![List](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/tables/media_1c588f5f722cd67d763473ae554b76e25ddb439ab.png?width=750&format=png&optimize=medium)

*List*

<a id="page-tree-sapmtree"></a>

#### Tree (sap.m.Tree)

The [tree](../../../../ui-elements/tree.md#page-top) is based on the [list](../../../../ui-elements/analytical-table-alv.md#page-top). It should be used whenever a hierarchical view is needed, but a [tree table](https://wiki.one.int.sap/wiki/display/visualcore/Table+(Horizon)+-+Unused+space+in+Tables) is too complex.

The [tree](../../../../ui-elements/grid-table.md#page-top) provides:

- A standard tree item that provides an icon, a text (that wraps), and a counter.
- Support for items with different heights.
- Smooth scrolling. This is done by rendering all items on the application background. Thus, the [tree](table-overview.md#page-top) doesn’t have its own scrollbar, but uses the scrollbar for the entire page.
- A very lean and lightweight design.
- Touch interaction support.

![Tree](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/tables/media_191b70d10ff6dfae27e0d9793ca2801f8d8cb7747.png?width=750&format=png&optimize=medium)

*Tree*

<a id="page-desktop-centric-tables-1"></a>

### Desktop-Centric Tables

The following tables belong to the desktop-centric table group:

- [Grid table](https://sapui5nightly.int.sap.eu2.hana.ondemand.com/): This is the most basic table in this group.
- [Analytical table](../../../../ui-elements/list-overview.md#page-top): This provides the following features on top of the [grid table](../../../../ui-elements/list-overview.md#page-top):

  - Grouping by several levels.
  - Automatic calculation of grand totals for a column and subtotals per group level.
- [Tree table](../../../../ui-elements/tree-table.md#page-top): This provides a hierarchical view of the items.

\<div\> \<div\>\</div\> \</div\> \<div\> \<div\> \<p\>The desktop-centric tables have the following\</p\> \<p\>\<strong\>limitations\</strong\>\</p\> \<p\>:\</p\> \<ul\> \<li\>Content layout is less flexible: \<ul\> \<li\>The \<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Fgrid-table%2F"\>grid table\</a\> supports only certain controls, mainly for displaying text or getting single-line text input from users. For example, you cannot add \<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Ftree%2F"\>micro charts\</a\>.\</li\> \<li\>Only one control can be added per cell.\</li\> \<li\>It supports only single-row templates.\</li\> \<li\>All items need to have the same height.\</li\> \</ul\> \</li\> \<li\>Vertical scrolling is not smooth. For performance reasons, the content is not really scrolled but exchanged.\</li\> \</ul\> \</div\> \</div\>

<a id="page-grid-table-sapuitabletable"></a>

#### Grid Table (sap.ui.table.Table)

The [grid table](../../../../ui-elements/grid-table.md#page-top) provides:

- An optimized way to show large amounts of data. It supports an unlimited number of rows. It also supports a very condensed display of line items on non-touch devices, thus allowing more rows to be displayed on the same screen property.
- Fixed control height, thus supporting horizontal and vertical scrolling (“viewport scrolling”). However, this also means that there are several vertical scrollbars on the screen for the page and table, which might be cumbersome on smaller screens.
- Touch interaction supported.

![Grid table](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/tables/media_1e209d643e6fa81eb0619cd4955bac893f66d1f68.png?width=750&format=png&optimize=medium)

*Grid table*

<a id="page-analytical-table-sapuitableanalyticaltable"></a>

#### Analytical Table (sap.ui.table.AnalyticalTable)

The [analytical table](https://sapui5nightly.int.sap.eu2.hana.ondemand.com/) is based on the [grid table](../../../../ui-elements/micro-chart.md#page-top) and is therefore quite similar to it.

In addition to the [grid table](../../../../ui-elements/analytical-table-alv.md#page-top), the [analytical table](../../../../ui-elements/grid-table.md#page-top) provides:

- Multilevel grouping
- Display of grand totals per column and subtotals per group

hint

The [analytical table](../../../../ui-elements/tree.md#page-top) needs analytical binding.

![Analytical table](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/tables/media_1cf3f4719985cd44b7d305b4144dc07855630807d.png?width=750&format=png&optimize=medium)

*Analytical table*

<a id="page-tree-sapmtree-1"></a>

#### Tree (sap.m.Tree)

The [tree table](../../../../ui-elements/tree-table.md#page-top) is based on the [grid table](../../../../ui-elements/grid-table.md#page-top) and is therefore quite similar to it.

In addition to the [grid table](../../../../ui-elements/tree-table.md#page-top), the [tree table](../../../../ui-elements/grid-table.md#page-top) provides:

- One hierarchical column

![Tree table](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/tables/media_13031cb7931ecc475daf11f814fbe3a6b05989519.png?width=750&format=png&optimize=medium)

*Tree table*

<a id="page-related-links"></a>

## Related Links

<a id="page-elements-and-controls-1"></a>

#### Elements and Controls

- [Responsive Table](../../../../ui-elements/responsive-table.md#page-top) (guidelines)
- [List](../../../../ui-elements/tree.md#page-top) (guidelines)
- [Tree](https://sapui5nightly.int.sap.eu2.hana.ondemand.com/) (guidelines)
- [Grid Table](../../../../ui-elements/responsive-table.md#page-top) (guidelines)
- [Analytical Table](https://sapui5nightly.int.sap.eu2.hana.ondemand.com/) (guidelines)
- [Tree Table](https://wiki.one.int.sap/wiki/pages/viewpage.action) (guidelines)

<a id="page-implementation-1"></a>

#### Implementation

- [Responsive Table](https://ui5.sap.com/#/entity/sap.m.Table) (SAPUI5 samples)
- [List](https://ui5.sap.com/#/entity/sap.m.List) (SAPUI5 samples)
- [Tree](https://ui5.sap.com/#/entity/sap.m.Tree) (SAPUI5 samples)
- [Grid Table](https://ui5.sap.com/#/entity/sap.ui.table.Table) (SAPUI5 samples)
- [Responsive Table](https://ui5.sap.com/#/api/sap.m.Table) (SAPUI5 API reference)
- [List](https://ui5.sap.com/#/api/sap.m.List) (SAPUI5 API reference)
- [Tree](https://ui5.sap.com/#/api/sap.m.Tree) (SAPUI5 API reference)
- [Grid Table](https://ui5.sap.com/#/api/sap.ui.table.Table) (SAPUI5 API reference)
- [Analytical Table](https://ui5.sap.com/#/api/sap.ui.table.AnalyticalTable) (SAPUI5 API reference)
- [Tree Table](https://ui5.sap.com/#/api/sap.ui.table.TreeTable) (SAPUI5 API reference)

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/tables/table-overview": {"": "page-top", "table-overview": "page-top", "sapmtable": "page-sapmtable", "intro": "page-intro", "usage": "page-usage", "use-the-responsive-table-if": "page-use-the-responsive-table-if", "use-the-list-if": "page-use-the-list-if", "use-the-tree-if": "page-use-the-tree-if", "use-the-grid-table-if": "page-use-the-grid-table-if", "use-the-tree-table-if": "page-use-the-tree-table-if", "use-the-analytical-table-if": "page-use-the-analytical-table-if", "responsiveness": "page-responsiveness", "fully-responsive-tables": "page-fully-responsive-tables", "desktop-centric-tables": "page-desktop-centric-tables", "types": "page-types", "fully-responsive-tables-1": "page-fully-responsive-tables-1", "responsive-table-sapmtable": "page-responsive-table-sapmtable", "list-sapmlist": "page-list-sapmlist", "tree-sapmtree": "page-tree-sapmtree", "desktop-centric-tables-1": "page-desktop-centric-tables-1", "grid-table-sapuitabletable": "page-grid-table-sapuitabletable", "analytical-table-sapuitableanalyticaltable": "page-analytical-table-sapuitableanalyticaltable", "tree-sapmtree-1": "page-tree-sapmtree-1", "related-links": "page-related-links", "elements-and-controls-1": "page-elements-and-controls-1", "implementation-1": "page-implementation-1"}} -->
