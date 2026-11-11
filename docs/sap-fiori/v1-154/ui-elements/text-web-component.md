# Text

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/text-web-component)

You can use the text component to display a given text.

<a id="page-ui5-text"></a>

#### ui5-text

## Usage

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/text-web-component/usage)

information

This guideline describes the **target design** for the text. Some features are not yet implemented in the text web component.

<a id="usage-intro"></a>

### Intro

You can use the text component to display a given text.

<a id="usage-when-to-use"></a>

### When to Use

Do

Use the text component if you want to display text inside a form, table, or other content area.

Don't

Don’t use the text component if you want to label another component (such as an input field). Use the [label](label-web-component.md#page-top) instead.

<a id="usage-behavior-and-interaction"></a>

### Behavior and Interaction

<a id="usage-wrapping-and-truncation"></a>

#### Wrapping and Truncation

A text can wrap, truncate, or combine wrapping and truncation. In the combined variant, you define a maximum number of lines. The text wraps until the last line is reached and truncates at the end of the last line.

![Text wraps](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/text-web-component/media_161286b2e75853e8cb28af1007dc0ca94250b63b7.png?width=750&format=png&optimize=medium)

*Text wraps*

![Text truncates](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/text-web-component/media_135c8c8f6e15ccf6a41e4610360c95aa08ca5e26e.png?width=750&format=png&optimize=medium)

*Text truncates*

![Combined wrapping and truncation with 2 lines](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/text-web-component/media_1868732a9a010fc5c593186caa047904db53c29d9.png?width=750&format=png&optimize=medium)

*Combined wrapping and truncation with 2 lines*

<a id="usage-wrapping-with-hyphenation"></a>

#### Wrapping with Hyphenation

Text can wrap with or without hyphenation. If you activate hyphenation, words that no longer fit into the current line are split in to syllables. Syllables that don’t fit into the current line are wrapped to the next line. The breakpoint is marked with a hyphen.

![Text wraps with hyphenation](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/text-web-component/media_1d581262e56c5d882d5ce748e19d0d6db00284531.png?width=750&format=png&optimize=medium)

*Text wraps with hyphenation*

<a id="usage-preserve-white-space"></a>

#### Preserve White Space

Some text formats can include spaces (such as ID formats with spaces and tabs). To ensure that these texts are displayed accurately, you can configure the text component to preserve white space within the text.

![Text with and without preserved white space](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/text-web-component/media_139e58ba32ec71f0897f5735a76c522fd46217466.png?width=750&format=png&optimize=medium)

*Text with and without preserved white space*

<a id="usage-empty-indicator-mode"></a>

#### Empty Indicator Mode

You can display an n-dash (“–”) to denote an empty text. This can make information easier for users to scan, such as empty values in forms.

Depending on the user’s language, the symbol may vary.

![Empty text indicator in a form](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/text-web-component/media_13fa7c0b316b9eb435930db30c2b1c7431ef489d3.png?width=750&format=png&optimize=medium)

*Empty text indicator in a form*

<a id="usage-related-links"></a>

### Related Links

<a id="usage-components-1"></a>

##### Components

- [Label](label-web-component.md#page-top)
- [Wrapping and Truncation](../foundations/interaction/wrapping-and-truncation.md#page-top)

<a id="usage-implementation-1"></a>

##### Implementation

- [Text](https://sap.github.io/ui5-webcomponents/components/Text/)\
  (UI5 Web Components documentation)

## Style

<a id="tab-style"></a>

[Sumber Style](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/text-web-component/style)

<a id="style-accessing-the-component-in-the-sap-web-ui-kit"></a>

### Accessing the component in the SAP Web UI Kit

The SAP Web UI Kit represents the visual appearance of the component. Design characteristics such as color, metrics and general states can be directly inspected. All the variants of the component can be turned on and off when used in a design file via the property list on the right side of the canvas.

[https://www.figma.com/proto/sJJYBiIu2FVY2MFYmvM1Gx/%CD%8F?page-id\=799%3A23294\&node-id\=799-23296\&viewport\=550%2C501%2C0.87\&t\=1GQmJI5CM0xPLDWG-1\&scaling\=min-zoom\&content-scaling\=fixed](https://www.figma.com/proto/sJJYBiIu2FVY2MFYmvM1Gx/%CD%8F?page-id=799%3A23294&node-id=799-23296&viewport=550%2C501%2C0.87&t=1GQmJI5CM0xPLDWG-1&scaling=min-zoom&content-scaling=fixed)

<a id="style-related-links"></a>

### Related Links

[Design Language Basics](../foundations/visual/look-feel-and-wording.md#page-top)

Check the Visual Foundations section for design language essentials.

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/text-web-component/usage /design-system/fiori-design-web/v1-154/ui-elements/text-web-component/style -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/text-web-component": {"": "page-top", "text": "page-top", "ui5-text": "page-ui5-text", "usage": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "behavior-and-interaction": "usage-behavior-and-interaction", "wrapping-and-truncation": "usage-wrapping-and-truncation", "wrapping-with-hyphenation": "usage-wrapping-with-hyphenation", "preserve-white-space": "usage-preserve-white-space", "empty-indicator-mode": "usage-empty-indicator-mode", "related-links": "usage-related-links", "components-1": "usage-components-1", "implementation-1": "usage-implementation-1", "style": "tab-style", "accessing-the-component-in-the-sap-web-ui-kit": "style-accessing-the-component-in-the-sap-web-ui-kit"}, "/design-system/fiori-design-web/v1-154/ui-elements/text-web-component/usage": {"": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "behavior-and-interaction": "usage-behavior-and-interaction", "wrapping-and-truncation": "usage-wrapping-and-truncation", "wrapping-with-hyphenation": "usage-wrapping-with-hyphenation", "preserve-white-space": "usage-preserve-white-space", "empty-indicator-mode": "usage-empty-indicator-mode", "related-links": "usage-related-links", "components-1": "usage-components-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/text-web-component/style": {"": "tab-style", "accessing-the-component-in-the-sap-web-ui-kit": "style-accessing-the-component-in-the-sap-web-ui-kit", "related-links": "style-related-links"}} -->
