# Combobox

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/combo-box-web-component)

The combobox allows users to select an item from a                     predefined list.It provides an editable input field for filtering the                     list, and a dropdown menu with a list of the available                     options.If the entries are not validated by the application, users can also enter a custom value.

<a id="page-ui5-combobox--v10"></a>

#### ui5-combobox \| v1.0

## Usage

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/combo-box-web-component/usage)

<a id="usage-intro"></a>

### Intro

The combobox allows users to select an item from a predefined list.

It provides an editable input field for filtering the list, and a dropdown menu with a list of the available options.

If the entries are not validated by the application, users can also enter a custom value.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/combo-box-web-component/media_15f323bedbd4fb3b49e6069ba6d707385c047232e.png?width=750&format=png&optimize=medium)

Combobox

<a id="usage-when-to-use"></a>

### When to Use

Do

Use the combobox:

- If users need to select a single item from a long list of items.
- If the list items are secondary information and do not need to be displayed right away.

Don't

Don’t use the combobox:

- If there are only two options to choose from. Use a [switch](switch-web-component.md#page-top) instead.
- If users need to select an item from a short list of items. Use the [select](select-web-component.md#page-top) component instead.
- If there are more than 200 list items. Instead, consider using an input field with a select or value help dialog.

<a id="usage-anatomy"></a>

### Anatomy

1. **Input field:** Displays the selected value.
2. **Value/text:** The content the user has entered into the field.
3. **Dropdown button:** Expands and collapses the option list.
4. **Option list:** Contains values from which the user can choose.

![Anatomy of a combobox](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/combo-box-web-component/media_13231a0ed1d148014666c35c233f8aa26e5ab82c3.png?width=750&format=png&optimize=medium)

Anatomy of a combobox

<a id="usage-types"></a>

### Types

<a id="usage-list-layouts"></a>

#### List Layouts

Use the **two-column layout** if you need to display additional information for each option.

You can **group items** in the option list.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/combo-box-web-component/media_10847591931acfb123126f2ec4ccdec4854331bf9.png?width=750&format=png&optimize=medium)

Two-column layout

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/combo-box-web-component/media_111082e2d9dbf39c04e6f4b93a9dcfa714e08ed00.png?width=750&format=png&optimize=medium)

Grouped items

<a id="usage-filters"></a>

#### Filters

When the user starts typing in the input field, the option list is filtered. Only items that match the characters entered are shown in the dropdown list. The following filter variants are available:

**Starts with per term** (default): Filters for items where the beginning of *any word* in in the label matches the query entered.

**Starts with**: Filters only for items where the beginning of the label matches the query entered.

**Contains**: Searches the full label for a match.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/combo-box-web-component/media_1997d3e2d7c13b1c9fcfa633170253b90ab65b422.png?width=750&format=png&optimize=medium)

‘Starts with per term’ filter variant

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/combo-box-web-component/media_1fd0c9cbf68d2ceabef62969a07cad809788f7826.png?width=750&format=png&optimize=medium)

‘Starts with’ filter variant

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/combo-box-web-component/media_1db7b5fc4e5169b84033d00ae118846e9f92f6641.png?width=750&format=png&optimize=medium)

‘Contains’ filter variant

<a id="usage-behavior-and-interaction"></a>

### Behavior and Interaction

<a id="usage-choose-from-list"></a>

#### Choose from List

1. Clicking the dropdown button opens the suggestion list.
2. Selecting an item from the list enters it in the input field.

<a id="usage-type-or-paste-text"></a>

#### Type or Paste Text

1. The component responds as the user types or pastes in text:

   - - Suggestions are **filtered** based on the typed text (see [Filter Variants](combo-box-web-component.md#usage-filters)).
     - The **autocomplete** feature proposes matching labels. The autocompleted part of the text is highlighted.
2. To enter a value in the input field, the user can:

   - - Press **Enter** to accept the autocompleted text.
     - Click an item in the suggestion list.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/combo-box-web-component/media_1028cedb018243f69164fe250fbdf71049907b086.png?width=750&format=png&optimize=medium)

Combobox \- choose from list

<a id="usage-handling-of-incorrect-values"></a>

##### Handling of Incorrect Values

- If the user pastes or types a text that doesn’t match one of the selection options, it remains in place by default.
- If data validation is implemented, entering an incorrect text triggers an error message and the field displays in an error state.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/combo-box-web-component/media_1bbba71a8f929147106894346674060956ab011ee.png?width=750&format=png&optimize=medium)

Data validation – error state for incorrect value

<a id="usage-responsive-behavior"></a>

### Responsive Behavior

On mobile phones, the selection list is displayed as a full screen dialog.

<a id="usage-related-links"></a>

### Related Links

<a id="usage-components-1"></a>

##### Components

- [Input](input-web-component.md#page-top)
- [Multi Combobox](multi-combo-box-web-component.md#page-top)
- [Select](select-web-component.md#page-top)

<a id="usage-implementation-1"></a>

##### Implementation

- [Combobox](https://sap.github.io/ui5-webcomponents/components/ComboBox/)\
  (UI5 Web Components documentation)

## Style

<a id="tab-style"></a>

[Sumber Style](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/combo-box-web-component/style)

<a id="style-accessing-the-component-in-the-sap-web-ui-kit"></a>

### Accessing the component in the SAP Web UI Kit

The SAP Web UI Kit represents the visual appearance of the component. Design characteristics such as color, metrics and general states can be directly inspected. All the variants of the component can be turned on and off when used in a design file via the property list on the right side of the canvas.

[https://www.figma.com/proto/sJJYBiIu2FVY2MFYmvM1Gx/%CD%8F?page-id\=339%3A9957\&node-id\=339-10227\&viewport\=1119%2C743%2C0.82\&t\=2StfH7HhvwCM3uAY-1\&scaling\=scale-down-width\&content-scaling\=fixed](https://www.figma.com/proto/sJJYBiIu2FVY2MFYmvM1Gx/%CD%8F?page-id=339%3A9957&node-id=339-10227&viewport=1119%2C743%2C0.82&t=2StfH7HhvwCM3uAY-1&scaling=scale-down-width&content-scaling=fixed)

<a id="style-related-links"></a>

### Related Links

[Design Language Basics](../foundations/visual/look-feel-and-wording.md#page-top)

Check the Visual Foundations section for design language essentials.

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/combo-box-web-component/usage /design-system/fiori-design-web/v1-154/ui-elements/combo-box-web-component/style -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/combo-box-web-component": {"": "page-top", "combobox": "page-top", "ui5-combobox--v10": "page-ui5-combobox--v10", "usage": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "list-layouts": "usage-list-layouts", "filters": "usage-filters", "behavior-and-interaction": "usage-behavior-and-interaction", "choose-from-list": "usage-choose-from-list", "type-or-paste-text": "usage-type-or-paste-text", "handling-of-incorrect-values": "usage-handling-of-incorrect-values", "responsive-behavior": "usage-responsive-behavior", "related-links": "usage-related-links", "components-1": "usage-components-1", "implementation-1": "usage-implementation-1", "style": "tab-style", "accessing-the-component-in-the-sap-web-ui-kit": "style-accessing-the-component-in-the-sap-web-ui-kit"}, "/design-system/fiori-design-web/v1-154/ui-elements/combo-box-web-component/usage": {"": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "list-layouts": "usage-list-layouts", "filters": "usage-filters", "behavior-and-interaction": "usage-behavior-and-interaction", "choose-from-list": "usage-choose-from-list", "type-or-paste-text": "usage-type-or-paste-text", "handling-of-incorrect-values": "usage-handling-of-incorrect-values", "responsive-behavior": "usage-responsive-behavior", "related-links": "usage-related-links", "components-1": "usage-components-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/combo-box-web-component/style": {"": "tab-style", "accessing-the-component-in-the-sap-web-ui-kit": "style-accessing-the-component-in-the-sap-web-ui-kit", "related-links": "style-related-links"}} -->
