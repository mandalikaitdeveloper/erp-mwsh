# P13n Dialog

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/p13n-dialog-popup)

The P13n dialog control tabs allow users to personalize table and smart chart attributes.

<a id="page-sapmp13npopup"></a>

#### sap.m.p13n.Popup

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/p13n-dialog-popup/usage)

<a id="usage-intro"></a>

## Intro

The P13n dialog control tabs allow users to personalize table and smart chart attributes.

**Table Personalization Tabs**

- **[Columns](p13n-dialog-popup.md#usage-columns)**: Visibility and order of columns
- **[Sort](p13n-dialog-popup.md#usage-sort)**: Sort criteria for table items
- **[Filter](p13n-dialog-popup.md#usage-filter)**: Filter criteria for table items
- **[Group](p13n-dialog-popup.md#usage-group)**: Grouping table items by specific attributes

The tabs can be shown in any combination, as required by the use case.

The P13n dialog is intended for complex [tables](responsive-table.md#page-top) that have a large number of columns and require complex queries for sorting, grouping, and filtering.\
For simple tables, see the [view settings dialog](view-settings-dialog.md#page-top) and [table personalization dialog](table-personalization-dialog.md#page-top).

**[Smart Chart](smart-chart.md#page-top) Personalization Tabs**

In addition to the *Sort* and *Filter* tabs, the P13n dialog for smart charts can include the *[Chart](p13n-dialog-popup.md#usage-chart)* tab to allow users to set the visibility of chart dimensions and measures.

The P13n dialog is opened using the corresponding buttons on the right-hand side of the table or chart toolbar, as shown below.

<a id="usage-dialog-buttons-within-the-toolbar"></a>

#### Dialog buttons within the toolbar

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/p13n-dialog-popup/media_151c7773aec722459550cdf5e511017c2c3bfe25e.jpg?width=750&format=jpg&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/p13n-dialog-popup/media_15ac7a4445c4f5837c81561416311b1798f770c9c.png?width=750&format=png&optimize=medium)

<a id="usage-usage"></a>

## Usage

<a id="usage-use-the-p13n-dialog-if"></a>

### Use the P13n dialog if:

- Users can personalize more than \~20 columns.
- You need multiple personalization functions (columns, sorting, filtering, grouping, …)
- You are using the [analytical table](analytical-table-alv.md#page-top).
- Complex queries have to be built for the table.

<a id="usage-do-not-use-the-p13n-dialog-if"></a>

### Do not use the P13n dialog if:

- Users can personalize fewer than \~20 columns.
- You only need a simple feature to show/hide columns.

<a id="usage-responsiveness"></a>

## Responsiveness

The P13n dialog is available for all display sizes. For sizes L/XL (desktop) and M (tablet), it shows as a centered dialog. For size S (smartphones), it displays as a full screen dialog.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/p13n-dialog-popup/media_1c8cedb6e5d0340e81299c2943c389e95a2b79a84.png?width=750&format=png&optimize=medium)

*Size S – Columns*

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/p13n-dialog-popup/media_13cfbcc6fba510eddba478cedc82697612bac378d.png?width=750&format=png&optimize=medium)

*Size M*

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/p13n-dialog-popup/media_153fde856f75d91d5ea25ccd71e4dfaabc63fbafa.png?width=750&format=png&optimize=medium)

*Size L*

<a id="usage-components"></a>

## Components

The P13n dialog can include the following tabs, separately or combined, as required by the use case:

- Sort
- Filter
- Columns (available only for tables)
- Group (available only for tables)
- Chart (available only for the Smart Chart)

App developers can add more tabs manually.

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

<a id="usage-sort"></a>

### Sort

On the *Sort* tab, the user can specify the sort criteria and sort order (ascending or descending).

Each entry has two input fields:

- One for choosing the sort column in a table or the sort dimension or measure in a smart chart
- The second for choosing the sort order.

Users can enter multiple sort criteria. Once a sort criterion is entered, a new line appears for entering another one.

The order of the sort criteria reflects the order in which they are applied to the table or smart chart.

information

- The new P13n panels from the SmartTable (*Columns*, *Sort*, *Group*) are now available for freestyle application development.
- Using the sort feature for column headers replaces ALL sort options in the dialog!

![Sort settings in the P13n dialog](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/p13n-dialog-popup/media_1154a8ae420ef9b033fa3c73b4b650019bbc6f6e2.jpg?width=750&format=jpg&optimize=medium)

*Sort settings in the P13n dialog*

<a id="usage-filter"></a>

### Filter

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/p13n-dialog-popup/media_129bb62fbef04324c235bb8b1201a7e52cdf8ceac.jpg?width=750&format=jpg&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/p13n-dialog-popup/media_1aef56398f4ced160e100ed103a6c9cf881ce5174.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/p13n-dialog-popup/media_1a7589fe8a64ce75044064baa3f285fde356ffab3.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/p13n-dialog-popup/media_185404c0b0b81ce5f4e371aa11642fe842c5cfe9b.jpg?width=750&format=jpg&optimize=medium)

The Filter tab allows users to filter the table or chart information according to specific criteria.

Once a filter criterion is entered, a new line appears for entering another one. Users can remove filters by clicking the :icon-decline(Remove Filter) icon at the end of each filter item.

<a id="usage-filter-criterion"></a>

#### Filter Criterion

In the first input field, the user selects the column (for tables) or the dimension/measure (for charts) to be filtered. Any column or dimension/measure can be selected, including columns and dimensions/measures that are not currently visible.

<a id="usage-define-conditions"></a>

#### Define Conditions

The second field is an input field which calls a [Value Help Dialog](value-help-dialog.md#page-top) when the user clicks the selection icon (value help icon) in the input field.

The first input field in the value help dialog contains the operator that is applied to the filter value (such as greater than or not before).

To include or exclude filter criteria, the user selects the relevant operator from the Include or Exclude section of the dropdown list. For example, equal to to include a value, or not equal to to exclude it.

If individual filter criteria have Boolean values, the operator is always “equal to” and the operator dropdown is disabled.

<a id="usage-available-operators"></a>

##### Available Operators

*String (Text)*

- between
- contains
- equal to
- begins with
- ends with
- greater than
- greater than or equal to
- less than
- less than or equal to

*Number*

- between
- equal to
- greater than
- greater than or equal to
- less than
- less than or equal to

*Date*

- between
- equal to
- after
- on or after
- before
- before or on

*Boolean (true/false)*

- equal to

<a id="usage-value"></a>

#### Value

The second field in the value help dialog contains the value by which the selected column is filtered. The kind of input field that is provided depends on the data type of the selected column and the selected operator. For example, the value field for fixed or Boolean values could be a dropdown list, an input field with suggestions, or a date picker. You can also offer two or even more fields if the use case requires it.

The above mentioned guidance for filtering is applied to both the table and chart personalization.

information

If there is a filter bar, use the filter bar functionality and deactivate the filter feature of the P13n dialog.

<a id="usage-columns"></a>

### Columns

The *Columns* tab allows users to change the visible table columns and the order in which they are displayed.

The available columns are shown as list items with checkboxes. The checkboxes for the columns that are currently being displayed are selected.

*Hide (All) Unselected* toggles the display between all columns and only those that are currently selected.

<a id="usage-showhide"></a>

#### Show/Hide

To show or hide a column, users select or deselect the column checkbox.

<a id="usage-reorder"></a>

#### Reorder

To change the order of the columns, users focus on a list item and use the buttons on the right-hand side of the table toolbar to move it up or down. The order of the columns from top to bottom corresponds to the order on the table from left to right.

<a id="usage-search"></a>

#### Search

The search field in the table toolbar enables users to find a specific column more quickly. Matching columns are displayed as soon as the user starts to type.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/p13n-dialog-popup/media_1ef4949d68227f6639e5e76c33030251346769d23.png?width=750&format=png&optimize=medium)

*Column settings in the P13n dialog*

<a id="usage-filters-icon"></a>

#### Filters Icon

When both description cells and selected cells are available on the column tab, a *Filters* icon replaces the *Hide (All) Unselected* toggle. Selecting the icon opens a popover where users can show or hide content, such as description cells and unselected items, to adjust the view to their needs.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/p13n-dialog-popup/media_1db3f1a38d577c254e211ed246309c5dd85203aed.png?width=750&format=png&optimize=medium)

Filters to show / hide unselected columns and descriptions

information

The new P13n panels from the SmartTable (*Columns*, *Sort*, *Group*) are now available for freestyle application development.

<a id="usage-group"></a>

### Group

The *Group* tab allows users to group the table data.

In the select control, they can select a grouping criterion from a list of all available columns.

For [analytical tables](analytical-table-alv.md#page-top), users can define more complex grouping scenarios. Once a grouping criterion is entered, a new line appears for entering another one. In addition, the *Show Field As Column* checkbox allows users to decide whether or not to display the corresponding column.

The grouped table shows the individual values for the selected field as the group headers. Expanding the group shows all the corresponding table items.

If you have defined multiple groups, the grouped table shows the individual values for the first selected field. Expanding the groups shows the subgroups and items in an expandable hierarchy.

![Group tab in the P13n dialog](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/p13n-dialog-popup/media_1ee6362f57f9903a6efa5adc7ecf026971401fedd.jpg?width=750&format=jpg&optimize=medium)

*Group tab in the P13n dialog*

information

The new P13n panels from the SmartTable (*Columns*, *Sort*, *Group*) are now available for freestyle application development.

warning

Only columns marked as visible on the *Columns* tab can be used for grouping!

<a id="usage-chart"></a>

### Chart

The *Chart* tab allows users to set the visibility of chart dimensions and measures and to change the order in which they are displayed.

Users can add dimensions and measures with the select control or remove them by clicking the :icon-decline(*Remove dimension/measure*) icon at the end of each chart item.

They can enter multiple dimensions and measures. Once a dimension or measure is entered, a new line appears for entering another one.

The order of the entered dimensions and measures reflects the order in which they are applied to the chart.

<a id="usage-dimensions"></a>

#### Dimensions

Each entry has two select controls: one for choosing the dimension, and one for choosing the layout option. The dialog is adapted to the currently selected chart type and shows layout options that work on the selected chart type.

<a id="usage-measures"></a>

#### Measures

In the select control, the user can select a needed measure from a list of all available measures.

<a id="usage-reorder-1"></a>

#### Reorder

To change the order of the dimensions and measures, users focus on the list item and use the buttons on the right-hand side of the table toolbar to move it up or down or by dragging the dimension/measure to the desired location.

![Chart settings in the P13n dialog](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/p13n-dialog-popup/media_10edb7c6ca67d9592ff5b0b6cec03167a1e3bf575.png?width=750&format=png&optimize=medium)

*Chart settings in the P13n dialog*

warning

Users can select or change a chart type via the Smart Charts toolbar!

<a id="usage-resources"></a>

## Resources

<a id="usage-elements-and-controls-1"></a>

#### Elements and Controls

- [Table Personalization Overview](../foundations/best-practices/ui-elements/tables/overview-table-personalization.md#page-top) (guidelines)
- [View Settings Dialog](view-settings-dialog.md#page-top) (guidelines)
- [Table Personalization Dialog](table-personalization-dialog.md#page-top) (guidelines)

<a id="usage-implementation-1"></a>

#### Implementation

- [P13n Dialog](https://ui5.sap.com/#/entity/sap.m.p13n.Popup/sample/sap.m.sample.p13n.Popup) (SAPUI5 samples)
- [P13n Dialog](https://ui5.sap.com/#/api/sap.m.p13n.Popup) (SAPUI5 API reference)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/p13n-dialog-popup/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/p13n-dialog-popup": {"": "page-top", "p13n-dialog": "page-top", "sapmp13npopup": "page-sapmp13npopup", "usage": "tab-usage", "intro": "usage-intro", "dialog-buttons-within-the-toolbar": "usage-dialog-buttons-within-the-toolbar", "use-the-p13n-dialog-if": "usage-use-the-p13n-dialog-if", "do-not-use-the-p13n-dialog-if": "usage-do-not-use-the-p13n-dialog-if", "responsiveness": "usage-responsiveness", "components": "usage-components", "behavior-and-interaction": "usage-behavior-and-interaction", "sort": "usage-sort", "filter": "usage-filter", "filter-criterion": "usage-filter-criterion", "define-conditions": "usage-define-conditions", "available-operators": "usage-available-operators", "value": "usage-value", "columns": "usage-columns", "showhide": "usage-showhide", "reorder": "usage-reorder", "search": "usage-search", "filters-icon": "usage-filters-icon", "group": "usage-group", "chart": "usage-chart", "dimensions": "usage-dimensions", "measures": "usage-measures", "reorder-1": "usage-reorder-1", "resources": "usage-resources", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/p13n-dialog-popup/usage": {"": "tab-usage", "intro": "usage-intro", "dialog-buttons-within-the-toolbar": "usage-dialog-buttons-within-the-toolbar", "usage": "usage-usage", "use-the-p13n-dialog-if": "usage-use-the-p13n-dialog-if", "do-not-use-the-p13n-dialog-if": "usage-do-not-use-the-p13n-dialog-if", "responsiveness": "usage-responsiveness", "components": "usage-components", "behavior-and-interaction": "usage-behavior-and-interaction", "sort": "usage-sort", "filter": "usage-filter", "filter-criterion": "usage-filter-criterion", "define-conditions": "usage-define-conditions", "available-operators": "usage-available-operators", "value": "usage-value", "columns": "usage-columns", "showhide": "usage-showhide", "reorder": "usage-reorder", "search": "usage-search", "filters-icon": "usage-filters-icon", "group": "usage-group", "chart": "usage-chart", "dimensions": "usage-dimensions", "measures": "usage-measures", "reorder-1": "usage-reorder-1", "resources": "usage-resources", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}} -->
