# Title

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/title-web-component)

The title is a simple, large-sized text containing additional semantic information about the header level for accessibility purposes.

<a id="page-ui5-title"></a>

#### ui5-title

## Usage

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/title-web-component/usage)

<a id="usage-intro"></a>

### Intro

The title is a simple, large-sized text containing additional semantic information about the header level for accessibility purposes.

[https://www.sap.com/design-system/live-examples/Title/Title\_LE\_H1toH6.html](https://www.sap.com/design-system/live-examples/Title/Title_LE_H1toH6.html)

*Title levels 1-6*

<a id="usage-when-to-use"></a>

### When to Use

Do

Use the title:

- To display a title above a table or form.
- To show headings in the page header.

Don't

Don’t use the title:

- If text is inside a text block. Use normal text instead.
- If text is inside a form element. Use the [label](label-web-component.md#page-top) instead.

<a id="usage-types"></a>

### Types

<a id="usage-header-level"></a>

#### Header Level

Six semantic header levels are available, ranging from H1 (highest) to H6 (lowest). The higher the level and the larger the font size, the more important the title is.

Even if titles presented on the page in a mixed order for visual appeal, assigning them to the correct header level ensures that the semantic meaning of the title is described correctly for screen reader users.

[https://www.sap.com/design-system/live-examples/Title/Title\_LE\_VariantsOfHeaderLevels.html](https://www.sap.com/design-system/live-examples/Title/Title_LE_VariantsOfHeaderLevels.html)

*Title variants for different header levels*

<a id="usage-header-style"></a>

#### Header Style

The style of each header level depends on the theme being used and the specific use case. As a result, different styles may be used for titles with the same header level.

[https://www.sap.com/design-system/live-examples/Title/Title\_LE\_VariantsOfHeaderStyles.html](https://www.sap.com/design-system/live-examples/Title/Title_LE_VariantsOfHeaderStyles.html)

*Header levels with different header styles*

<a id="usage-title-as-a-link"></a>

#### Title as a Link

A title can also be a link.

[https://www.sap.com/design-system/live-examples/Title/Title\_LE\_TitleAsLink.html](https://www.sap.com/design-system/live-examples/Title/Title_LE_TitleAsLink.html)

*Title on different title level as a link – live example*

<a id="usage-responsive-behavior"></a>

### Responsive Behavior

<a id="usage-wrapping-and-truncation"></a>

#### Wrapping and Truncation

You can define whether the text should wrap or truncate when there is not enough space.

For example:

- If the title is placed outside components like a toolbar, shell bar, or dialog (dialog header), use wrapping.
- If the component is designed to save vertical space, and only allows one line of the text with a limited width (like the title of a toolbar), use truncation.

[https://www.sap.com/design-system/live-examples/Title/Title\_LE\_WrappedAndTruncatedTitle.html](https://www.sap.com/design-system/live-examples/Title/Title_LE_WrappedAndTruncatedTitle.html)

*Wrapped and truncated titles*

<a id="usage-related-links"></a>

### Related Links

<a id="usage-components-1"></a>

##### Components

- [Label](label-web-component.md#page-top)
- [Link](link-web-component.md#page-top)
- [Theming](../foundations/visual/theming.md#page-top)

<a id="usage-implementation-1"></a>

##### Implementation

- [Title](https://sap.github.io/ui5-webcomponents/components/Title/)\
  (UI5 Web Components documentation)

## Style

<a id="tab-style"></a>

[Sumber Style](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/title-web-component/style)

<a id="style-accessing-the-component-in-the-sap-web-ui-kit"></a>

### Accessing the component in the SAP Web UI Kit

The SAP Web UI Kit represents the visual appearance of the component. Design characteristics such as color, metrics and general states can be directly inspected. All the variants of the component can be turned on and off when used in a design file via the property list on the right side of the canvas.

[https://www.figma.com/proto/sJJYBiIu2FVY2MFYmvM1Gx/%CD%8F?page-id\=485%3A55627\&node-id\=485-55628\&viewport\=877%2C549%2C0.79\&t\=DRPM2dVZKtmNvNrI-1\&scaling\=scale-down-width\&content-scaling\=fixed](https://www.figma.com/proto/sJJYBiIu2FVY2MFYmvM1Gx/%CD%8F?page-id=485%3A55627&node-id=485-55628&viewport=877%2C549%2C0.79&t=DRPM2dVZKtmNvNrI-1&scaling=scale-down-width&content-scaling=fixed)

<a id="style-related-links"></a>

### Related Links

[Design Language Basics](../foundations/visual/look-feel-and-wording.md#page-top)

Check the Visual Foundations section for design language essentials.

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/title-web-component/usage /design-system/fiori-design-web/v1-154/ui-elements/title-web-component/style -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/title-web-component": {"": "page-top", "title": "page-top", "ui5-title": "page-ui5-title", "usage": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "types": "usage-types", "header-level": "usage-header-level", "header-style": "usage-header-style", "title-as-a-link": "usage-title-as-a-link", "responsive-behavior": "usage-responsive-behavior", "wrapping-and-truncation": "usage-wrapping-and-truncation", "related-links": "usage-related-links", "components-1": "usage-components-1", "implementation-1": "usage-implementation-1", "style": "tab-style", "accessing-the-component-in-the-sap-web-ui-kit": "style-accessing-the-component-in-the-sap-web-ui-kit"}, "/design-system/fiori-design-web/v1-154/ui-elements/title-web-component/usage": {"": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "types": "usage-types", "header-level": "usage-header-level", "header-style": "usage-header-style", "title-as-a-link": "usage-title-as-a-link", "responsive-behavior": "usage-responsive-behavior", "wrapping-and-truncation": "usage-wrapping-and-truncation", "related-links": "usage-related-links", "components-1": "usage-components-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/title-web-component/style": {"": "tab-style", "accessing-the-component-in-the-sap-web-ui-kit": "style-accessing-the-component-in-the-sap-web-ui-kit", "related-links": "style-related-links"}} -->
