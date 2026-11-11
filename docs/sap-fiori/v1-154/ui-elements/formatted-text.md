# Formatted Text

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/formatted-text)

The formatted text control displays HTML text.

<a id="page-sapmformattedtext"></a>

#### sap.m.FormattedText

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/formatted-text/usage)

<a id="usage-intro"></a>

## Intro

The formatted text control displays HTML text. You can format the text using HTML tags or embed formatted text.

![Example](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/formatted-text/media_1ad302b9081d3eac381c9202963c8e33714f082fa.png?width=750&format=png&optimize=medium)

*Example*

<a id="usage-when-to-use"></a>

## When to Use

<a id="usage-use-the-formatted-text-control-to"></a>

### Use the formatted text control to:

- Embed formatted HTML text.
- Display longer texts, such as descriptions, legal texts, or manuals.
- Display simple lists with bullet points or numbers.
- Display code.

<a id="usage-do-not-use-the-formatted-text-control-to"></a>

### Do not use the formatted text control to:

- Display In-app help or explanations on how to use your app.
- Display a simple and short text. Use the [text](text.md#page-top) control instead.
- Display a semantically-colored text or a status. Use the [object status](object-display-elements.md) instead
- Display an object name with or brief additional information. Use the [object identifier](object-display-elements.md#page-top) instead.
- Display a number or sum. Use the [object number](object-display-elements.md#usage-object-number) instead.
- Display a currency. Use the [currency](currency.md#page-top) control instead.
- Display a label. Use the [label](label.md#page-top) control instead.
- Display a single headline. Use the [title](title.md#page-top) control instead.
- Let the user to type in longer texts and format them. Use the [rich text editor](rich-text-editor.md#page-top) instead.

<a id="usage-components"></a>

## Components

By default, the control uses the standard font and headlines. It supports the following HTML tags:

<a id="usage-text-styling"></a>

### Text Styling

\<div\> \<div\>HTML Tag\</div\> \<div\>Effect\</div\> \</div\> \<div\> \<div\>a\</div\> \<div\>Link or anchor\</div\> \</div\> \<div\> \<div\>abbr\</div\> \<div\>Abbreviation\</div\> \</div\> \<div\> \<div\>bdi\</div\> \<div\>Bidirectional isolation of a certain text\</div\> \</div\> \<div\> \<div\>blockquote\</div\> \<div\>Quote\</div\> \</div\> \<div\> \<div\>cite\</div\> \<div\>Short quote\</div\> \</div\> \<div\> \<div\>code\</div\> \<div\>Code style\</div\> \</div\> \<div\> \<div\>dir\</div\> \<div\>Explicit text direction of a certain text\</div\> \</div\> \<div\> \<div\>em\</div\> \<div\>Italic text\</div\> \</div\> \<div\> \<div\>pre\</div\> \<div\>Preformatted text\</div\> \</div\> \<div\> \<div\>strong\</div\> \<div\>Bold text\</div\> \</div\>

<a id="usage-list"></a>

### List

\<div\> \<div\>HTML Tag\</div\> \<div\>Effect\</div\> \</div\> \<div\> \<div\>dl\</div\> \<div\>Description list\</div\> \</div\> \<div\> \<div\>dt\</div\> \<div\>Description term\<br\>(of a description list)\</div\> \</div\> \<div\> \<div\>ul\</div\> \<div\>Unordered list\</div\> \</div\> \<div\> \<div\>ol\</div\> \<div\>Ordered list\</div\> \</div\> \<div\> \<div\>li\</div\> \<div\>List item\<br\>(of an unordered or ordered list)\</div\> \</div\>

<a id="usage-structure"></a>

### Structure

\<div\> \<div\>HTML Tag\</div\> \<div\>Effect\</div\> \</div\> \<div\> \<div\>br\</div\> \<div\>New line\</div\> \</div\> \<div\> \<div\>h1-h6\</div\> \<div\>Headlines 1-6\</div\> \</div\> \<div\> \<div\>p\</div\> \<div\>Paragraph\</div\> \</div\> \<div\> \<div\>span\</div\> \<div\>Generic inline container\</div\> \</div\>

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

The formatted text control itself is not interactive. However, it can contain interactive elements, such as [links](link.md#page-top) and anchors.

<a id="usage-responsiveness"></a>

## Responsiveness

The text automatically adapts to the screen size unless you set a fixed width and/or height.

<a id="usage-examples"></a>

## Examples

Here are some examples that use the various HTML tags.

![Formatted text \- Numbered List](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/formatted-text/media_10760c56d96a4b5c45f34be282c3cf91c2f264ea5.png?width=750&format=png&optimize=medium)

*Formatted text \- Numbered List*

![Formatted text \- Bulleted list](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/formatted-text/media_15dbfc36236ec2fe4584b239f130be922da546a54.png?width=750&format=png&optimize=medium)

*Formatted text \- Bulleted list*

![Formatted text with code](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/formatted-text/media_140c197b7dd36de500323914304430b4b30ee247c.png?width=750&format=png&optimize=medium)

*Formatted text with code*

![Formatted text \- Quote](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/formatted-text/media_1de0356e79410be29b1658830231d11181f4a0249.png?width=750&format=png&optimize=medium)

*Formatted text \- Quote*

<a id="usage-top-tips"></a>

## Top Tips

- Use the different styling options carefully and not for decoration only.
- Consider accessibility, such as color contrast.
- SAP Fiori uses [theming](../foundations/visual/theming.md#page-top). Be aware that if you make custom changes to the HTML (such as changing colors), you need to take care of the theming part as well.
- The text direction is inherited by default. If you want to use a different text direction for part of the formatted text, make use of the bdi and dir HTML tags to set the direction explicitly.

<a id="usage-related-links"></a>

## Related Links

<a id="usage-elements-and-controls"></a>

#### Elements and Controls

- [Text](text.md#page-top) (guidelines)
- [Object Identifier](object-display-elements.md#usage-object-identifier) (guidelines)
- [Object Number](object-display-elements.md#usage-object-number) (guidelines)
- [Object Status](object-display-elements.md) (guidelines)
- [Currency](currency.md#page-top) (guidelines)
- [Label](label.md#page-top) (guidelines)
- [Title](title.md#page-top) (guidelines)
- [Rich Text Editor](rich-text-editor.md#page-top) (guidelines)

<a id="usage-implementation"></a>

#### Implementation

- [Formatted Text](https://ui5.sap.com/#/entity/sap.m.FormattedText) (SAPUI5 samples)
- [Formatted Text](https://ui5.sap.com/#/api/sap.m.FormattedText) (SAPUI5 API reference)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/formatted-text/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/formatted-text": {"": "page-top", "formatted-text": "page-top", "sapmformattedtext": "page-sapmformattedtext", "usage": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "use-the-formatted-text-control-to": "usage-use-the-formatted-text-control-to", "do-not-use-the-formatted-text-control-to": "usage-do-not-use-the-formatted-text-control-to", "components": "usage-components", "text-styling": "usage-text-styling", "list": "usage-list", "structure": "usage-structure", "behavior-and-interaction": "usage-behavior-and-interaction", "responsiveness": "usage-responsiveness", "examples": "usage-examples", "top-tips": "usage-top-tips", "related-links": "usage-related-links", "elements-and-controls": "usage-elements-and-controls", "implementation": "usage-implementation"}, "/design-system/fiori-design-web/v1-154/ui-elements/formatted-text/usage": {"": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "use-the-formatted-text-control-to": "usage-use-the-formatted-text-control-to", "do-not-use-the-formatted-text-control-to": "usage-do-not-use-the-formatted-text-control-to", "components": "usage-components", "text-styling": "usage-text-styling", "list": "usage-list", "structure": "usage-structure", "behavior-and-interaction": "usage-behavior-and-interaction", "responsiveness": "usage-responsiveness", "examples": "usage-examples", "top-tips": "usage-top-tips", "related-links": "usage-related-links", "elements-and-controls": "usage-elements-and-controls", "implementation": "usage-implementation"}} -->
