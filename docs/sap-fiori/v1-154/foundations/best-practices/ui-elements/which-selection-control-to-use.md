# Which Selection Control Should I Use?

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/which-selection-control-to-use)

<a id="page-intro"></a>

## Intro

Selection controls are UI elements that allow the user to pick one or several values or options. Different selection controls are available, which each support dedicated use cases. This article offers guidance on when to use the following selection controls:

- [Combo box](../../../ui-elements/combo-box.md#page-top)
- [Input field](../../../ui-elements/input-field.md#page-top)
- [Select](../../../ui-elements/select.md#page-top)
- [Multi-combo box](../../../ui-elements/multi-combobox.md#page-top)
- [Multi-input field](../../../ui-elements/multiinput.md#page-top)
- [Select dialog](../../../ui-elements/select-dialog.md#page-top)
- [Table select dialog](../../../ui-elements/table-select-dialog.md#page-top)
- [Value help dialog](../../../ui-elements/value-help-dialog.md#page-top)

<a id="page-selecting-a-single-value-or-option"></a>

## Selecting a Single Value or Option

To enable users to select a single value or option, display either a [combo box](../../../ui-elements/combo-box.md#page-top), an [input field](../../../ui-elements/input-field.md#page-top), or a [select control](../../../ui-elements/select.md#page-top). A value is usually a single data point, while an option can consist of several data points, such as product attributes.

<a id="page-combo-box"></a>

### Combo Box

The combo box allows users to **select one value/option from a predefined list.** It’s also possible to **type in a value or custom value and filter the predefined selection list** (if the application allows it).

![Combo box with two-column layout and option to enter custom value](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/media_1fbf5806ea6a90aa61abe81230bd18da77eedbf54.png?width=750&format=png&optimize=medium)

*Combo box with two-column layout and option to enter custom value*

<a id="page-input-field"></a>

### Input Field

The input field allows users to **enter and edit text or numeric values** in one line. To help the user enter a valid value, you can enable the autocomplete suggestion feature or provide a [selection dialog](which-selection-control-to-use.md#page-supporting-selection-dialogs).

The selection dialog opens when the user clicks the input field icon.

![Input field](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/media_1049c302b5f65611f2503d8c93212331ea6ca5248.png?width=750&format=png&optimize=medium)

*Input field*

![Input field with a button to open one of the selection dialogs](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/media_171e4275ac7db4a17816fdd6e4d7bff9129936115.png?width=750&format=png&optimize=medium)

*Input field with a button to open one of the selection dialogs*

<a id="page-select"></a>

### Select

The select control (also known as a dropdown) is commonly used to **select a value/option from a predefined list**.

![Select control](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/media_17d8f1b94a116d5b9600e10189d5e8907d7e5c423.png?width=750&format=png&optimize=medium)

*Select control*

<a id="page-selecting-multiple-values-or-options"></a>

## Selecting Multiple Values or Options

The [multi-combo box](../../../ui-elements/multi-combobox.md#page-top) and [multi-input field](../../../ui-elements/multiinput.md#page-top) support the selection of multiple single values or options. A value is usually a single data point, while an option can consist of several data points, such as product attributes.

<a id="page-multi-combo-box"></a>

### Multi-Combo Box

Use the multi-combo box if users need to **select multiple values/options from a predefined list**. The values/options in the list have checkboxes that support multi-selection. Users can also **type in a value to filter the list** (if the application allows it).

![Multi-combo box with three selected values](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/media_191bb5d38c83fc3580ecc7a57f88f2f38de7042e4.png?width=750&format=png&optimize=medium)

*Multi-combo box with three selected values*

![Focused, opened multi-combo box](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/media_1f4ce4277efd87dd2b0f06559835e46da39182210.png?width=750&format=png&optimize=medium)

*Focused, opened multi-combo box*

<a id="page-multi-input-field"></a>

### Multi-Input Field

A multi-input field allows users to **enter more than one value/option** which are are displayed as [tokens](../../../ui-elements/token.md#page-top). You can enable the suggestions feature or provide a [selection dialog](which-selection-control-to-use.md#page-supporting-selection-dialogs) to help users enter a valid value/option.

![Multi-input field with three values](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/media_1ece07cccaa7d9b449b97acc97d4f0d497289b233.png?width=750&format=png&optimize=medium)

*Multi-input field with three values*

![Multi-input field with three values while typing](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/media_1b0fc6d234a98a8b9bf1289db87784991074bef5d.png?width=750&format=png&optimize=medium)

*Multi-input field with three values while typing*

![Multi-input field with values and the option to open a selection dialog](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/media_15c3587715c1330ab45404c187f07c6982ee098c8.png?width=750&format=png&optimize=medium)

*Multi-input field with values and the option to open a selection dialog*

<a id="page-supporting-selection-dialogs"></a>

## Supporting Selection Dialogs

There are three selection dialogs: the [select dialog](../../../ui-elements/select-dialog.md#page-top), the [table select dialog](../../../ui-elements/table-select-dialog.md#page-top), and the [value help dialog](../../../ui-elements/value-help-dialog.md#page-top). These dialogs enable users to pick one or several values or options from a long list. Selection dialogs are useful when users need more than one data point to identify the “right” value/option, or when they want to search the list to find a particular value/option.

The selection dialogs are **always used in combination** with one of the following controls:

- **Input field** for selecting one value/option
- **Multi-input field** for selecting more than one value/option

Users can open the respective selection dialog from within these controls.

<a id="page-example"></a>

#### Example

The user wants to pick a certain product. However, because the product names are very similar, it’s difficult to identify the right one. Additional product attributes in the selection dialog, such as an image and the product release date, help the user to pick the correct option.

<a id="page-select-dialog"></a>

### Select Dialog

The select dialog enables users to **select one or more values/options from a comprehensive list**. The select dialog comes with a list of entries containing a few attributes. It also provides a search field to filter the list.

![Select dialog with two selected items](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/media_1f6be0eb94c71d6c08485e2bf5a1875a7f07e56e1.png?width=750&format=png&optimize=medium)

*Select dialog with two selected items*

<a id="page-table-select-dialog"></a>

### Table Select Dialog

The table select dialog enables users to **select one or more values/options from a comprehensive table**. Usually, the table displays multiple attributes or other related information for an item. Making this additional information available for an entry helps users identify the correct value/option.

The table select dialog reuses the [responsive table](../../../ui-elements/responsive-table.md#page-top). It also provides a search field to filter the list.

![Table select dialog with two selected items](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/media_11b3c3dfe435569707a067e2ec4f7e1519667eb7f.png?width=750&format=png&optimize=medium)

*Table select dialog with two selected items*

<a id="page-value-help-dialog"></a>

### Value Help Dialog

The value help dialog enables users to **find and select single and multiple values/options**. It also allows users to **define conditions and multiple ranges**.

![Value help dialog on a mobile device](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/media_189c9a45f01a3986092883a239ee0e36338af859f.png?width=750&format=png&optimize=medium)

*Value help dialog on a mobile device*

<a id="page-best-practices"></a>

## Best Practices

Depending on the number of entries in the selection list, users might need more information to identify the “right” single value/option or multiple values/options.

Use the criteria in the tables below to choose the most suitable selection control according to the number of data points you have for each value/option and the number of entries you have in the selection list.

- [Selecting a single value or option](which-selection-control-to-use.md)
- [Selecting multiple values or options](which-selection-control-to-use.md)

<a id="page-selecting-a-single-value-or-option-1"></a>

### Selecting a Single Value or Option

\<div\> \<div\>The user can identify the “right” value/option based on…\</div\> \<div\>\<strong\>2-12 entries in the selection list\</strong\>\</div\> \<div\>\<strong\>13-200 entries in the selection list\</strong\>\</div\> \<div\>\<strong\>200-1,000 entries in the selection list\</strong\>\</div\> \<div\>\<strong\>More than 1,000 entries in the selection list\</strong\>\</div\> \</div\> \<div\> \<div\>…a \<strong\>single data point\</strong\>\</div\> \<div\>Select or combo box\</div\> \<div\>Combo box\<br\>\<em\>with validator that prohibits custom values\</em\>\</div\> \<div\>Input field with suggestions and select dialog\</div\> \<div\>Input field with suggestions and value help dialog\</div\> \</div\> \<div\> \<div\>…\<strong\>two data points\</strong\>\</div\> \<div\>Select or combo box\<br\>\<em\>with two-column layout\</em\>\</div\> \<div\>Combo box\<br\>\<em\>with validator that prohibits custom values\</em\>\</div\> \<div\>Input field with suggestions and select dialog\</div\> \<div\>Input field with suggestions and value help dialog\</div\> \</div\> \<div\> \<div\>..\<strong\>.3 or 4 data points\</strong\> with/without an \<strong\>image\</strong\>\</div\> \<div\>Input field with suggestions and select dialog\</div\> \<div\>Input field with suggestions and select dialog\</div\> \<div\>Input field with suggestions and select dialog\</div\> \<div\>Input field with suggestions and value help dialog\</div\> \</div\> \<div\> \<div\>…\<strong\>more than 4 data points\</strong\> with/without an \<strong\>image\</strong\>\</div\> \<div\>Input field with suggestions and table select dialog\</div\> \<div\>Input field with suggestions and table select dialog\</div\> \<div\>Input field with suggestions and table select dialog\</div\> \<div\>Input field with suggestions and value help dialog\</div\> \</div\> \<div\> \<div\>…\<strong\>several data points\</strong\> and \<strong\>option to narrow selection list down\</strong\> (by defining conditions, selecting ranges)\</div\> \<div\>Input field with suggestions and value help dialog\</div\> \<div\>Input field with suggestions and value help dialog\</div\> \<div\>Input field with suggestions and value help dialog\</div\> \<div\>Input field with suggestions and value help dialog\</div\> \</div\>

<a id="page-selecting-multiple-values-or-options-1"></a>

### Selecting Multiple Values or Options

\<div\> \<div\>The user can identify an individual value/option based on…\</div\> \<div\>\<strong\>2-12 entries in the selection list\</strong\>\</div\> \<div\>\<strong\>13-200 entries in the selection list\</strong\>\</div\> \<div\>\<strong\>200- 1,000 entries in the selection list\</strong\>\</div\> \<div\>\<strong\>More than 1,000 entries in the selection list\</strong\>\</div\> \</div\> \<div\> \<div\>…a \<strong\>single data point\</strong\>\</div\> \<div\>Multi-combo box\</div\> \<div\>Multi-combo box\</div\> \<div\>Multi-input field with suggestions and select dialog\</div\> \<div\>Multi-input field with suggestions and value help dialog\</div\> \</div\> \<div\> \<div\>…\<strong\>two data points\</strong\>\</div\> \<div\>Multi-combo box\<br\>\<em\>with two-column layout\</em\>\</div\> \<div\>Multi-combo box\<br\>\<em\>with two-column layout\</em\>\</div\> \<div\>Multi-input field with suggestions and select dialog\</div\> \<div\>Multi-input field with suggestions and value help dialog\</div\> \</div\> \<div\> \<div\>…\<strong\>3 or 4 data points\</strong\> with/without an \<strong\>image\</strong\>\</div\> \<div\>Multi-input field with suggestions and select dialog\</div\> \<div\>Multi-input field with suggestions and select dialog\</div\> \<div\>Multi-input field with suggestions and select dialog\</div\> \<div\>Multi-input field with suggestions and value help dialog\</div\> \</div\> \<div\> \<div\>…\<strong\>more than 4 data points\</strong\> with/without an \<strong\>image\</strong\>\</div\> \<div\>Multi-input field with suggestions and table select dialog\</div\> \<div\>Multi-input field with suggestions and table select dialog\</div\> \<div\>Multi-input field with suggestions and table select dialog\</div\> \<div\>Multi-input field with suggestions and value help dialog\</div\> \</div\> \<div\> \<div\>…\<strong\>several data points\</strong\> and \<strong\>option to narrow selection list down\</strong\> (by defining conditions, selecting ranges)\</div\> \<div\>Multi-input field with suggestions and value help dialog\</div\> \<div\>Multi-input field with suggestions and value help dialog\</div\> \<div\>Multi-input field with suggestions and value help dialog\</div\> \<div\>Multi-input field with suggestions and value help dialog\</div\> \</div\>

<a id="page-related-links"></a>

## Related Links

<a id="page-elements-and-controls"></a>

#### Elements and Controls

- [Combo Box](../../../ui-elements/combo-box.md#page-top) (guidelines)
- [Input Field](../../../ui-elements/input-field.md#page-top) (guidelines)
- [Select](../../../ui-elements/select.md#page-top) (guidelines)
- [Multi-Combo Box](../../../ui-elements/multi-combobox.md#page-top) (guidelines)
- [Multi-Input Field](../../../ui-elements/multiinput.md#page-top) (guidelines)
- [Select Dialog](../../../ui-elements/select-dialog.md#page-top) (guidelines)
- [Table Select Dialog](../../../ui-elements/table-select-dialog.md#page-top) (guidelines)
- [Value Help Dialog](../../../ui-elements/value-help-dialog.md#page-top) (guidelines)

<a id="page-implementation"></a>

#### Implementation

- [Combo Box](https://sapui5nightly.int.sap.eu2.hana.ondemand.com/#/entity/sap.m.ComboBox) (SAPUI5 samples)
- [Input Field](https://sapui5nightly.int.sap.eu2.hana.ondemand.com/#/entity/sap.m.Input) (SAPUI5 samples)
- [Select](https://sapui5nightly.int.sap.eu2.hana.ondemand.com/#/sample/sap.m.sample.Select) (SAPUI5 samples)
- [Multi-Combo Box](https://sapui5nightly.int.sap.eu2.hana.ondemand.com/#/entity/sap.m.MultiComboBox) (SAPUI5 samples)
- [Multi Input](https://sapui5nightly.int.sap.eu2.hana.ondemand.com/#/entity/sap.m.MultiInput) (SAPUI5 samples)
- [Select Dialog](https://sapui5nightly.int.sap.eu2.hana.ondemand.com/#/entity/sap.m.SelectDialog) (SAPUI5 samples)
- [Table Select Dialog](https://sapui5nightly.int.sap.eu2.hana.ondemand.com/#/entity/sap.m.TableSelectDialog) (SAPUI5 samples)
- [Smart Field](https://sapui5nightly.int.sap.eu2.hana.ondemand.com/#/entity/sap.ui.comp.smartfield.SmartField) with value help dialog (SAPUI5 samples)

<a id="page-visual-design"></a>

#### Visual Design

No links

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/which-selection-control-to-use": {"": "page-top", "which-selection-control-should-i-use": "page-top", "intro": "page-intro", "selecting-a-single-value-or-option": "page-selecting-a-single-value-or-option", "combo-box": "page-combo-box", "input-field": "page-input-field", "select": "page-select", "selecting-multiple-values-or-options": "page-selecting-multiple-values-or-options", "multi-combo-box": "page-multi-combo-box", "multi-input-field": "page-multi-input-field", "supporting-selection-dialogs": "page-supporting-selection-dialogs", "example": "page-example", "select-dialog": "page-select-dialog", "table-select-dialog": "page-table-select-dialog", "value-help-dialog": "page-value-help-dialog", "best-practices": "page-best-practices", "selecting-a-single-value-or-option-1": "page-selecting-a-single-value-or-option-1", "selecting-multiple-values-or-options-1": "page-selecting-multiple-values-or-options-1", "related-links": "page-related-links", "elements-and-controls": "page-elements-and-controls", "implementation": "page-implementation", "visual-design": "page-visual-design"}} -->
