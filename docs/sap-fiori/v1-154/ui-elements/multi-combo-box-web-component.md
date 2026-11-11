# Multi Combobox

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/multi-combo-box-web-component)

The multi combobox component enables users to select                     options from a predefined list or enter a custom text.It provides an editable input field to filter the list and a dropdown arrow to open the list of available                     options. The select options in the list have checkboxes                     that permit multiple selection.

<a id="page-ui5-multi-combobox--v10"></a>

#### ui5-multi-combobox \| v1.0

## Usage

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/multi-combo-box-web-component/usage)

<a id="usage-intro"></a>

### Intro

The multi combobox component enables users to select options from a predefined list or enter a custom text.

It provides an editable input field to filter the list and a dropdown arrow to open the list of available options. The select options in the list have checkboxes that permit multiple selection.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/multi-combo-box-web-component/media_1ab2ebb975588b55c0ae570df14b02881ca7339e4.png?width=750&format=png&optimize=medium)

*Multi combobox*

<a id="usage-when-to-use"></a>

### When to Use

Do

Use the multi combobox:

- To select one or more options from a long list of options (no more than \~200).
- If the values in the option list contain secondary information that doesn’t need to be displayed right away.

Don't

Don’t use the multi combobox:

- To select multiple ranges.
- To select or search multiple business objects.
- To select an item from a short list of items.
- If you want to let users add custom values. Consider using the [multi input](multi-input-web-component.md#page-top) instead.
- If the list contains more than \~200 items.

<a id="usage-anatomy"></a>

### Anatomy

1. **Text**: Placeholder or typed text
2. **Input field:** Area for displaying tokens and typing text.
3. **Arrow button:** Opens a dropdown list with the values that can be added as tokens.
4. **Tokens:** Show individual selected values.
5. **Overflow button**: Show all selected values.

   1. **n More**: Appears after the last visible token. The count n indicates how many other values are selected.
   2. **n Items**: Appears if no tokens fit into the input field. The count n indicates how many values are selected overall.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/multi-combo-box-web-component/media_18cd0e36b18a138d747089a62e7ad9a16d8500ec5.png?width=750&format=png&optimize=medium)

*Anatomy of a multi combobox*

<a id="usage-types"></a>

### Types

<a id="usage-grouped-items"></a>

#### Grouped Items

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/multi-combo-box-web-component/media_197fc43f0023da51126458bc4ed282fa96e0a96dd.png?width=750&format=png&optimize=medium)

*Multi combobox with grouped items*

<a id="usage-predefined-options-only"></a>

#### Predefined Options Only

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/multi-combo-box-web-component/media_17c3a159098e948e295baff8c49e036c547eeaef6.png?width=750&format=png&optimize=medium)

*Multi combobox with predefined options only*

The user can only write text that matches a predefined value in the list. The text must start with the first letter of a value. If the user types something that doesn’t match one of the options, the multi combobox switches to an error state.

<a id="usage-with-free-text-input"></a>

#### With Free Text Input

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/multi-combo-box-web-component/media_17e132c6edc27a2baf0d230c61413d33a6077c87a.png?width=750&format=png&optimize=medium)

*Multi combobox with free text input*

The user also has the option of entering a freestyle text. If the text doesn’t match one of the available options, no token is created and the text is displayed directly in the input field.

<a id="usage-behavior-and-interaction"></a>

### Behavior and Interaction

<a id="usage-select"></a>

#### Select

To select values, users can:

- Click the dropdown arrow and select the relevant options from the list.
- Start to type a value and then select the proposed option.

The selected options then appear as tokens in the input field. If there isn’t enough space to display all the tokens, an overflow button appears (*n More*, or *n Items*).

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/multi-combo-box-web-component/media_18d3aa1df69ca424200852967ade09587d1211d23.png?width=750&format=png&optimize=medium)

*Empty multi combobox*

<a id="usage-adjust-selection"></a>

#### Adjust Selection

To **view the selected options**, users can:

- Click the arrow button to display the full selection list (both selected and non-selected items).
- Click the overflow button *n More* or *n Items* (if shown) to view all the selected items.

To **remove an item from the selection**, users can

- Click the “X” icon in the token.
- Focus on the token to select it and use the keyboard delete key to remove the token.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/multi-combo-box-web-component/media_12aae0b63a4410c13081b31a5573b8ec78fb19908.png?width=750&format=png&optimize=medium)

*Multi combobox with multiple tokens*

<a id="usage-globalization-and-localization"></a>

### Globalization and Localization

The multi combobox supports **left-to-right (LTR)** and **right-to-left (RTL)** reading directions.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/multi-combo-box-web-component/media_1dc10b4a9f729bfe46f091f1d0fc20fa354ff6a7b.png?width=750&format=png&optimize=medium)

*Multi combobox with left-to-right and right-to-left reading directions*

<a id="usage-related-links"></a>

### Related Links

<a id="usage-components-1"></a>

##### Components

- [Input](input-web-component.md#page-top)
- [Select](select-web-component.md#page-top)
- [Combobox](combo-box-web-component.md#page-top)
- [Multi Input](multi-input-web-component.md#page-top)

<a id="usage-implementation-1"></a>

##### Implementation

- [Multi Combobox](https://sap.github.io/ui5-webcomponents/components/MultiComboBox/)\
  (UI5 Web Components Documentation)

## Style

<a id="tab-style"></a>

[Sumber Style](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/multi-combo-box-web-component/style)

<a id="style-accessing-the-component-in-the-sap-web-ui-kit"></a>

### Accessing the component in the SAP Web UI Kit

The SAP Web UI Kit represents the visual appearance of the component. Design characteristics such as color, metrics and general states can be directly inspected. All the variants of the component can be turned on and off when used in a design file via the property list on the right side of the canvas.

[https://www.figma.com/proto/sJJYBiIu2FVY2MFYmvM1Gx/%CD%8F?page-id\=428%3A2789\&node-id\=428-2790\&viewport\=183%2C181%2C0.57\&t\=H95Ve9jHm1sojV7J-1\&scaling\=scale-down-width\&content-scaling\=fixed](https://www.figma.com/proto/sJJYBiIu2FVY2MFYmvM1Gx/%CD%8F?page-id=428%3A2789&node-id=428-2790&viewport=183%2C181%2C0.57&t=H95Ve9jHm1sojV7J-1&scaling=scale-down-width&content-scaling=fixed)

<a id="style-related-links"></a>

### Related Links

[Design Language Basics](../foundations/visual/look-feel-and-wording.md#page-top)

Check the Visual Foundations section for design language essentials.

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/multi-combo-box-web-component/usage /design-system/fiori-design-web/v1-154/ui-elements/multi-combo-box-web-component/style -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/multi-combo-box-web-component": {"": "page-top", "multi-combobox": "page-top", "ui5-multi-combobox--v10": "page-ui5-multi-combobox--v10", "usage": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "grouped-items": "usage-grouped-items", "predefined-options-only": "usage-predefined-options-only", "with-free-text-input": "usage-with-free-text-input", "behavior-and-interaction": "usage-behavior-and-interaction", "select": "usage-select", "adjust-selection": "usage-adjust-selection", "globalization-and-localization": "usage-globalization-and-localization", "related-links": "usage-related-links", "components-1": "usage-components-1", "implementation-1": "usage-implementation-1", "style": "tab-style", "accessing-the-component-in-the-sap-web-ui-kit": "style-accessing-the-component-in-the-sap-web-ui-kit"}, "/design-system/fiori-design-web/v1-154/ui-elements/multi-combo-box-web-component/usage": {"": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "grouped-items": "usage-grouped-items", "predefined-options-only": "usage-predefined-options-only", "with-free-text-input": "usage-with-free-text-input", "behavior-and-interaction": "usage-behavior-and-interaction", "select": "usage-select", "adjust-selection": "usage-adjust-selection", "globalization-and-localization": "usage-globalization-and-localization", "related-links": "usage-related-links", "components-1": "usage-components-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/multi-combo-box-web-component/style": {"": "tab-style", "accessing-the-component-in-the-sap-web-ui-kit": "style-accessing-the-component-in-the-sap-web-ui-kit", "related-links": "style-related-links"}} -->
