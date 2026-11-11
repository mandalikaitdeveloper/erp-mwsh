# Filter Bar

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/filter-bar)

The filter bar lets users set criteria to limit the data loaded and displayed in a table.

<a id="page-sapuicompfilterbarfilterbar"></a>

#### sap.ui.comp.filterbar.FilterBar

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/filter-bar/usage)

<a id="usage-intro"></a>

## Intro

The filter bar lets users set criteria to limit the data loaded and displayed in a table. It is part of the [list report](../page-types/floorplans/list-report-floorplan-sap-fiori-element.md#page-top) and the [overview page](../page-types/floorplans/overview-page.md#page-top), and is also available as an alternative layout to the visual filter bar in the [analytical list page](../page-types/floorplans/analytical-list-page.md#usage-layout-variants).

It is made up of input controls that filter objects according to various criteria, such as status or date. Users can [adapt](filter-bar.md#usage-adapt-filters-dialog) the filter bar, for example, by showing and hiding input controls or changing their order. They can also store the current set of filter criteria in a [view](variant-management.md#page-top).

The filter bar is displayed in the header area of a [list report](../page-types/floorplans/list-report-floorplan-sap-fiori-element.md#page-top), [overview page,](../page-types/floorplans/overview-page.md#page-top) or [analytical list page](../page-types/floorplans/analytical-list-page.md#page-top). Because these floorplans are based on the [dynamic page layout](../page-types/page-layouts/dynamic-page-layout.md#page-top), the expand and collapse header functions are available.

<a id="usage-when-to-use"></a>

## When to Use

The filter bar is always part of the list report and overview page.

Do not use the filter bar:

- In a table in an object page section. Use the filter in the *[View Settings](view-settings-dialog.md#page-top)* dialog instead.
- In a wizard.
- In a simple list. Use the [search](search.md#page-top) instead.

<a id="usage-filter-bar-components"></a>

## Filter Bar Components

<a id="usage-expanded-filter-bar"></a>

### Expanded Filter Bar

The expanded filter bar consists of:

1. Views (optional)
2. Basic [search](search.md#page-top) field (optional)
3. [Filter input controls](filter-bar.md#usage-filter-input-controls)
4. *Go* button (only for [manual update mode](filter-bar.md#usage-behavior-and-interaction))
5. [*Adapt Filters* button](filter-bar.md#usage-adapt-filters-dialog)

![Expanded filter bar](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/filter-bar/media_12b68c14049ccf66ad492b9c85053a3e2594d94a1.png?width=750&format=png&optimize=medium)

*Expanded filter bar*

[Views](variant-management.md#page-top) **(1)** store the settings for the filter bar, including the values of filter input controls, the fields visible in the filter bar, and their order.

You can also use the filter bar without view management. In this case, display a page title instead.

If the [basic search field](search.md#page-top) **(2)** is available, it is displayed first. It allows users to filter the results with a given keyword. Unlike the other input control fields, the basic search field has a placeholder text instead of a label.

The [filter input controls](filter-bar.md#usage-filter-input-controls) **(3)** are arranged in a horizontal, linear layout, with a label above them. An asterisk next to the filter label indicates the filter is mandatory.

If the browser window size is reduced or filter input controls exceed the available width, they wrap to the next line. The height of the expanded filter bar is not limited and adjusts to accommodate the visible filters. The size of the widest input control is inherited by all other filters to ensure visual cohesion.

The *Go* button **(4)** triggers the search for the manual update mode. Alternatively, you can offer the live update mode where the table results are updated each time the user changes an input control value. For more information, see [Behavior and Interaction](filter-bar.md#usage-behavior-and-interaction).

In most cases, only a subset of all available filters is visible in the filter bar. Users can control the visibility and order of the filters and assign values to them in the [*Adapt Filter* s dialog](filter-bar.md#usage-adapt-filters-dialog) **(5)**.

Next to *Adapt Filters*, the number of active filters is displayed in parentheses. A filter is active when a value is assigned to it either in the filter bar or the *Adapt Filters* dialog. **Note** that a filter can be active, but not visible in the filter bar.

<a id="usage-collapsed-filter-bar"></a>

### Collapsed Filter Bar

The collapsed filter bar takes up very little space, leaving most of the screen to display the results.

![Collapsed filter bar](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/filter-bar/media_1d9aed050649551737921663bac71d4cad687396d.png?width=750&format=png&optimize=medium)

*Collapsed filter bar*

It shows a summary of the filters currently applied:

- Either *1 filter active:* or *\<n\> filters active:*, where “n” stands for the number of applied filters.
- A comma-separated list of the currently applied filters for up to five filters. If there are more, an ellipsis (…) shows at the end of the string.

If no filters have been applied, the summary text is: *No filters active*

<a id="usage-adapt-filters-dialog"></a>

### “Adapt Filters” Dialog

Users can manage all the available filters in the *Adapt Filters* dialog, including their visibility and order in the filter bar and the values of filters both visible and not visible in the filter bar.

![Adapt Filters dialog \- list view, hidden values](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/filter-bar/media_10febb38b85f3019b6c0ee4eb2968871b7b279abf.png?width=750&format=png&optimize=medium)

*Adapt Filters dialog \- list view, hidden values*

The *Adapt Filters* dialog consists of:

1. Select control and search
2. *Show Values*/*Hide Values* toggle
3. List or group view
4. Mandatory and optional filters
5. Footer bar buttons
6. Arrows to move the filter up and down
7. Active filter with assigned value

When opened, the dialog displays all the available filters in the *Hide Values* view with the *List* view.

The selected filters are visible in the filter bar and displayed in the same order as in the filter bar.

<a id="usage-searching-and-displaying-filters-in-the-dialog"></a>

#### Searching and Displaying Filters in the Dialog

To find filters **(1)**, users can search for them by name or use the select control to limit the filters displayed in the dialog to certain filter types, such as visible, active, or mandatory.

Mandatory filters have an asterisk next to their label **(4)**. They must have values for the search to return results. Users can set the values either in the filter bar or the *Adapt Filters* dialog.

In the dialog, when a mandatory filter has:

- No value assigned, its checkbox is automatically selected and cannot be deselected.
- A value assigned, the users can deselect it to remove the filter from the filter bar.

In the dialog, users can display the filters:

- With or without the filter values **(2)**.

When the values are hidden, a visual indicator **(7)** flags the active filters.

- In the list or group view **(3)**.

The group view shows the filters according to group. The first group is called *Basic* and contains the filters for the standard view that you design to ship with the app. You can design additional views to ship with the app, but no additional groups are created for these views.

<a id="usage-displaying-filters-in-the-filter-bar"></a>

#### Displaying Filters in the Filter Bar

All the views in the dialog allow users to select filters to be visible in the filter bar.

In the *Hide Values* view with the *List view*, users can reorder the selected filters with the arrows **(6)**.

In the *Adapt Filters* footer bar **(5)**:

- *OK* applies changes and closes the dialog.
- *Cancel* closes the dialog without applying changes.

<a id="usage-resetting-filters"></a>

#### Resetting Filters

In the header area, *Reset* **(8)** (optional) restores the selected filters and filter values to the ones in the current view. Before the filters are reset, the user gets a warning because the reset applies immediately to the filter bar, even though the dialog stays open. Clicking *Cancel* in the footer bar does not reverse the reset action.

![Adapt Filters dialog \- list view, values shown](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/filter-bar/media_119665c8d6bcadb6a06ac2c21c52ec68f7fbd2d0a.png?width=750&format=png&optimize=medium)

*Adapt Filters dialog \- list view, values shown*

![Adapt Filters dialog \- grouped view, hidden values](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/filter-bar/media_141e7f26930143af5fd80df627ab839438a34c81b.png?width=750&format=png&optimize=medium)

*Adapt Filters dialog \- grouped view, hidden values*

![Adapt Filters dialog \- grouped view, values shown](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/filter-bar/media_15506e40b4bff3457c6234cf2c82b0d8cd7821eee.png?width=750&format=png&optimize=medium)

*Adapt Filters dialog \- grouped view, values shown*

<a id="usage-filter-input-controls"></a>

### Filter Input Controls

To prevent unnecessary complexity in the filter bar, pick the simplest input control that works for your use case, as recommended below:

\<div\> \<div\>For\</div\> \<div\>Use\</div\> \</div\> \<div\> \<div\>A predefined list for single or multiple selection\</div\> \<div\>The \<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Fselect%2F"\>select control\</a\> or \<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Fcombo-box%2F"\>combo box control\</a\>\</div\> \</div\> \<div\> \<div\>Temporal information\</div\> \<div\>The \<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Fdate-picker%2F"\>date picker\</a\> or \<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Fdate-range-selection%2F"\>date range selector\</a\>\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Fmultiinput%2F"\>Multi-input fields\</a\>\</div\> \<div\>Suggestions to help the user enter a valid value\</div\> \</div\>

For a comprehensive overview of when to use which input field, see [Which Selection Control Should I Use?](../foundations/best-practices/ui-elements/which-selection-control-to-use.md#page-top)

Use the [value help control](value-help-dialog.md#page-top) only as a last resort. It is especially beneficial if you want to offer an advanced function for selecting single or multiple items either inline (by entering text) or by means of a dialog.

hint

For development information, see [Data Types](smart-filter-bar-annotations.md) for the smart filter bar.

For more information on the selection controls, see:

- [Input](input-field.md#page-top)
- [Select](select.md#page-top)
- [Combo box](combo-box.md#page-top)
- [Multi-combo box](multi-combobox.md#page-top)
- [Multi-input](multiinput.md#page-top)
- [Value help](value-help-dialog.md#page-top)
- [Date picker](date-picker.md#page-top)
- [Date range selection](date-range-selection.md#page-top)
- [Date/time picker](datetime-picker.md#page-top)
- [Rating indicator](rating-indicator.md#page-top)

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

In the **live update mode**, the search results are updated each time the user changes the value of an input control or the search field. A *Go* button is not necessary.

As the user types in the search field, the search is triggered with the entry of each character. The table is updated with the results that match all the filter values and include the search term.

In the **manual update mode**, the search results are updated only when the users click *Go* or press **Enter** on their keyboard.

For **both update modes**, when selection is enabled for the table, make sure the update resets or “forgets” previously selected table items by asking the application developers to set the table property [rememberSelections](responsive-table.md#usage-properties) to “false.”

<a id="usage-responsiveness"></a>

## Responsiveness

The name of the view or title is always visible.

The filter area (basic search field, input controls, optional *Go* button, *Adapt Filters* dialog) varies:

- Desktop: Expanded or collapsed by default
- Tablet: Collapsed by default
- Phone: Not displayed. Accessible through filter dialog.

<a id="usage-examples"></a>

## Examples

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/filter-bar/media_130f4b52c9586afcc1b6b4512f5cfb32d9714fe43.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/filter-bar/media_128cd418fb25a9137dfbabbfa2800ac36de285adb.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/filter-bar/media_119f5bddf8f1710123bc91dd846592753e96fa1bc.png?width=750&format=png&optimize=medium)

<a id="usage-top-tips"></a>

## Top Tips

<a id="usage-filter-bar"></a>

### Filter Bar

Always provide a set of predefined default filters to deliver with the app (*Basic* group in the *[Apply Filters](filter-bar.md#usage-adapt-filters-dialog)* dialog). Include filters that are:

- Mandatory / crucial for the use case
- Frequently used
- Vital for reducing the number of items in the list

Users can set filters from the *Basic* group not to display in the filter bar, but cannot remove them from the *Adapt Filters* dialog.

<a id="usage-filter-input-controls-1"></a>

### Filter Input Controls

- Use the basic search field to provide a keyword search. Do not show a search field in the table toolbar.
- Pick the simplest selection control that works for your use case. See [When to Use which Selection Control?](../foundations/best-practices/ui-elements/which-selection-control-to-use.md#page-top)
- For temporal filters, use the [date picker](date-picker.md#page-top) or [date range selector](date-range-selection.md#page-top).
- To help the user enter a valid value for [multi-input fields](multiinput.md#page-top), enable suggestions.

<a id="usage-preset-filter-values"></a>

### Preset Filter Values

- Provide meaningful default values for as many filters as possible to prevent unnecessary data from loading. This is particularly important when the application has large data sets.\
  **Example:**\
  A default value for date ranges should reflect the time frame the user would normally apply.
- For list reports and overview pages, preset values for mandatory filters to prevent error messages when the page loads.

<a id="usage-update-mode"></a>

### Update Mode

- Whenever possible, use the live update mode because it is more convenient for the user.
- Consider the manual update mode only in cases where:

  - The volume of unfiltered data to load would be excessively high.
  - The users need to enter multiple filter values to display results they can work with.

<a id="usage-related-links"></a>

## Related Links

<a id="usage-elements-and-controls-1"></a>

#### Elements and Controls

- [Smart Filter Bar](smart-filter-bar-annotations.md#page-top) (guidelines)
- [Views](variant-management.md#page-top) (guidelines)

<a id="usage-implementation-1"></a>

#### Implementation

- [Filter Bar](https://ui5.sap.com/#/entity/sap.ui.comp.filterbar.FilterBar) (SAPUI5 samples)
- [Filter Bar](https://ui5.sap.com/#/api/sap.ui.comp.filterbar.FilterBar) (SAPUI5 API reference)
- [Smart Filter Bar](https://ui5.sap.com/#/entity/sap.ui.comp.smartfilterbar.SmartFilterBar) (SAPUI5 samples)
- [Smart Filter Bar](https://ui5.sap.com/#/api/sap.ui.comp.smartfilterbar.SmartFilterBar) (SAPUI5 API reference)
- [Filter Item](https://ui5.sap.com/#/api/sap.ui.comp.filterbar.FilterItem) (SAPUI5 API reference)
- [Filter Group Item](https://ui5.sap.com/#/api/sap.ui.comp.filterbar.FilterGroupItem) (SAPUI5 API reference)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/filter-bar/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/filter-bar": {"": "page-top", "filter-bar": "page-top", "sapuicompfilterbarfilterbar": "page-sapuicompfilterbarfilterbar", "usage": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "filter-bar-components": "usage-filter-bar-components", "expanded-filter-bar": "usage-expanded-filter-bar", "collapsed-filter-bar": "usage-collapsed-filter-bar", "adapt-filters-dialog": "usage-adapt-filters-dialog", "searching-and-displaying-filters-in-the-dialog": "usage-searching-and-displaying-filters-in-the-dialog", "displaying-filters-in-the-filter-bar": "usage-displaying-filters-in-the-filter-bar", "resetting-filters": "usage-resetting-filters", "filter-input-controls": "usage-filter-input-controls", "behavior-and-interaction": "usage-behavior-and-interaction", "responsiveness": "usage-responsiveness", "examples": "usage-examples", "top-tips": "usage-top-tips", "filter-input-controls-1": "usage-filter-input-controls-1", "preset-filter-values": "usage-preset-filter-values", "update-mode": "usage-update-mode", "related-links": "usage-related-links", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/filter-bar/usage": {"": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "filter-bar-components": "usage-filter-bar-components", "expanded-filter-bar": "usage-expanded-filter-bar", "collapsed-filter-bar": "usage-collapsed-filter-bar", "adapt-filters-dialog": "usage-adapt-filters-dialog", "searching-and-displaying-filters-in-the-dialog": "usage-searching-and-displaying-filters-in-the-dialog", "displaying-filters-in-the-filter-bar": "usage-displaying-filters-in-the-filter-bar", "resetting-filters": "usage-resetting-filters", "filter-input-controls": "usage-filter-input-controls", "behavior-and-interaction": "usage-behavior-and-interaction", "responsiveness": "usage-responsiveness", "examples": "usage-examples", "top-tips": "usage-top-tips", "filter-bar": "usage-filter-bar", "filter-input-controls-1": "usage-filter-input-controls-1", "preset-filter-values": "usage-preset-filter-values", "update-mode": "usage-update-mode", "related-links": "usage-related-links", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}} -->
