# View Settings Dialog

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/view-settings-dialog)

The view settings dialog helps users to sort, filter, or group data within a list or a table.

<a id="page-sapmviewsettingsdialog"></a>

#### sap.m.ViewSettingsDialog

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/view-settings-dialog/usage)

<a id="usage-intro"></a>

## Intro

The view settings dialog helps users to sort, filter, or group data within a [list](list-overview.md#page-top) or a [table](../foundations/best-practices/ui-elements/tables/table-overview.md#page-top). The dialog is triggered by icon [buttons](button.md#page-top) in the [table toolbar](table-bar.md#page-top).

<a id="usage-usage"></a>

## Usage

We recommend making each feature (sort, filter, group) available as a separate button in the table toolbar (see [Button Placement](view-settings-dialog.md#usage-button-placement) below). Each button then triggers a separate dialog. If specifically required, you can combine the dialogs into one with a segmented button acting as tabs to switch between the sort, filter and group options. Note: In a combined dialog, the *Reset* button **resets all tabs**.

<a id="usage-use-the-view-settings-dialog-if"></a>

### Use the view settings dialog if:

- Users need to sort line items in a manageable list or table (up to about 20 columns).
- You need to offer custom filter settings in a manageable list or table (up to about 20 columns).
- Users need to group line items in a manageable list or table (up to about 20 columns).

<a id="usage-do-not-use-the-view-settings-dialog-if"></a>

### Do not use the view settings dialog if:

- You have complex tables (more than about 20 columns).
- Users need to rearrange columns within the table. Use the [table personalization dialog](table-personalization-dialog.md#page-top) instead.
- Users need very specific sort, filter, or column sorting options within complex tables. Use the [P13n dialog](p13n-dialog-popup.md#page-top) instead.

<a id="usage-button-placement"></a>

### Button Placement

Use distinct icon buttons for the sort, filter, and group settings. Place the icons in the following order: :icon-sort*(Sort)*, :icon-filter*(Filter)*, :icon-group-2*(Group)*.

Do not place *Sort*, *Filter*, or *Group* buttons in the footer toolbar if they refer to a table.

For more information about the button placement, see [Sort, Filter, Group (Generic)](table-bar.md) in the table toolbar article.

<a id="usage-sort-group-and-filter-a-list"></a>

### Sort, Group, and Filter a List

You can also offer the view setting features for a list.

<a id="usage-responsiveness"></a>

## Responsiveness

The [popover dialog](dialog.md#page-top) appears as a modal window on desktop and tablet screen sizes, but uses the full screen on smartphones.

The view settings dialog is a composite control that consists of a modal [dialog](dialog.md#page-top) with a maximum of three tabs with lists of attributes. Each helps the user to either sort, filter, or group a table or list. If the use case requires only a sort feature, for example, you can hide the filter and group tabs.

![The dialog is triggered by one of the icon buttons in the table header](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/view-settings-dialog/media_18ac0065e367d3ffa15c71931aba77594965c8a3a.png?width=750&format=png&optimize=medium)

*The dialog is triggered by one of the icon buttons in the table header*

![View settings dialog \- Size S](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/view-settings-dialog/media_1825e873802e1373746dcfc06e841c40936732e0d.png?width=750&format=png&optimize=medium)

*View settings dialog \- Size S*

![View settings dialog \- Size M](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/view-settings-dialog/media_1c2bf37732b918d50803ee6da1a956ad926205467.png?width=750&format=png&optimize=medium)

*View settings dialog \- Size M*

![View settings dialog \- Size L](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/view-settings-dialog/media_1d759da6a36a14db4efc26e08381597b9b91d9f8e.png?width=750&format=png&optimize=medium)

*View settings dialog \- Size L*

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

The sort, filter, and group features can all be applied to a [table](../foundations/best-practices/ui-elements/tables/table-overview.md#page-top) simultaneously.

<a id="usage-sort"></a>

### Sort

The sort dialog shows two groups of sort settings. The first group offers general *Ascending* and *Descending* sort options. The second group offers attributes that fit the use case, such as *Product*, *Supplier*, *Weight*, or *Price*. The attributes can match the table columns, but because a table column can also contain several data points, such as “Name” and “Surname”, the attributes allow an attribute to be shown for each data point.

Users can select attributes using the radio buttons. Clicking *OK* closes the dialog and shows the table items in the selected order.

If a combined dialog is used, the first tab is the sort feature.

![View settings dialog \- Sort](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/view-settings-dialog/media_16fb5486fe1a7f886c8e2796a79e8d20d7845ac97.png?width=750&format=png&optimize=medium)

*View settings dialog \- Sort*

<a id="usage-filter"></a>

### Filter

The filter dialog can offer a single filter selection list, a multi-filter selection list, or a category list. The category list provides an overview, and allows the user to drill down to detailed filter selection lists.

In a combined view settings dialog, filtering is on the second tab.

<a id="usage-filter-selection-list--single-selection"></a>

#### Filter Selection List – Single Selection

The dialog offers one selection list with radio buttons to select a filter. This list is useful for offering a list of preconfigured filters for a specific use, such as “Products with numbers ‘starting between 100 and 200’ with status ‘in stock’ and color ‘green’”.

<a id="usage-filter-selection-list--multi-selection"></a>

#### Filter Selection List – Multi-Selection

You can also offer a multi-selection list. For example, a user might want to show all open items for both “Company A” and “Company D”.

<a id="usage-show-selected-only"></a>

#### Show Selected Only

If the user clicks the :icon-multi-select button (*Show Selected Only*), only the selected filters are shown (for example, “Company A” and “Company D”). Clicking the button again shows all of the available filter values.

![Multiple filters selected](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/view-settings-dialog/media_181033eff37e6507211fd105ac9c1c7926821d92c.png?width=750&format=png&optimize=medium)

*Multiple filters selected*

![Multiple filters with 'Show Selected Only' option active \- only selected filters are shown](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/view-settings-dialog/media_19819eded748933bcafed59935873f60fc658ec53.png?width=750&format=png&optimize=medium)

*Multiple filters with 'Show Selected Only' option active \- only selected filters are shown*

<a id="usage-category-list"></a>

#### Category List

The filter dialog shows a single list of general filter categories depending on the use case, like *Price* or *Height*. The user chooses a category by clicking the list item, such as *Price*. As this is a simple drilldown, these categories do not have radio buttons. The follow-on dialog shows a list of optional filter settings in the *Price* category. These filters, such as *Less than 100*, depend on the use case. The user chooses a specific filter setting by selecting one of the radio buttons offered in this list. Clicking *OK* closes the dialog and shows the table items filtered by the selected attribute. The infobar shows which filter has been set.

*Example: Filter Dialog with Category List*

![1\) Select a category](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/view-settings-dialog/media_119c78add352c40063c3f41971a98d666e7c7b5ea.png?width=750&format=png&optimize=medium)

*1\) Select a category*

![2\) Option to refine filters for the selected category (here: 'Weight')](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/view-settings-dialog/media_166c52702faa3856243b280290f38081d48991608.png?width=750&format=png&optimize=medium)

*2\) Option to refine filters for the selected category (here: 'Weight')*

![3\) Infobar showing the filter setting for a table view filtered by 'Weight'](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/view-settings-dialog/media_172f045db7b91b13b6d9e30e95007fa6c43ebd192.png?width=750&format=png&optimize=medium)

*3\) Infobar showing the filter setting for a table view filtered by 'Weight'*

<a id="usage-free-form-apps"></a>

#### Free-Form Apps

You can also customize your own filter UIs, for example, to support date picking.

<a id="usage-filter-values"></a>

#### Filter Values

Filters can correspond to single values as well as groups, such as “\<100.00 EUR”.

<a id="usage-filter-reset"></a>

#### Filter Reset

The *Reset* button on the filter tab resets all filter settings.

<a id="usage-removing-filters"></a>

#### Removing Filters

In single selection lists, offer a *Not Filtered* option. This enables users to remove existing filters.

<a id="usage-group"></a>

### Group

The group dialog shows two groups of attributes. The first group offers a general *Ascending* or *Descending* order, which allows the user to select the order in which the defined groups appear. The second group offers attributes that fit the use case, such as *Type* or *Supplier*.

You can also offer an attribute like *Price* to group data in a [table](../foundations/best-practices/ui-elements/tables/table-overview.md#page-top).

Users can choose attributes using radio buttons or checkboxes. Clicking *OK* closes the dialog and shows the table with items grouped below headers.

In a combined view settings dialog, the group feature is the third tab.

![Dialog for choosing an attribute from the group tab](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/view-settings-dialog/media_12ec5986f85ac5cf69c3d10312feeecd63be3530b.png?width=750&format=png&optimize=medium)

*Dialog for choosing an attribute from the group tab*

![Table view grouped by supplier – Group headers divide the list](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/view-settings-dialog/media_14cf30d888971db4c931fc895e5c345816e63e5eb.png?width=750&format=png&optimize=medium)

*Table view grouped by supplier – Group headers divide the list*

<a id="usage-naming-group-headers"></a>

#### Naming Group Headers

Be sure to name the group headers as follows: **\<Category Name\>: \<Value/Range\>**

Examples:

- *Category: Accessories*
- *Supplier: Red Point Stores*.

<a id="usage-guidelines"></a>

## Guidelines

On the table toolbar, use different buttons for each function (sort, filter, group). With each button, open the *View Settings* dialog with just the corresponding tab.

If possible, give users the option not to filter or group. For sorting, this is only necessary if the use case calls for an unsorted list. In all three cases, show this option as the first entry in the list of criteria (remember to include the brackets):

- *(Not Sorted)*
- *(Not Filtered)*
- *(Not Grouped)*

<a id="usage-resources"></a>

## Resources

<a id="usage-elements-and-controls"></a>

#### Elements and Controls

- [Table Overview](../foundations/best-practices/ui-elements/tables/table-overview.md#page-top) (guidelines)
- [Table Toolbar](table-bar.md#page-top) (guidelines)
- [Table Personalization](table-personalization-dialog.md#page-top) (guidelines)
- [P13n Dialog](p13n-dialog-popup.md#page-top) (guidelines)

<a id="usage-implementation"></a>

#### Implementation

- [Table View Settings](https://ui5.sap.com/#/entity/sap.m.ViewSettingsDialog/about) (SAPUI5 samples)
- [Table View Settings](https://ui5.sap.com/#/api/sap.m.ViewSettingsDialog.html) (SAPUI5 API reference)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/view-settings-dialog/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/view-settings-dialog": {"": "page-top", "view-settings-dialog": "page-top", "sapmviewsettingsdialog": "page-sapmviewsettingsdialog", "usage": "tab-usage", "intro": "usage-intro", "use-the-view-settings-dialog-if": "usage-use-the-view-settings-dialog-if", "do-not-use-the-view-settings-dialog-if": "usage-do-not-use-the-view-settings-dialog-if", "button-placement": "usage-button-placement", "sort-group-and-filter-a-list": "usage-sort-group-and-filter-a-list", "responsiveness": "usage-responsiveness", "behavior-and-interaction": "usage-behavior-and-interaction", "sort": "usage-sort", "filter": "usage-filter", "filter-selection-list--single-selection": "usage-filter-selection-list--single-selection", "filter-selection-list--multi-selection": "usage-filter-selection-list--multi-selection", "show-selected-only": "usage-show-selected-only", "category-list": "usage-category-list", "free-form-apps": "usage-free-form-apps", "filter-values": "usage-filter-values", "filter-reset": "usage-filter-reset", "removing-filters": "usage-removing-filters", "group": "usage-group", "naming-group-headers": "usage-naming-group-headers", "guidelines": "usage-guidelines", "resources": "usage-resources", "elements-and-controls": "usage-elements-and-controls", "implementation": "usage-implementation"}, "/design-system/fiori-design-web/v1-154/ui-elements/view-settings-dialog/usage": {"": "tab-usage", "intro": "usage-intro", "usage": "usage-usage", "use-the-view-settings-dialog-if": "usage-use-the-view-settings-dialog-if", "do-not-use-the-view-settings-dialog-if": "usage-do-not-use-the-view-settings-dialog-if", "button-placement": "usage-button-placement", "sort-group-and-filter-a-list": "usage-sort-group-and-filter-a-list", "responsiveness": "usage-responsiveness", "behavior-and-interaction": "usage-behavior-and-interaction", "sort": "usage-sort", "filter": "usage-filter", "filter-selection-list--single-selection": "usage-filter-selection-list--single-selection", "filter-selection-list--multi-selection": "usage-filter-selection-list--multi-selection", "show-selected-only": "usage-show-selected-only", "category-list": "usage-category-list", "free-form-apps": "usage-free-form-apps", "filter-values": "usage-filter-values", "filter-reset": "usage-filter-reset", "removing-filters": "usage-removing-filters", "group": "usage-group", "naming-group-headers": "usage-naming-group-headers", "guidelines": "usage-guidelines", "resources": "usage-resources", "elements-and-controls": "usage-elements-and-controls", "implementation": "usage-implementation"}} -->
