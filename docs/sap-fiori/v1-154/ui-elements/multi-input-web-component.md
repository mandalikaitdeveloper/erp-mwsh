# Multi Input

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/multi-input-web-component)

A multi input allows the user to enter multiple values, which are displayed as tokens.To help the user enter a valid value, you can enable the suggestions feature and the value help option.

<a id="page-ui5-multi-input--v10"></a>

#### ui5-multi-input \| v1.0

## Usage

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/multi-input-web-component/usage)

<a id="usage-intro"></a>

### Intro

A multi input allows the user to enter multiple values, which are displayed as tokens.

To help the user enter a valid value, you can enable the suggestions feature and the value help option.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/multi-input-web-component/media_180f153e02a3558b2a41ba9dee20f5d0f574ea9f6.png?width=750&format=png&optimize=medium)

*Multi input*

<a id="usage-when-to-use"></a>

### When to Use

Do

Use the multi input:

- To provide the value help option to help users select or search for multiple business objects.
- To let users select multiple ranges (with the value help).
- To enable users to add custom values.

Don't

Don’t use the multi input:

- To choose multiple options from a large list.
- If there is not enough space available on the screen.
- To choose only one option from a list.

<a id="usage-anatomy"></a>

### Anatomy

1. **Tokens:** Show individual selected values.
2. **Input field:** Area for displaying tokens and typing text.
3. **Value help icon:** Trigger for opening a value help dialog.

![Anatomy of a multi input](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/multi-input-web-component/media_179a49fb25ca37f4846713e658ec603473521c8dd.png?width=750&format=png&optimize=medium)

*Anatomy of a multi input*

<a id="usage-types"></a>

### Types

<a id="usage-with-tokens"></a>

#### With Tokens

<a id="usage-predefined-tokens-only"></a>

##### Predefined Tokens Only

The user can write text in the input field that does not correspond with the predefined values in the list, but a token isn’t created and the text just appears in the input field.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/multi-input-web-component/media_1eca59db8611dbf9f8e2fe78f28310e26df1ee011.png?width=750&format=png&optimize=medium)

*Multi Input with predefined tokens*

<a id="usage-including-token-creation"></a>

##### Including Token Creation

The user can write text in the input field that does not correspond with the predefined values in the list and create tokens with this text.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/multi-input-web-component/media_1b7fb4340e3e0167f439cf2355e317de5ee73fb5a.png?width=750&format=png&optimize=medium)

*Create token from value entered*

<a id="usage-with-value-help-icon"></a>

#### With Value Help Icon

You can add a value help icon in the input field to trigger a separate value help dialog for selecting the values. The dialog must be implemented separately.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/multi-input-web-component/media_18bcc0fe1dc3344669da0a49fa040110aaa1bb9f4.png?width=750&format=png&optimize=medium)

*Basic multi input with value help icon*

<a id="usage-behavior-and-interaction"></a>

### Behavior and Interaction

<a id="usage-selectenter-values"></a>

#### Select/Enter Values

To add values to the multi input, users can:

1. Start typing and **select a value** from the dropdown list. The selected values appear as tokens.
2. Type a text and press **Enter** to add a new value. This **creates a new token** with the typed text.

If there isn’t enough space to display all the tokens, an overflow button appears (*n More*, or *n Items*).

The user can only enter a value once. The multi input displays an error if the same token is selected twice.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/multi-input-web-component/media_128a7ea8fad4a31335cb64ea3f1d1b714935bc7b0.png?width=750&format=png&optimize=medium)

*Select/Enter Values*

<a id="usage-viewadjust-selection"></a>

#### View/Adjust Selection

If tokens are hidden in the overflow, clicking *n More* or *n Items* **displays all the selected values**.

To **remove an item from the selection**, users can

- Click the “X” icon in the token.
- Focus on the token to select it and use the keyboard delete key to remove the token.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/multi-input-web-component/media_17d26912ef88ef393f5927683361d92c962a6a814.png?width=750&format=png&optimize=medium)

*Multi input with multiple tokens*

<a id="usage-globalization-and-localization"></a>

### Globalization and Localization

The multi input supports left-to-right (LTR) and right-to-left (RTL) reading directions.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/multi-input-web-component/media_1a51f18e8b2d6d8afbaafb50332d2dbbcdf493971.png?width=750&format=png&optimize=medium)

*Multi input \- LTR and RTL reading directions*

<a id="usage-related-links"></a>

### Related Links

<a id="usage-components-1"></a>

##### Components

- [Input](input-web-component.md#page-top)
- [Select](select-web-component.md#page-top)
- [Combobox](combo-box-web-component.md#page-top)
- [Multi Combobox](multi-combo-box-web-component.md#page-top)

<a id="usage-implementation-1"></a>

##### Implementation

- [Multi Input](https://sap.github.io/ui5-webcomponents/components/MultiInput/)\
  (UI5 Web Components documentation)

## Style

<a id="tab-style"></a>

[Sumber Style](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/multi-input-web-component/style)

<a id="style-accessing-the-component-in-the-sap-web-ui-kit"></a>

### Accessing the component in the SAP Web UI Kit

The SAP Web UI Kit represents the visual appearance of the component. Design characteristics such as color, metrics and general states can be directly inspected. All the variants of the component can be turned on and off when used in a design file via the property list on the right side of the canvas.

[https://www.figma.com/proto/sJJYBiIu2FVY2MFYmvM1Gx/%CD%8F?page-id\=427%3A10861\&node-id\=427-10862\&viewport\=386%2C240%2C0.56\&t\=6Kzazkqk173hflJQ-1\&scaling\=scale-down-width\&content-scaling\=fixed](https://www.figma.com/proto/sJJYBiIu2FVY2MFYmvM1Gx/%CD%8F?page-id=427%3A10861&node-id=427-10862&viewport=386%2C240%2C0.56&t=6Kzazkqk173hflJQ-1&scaling=scale-down-width&content-scaling=fixed)

<a id="style-related-links"></a>

### Related Links

[Design Language Basics](../foundations/visual/look-feel-and-wording.md#page-top)

Check the Visual Foundations section for design language essentials.

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/multi-input-web-component/usage /design-system/fiori-design-web/v1-154/ui-elements/multi-input-web-component/style -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/multi-input-web-component": {"": "page-top", "multi-input": "page-top", "ui5-multi-input--v10": "page-ui5-multi-input--v10", "usage": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "with-tokens": "usage-with-tokens", "predefined-tokens-only": "usage-predefined-tokens-only", "including-token-creation": "usage-including-token-creation", "with-value-help-icon": "usage-with-value-help-icon", "behavior-and-interaction": "usage-behavior-and-interaction", "selectenter-values": "usage-selectenter-values", "viewadjust-selection": "usage-viewadjust-selection", "globalization-and-localization": "usage-globalization-and-localization", "related-links": "usage-related-links", "components-1": "usage-components-1", "implementation-1": "usage-implementation-1", "style": "tab-style", "accessing-the-component-in-the-sap-web-ui-kit": "style-accessing-the-component-in-the-sap-web-ui-kit"}, "/design-system/fiori-design-web/v1-154/ui-elements/multi-input-web-component/usage": {"": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "with-tokens": "usage-with-tokens", "predefined-tokens-only": "usage-predefined-tokens-only", "including-token-creation": "usage-including-token-creation", "with-value-help-icon": "usage-with-value-help-icon", "behavior-and-interaction": "usage-behavior-and-interaction", "selectenter-values": "usage-selectenter-values", "viewadjust-selection": "usage-viewadjust-selection", "globalization-and-localization": "usage-globalization-and-localization", "related-links": "usage-related-links", "components-1": "usage-components-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/multi-input-web-component/style": {"": "tab-style", "accessing-the-component-in-the-sap-web-ui-kit": "style-accessing-the-component-in-the-sap-web-ui-kit", "related-links": "style-related-links"}} -->
