# Table Personalization (Overview)

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/tables/overview-table-personalization)

<a id="page-intro"></a>

## Intro

Table personalization can be used to modify the display and settings of a table.

It is a UI pattern that is used to change one or more of the following attributes:

- Visibility of columns
- Order of columns
- Sorting
- Grouping
- Filtering

Table personalization can be applied to [simple](overview-table-personalization.md) tables (up to about 20 columns) and [complex](overview-table-personalization.md) tables (more than about 20 columns) using different controls.

<a id="page-usage"></a>

## Usage

<a id="page-use-the-view-settings-dialog-if"></a>

### Use the view settings dialog if:

- The user is able to personalize fewer than about 20 columns.
- A combination of sorting, filtering, and grouping is needed.

<a id="page-use-the-table-personalization-dialog-if"></a>

### Use the table personalization dialog if:

- The user is able to personalize fewer than about 20 columns.
- Columns need to be shown/hidden and reordered.

<a id="page-use-the-view-settings-dialog-and-the-table-personalization-dialog-if"></a>

### Use the view settings dialog AND the table personalization dialog if:

- The user wants to personalize fewer than about 20 columns.
- A combination of show/hide and one other function is needed.

<a id="page-use-the-p13n-dialog-if"></a>

### Use the P13n dialog if:

- You are using an [analytical table (ALV)](../../../../ui-elements/analytical-table-alv.md#page-top).
- The user is able to personalize more than about 20 columns.
- Complex queries have to be built for the respective table.

<a id="page-do-not-use-table-personalization-at-all-if"></a>

### Do not use table personalization at all if:

- The table has very few columns and rows.
- A very complex filter is needed. In this case, consider using a [filter bar](../../../../ui-elements/filter-bar.md#page-top) instead of the filter tab.

<a id="page-types"></a>

## Types

<a id="page-simple-table-personalization"></a>

### Simple Table Personalization

<a id="page-table-personalization-dialog"></a>

#### Table Personalization Dialog

All table personalization dialogs are opened via the *Settings* [button](../../../../ui-elements/button.md#page-top) on the right-hand side of the [table toolbar](../../../../ui-elements/table-bar.md#page-top).

The [table personalization dialog](../../../../ui-elements/table-personalization-dialog.md#page-top) can show/hide and reorder columns.

<a id="page-hideshow"></a>

#### Hide/Show

To show or hide columns, the user only needs to select or deselect the [checkboxes](../../../../ui-elements/checkbox.md#page-top) of the respective list item. Alternatively, the user can select all the items at once.

<a id="page-reorder"></a>

#### Reorder

Two [buttons](../../../../ui-elements/button.md#page-top) on the left-hand side enable a selected column to be moved up or down.

The user confirms the dialog to apply the options to the table.

For more information, see [table personalization dialog](../../../../ui-elements/table-personalization-dialog.md#page-top).

![Table personalization dialog](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/tables/media_148972a96b93f46542626688003fc01290f86c781.png?width=750&format=png&optimize=medium)

*Table personalization dialog*

<a id="page-view-settings-dialog"></a>

### View Settings Dialog

The sort, filter, and group features can all be applied to a table simultaneously.

<a id="page-sort"></a>

#### Sort

The first tab in the [view settings dialog](../../../../ui-elements/view-settings-dialog.md#page-top) is the sort feature, which allows the table content to be sorted according to the chosen attribute.

The dialog offers two sort features:

- The first group sorts the table by a general ascending or descending order.
- The second group lets the user choose an attribute that fits either a column or part of a column since there are also columns that contain more than one data point.

<a id="page-filter"></a>

#### Filter

The second tab in the view settings dialog is the filter feature, which can offer a single filter selection list or a category list. The category list provides an overview and guides the user to detailed filter selection lists via drilldown. The options available are single selection, multiselection, a category list, a predefined list, and a custom filter.

<a id="page-group"></a>

#### Group

The third tab in the view settings dialog is the group feature, which also offers two groups of attributes:

- The first group offers a general ascending or descending order that controls the order in which the defined groups appear.
- The second group offers attributes with which to group the corresponding data in the table.

![View settings dialog – Sort tab](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/tables/media_13b6841c51881cd47e01105498bf52fbc58be2cce.png?width=750&format=png&optimize=medium)

*View settings dialog – Sort tab*

![View settings dialog – Filter tab](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/tables/media_128cd72159edc2b9270c045c7ff0f3c86a79355bb.png?width=750&format=png&optimize=medium)

*View settings dialog – Filter tab*

![View settings dialog – Group tab](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/tables/media_1762c1c1236e126a33b79d7eebbc6587ded475ce1.png?width=750&format=png&optimize=medium)

*View settings dialog – Group tab*

<a id="page-complex-table-personalization"></a>

### Complex Table Personalization

<a id="page-p13n-dialog"></a>

#### P13n Dialog

The [P13n Dialog](../../../../ui-elements/p13n-dialog-popup.md#page-top) is the most complex personalization option for tables. It is used if none of the other options are sufficient. Like the view settings dialog, it can combine any of the tabs available. By allowing inclusion and exclusion filters, as well as several group options (for some tables only), it can form more complex queries than the other options.

It can also be used for [smart chart](../../../../ui-elements/smart-chart.md#page-top).

<a id="page-columns"></a>

#### Columns

The P13n dialog offers the most options for changing the table columns that are shown and the order in which they are displayed.

It can show/hide a column and alter the order of the columns.

![Columns tab in the P13n dialog](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/tables/media_10732e6c4546cd27b5d212543b4baa7ef1d791a7f.png?width=750&format=png&optimize=medium)

*Columns tab in the P13n dialog*

<a id="page-sort-1"></a>

#### Sort

It also allows the user to sort the table content according to the columns that are chosen and in a specific order.

For more complex sorting needs, a new line is automatically added as soon as a column is selected.

![P13n dialog – Sort tab](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/tables/media_11ccd91f4bdeeb13138b37eabd03baba148471386.png?width=750&format=png&optimize=medium)

*P13n dialog – Sort tab*

<a id="page-filter-1"></a>

#### Filter

A filter option allows the user to filter the table information according to specific filter criteria, which can be included or excluded in the relevant section of the filter.

Each filter criterion consists of a column, an operator (depending on the data type of the column), and a value by which the selected column is filtered.

For more complex cases, the user can add filters by clicking the *Add* button (*Add Filter*), and remove them by clicking the :icon-decline button (*Remove Filter*) at the end of each filter item.

![P13n dialog – Filter tab](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/tables/media_14056d1fb601d59d4b9b54e6e2d6f65b5956a0ec0.png?width=750&format=png&optimize=medium)

*P13n dialog – Filter tab*

<a id="page-group-1"></a>

#### Group

The *Group* tab enables the user to group the table data by one or more columns.

For more complex grouping scenarios, a new line is automatically added as soon as a column is selected (only available for the [analytical table](../../../../ui-elements/analytical-table-alv.md#page-top)).

![P13n dialog – Group tab](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/tables/media_1fbd9d0cabcbb6309ee69fabc06fad9325eebd208.png?width=750&format=png&optimize=medium)

*P13n dialog – Group tab*

<a id="page-related-links"></a>

## Related Links

<a id="page-elements-and-controls-1"></a>

#### Elements and Controls

- [Table Overview](table-overview.md#page-top) (guidelines)
- [Table Personalization Dialog](../../../../ui-elements/table-personalization-dialog.md#page-top) (guidelines)
- [P13n-Dialog](../../../../ui-elements/p13n-dialog-popup.md#page-top) (guidelines)
- [View Settings Dialog](../../../../ui-elements/view-settings-dialog.md#page-top) (guidelines)

<a id="page-implementation-1"></a>

#### Implementation

- [View Settings Dialog](https://ui5.sap.com/#/entity/sap.m.ViewSettingsDialog) (SAPUI5 samples)
- [P13n Dialog](https://ui5.sap.com/#/entity/sap.m.p13n.Popup/sample/sap.m.sample.p13n.Popup) (SAPUI5 samples)
- [Table Personalization Dialog](https://ui5.sap.com/#/api/sap.m.TablePersoDialog) (SAPUI5 API reference)
- [Table Personalization Provider](https://ui5.sap.com/#/api/sap.m.TablePersoProvider) (SAPUI5 API reference)

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/tables/overview-table-personalization": {"": "page-top", "table-personalization-overview": "page-top", "intro": "page-intro", "usage": "page-usage", "use-the-view-settings-dialog-if": "page-use-the-view-settings-dialog-if", "use-the-table-personalization-dialog-if": "page-use-the-table-personalization-dialog-if", "use-the-view-settings-dialog-and-the-table-personalization-dialog-if": "page-use-the-view-settings-dialog-and-the-table-personalization-dialog-if", "use-the-p13n-dialog-if": "page-use-the-p13n-dialog-if", "do-not-use-table-personalization-at-all-if": "page-do-not-use-table-personalization-at-all-if", "types": "page-types", "simple-table-personalization": "page-simple-table-personalization", "table-personalization-dialog": "page-table-personalization-dialog", "hideshow": "page-hideshow", "reorder": "page-reorder", "view-settings-dialog": "page-view-settings-dialog", "sort": "page-sort", "filter": "page-filter", "group": "page-group", "complex-table-personalization": "page-complex-table-personalization", "p13n-dialog": "page-p13n-dialog", "columns": "page-columns", "sort-1": "page-sort-1", "filter-1": "page-filter-1", "group-1": "page-group-1", "related-links": "page-related-links", "elements-and-controls-1": "page-elements-and-controls-1", "implementation-1": "page-implementation-1"}} -->
