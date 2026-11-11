# Combo Box

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/combo-box)

The combo box control allows users to select an item from a predefined list.

<a id="page-sapmcombobox"></a>

#### sap.m.Combobox

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/combo-box/usage)

<a id="usage-intro"></a>

## Intro

The combo box control allows users to select an item from a predefined list.

The control provides an editable input field for filtering the list, and a dropdown menu with a list of the available options.

If the entries are not validated by the application, users can also enter custom values.

<a id="usage-usage"></a>

## Usage

<a id="usage-use-the-combo-box-if"></a>

### Use the combo box if:

- Users need to select a single item from a long list of items (minimum 13, maximum 200 entries).
- The values of the option list are secondary information and do not need to be displayed right away.

<a id="usage-do-not-use-the-combo-box-if"></a>

### Do not use the combo box if:

- Users need to select from a list of two options, where one of the options can be implied as *on* and *off* or *yes* and *no*. Consider using a [switch](switch.md#page-top) control instead.
- Users need to pick one item from a small set of options with up to 12 entries. Consider using the [select](select.md#page-top) control instead.
- Users need to pick one item from a large set of options with more than 200 entries. Consider using the [input field](input-field.md#page-top) control with a [select dialog](select-dialog.md#page-top) or [value help dialog](value-help-dialog.md#page-top) instead.
- You need to display more than one attribute. Consider using the [input field](input-field.md#page-top) with [select dialog](select-dialog.md#page-top) or [value help dialog](value-help-dialog.md#page-top).
- Searching on multiple attributes is required. Consider using the [input field](input-field.md#page-top) with [select dialog](select-dialog.md#page-top) or [value help dialog](value-help-dialog.md#page-top).
- Your use cases require that all available options should be displayed right away without any user interaction. Consider using [radio buttons](radio-button.md#page-top) or a radio button group.

information

For more information on which selection control to choose, see the [selection control overview](../foundations/best-practices/ui-elements/which-selection-control-to-use.md).

<a id="usage-responsiveness"></a>

## Responsiveness

<a id="usage-size-s"></a>

### Size S

![Size S](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/combo-box/media_18b457f9616bd67c2dac48ec1574a056eab37a024.png?width=750&format=png&optimize=medium)

*Size S*

<a id="usage-size-m"></a>

### Size M

![Size M](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/combo-box/media_119b0813e81b444fe32f39c3da204a61ffbb9f68e.png?width=750&format=png&optimize=medium)

*Size M*

<a id="usage-size-l"></a>

### Size L

![Size L](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/combo-box/media_153d1c7523732a3152fc1c7fbac802c81edf938a2.png?width=750&format=png&optimize=medium)

*Size L*

Also see the section on [mobile handling](combo-box.md#usage-mobile-handling) below.

<a id="usage-components"></a>

## Components

<a id="usage-title"></a>

### Title

A descriptive heading (1).

<a id="usage-input-field"></a>

### Input Field

The input field (2) displays the selected value. Users can type any character to filter the option list.

<a id="usage-dropdown-arrow"></a>

### Dropdown Arrow

The dropdown menu’s arrow (3) collapses and expands the option list.

<a id="usage-option-list"></a>

### Option List

The option list (4) contains a list of values (5) that users can choose from.

![Size S](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/combo-box/media_10bd50d6934629fbed8231323ec80b13cfe4bad49.png?width=750&format=png&optimize=medium)

*Size S*

![Size M/L](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/combo-box/media_12cb9094478996e753db4ea5cfd19242163a626ec.png?width=750&format=png&optimize=medium)

*Size M/L*

<a id="usage-two-column-layout"></a>

### Two-Column Layout

Use the combo box with a two-column layout if you need to display additional information for the selection options, such as currencies, country abbreviations, or system abbreviations.

Users can filter both columns simultaneously showing only matching entries.

![Combo box with two-column layout](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/combo-box/media_1e7c06c1770603b35fe4c4eb0dd2857695dcd392c.png?width=750&format=png&optimize=medium)

*Combo box with two-column layout*

<a id="usage-grouping"></a>

### Grouping

You can group the items in the suggestion list by a specific attribute and separate them visually with a group header.

The group headers are not interactive.

![Grouped suggestion list](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/combo-box/media_13a0970e4138d028dc35907f773030c7005bd36a6.png?width=750&format=png&optimize=medium)

*Grouped suggestion list*

![Grouped suggestion list \- Size S](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/combo-box/media_148dc41c187f9740caf80df2b26113c7893bbb7c9.png?width=750&format=png&optimize=medium)

*Grouped suggestion list \- Size S*

<a id="usage-clear"></a>

### Clear

You can add a :icon-decline(*Clear)* icon to the combo box (property: showClearIcon). The icon appears as soon as the combo box has a value. Clicking the *Clear* icon removes the value from the field.

If you offer the *Clear* icon, make sure that the combo box is wide enough to show the icon in addition to the value.

!['Clear' icon](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/combo-box/media_124a7bc2c1911ff70a055bc2fca02da2bd518c953.png?width=750&format=png&optimize=medium)

*'Clear' icon*

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

<a id="usage-select-a-value"></a>

### Select a Value

There are three ways to select an item from the list:

1. Select the item directly from the dropdown list.
2. Type the item into the input field.
3. Use the up and down arrows to navigate the list.

Clicking the input field places the cursor in the field (1). Clicking the arrow opens the option list (2). When the user starts typing, the list is filtered accordingly. The first item that starts with the characters entered is highlighted in the list and autocompleted in the input field (3). Up/down moves the highlight in the list and populates the value in the field (4). Selecting a value closes the list of options (5).

hint

With the showitems API, you can open the option list without having the dropdown arrow in a “pressed” state. Clicking the arrow again opens the full option list and changes the state to “pressed”. This allows you to show some items on focus and all items on click.

<a id="usage-autocomplete"></a>

#### Autocomplete

When the first few letters are typed in the input field, the control performs autocomplete to help users to easily select one item from the option list.

warning

The typeahead input feature is not available on Android devices.

<a id="usage-choose-from-option-list"></a>

#### Choose from Option List

The option list displays all the available items the user can choose from. The selection is always highlighted. Selecting another option from the list moves the highlight to the newly selected option.

Clicking the arrow opens the option list below the field. If there is not enough space, the list is displayed above the input field.

![Selecting a value](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/combo-box/media_1446e8cc035afa811ccf122a8344893f0e1438d48.png?width=750&format=png&optimize=medium)

*Selecting a value*

<a id="usage-filtering-the-option-list"></a>

### Filtering the Option List

When the user starts typing in the input field, the option list is filtered. Only items that match the characters entered are shown in the dropdown list. The default filtering method is “starts with per term”, which matches the beginning of each word in an item’s text.

In addition, application developers can set a custom filtering method “starts with” or “contains” (method: [setFilterFunction](https://sapui5nightly.int.sap.eu2.hana.ondemand.com/#/api/sap.m.ComboBoxBase/methods/setFilterFunction)). The “starts with” approach filters only for items where the beginning of the label matches the query entered. The “Contains” approach searches the full label for a match.

As a visual hint for the user, the matched characters are highlighted in the option list items. The highlighting works on the basis of “starts with per term”, regardless of the filtering method.

If the filtered option list contains items that start with the characters entered by the user, the first matching, unselected item is autocompleted in the input field.

![Combo box \- Default filtering and autocomplete](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/combo-box/media_126cfd457368a575b73d39c90add452460305c27f.png?width=750&format=png&optimize=medium)

*Combo box \- Default filtering and autocomplete*

![Combo box \- Default filtering in both columns and autocomplete](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/combo-box/media_19759164e4139dd205d92b3479bf355ee1be0e2fa.png?width=750&format=png&optimize=medium)

*Combo box \- Default filtering in both columns and autocomplete*

<a id="usage-auto-resize"></a>

### Auto-Resize

The width of the option list adapts to its content. The minimum width is the input field plus the dropdown arrow. The maximum width is the part of the screen furthest to the right. If the option list content requires even more width, entries become truncated.

![Option list – Minimum width](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/combo-box/media_14b7371f32dc5d8aebeaafad23a60f2a9c54ebc76.png?width=750&format=png&optimize=medium)

*Option list – Minimum width*

![Option list adapts to long entries](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/combo-box/media_16e9f10248bf81168bdf6a27455baa0d44ae2140a.png?width=750&format=png&optimize=medium)

*Option list adapts to long entries*

<a id="usage-mobile-handling"></a>

### Mobile Handling

The user can enter text into the input field (supported by autocompletion). Clicking the dropdown arrow of the combo box (1) opens in a full-screen dialog (2). The user can now modify the selected entry by clicking the input field of the combo box. The mobile keyboard is then displayed, and the user can begin to enter a new term to filter the option list, also supported by autocompletion (3). The option list closes when the user clicks the *OK* button at the bottom of the list (4) or selects an item in the list (5).

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/combo-box/media_102e2d34b4529719bb6c98aa41dca315873706f12.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/combo-box/media_1889e59d67aee03637aa7d8ed5e6049f557062edb.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/combo-box/media_11a786b0813ef77d99fc0b1c7b03fc2a9363ee9c7.png?width=750&format=png&optimize=medium)

information

For information on how to manage leading and trailing white space (blanks) when copying and pasting text into input controls, please see [removing leading and trailing white space](../foundations/best-practices/ui-elements/formatting/leading-trailing-blank-removal.md#page-top).

<a id="usage-styles"></a>

## Styles

A combo box has different styles for its different states. Here are some examples:

![Unselected](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/combo-box/media_1e702276e1134b212c350654fb213adf642553444.png?width=750&format=png&optimize=medium)

*Unselected*

![Unselected with predefined placeholder](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/combo-box/media_1bd20061dd43ce9b35bc56f764b5d23877b204ec8.png?width=750&format=png&optimize=medium)

*Unselected with predefined placeholder*

![Unselected on hover](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/combo-box/media_1855bcecb0318f76e17882917f06977fa3e4de6fd.png?width=750&format=png&optimize=medium)

*Unselected on hover*

![Arrow on hover](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/combo-box/media_120ff81a7131e9ad331cf58adab19ced7eb4ef0c1.png?width=750&format=png&optimize=medium)

*Arrow on hover*

![Focus](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/combo-box/media_1c6f79172fc6d3946ff0e23a34f7fad8ca81d1cab.png?width=750&format=png&optimize=medium)

*Focus*

![Expanded](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/combo-box/media_186c0e9ab682fab5c9af463f3c3f989eee555f0b2.png?width=750&format=png&optimize=medium)

*Expanded*

![Autocomplete](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/combo-box/media_13b70d08f7f9ed005fa0d611c984845b9db457124.png?width=750&format=png&optimize=medium)

*Autocomplete*

The combo box offers four value states:

- Error
- Warning
- Success
- Information

For error, warning, and information states, you can show an additional value state text message when the focus is on the combo box. The message can either be a plain text or a [formatted text](formatted-text.md#page-top).

For more guidance on when to use which state, see [How to Use Semantic Colors](https://www.sap.com/design-system/fiori-design-web/foundations/visual/how-to-use-semantic-colors).

![Error](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/combo-box/media_1096ad8d71122309629e7295ad6c3afaa60a47265.png?width=750&format=png&optimize=medium)

*Error*

![Warning](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/combo-box/media_12b20a4b7faa550d917a89bfe97cbf9dc5c4a54c1.png?width=750&format=png&optimize=medium)

*Warning*

![Success](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/combo-box/media_1359e51161a0295c6ef80b8269b8e4c1ae10d5c84.png?width=750&format=png&optimize=medium)

*Success*

![Information](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/combo-box/media_1c3aea01228a4de6e3d3f1e63886a37cd2e7ff411.png?width=750&format=png&optimize=medium)

*Information*

![Warning message with long, wrapping text](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/combo-box/media_1c507c6f5c37f89a225e3ae901728c9991c3e106a.png?width=750&format=png&optimize=medium)

*Warning message with long, wrapping text*

For more information on how to use the different semantic states of the control, see [How to Use Semantic Colors](https://www.sap.com/design-system/fiori-design-web/foundations/visual/how-to-use-semantic-colors).

<a id="usage-guidelines"></a>

## Guidelines

<a id="usage-label"></a>

### Label

The combo box control can be displayed with or without a label. If the field is attached to another field, you do not need to define a second label. For more information, see the article on how to use [labels](label.md#page-top) in SAP Fiori.

<a id="usage-placeholder"></a>

### Placeholder

Do not use the placeholder attribute as an alternative to a label. This is important because the placeholder text is overwritten as soon as the form is filled out. Labels are necessary to indicate the meaning of the form fields when the placeholders are no longer visible. Show a placeholder only if the user needs a hint on data entry. Do not repeat the content of the label. A hint could be a sample value or a brief description of the expected format. Read more about how to use [placeholders](input-field.md#page-top).

<a id="usage-option-list-1"></a>

### Option List

The option list contains text values only. Keep the text values short because the list is represented using only single lines. Values that are too long might be truncated.

If you need to express that none of the selection options are selected, show a blank input field. Define a default selection whenever possible.

Don’t [disable](../foundations/best-practices/ui-elements/ui-element-states.md#page-disabled) items in the option list. If an item can’t be selected, hide it.

<a id="usage-sorting"></a>

### Sorting

We recommend sorting options alphabetically to help users find the right option quickly. For more sorting rules, check out the guidelines for the [select](select.md#page-top) control.

<a id="usage-width"></a>

### Width

You can adjust the width of the option list to some extent.

The combo box control is usually used in [forms](form.md#page-top), where the width is determined by the form element or container in which the combo box control is embedded. Therefore, we do not recommend defining a fixed width, but rather working with proper layout containers that have a defined width, such as the following properties: “form”, “simpleform”, “responsivegridlayout”, and “layoutdata” .

If you need to restrict the width to a defined value, set the width accordingly.

Keep in mind that there is no horizontal scrolling in the option list. Entries in the list that are too long become truncated and users may not be able to read them.

If localized text is not an issue, consider using a smaller width.

<a id="usage-unit-of-measurement"></a>

### Unit of Measurement

You can use the layout options of the [form](form.md#page-top) to add the unit of measurement (UoM) after the combo box control. Apps can use the [label-field ratio](form.md) to show the UoM after the field. However, you must make sure that the UoM is properly visualized and doesn’t wrap to the next row.

hint

For accessibility purposes, you can use ariaDescribedBy from the input control.

<a id="usage-properties"></a>

## Properties

<a id="usage-selection"></a>

### Selection

When you select a value, there are two events:

- **Change:** Occurs when the text in the input field is changed and the focus leaves the input field or the user presses the Enter key.
- **Selection change:** Occurs when the user types something that matches an item in the list; also when the user clicks a list box item, or when navigating via keyboard.

<a id="usage-resources"></a>

## Resources

<a id="usage-elements-and-controls-1"></a>

#### Elements and Controls

- [Select](select.md#page-top) (guidelines)
- [Multi-Combo Box](multi-combobox.md#page-top) (guidelines)
- [Input Field](input-field.md#page-top) (guidelines)
- [Form](form.md#page-top) (guidelines)
- [Radio Button](radio-button.md#page-top) (guidelines)
- [Checkbox](checkbox.md#page-top) (guidelines)
- [Switch](switch.md#page-top) (guidelines)

<a id="usage-implementation-1"></a>

#### Implementation

- [Combo Box](https://ui5.sap.com/#/entity/sap.m.ComboBox) (SAPUI5 samples)
- [Combo Box](https://ui5.sap.com/#/api/sap.m.ComboBox) (SAPUI5 API reference)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/combo-box/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/combo-box": {"": "page-top", "combo-box": "page-top", "sapmcombobox": "page-sapmcombobox", "usage": "tab-usage", "intro": "usage-intro", "use-the-combo-box-if": "usage-use-the-combo-box-if", "do-not-use-the-combo-box-if": "usage-do-not-use-the-combo-box-if", "responsiveness": "usage-responsiveness", "size-s": "usage-size-s", "size-m": "usage-size-m", "size-l": "usage-size-l", "components": "usage-components", "title": "usage-title", "input-field": "usage-input-field", "dropdown-arrow": "usage-dropdown-arrow", "option-list": "usage-option-list", "two-column-layout": "usage-two-column-layout", "grouping": "usage-grouping", "clear": "usage-clear", "behavior-and-interaction": "usage-behavior-and-interaction", "select-a-value": "usage-select-a-value", "autocomplete": "usage-autocomplete", "choose-from-option-list": "usage-choose-from-option-list", "filtering-the-option-list": "usage-filtering-the-option-list", "auto-resize": "usage-auto-resize", "mobile-handling": "usage-mobile-handling", "styles": "usage-styles", "guidelines": "usage-guidelines", "label": "usage-label", "placeholder": "usage-placeholder", "option-list-1": "usage-option-list-1", "sorting": "usage-sorting", "width": "usage-width", "unit-of-measurement": "usage-unit-of-measurement", "properties": "usage-properties", "selection": "usage-selection", "resources": "usage-resources", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/combo-box/usage": {"": "tab-usage", "intro": "usage-intro", "usage": "usage-usage", "use-the-combo-box-if": "usage-use-the-combo-box-if", "do-not-use-the-combo-box-if": "usage-do-not-use-the-combo-box-if", "responsiveness": "usage-responsiveness", "size-s": "usage-size-s", "size-m": "usage-size-m", "size-l": "usage-size-l", "components": "usage-components", "title": "usage-title", "input-field": "usage-input-field", "dropdown-arrow": "usage-dropdown-arrow", "option-list": "usage-option-list", "two-column-layout": "usage-two-column-layout", "grouping": "usage-grouping", "clear": "usage-clear", "behavior-and-interaction": "usage-behavior-and-interaction", "select-a-value": "usage-select-a-value", "autocomplete": "usage-autocomplete", "choose-from-option-list": "usage-choose-from-option-list", "filtering-the-option-list": "usage-filtering-the-option-list", "auto-resize": "usage-auto-resize", "mobile-handling": "usage-mobile-handling", "styles": "usage-styles", "guidelines": "usage-guidelines", "label": "usage-label", "placeholder": "usage-placeholder", "option-list-1": "usage-option-list-1", "sorting": "usage-sorting", "width": "usage-width", "unit-of-measurement": "usage-unit-of-measurement", "properties": "usage-properties", "selection": "usage-selection", "resources": "usage-resources", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}} -->
