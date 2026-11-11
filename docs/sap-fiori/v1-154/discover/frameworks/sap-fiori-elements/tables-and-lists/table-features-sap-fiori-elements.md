# Table Features

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/frameworks/sap-fiori-elements/tables-and-lists/table-features-sap-fiori-elements)

information

No longer maintained, this article reflects the SAPUI5 version 1.136 release of SAP Fiori Elements for OData V2 and SAP Fiori Elements for OData V4.

To explore the design capabilities of SAP Fiori elements for OData V4 and the various options for the building blocks, and to experiment with their behavior – both standalone and when used in standard floorplans or custom pages, see: the [SAP Fiori Development Portal](https://sapui5.hana.ondemand.com/test-resources/sap/fe/core/fpmExplorer/index.html#/topic/introduction).



<a id="page-intro"></a>

## Intro

The SAP Fiori elements templates support the features and settings for a table detailed below.

For design information see the table guidelines, starting with [Table Overview](../../../../foundations/best-practices/ui-elements/tables/table-overview.md#page-top), and the links within this article.

<a id="page-feature-availability"></a>

## Feature Availability

\<div\> \<div\> \<h4 id\="table-settings"\>Table Settings\</h4\> \</div\> \<div\> \<h4 id\="availability"\>Availability\</h4\> \</div\> \</div\> \<div\> \<div\>Column Header Labels\</div\> \<div\>You set these.\</div\> \</div\> \<div\> \<div\>Asterisk in Labels for Mandatory Fields\</div\> \<div\>In the object page, by default, a red asterisk (\*) displays in the column header label for mandatory table fields with SAP Fiori elements for OData V4.\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Ftables-and-lists%2Ftable-features-sap-fiori-elements%23tooltips-on-column-headers"\>Tooltips on Column Headers\</a\>\</div\> \<div\>Default\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Ftables-and-lists%2Ftable-features-sap-fiori-elements%23clear-all--select-all"\>Clear All\</a\>\</div\> \<div\> \<p\>The \<em\>Clear All\</em\> \<span class\="icon icon-clear-all"\>\</span\>checkbox is displayed by default in both the list report and object page when the selection of multiple rows is enabled for:\</p\> \<ul\> \<li\>Grid tables\</li\> \<li\>Analytical tables\</li\> \<li\>Tree tables\</li\> \</ul\> \<p\>You can change the default.\</p\> \</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Ftables-and-lists%2Ftable-features-sap-fiori-elements%23clear-all--select-all"\>Select All\</a\>\</div\> \<div\> \<p\>The \<em\>Select All\</em\> \<span class\="icon icon-border"\>\</span\>checkbox is displayed by default when the selection of multiple rows is enabled for a responsive table.\</p\> \<p\>You can change the default.\</p\> \</div\> \</div\> \<div\> \<div\>Sticky Column Header Behavior\</div\> \<div\>Default, you can turn it off.\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Ftables-and-lists%2Ftable-features-sap-fiori-elements%23column-width"\>Column Width\</a\>\</div\> \<div\>The default width depends on the column contents. You can change it.\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Ftables-and-lists%2Ftable-features-sap-fiori-elements%23column-importance-in-responsive-tables"\>Column Importance\</a\>\</div\> \<div\> \<p\>In a responsive table, by default, all columns have an importance of none, \<strong\>except\</strong\> for list report columns for key fields. These have high importance.\</p\> \<p\>You can change the level of importance.\</p\> \</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Ftables-and-lists%2Ftable-features-sap-fiori-elements%23freezing-columns"\>Freezing Columns\</a\>\</div\> \<div\>Available in analytical tables, grid tables, and tree tables for the number of columns that you decide.\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Ftables-and-lists%2Ftable-features-sap-fiori-elements%23labels-for-multiple-fields-in-a-column"\>Labels for Multiple Fields in a Column\</a\>\</div\> \<div\>Available in responsive tables with SAP Fiori elements for OData V4\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Ftables-and-lists%2Ftable-features-sap-fiori-elements%23sort-order"\>Ascending Sort Order on a Column\</a\>\</div\> \<div\>Default, you can change it.\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Ftables-and-lists%2Ftable-features-sap-fiori-elements%23quick-sort-on-a-column"\>Quick Sort on a Column\</a\>\</div\> \<div\>Available\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Ftables-and-lists%2Ftable-features-sap-fiori-elements%23grouping"\>Grouping\</a\>\</div\> \<div\>Available in responsive and analytical tables, not in grid tables\</div\> \</div\> \<div\> \<div\>Filters on Aggregation\</div\> \<div\> \<p\>Available in analytical tables with SAP Fiori elements for OData V4.\</p\> \<p\>You can set filters on aggregated measures.\</p\> \</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Ftables-and-lists%2Ftable-features-sap-fiori-elements%23number-of-table-rows-displayed-at-once"\>Number of Table Rows Displayed at Once\</a\>\</div\> \<div\>Work with the development team to find the \<strong\>best compromise\</strong\> between optimal user experience and optimal technical performance.\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fsap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Ftables-and-lists%2Ftable-features-sap-fiori-elements%23no-data-found-message"\>No Data Found Message\</a\>\</div\> \<div\> \<p\>By default:\</p\> \<ul\> \<li\>An illustrated message with generic placeholder text is displayed with SAP Fiori elements for OData V4. You can add an action to it. You can change it to a text-only message, as required.\</li\> \<li\>Generic placeholder text is displayed with SAP Fiori Elements for OData V2\</li\> \</ul\> \<p\>Replace the generic text with text that’s meaningful to the user.\</p\> \</div\> \</div\> \<div\> \<div\>Message Strip above the Table\</div\> \<div\> \<p\>You can display a custom message above the table in the:\</p\> \<ul\> \<li\>List report, object page, and analytical page with SAP Fiori elements for OData V2\</li\> \<li\>List report with SAP Fiori elements for OData V4\</li\> \</ul\> \<p\>In the object page, by default, a message strip is displayed when there are errors in the table.\</p\> \<p\>When there are multiple messages, the one with the highest severity is displayed.\</p\> \</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Ftables-and-lists%2Ftable-features-sap-fiori-elements%23generic-context-menu"\>Generic Context Menu\</a\>\</div\> \<div\>Activated by default for all table types in the list report, object page, and analytical list report. It cannot be deactivated.\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Ftables-and-lists%2Ftable-features-sap-fiori-elements%23tree-table-context-menu"\>Tree Table Context Menu\</a\>\</div\> \<div\>Default with SAP Fiori elements for OData V4\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Ftables-and-lists%2Ftable-features-sap-fiori-elements%23order-of-nodes-in-the-tree-table"\>Order of Nodes in the Tree Table\</a\>\</div\> \<div\> \<p\>With SAP Fiori elements for OData V4, by default, the tree table always displays a newly created node as the first in the table or as the first child below its parent node, even when a sort or a filter is applied to the table.\</p\> \<p\>You can change the default.\</p\> \</div\> \</div\> \<div\> \<div\> \<h4 id\="list-report-and-analytical-page-only"\>List Report and Analytical Page Only\</h4\> \</div\> \<div\> \<h4 id\="availability-1"\>Availability\</h4\> \</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Ftables-and-lists%2Ftable-features-sap-fiori-elements%23initial-expansion-of-table-levels"\>Number of Table Levels Expanded at Initial Load\</a\>\</div\> \<div\>Default, you can change the number for the tree table and analytical table.\</div\> \</div\> \<div\> \<div\> \<h4 id\="list-report-only"\>List Report Only\</h4\> \</div\> \<div\> \<h4 id\="availability-2"\>Availability\</h4\> \</div\> \</div\> \<div\> \<div\>Copy\</div\> \<div\>Available\</div\> \</div\> \<div\> \<div\> \<h4 id\="object-page-only"\>Object Page Only\</h4\> \</div\> \<div\> \<h4 id\="availability-3"\>Availability\</h4\> \</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Ftables-and-lists%2Ftable-features-sap-fiori-elements%23message-strip-for-rows-with-errors"\>Message Strip for Rows with Errors\</a\>\</div\> \<div\>Default\</div\> \</div\> \<div\> \<div\>Rows Displayed in a Grid Table\</div\> \<div\> \<p\>Depends on the table height, which adjusts to the available onscreen space for an object page with:\</p\> \<ul\> \<li\>Anchor bar navigation and a single section that contains only a grid table\</li\> \<li\>Tab bar navigation and a current tab that contains only a grid table\</li\> \</ul\> \</div\> \</div\>

<a id="page-table-settings"></a>

## Table Settings

<a id="page-tooltips-on-column-headers"></a>

### Tooltips on Column Headers

On desktop applications, all table columns display tooltips, based on the text in:

- Common.QuickInfo, when it’s visible
- The column label, in all other cases

Tooltips are available only in desktop applications because users must hover their mouse on the column header to see them.

<a id="page-clear-all--select-all"></a>

### Clear All / Select All

When the [selection of multiple rows](table-rows-sap-fiori-elements-2.md#page-item-selection) is enabled for a table in the list report and object page, the *Clear All* :icon-clear-all checkbox is displayed by default in the selection column header for all tables, but the responsive table. You can change the default.

information

To select a range of items when the *Clear All* :icon-clear-all checkbox is displayed, users can select an item, press **Shift**, and select others.

\<div\> \<div\> \<h4 id\="table-type"\>Table Type\</h4\> \</div\> \<div\> \<h4 id\="selection-default"\>Selection Default\</h4\> \</div\> \<div\> \<h4 id\="users-can-select"\>Users Can Select\</h4\> \</div\> \</div\> \<div\> \<div\> \<p\>Grid table\</p\> \<p\>Analytical table\</p\> \<p\>Tree table\</p\> \</div\> \<div\>\<em\>Clear All\</em\>\<span class\="icon icon-clear-all"\>\</span\>\</div\> \<div\> \<p\>Up to 200 rows by default\</p\> \<p\>We recommend you consult the application development team on how changes to the limit would impact performance.\</p\> \</div\> \</div\> \<div\> \<div\>Responsive table\</div\> \<div\>\<em\>Select All\</em\>\<span class\="icon icon-border"\>\</span\>\</div\> \<div\> \<p\>All the rows displayed on the interface, \<strong\>not all the rows in the table\</strong\>.\</p\> \<p\>A message informs users that “Only the first \<em\>n\</em\> of the items you selected were added to the selection,” where “\<em\>n\</em\>” equals the number of items loaded on the interface.\</p\> \</div\> \</div\>

warning

For grid tables, analytical tables, and tree tables, changing the default *Clear All* :icon-clear-all checkbox to the *Select All* :icon-border checkbox can lead to performance issues because *Select All* :icon-border loads all the table rows to the frontend.

Always ask the application development team about the impact on performance before you consider such a change.

guideline

When the object page is in tab bar mode, we recommend enabling the *Clear All* :icon-clear-all when the selection of multiple rows is enabled.

<a id="page-column-width"></a>

### Column Width

The default column width varies according to the column contents:

- Text: can range from 3 to 20 rem
- Image: 5 rem
- Rating or progress indicator: 6.875 rem
- Chart: 20 rem

You can change the width.

You can also ask the application developers to ensure the column width takes into account the contents of both the column and the column header.

hint

For more information, refer the development team to [Setting the Default Column Width](https://sapui5.hana.ondemand.com/1.88.1/#/topic/a76525362b754354a85981a7389ca7af).

<a id="page-column-importance-in-responsive-tables"></a>

### Column Importance in Responsive Tables

By default:

- Key fields have high importance in list reports.
- Other columns have the importance of none and are handled like columns assigned medium importance.

You can change the level of importance.

The importance assigned to a column determines whether or not the table displays its values onscreen when screen space is limited:

- The values from high importance columns are always displayed onscreen — as columns or in the pop-in area, depending on the screen size.
- The values in columns with low importance are first to be hidden.

When at least one column is hidden, the table toolbar displays the *Show Details* button so users can view the previously hidden columns in the table [pop-in area](../../../../ui-elements/responsive-table.md#usage-responsiveness). After the user clicks *Show Details* to display the column, the action changes to *Hide Details*.

You can also assign an importance to custom columns.

For more information, see:

- [Responsiveness](../../../../ui-elements/responsive-table.md#usage-responsiveness)
- [Auto Popin Mode](../../../../ui-elements/responsive-table.md#usage-auto-pop-in-mode)

<a id="page-freezing-columns"></a>

### Freezing Columns

You can freeze the first columns of an analytical table, grid table, or tree table so that they always remain visible when the users scroll the table horizontally. You specify the number of columns.

hint

For more information, refer application developers to [Tables](https://sapui5.hana.ondemand.com/#/topic/c0f6592a592e47f9bb6d09900de47412).

<a id="page-labels-for-multiple-fields-in-a-column"></a>

### Labels for Multiple Fields in a Column

By default, with SAP Fiori elements for OData V4, when a column contains a field group with more than one field, the labels for those fields are not displayed.

You can enable the display of a label for each field. The field group label then is displayed as the column title in the header.

<a id="page-sort-order"></a>

### Sort Order

By default, the sort order for a column is ascending.

You can:

- Set the default sort order to descending.
- Define other, customized sort orders.

For more information, see the sort guidelines according to table type:

- [Responsive Table](../../../../ui-elements/responsive-table.md#page-top)
- [Analytical Table](../../../../ui-elements/analytical-table-alv.md#page-top)
- [Grid Table](../../../../ui-elements/grid-table.md#page-top)
- [Tree Table](../../../../ui-elements/tree-table.md#page-top)

<a id="page-quick-sort-on-a-column"></a>

### Quick Sort on a Column

Available for any sortable column.

When a column contains a combination of fields, such an ID and a description or a field group, the users can specify a sort and sort order for each field in the column with the quick sort.

<a id="page-number-of-table-rows-displayed-at-once"></a>

### Number of Table Rows Displayed at Once

<a id="page-responsive-table"></a>

#### Responsive Table

By default, a responsive table loads the following number of rows at once:

- 20 rows in a list report
- 10 rows in an object page with multiple sections
- 20 rows in an object page that includes one section and one subsection

When more rows exist, the users can click the *More* button at the end of the table to view additional rows.

With SAP Fiori elements for OData V2, you can change the default number.

<a id="page-tree-table-analytical-table-and-grid-table"></a>

#### Tree Table, Analytical Table, and Grid Table

By default, when the object page has the default anchor bar navigation or when an object page section contains controls besides the table:

- A tree table or an analytical table displays 10 rows
- A grid table displays 5 rows

When more rows exist, the users can scroll to display them.

With SAP Fiori elements for OData V4, the default number of rows can be changed.

guideline

Use icon tab bar navigation when you use the grid table because the anchor bar navigation results in the display of two scroll bars – one for the object page and one for the grid table.

<a id="page-row-display-on-scroll"></a>

##### Row Display on Scroll

To optimize the display of rows as the users scroll, the grid table, analytical table, and tree table preload a default of 300 table rows from the backend. The application developer can change the default number as required for the use case.

guideline

Work with the development team to find the best compromise between optimal user experience and optimal technical performance.

<a id="page-grouping"></a>

### Grouping

Grouping is available in responsive and analytical tables.

You can define the format of the grouping headers.

For more information, see:

- Analytical Table: [Group](../../../../ui-elements/analytical-table-alv.md#usage-group)
- Responsive Table: [Group](../../../../ui-elements/responsive-table.md#usage-group)

<a id="page-no-data-found-message"></a>

### No Data Found Message

By default:

- An [illustrated message](../../../../ui-elements/illustrated-message.md#page-top) with generic text is displayed with SAP Fiori elements for OData V4. You can add an action to the illustrated message or you can replace it with a text-only message.
- Generic placeholder text is displayed with SAP Fiori Elements for OData V2.

guideline

Replace the placeholder text with text that’s meaningful to the user.

For more information, see: [Replacing Placeholder Text](../replacing-placeholder-text.md#page-top)

<a id="page-generic-context-menu"></a>

### Generic Context Menu

For desktop and mobile applications, a generic context menu is activated and cannot be deactivated for all table types in the list report, object page, and analytical page.

The generic context menu generally behaves like the standard context menu described in the corresponding table articles, linked below.

The context of the generic context menu can be either a single row or multiple selected rows.

*Single row context \- a non-selected row is the "click target" so the context menu applies to the non-selected row*

![Single row context \- a non-selected row is the](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/frameworks/sap-fiori-elements/tables-and-lists/media_12321c0a2f81188ad0c3cbe00f0709256c9e04ef2.png?width=750&format=png&optimize=medium)

*Multiple row context \- one or more selected rows are the "click target " so the context menu applies to all the selected rows*

![Multiple row context \- one or more selected rows are the](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/frameworks/sap-fiori-elements/tables-and-lists/media_15c89514cb45e4f3c8744300c7e5989d038c457f7.png?width=750&format=png&optimize=medium)

<a id="page-actions"></a>

#### Actions

The following actions are always available on the generic context menu:

- All toolbar actions that become active only after the selection of rows. Developers call them “bounded toolbar actions” or “context-dependent actions.”
- The “open in new tab or window” action. It allows up to 10 items to be opened in separate tabs or windows, depending on the user’s browser settings. As for the standard context menu, if a control inside a row is the “click target”, and that control also provides a context menu, **the control context menu “wins**”.
- *Share to SAP Collaboration Manager* when SAP Collaboration Manager is enabled. This item is displayed when the object page is in read only mode or in edit mode for read only columns.

information

The *Open in New Tab* or *Open in New Window* action **does not display in the context menu** when the table is configured to navigate to an object page in edit mode.

For information on the standard context menu, see:

- [Context Menu (Responsive Table)](../../../../ui-elements/responsive-table.md#page-top)
- [Context Menu (Grid Table)](../../../../ui-elements/grid-table.md#page-top)
- [Context Menu (Analytical Table)](../../../../ui-elements/analytical-table-alv.md#page-top)
- [Context Menu Tree Table](../../../../ui-elements/tree-table.md#page-top)

<a id="page-tree-table-context-menu"></a>

### Tree Table Context Menu

With SAP Fiori elements for OData V4, the context menu for tree tables contains the actions from the generic context menu, and the actions specific to the tree table for example:

- A bounded *Create* action
- *Move Up* and *Move Down* for reordering nodes within the same hierarchical level
- *Expand All* and *Collapse All*
- *Cut* and *Paste*

<a id="page-bounded-create"></a>

#### Bounded Create

The bounded *Create* action is active in the context menu for a single container node or leaf node. The new item is created as a child of the selected node.

When multiple items are selected, it is inactive.

A “bounded action” is one that becomes active only after item selection.

<a id="page-move-up-move-down"></a>

#### Move Up, Move Down

The *Move Up* and *Move Down* actions are active in the context menu for a single container node or leaf node, and the action is relevant for the node.

When the action is not relevant, the menu displays it as inactive. For example, in the context menu for the last node in a container node, the *Move Up* action is active and the *Move Down* action is inactive.

The actions aren’t in the context menu when multiple items are selected.

<a id="page-expand-all-collapse-all"></a>

#### Expand All, Collapse All

The *Expand All* and *Collapse All* actions are active in the context menu for a single container node, and the action is relevant to the node’s current state.

- *Collapse All* closes all the nodes it contains.
- *Expand All displays* all the nodes that the selected node contains down to the lowest level of leaf nodes.

The actions are in an inactive state in the context menu for a:

- Single **leaf node**
- Selection of **more than one node**
- Node that is already collapsed or expanded so the action is irrelevant

<a id="page-paste"></a>

#### Paste

The paste action behaves differently, depending on the data structure in the backend table.

For a non-hierarchical data structure, when the users paste to a container node or leaf node at level n, the data is pasted as a child or children to the node at level n\+1.

For a hierarchical data structure, when the users paste to:

- A container node at level n, the data is pasted as a child or children to the node at level n\+1,
- A leaf node at level n, the leaf node becomes a container at the same level and the data is pasted as a child or children to the node at level n\+1

<a id="page-order-of-nodes-in-the-tree-table"></a>

### Order of Nodes in the Tree Table

With SAP Fiori elements for OData V4, by default, a newly created node is always displayed first in the table or as the first child below its parent node, even when a sort or a filter is applied to the table. For example, a node created:

- At the root of the table is displayed **first in the table**
- In a container node is displayed **first in the container node**

Instead, you can enable an option to display new nodes in the order that they were created in the table or parent node. For example, a node created:

- At the root of the table is displayed as the **last in the table**
- In a container node is displayed **last in the container node**

This feature allows users to act directly on the table hierarchy — not just its display — when they:

- Create new table elements
- Reorder nodes from the generic context menu, by moving them up or down in the table or in their parent nodes

information

- With this feature, a message \[strip/toast\] informs the user when the filter criteria applied to a table prevents a new node from being displayed.
- For backend systems on RAP, this feature is unavailable for tree tables in a list report.

hint

For more information, refer application developers to [Tree Tables](https://sapui5.hana.ondemand.com/#/topic/7cf7a31fd1ee490ab816ecd941bd2f1f).

<a id="page-list-report-and-analytical-page-only"></a>

## List Report and Analytical Page Only

<a id="page-initial-expansion-of-table-levels"></a>

### Initial Expansion of Table Levels

By default, on initial load, the following expandable tables are expanded to this number of levels:

- Responsive table: 1 level
- Tree table: 1 level
- Analytical table: 0 levels

You can change the default value for the tree table and analytical tables.

hint

For more information, refer the development team to [Initial Expansion Level for Tables in List Reports \& Analytical List Pages](https://sapui5.hana.ondemand.com/#/topic/bc05d353d2c44854b1ea228b99e922a2).

<a id="page-message-strip-for-rows-with-errors"></a>

### Message Strip for Rows with Errors

When table rows contain errors, a message strip is displayed above the table. It contains a *Filter Items* link that lets users see only the rows with errors. After the users click the link, a *Clear Filter* link replaces it.

<a id="page-object-page-only"></a>

## Object Page Only

<a id="page-message-strip-for-rows-with-errors-1"></a>

### Message Strip for Rows with Errors

When table rows contain errors, a message strip is displayed above the table. It contains a *Filter Items* link that lets users see only the rows with errors. After the users click the link, a *Clear Filter* link replaces it.

<a id="page-related-links"></a>

## Related Links

<a id="page-elements-and-controls"></a>

#### Elements and Controls

- [Table Overview](../../../../foundations/best-practices/ui-elements/tables/table-overview.md#page-top) (guidelines)
- [Table Personalization \& Dialogs](../../../../foundations/best-practices/ui-elements/tables/overview-table-personalization.md#page-top) (guidelines)
- [List Report Floorplan](../../../../page-types/floorplans/list-report-floorplan-sap-fiori-element.md#page-top) (guidelines)
- [Object Page Floorplan](../../../../page-types/floorplans/object-page.md#page-top) (guidelines)

<a id="page-implementation"></a>

#### Implementation

- [Configuring Tables](https://ui5.sap.com/#/topic/f4eb70f4808b48adb6ea03a4017aba24.html)
- [Settings for List Report Tables](https://ui5.sap.com/#/topic/4c2d17aec55b4162b19f1b573b5a4f99)
- [Settings for Object Page Tables](https://ui5.sap.com/#/topic/47425bb6d37b426da027621abf4a14c3)
- [Adapting the UI: List Report and Object Page](https://ui5.sap.com/#/topic/0d2f1a9ebd2d4a4c906216ded1d33783)

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/discover/frameworks/sap-fiori-elements/tables-and-lists/table-features-sap-fiori-elements": {"": "page-top", "table-features": "page-top", "intro": "page-intro", "feature-availability": "page-feature-availability", "table-settings": "page-table-settings", "tooltips-on-column-headers": "page-tooltips-on-column-headers", "clear-all--select-all": "page-clear-all--select-all", "column-width": "page-column-width", "column-importance-in-responsive-tables": "page-column-importance-in-responsive-tables", "freezing-columns": "page-freezing-columns", "labels-for-multiple-fields-in-a-column": "page-labels-for-multiple-fields-in-a-column", "sort-order": "page-sort-order", "quick-sort-on-a-column": "page-quick-sort-on-a-column", "number-of-table-rows-displayed-at-once": "page-number-of-table-rows-displayed-at-once", "responsive-table": "page-responsive-table", "tree-table-analytical-table-and-grid-table": "page-tree-table-analytical-table-and-grid-table", "row-display-on-scroll": "page-row-display-on-scroll", "grouping": "page-grouping", "no-data-found-message": "page-no-data-found-message", "generic-context-menu": "page-generic-context-menu", "actions": "page-actions", "tree-table-context-menu": "page-tree-table-context-menu", "bounded-create": "page-bounded-create", "move-up-move-down": "page-move-up-move-down", "expand-all-collapse-all": "page-expand-all-collapse-all", "paste": "page-paste", "order-of-nodes-in-the-tree-table": "page-order-of-nodes-in-the-tree-table", "list-report-and-analytical-page-only": "page-list-report-and-analytical-page-only", "initial-expansion-of-table-levels": "page-initial-expansion-of-table-levels", "message-strip-for-rows-with-errors": "page-message-strip-for-rows-with-errors", "object-page-only": "page-object-page-only", "message-strip-for-rows-with-errors-1": "page-message-strip-for-rows-with-errors-1", "related-links": "page-related-links", "elements-and-controls": "page-elements-and-controls", "implementation": "page-implementation"}} -->
