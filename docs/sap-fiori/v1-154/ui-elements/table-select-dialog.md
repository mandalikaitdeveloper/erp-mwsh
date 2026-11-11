# Table Select Dialog

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/table-select-dialog)

Table select is a commonly-used dialog that helps users to make a selection from a comprehensive table containing multiple attributes or values.

<a id="page-sapmtableselectdialog"></a>

#### sap.m.TableSelectDialog

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/table-select-dialog/usage)

<a id="usage-intro"></a>

## Intro

Table select is a commonly-used dialog that helps users to make a selection from a comprehensive table containing multiple attributes or values. With the dialog, users are also able to access additional information about the objects in the table without needing to select them first.

The dialog provides a [responsive table](responsive-table.md#page-top) layout with additional search, filter, and selection functionalities in the header. A footer toolbar provides actions for canceling or confirming the process.

<a id="usage-usage"></a>

## Usage

<a id="usage-use-the-table-select-dialog-if"></a>

### Use the table select dialog if:

- You need to help users select one or more items from a comprehensive list that contains multiple attributes or values.

<a id="usage-do-not-use-the-table-select-dialog-if"></a>

### Do not use the table select dialog if:

- You need to help users pick one item from a predefined set of options that contains only one value. In this case, use the [dropdown box](select.md#page-top) instead.
- You need to help users with query-based range selection and enhanced filter options. In this case, use the [value help dialog](value-help-dialog.md#page-top) instead.
- Your use case requires tabs, filters, or actions in a select dialog.In this case, use a [standard dialog](dialog.md#page-top) instead.
- Your use case only requires filtering without selection. In this case, use the [filter toolbar](filter-bar.md#page-top) instead.

information

For more information on which selection control to choose, see the [selection control overview](../foundations/best-practices/ui-elements/which-selection-control-to-use.md).

<a id="usage-responsiveness"></a>

## Responsiveness

The table inside the table select dialog behaves like the [responsive table](responsive-table.md#page-top). On smaller screens, the columns wrap and build a list that shows all the information. All other elements in the control are also responsive.

![On bigger screens, the table select dialog also provides columns](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/table-select-dialog/media_1429c80d6a6fc0224079b28b3d48696966ec64bea.png?width=750&format=png&optimize=medium)

*On bigger screens, the table select dialog also provides columns*

![The table in the dialog is responsive and wraps on smaller screens to show a list](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/table-select-dialog/media_1cd2b97ee0470029314d77178fbd8acd7b2bdc7e3.png?width=750&format=png&optimize=medium)

*The table in the dialog is responsive and wraps on smaller screens to show a list*

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

The table select dialog can be called up from any control. The trigger is usually a button with a selection icon in an [input field](input-field.md#page-top), or an *Add* button in a [toolbar](toolbar-overview.md#page-top).

<a id="usage-triggers"></a>

### Triggers

<a id="usage-input-trigger"></a>

#### Input Trigger

This trigger can be useful if users need to select, for example, one customer from a large customer register.

![Example of a trigger: the selection icon in the input field](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/table-select-dialog/media_18a6b89c50f1ccb7f8ca58543a5b90b5e617dd199.png?width=750&format=png&optimize=medium)

*Example of a trigger: the selection icon in the input field*

<a id="usage-add-button"></a>

#### “Add” Button

This trigger can be useful if users need to add an item to a list. For example, the dialog could help users select the product from a large product catalog. Clicking *Select* in the footer toolbar of the dialog adds the selected products to the list.

<a id="usage-clear-button"></a>

#### “Clear” Button

The *Clear* button allows users to clear all the selected items.

![Example of a trigger: 'Add' button in a table](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/table-select-dialog/media_16c44829465ea69bd29ac328cd1214ba6b44ed6ed.png?width=750&format=png&optimize=medium)

*Example of a trigger: 'Add' button in a table*

<a id="usage-sticky-header"></a>

### Sticky Header

The column headers and info toolbar in the table select dialog are “sticky”, which means that they stay fixed on top when scrolling (sap.m.Table, property: sticky).

information

The “sticky” feature has some browser limitations, and is not supported in Internet Explorer and in Microsoft Edge versions older than 41\. In these browsers, the headers of the table select dialog will not be sticky.

![Example of sticky headers](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/table-select-dialog/media_12fb79f8f2f9b485c746894e4e619552ce9aaf063.png?width=750&format=png&optimize=medium)

*Example of sticky headers*

<a id="usage-single-select"></a>

### Single Select

The single-select version does not need a *Select* button in the footer toolbar because the selected entry is taken over and closed as soon as a user selects an item from the table. If applicable, the entry is displayed in the field from which the dialog was triggered. Alternatively, a [toast message](message-toast.md#page-top) can be shown if necessary.

<a id="usage-multi-select"></a>

### Multi-Select

The multi-select version of the table select dialog provides checkboxes for users to choose multiple items. The blue infobar above the table indicates the number of selected items. The selection is taken over when the user closes the dialog via the *Select* button in the footer toolbar. Clicking *Cancel* closes the dialog without taking over the selected values.

<a id="usage-remembering-selections"></a>

### Remembering Selections

If selections need to be memorized in order to help users make corrections, you can set the RememberSelections property to *true*. This restores the selection to the state it was in when the dialog was last opened as soon as users exit the dialog via *Select* or *Cancel*. The interaction flow of the RememberSelections property is shown and explained in the [select dialog](select-dialog.md#page-top) article.

<a id="usage-grouping"></a>

### Grouping

The list can also be displayed as grouped. Group headers divide the table into segments. A pregrouped table is useful for tables with many entries, which can be sorted by a single attribute.

![Table select dialog with group headers](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/table-select-dialog/media_1cd2b97ee0470029314d77178fbd8acd7b2bdc7e3.png?width=750&format=png&optimize=medium)

*Table select dialog with group headers*

<a id="usage-resize-and-drag-dialog"></a>

### Resize and Drag Dialog

You can allow users to resize and drag the table select dialog by setting the resizable and draggable properties to “true”.

- A resizable dialog makes sense if the items within the dialog can have long names or descriptions.
- A draggable dialog allows users to see the app content behind the dialog.

guideline

Both features are optional. However, if you only need one, always **set both properties to “true”** for consistency reasons.

<a id="usage-guidelines"></a>

## Guidelines

Set the information provided in the table select dialog from top to bottom as follows:

<a id="usage-dialog-header"></a>

### Dialog Header

Use the following format for the dialog header:

- For single selection: Select \[Business Object\]\
  Example: *Select Product*
- For multiple selection: Select \[Business Objects\]\
  Example: *Select Products.*

<a id="usage-search"></a>

### Search

The first interactive element in the dialog is a standard search field. Two types of search behavior are available:

- A **live search**, also known as “search-as-you-type,” which is triggered by each character that the user enters or deletes.
- A **manual search**, which is triggered explicitly after the user enters text in the search field and clicks the *Search* icon or presses the ENTER key. As soon as the user hits the *Search* button, a *Delete* icon appears at the end of the input field to delete the keyword and cancel the result list.

App developers need to decide which search to use. **We recommend implementing the live search whenever possible**. Use the manual search only if the amount of data is too large and if your app would otherwise run into performance issues. For more information, check out the article on [searching](search.md#page-top).

<a id="usage-infobar"></a>

### Infobar

In multi-selection mode, an [infobar](select-dialog.md#page-top) shows the number of selected items. Use the following format:

\[Business Objects\] Selected: \[Number of Items\]\
Example: *Products Selected: 2*

<a id="usage-clear-button-1"></a>

### “Clear” Button

The “Clear” button for clearing all the selected items is optional. By default, the button is **not** shown. To display the button, set the showClearButton property to “true”.

<a id="usage-content"></a>

### Content

The content area provides a table. This behaves like the responsive table, so the columns wrap on smaller screens and display a list.

By default, the table select comes with a growing feature (property: growing \= true). We recommend disabling the growing feature and setting this property to “false”. This ensures that all items in the table are loaded at once, and that the “Items selected” count, the search, and select/deselect features all work properly.

<a id="usage-footer-toolbar"></a>

### Footer Toolbar

In the multi-select version, the footer toolbar contains the *Select* and *Cancel* buttons. *Select* takes over the selection, while *Cancel* resets the selection to the state it was in when the user opened the dialog.

In the single-select version, only provide *Cancel* in the footer toolbar because the dialog takes over the selection as soon as the user chooses one.

<a id="usage-resources"></a>

## Resources

<a id="usage-elements-and-controls"></a>

#### Elements and Controls

- [Select Dialog](select-dialog.md#page-top) (guidelines)

<a id="usage-implementation"></a>

#### Implementation

- [Table Select Dialog](https://ui5.sap.com/#/entity/sap.m.TableSelectDialog) (SAPUI5 samples)
- [Table Select Dialog](https://ui5.sap.com/#/api/sap.m.TableSelectDialog) (SAPUI5 API reference)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/table-select-dialog/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/table-select-dialog": {"": "page-top", "table-select-dialog": "page-top", "sapmtableselectdialog": "page-sapmtableselectdialog", "usage": "tab-usage", "intro": "usage-intro", "use-the-table-select-dialog-if": "usage-use-the-table-select-dialog-if", "do-not-use-the-table-select-dialog-if": "usage-do-not-use-the-table-select-dialog-if", "responsiveness": "usage-responsiveness", "behavior-and-interaction": "usage-behavior-and-interaction", "triggers": "usage-triggers", "input-trigger": "usage-input-trigger", "add-button": "usage-add-button", "clear-button": "usage-clear-button", "sticky-header": "usage-sticky-header", "single-select": "usage-single-select", "multi-select": "usage-multi-select", "remembering-selections": "usage-remembering-selections", "grouping": "usage-grouping", "resize-and-drag-dialog": "usage-resize-and-drag-dialog", "guidelines": "usage-guidelines", "dialog-header": "usage-dialog-header", "search": "usage-search", "infobar": "usage-infobar", "clear-button-1": "usage-clear-button-1", "content": "usage-content", "footer-toolbar": "usage-footer-toolbar", "resources": "usage-resources", "elements-and-controls": "usage-elements-and-controls", "implementation": "usage-implementation"}, "/design-system/fiori-design-web/v1-154/ui-elements/table-select-dialog/usage": {"": "tab-usage", "intro": "usage-intro", "usage": "usage-usage", "use-the-table-select-dialog-if": "usage-use-the-table-select-dialog-if", "do-not-use-the-table-select-dialog-if": "usage-do-not-use-the-table-select-dialog-if", "responsiveness": "usage-responsiveness", "behavior-and-interaction": "usage-behavior-and-interaction", "triggers": "usage-triggers", "input-trigger": "usage-input-trigger", "add-button": "usage-add-button", "clear-button": "usage-clear-button", "sticky-header": "usage-sticky-header", "single-select": "usage-single-select", "multi-select": "usage-multi-select", "remembering-selections": "usage-remembering-selections", "grouping": "usage-grouping", "resize-and-drag-dialog": "usage-resize-and-drag-dialog", "guidelines": "usage-guidelines", "dialog-header": "usage-dialog-header", "search": "usage-search", "infobar": "usage-infobar", "clear-button-1": "usage-clear-button-1", "content": "usage-content", "footer-toolbar": "usage-footer-toolbar", "resources": "usage-resources", "elements-and-controls": "usage-elements-and-controls", "implementation": "usage-implementation"}} -->
