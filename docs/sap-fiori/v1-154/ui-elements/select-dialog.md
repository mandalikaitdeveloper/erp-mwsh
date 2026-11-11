# Select Dialog

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/select-dialog)

The select dialog enables users to select one or more items from a comprehensive list.

<a id="page-sapmselectdialog"></a>

#### sap.m.SelectDialog

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/select-dialog/usage)

<a id="usage-intro"></a>

## Intro

The select dialog enables users to select one or more items from a comprehensive list. The select dialog comes with a list of entries and a search field to filter the list.

A more enhanced dialog for single selection and multiselection is the [value help dialog](value-help-dialog.md#page-top) as it offers range selection and excluding functions.

<a id="usage-usage"></a>

## Usage

<a id="usage-use-the-select-dialog-if"></a>

### Use the select dialog if:

- Users need to select one or more entries from a comprehensive list that contains multiple attributes or values.

<a id="usage-do-not-use-the-select-dialog-if"></a>

### Do not use the select dialog if:

- Users need to pick one item from a predefined set of options that contains one attribute or value only such as languages. In this case, consider using the [combo box](combo-box.md#page-top) or [select](select.md#page-top) instead.
- Your use case requires more enhanced functionalities such as a selection based on ranges. For the selection of values, consider using the [value help dialog](value-help-dialog.md#page-top) instead.
- Your use case requires tabs, filters, or an *Add New* functionality in the select dialog. In this case, use a standard [dialog](dialog.md#page-top) instead.

information

For more information on which selection control to choose, see the [selection control overview](../foundations/best-practices/ui-elements/which-selection-control-to-use.md).

<a id="usage-responsiveness"></a>

## Responsiveness

The display of the select control depends on the device. On phones, the selection list takes up the whole screen. On desktop and tablet devices it appears as a popover.

<a id="usage-size-s"></a>

### Size S

![Single select dialog in full screen on smartphone](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/select-dialog/media_151d474f12215db531d4813d312889e5dd488b289.png?width=750&format=png&optimize=medium)

*Single select dialog in full screen on smartphone*

![Multi-select dialog in full screen on smartphone](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/select-dialog/media_1c5a57f4f5f432a0eb480c99866e1bcb62183dbd7.png?width=750&format=png&optimize=medium)

*Multi-select dialog in full screen on smartphone*

<a id="usage-size-m"></a>

### Size M

![Single select dialog on tablet](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/select-dialog/media_181c361c8d87654ff9a655f5add2de61eca3b2e82.png?width=750&format=png&optimize=medium)

*Single select dialog on tablet*

![Multi-select dialog on tablet](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/select-dialog/media_10fa4e09201b522ee8ba2868c11c31620001c86b6.png?width=750&format=png&optimize=medium)

*Multi-select dialog on tablet*

<a id="usage-size-l"></a>

### Size L

![Single select dialog on desktop](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/select-dialog/media_1dd5c44b4e8db8e5214b61fd4460bee0c103ce2fd.png?width=750&format=png&optimize=medium)

*Single select dialog on desktop*

![Multi-select dialog on desktop](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/select-dialog/media_117a43179bef915256de5e29631e81f61b2bb47c3.png?width=750&format=png&optimize=medium)

*Multi-select dialog on desktop*

<a id="usage-components"></a>

## Components

<a id="usage-dialog-header"></a>

### Dialog Header

You need to set the title of the dialog header **(1)**. We recommend the following form:

<a id="usage-single-selection"></a>

#### Single selection

Select

Example: *Select Product*

<a id="usage-multi-selection"></a>

#### Multi-selection

Select

Example: *Select Products*

<a id="usage-search"></a>

### Search

The first element in the dialog is a standard search field **(2)**.

<a id="usage-info-toolbar"></a>

### Info Toolbar

The [info toolbar](infobar.md#page-top) **(3)** is only available in multi-selection mode. It shows the number of selected items in the following form:

Selected :

Example: *Selected Products: 2*

<a id="usage-content"></a>

### Content

The content area **(4)** can be filled with any list content inherited from the list item base, such as [standard list items](standard-list-item.md#page-top), [display list items](display-list-item.md#page-top), and [feed list items](https://www.sap.com/internal/fiori-design-web/feedListItem/). You can set the content to be displayed as grouped.

<a id="usage-button-toolbar"></a>

### Button Toolbar

The button [toolbar](toolbar-overview.md#page-top) **(5)** contains two [buttons](button.md#page-top): *Select* and *Cancel*. *Select* takes over the selection, while *Cancel* resets the selection to the state it was in when the dialog was opened.

![Components of the select dialog. Left: single select, right: multi-select](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/select-dialog/media_18e1e526fa1032a917d5eb119b7ce9092e6ef9275.png?width=750&format=png&optimize=medium)

*Components of the select dialog. Left: single select, right: multi-select*

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

The select dialog can be called from any control. The most common trigger is an [input field](input-field.md#page-top) with a selection icon, also known as a “value help field”, or F4. Alternative triggers are [buttons](button.md#page-top) or [icons](image.md#page-top), which add items to an existing list.

<a id="usage-single-select"></a>

### Single Select

Once users select an entry, the select dialog is closed and the selected entry is taken over. If applicable, the entry is displayed in the field from which the dialog was triggered.

<a id="usage-multi-select"></a>

### Multi-Select

In the multi-select version of the select dialog, [checkboxes](checkbox.md#page-top) are provided for choosing multiple entries. The selection is taken over when the user chooses *Select*. *Cancel* closes the dialog without taking over the selected values. An infobar indicates the number of selected items.

<a id="usage-search-1"></a>

### Search

The user can search items.

<a id="usage-resize-and-drag-dialog"></a>

### Resize and Drag Dialog

You can make the select dialog resizable and draggable by setting the corresponding properties (also called *resizable* and *draggable*) to “true”.

A resizable dialog makes sense if the items inside have long names or descriptions.

A draggable dialog allows users to see the app content behind the dialog.

guideline

Both features are optional. However, even if you only need one, always **set both of them to “true”** to ensure consistency.

<a id="usage-guidelines"></a>

## Guidelines

<a id="usage-list-options"></a>

### List Options

If you need to indicate that none of the selection options are selected, or you need to allow users to not select an option, offer an appropriate option, such as *(Not Selected)* or *(No Values Selected)*. Show this option in parentheses and place it at the beginning of the list.

![Single selection list with '(Not Selected)' option](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/select-dialog/media_16afef14490f5075ccd3aa7b882124d2d831e344c.png?width=750&format=png&optimize=medium)

*Single selection list with '(Not Selected)' option*

<a id="usage-examples"></a>

##### Examples:

:icon-accept*(Not Selected)*

:icon-accept*(Not Assigned)*

:icon-accept*(No Product Selected)*

:icon-decline*(None)*

When using the select dialog for selecting filters: If you need to indicate that all items apply as filter options, provide *All* as an option and place it at the beginning of the list.

![Filter list with 'All' option (no filters set)](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/select-dialog/media_1826c9d8a777f36b684174bab897622d0f236183c.png?width=750&format=png&optimize=medium)

*Filter list with 'All' option (no filters set)*

<a id="usage-search-behavior"></a>

### Search Behavior

Two types of search behavior are available:

(1) A **live search**, also known as “search-as-you-type” (property: *liveChange*), which is triggered by each character that the user enters or deletes.

(2) A **manual search**, which is triggered explicitly after the user enters text in the [search field](search.md#page-top) and clicks the *Search* icon or presses the ENTER key.

Although app developers need to decide themselves which search to use, we recommend implementing the live search whenever possible. Use the manual search only if the amount of data is too large and your app would otherwise run into performance issues. For more information, check out the article on [search](search.md#page-top).

<a id="usage-resetremember-selections"></a>

### Reset/Remember Selections

By default, the selection is reset when the dialog is closed. This allows users to make a new selection when they reopen the dialog and makes sense when users need to add multiple items to a table.

![Selection is reset after the dialog is closed](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/select-dialog/media_1c05d8b52d49a32bd8b74b86756b767998667605c.png?width=750&format=png&optimize=medium)

*Selection is reset after the dialog is closed*

However, if your use case requires selections in a dialog to be remembered so that the user can make corrections, you can set the rememberSelections function in the select dialog to “true”. When users exit the dialog by clicking *Cancel,* the selection is then restored to the state it was in when the dialog was opened.

![Selection is remembered after the dialog is reopened](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/select-dialog/media_12e552ac4aa599256e607b0ce1e7aa6565ce1fe06.png?width=750&format=png&optimize=medium)

*Selection is remembered after the dialog is reopened*

This also works in single-select dialogs. There, if users click the remembered item again, the dialog closes and they do not have to explicitly click *Cancel*.

<a id="usage-infobar"></a>

### Infobar

In multi-selection mode, an [infobar](select-dialog.md#page-top) shows the number of selected items. Use the following format:

Selected: \[Number of selected items\]\
Example: *Selected: 2*

Note that the infobar is not “sticky”. When the user scrolls down the list, the infobar scrolls off the screen.

**Infobar States**

The infobar has two states – active and non-active (non-clickable). For more information see [Infobar States](infobar.md#usage-states).

![Infobar \- Active state](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/select-dialog/media_1c77f391b84a41ea4129a6dce6905a040e6b9f138.png?width=750&format=png&optimize=medium)

*Infobar \- Active state*

![Infobar \- Non-active state](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/select-dialog/media_168dcf879a812e4fff1d2f1ed7edb70404bba99e7.png?width=750&format=png&optimize=medium)

*Infobar \- Non-active state*

<a id="usage-clear-button"></a>

### “Clear” Button

The *Clear* button allows users to clear all the selected items. By default, the button is **not** shown. To display the button, set the showClearButton property to “true”.

![Select dialog with 'Clear' button](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/select-dialog/media_10bd27cd1a45385e16a054c661f43517884bfe595.png?width=750&format=png&optimize=medium)

*Select dialog with 'Clear' button*

<a id="usage-content-1"></a>

### Content

By default, the select dialog comes with a growing feature (property: growing \= “true”). We recommend disabling the growing feature and setting this property to “false”. This ensures that all items in the table are loaded at once, and that the “Items selected” count, the search, and select/deselect features all work properly.

<a id="usage-resources"></a>

## Resources

<a id="usage-elements-and-controls-1"></a>

#### Elements and Controls

- [Combo Box](combo-box.md#page-top) (guidelines)
- [Select](select.md#page-top) (guidelines)
- [Value Help](value-help-dialog.md#page-top) (guidelines)
- [Search](search.md#page-top) (guidelines)

<a id="usage-implementation-1"></a>

#### Implementation

- [Select Dialog](https://ui5.sap.com/#/entity/sap.m.SelectDialog) (SAPUI5 samples)
- [Select Dialog](https://ui5.sap.com/#/api/sap.m.SelectDialog) (SAPUI5 API reference)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/select-dialog/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/select-dialog": {"": "page-top", "select-dialog": "page-top", "sapmselectdialog": "page-sapmselectdialog", "usage": "tab-usage", "intro": "usage-intro", "use-the-select-dialog-if": "usage-use-the-select-dialog-if", "do-not-use-the-select-dialog-if": "usage-do-not-use-the-select-dialog-if", "responsiveness": "usage-responsiveness", "size-s": "usage-size-s", "size-m": "usage-size-m", "size-l": "usage-size-l", "components": "usage-components", "dialog-header": "usage-dialog-header", "single-selection": "usage-single-selection", "multi-selection": "usage-multi-selection", "search": "usage-search", "info-toolbar": "usage-info-toolbar", "content": "usage-content", "button-toolbar": "usage-button-toolbar", "behavior-and-interaction": "usage-behavior-and-interaction", "single-select": "usage-single-select", "multi-select": "usage-multi-select", "search-1": "usage-search-1", "resize-and-drag-dialog": "usage-resize-and-drag-dialog", "guidelines": "usage-guidelines", "list-options": "usage-list-options", "examples": "usage-examples", "search-behavior": "usage-search-behavior", "resetremember-selections": "usage-resetremember-selections", "infobar": "usage-infobar", "clear-button": "usage-clear-button", "content-1": "usage-content-1", "resources": "usage-resources", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/select-dialog/usage": {"": "tab-usage", "intro": "usage-intro", "usage": "usage-usage", "use-the-select-dialog-if": "usage-use-the-select-dialog-if", "do-not-use-the-select-dialog-if": "usage-do-not-use-the-select-dialog-if", "responsiveness": "usage-responsiveness", "size-s": "usage-size-s", "size-m": "usage-size-m", "size-l": "usage-size-l", "components": "usage-components", "dialog-header": "usage-dialog-header", "single-selection": "usage-single-selection", "multi-selection": "usage-multi-selection", "search": "usage-search", "info-toolbar": "usage-info-toolbar", "content": "usage-content", "button-toolbar": "usage-button-toolbar", "behavior-and-interaction": "usage-behavior-and-interaction", "single-select": "usage-single-select", "multi-select": "usage-multi-select", "search-1": "usage-search-1", "resize-and-drag-dialog": "usage-resize-and-drag-dialog", "guidelines": "usage-guidelines", "list-options": "usage-list-options", "examples": "usage-examples", "search-behavior": "usage-search-behavior", "resetremember-selections": "usage-resetremember-selections", "infobar": "usage-infobar", "clear-button": "usage-clear-button", "content-1": "usage-content-1", "resources": "usage-resources", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}} -->
