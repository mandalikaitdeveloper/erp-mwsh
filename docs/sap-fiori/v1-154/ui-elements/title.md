# Title

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/title)

The title control is a simple, large-sized text containing additional semantic information for accessibility purposes.

<a id="page-sapmtitle"></a>

#### sap.m.Title

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/title/usage)

<a id="usage-intro"></a>

## Intro

The title control is a simple, large-sized text containing additional semantic information for accessibility purposes.

The difference between a title and a manually styled heading is that the title can be used by assistive technologies such as screen readers to create a hierarchical site map for faster navigation.

The title is used, for example, by [panel](panel.md#page-top), [toolbar](toolbar-overview.md#page-top), or [list](list-overview.md#page-top) components.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/title/media_1150a96d93b5d339277efc23ab7a6e74867a9f0e5.png?width=750&format=png&optimize=medium)

*Example of a title*

<a id="usage-when-to-use"></a>

## When to Use

**Do**

Use the title if:

- You want to set the title above a table or form.
- You want to show text in the page header.

**Don't**

Don’t use the title if:

- The text is inside a text block.
- The text is inside a form element.

<a id="usage-anatomy"></a>

## Anatomy

1. **Title Text:** A prominent heading that identifies the current view, section, or item. It is visually distinct and helps users quickly understand the structure and main topic of the content.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/title/media_187583df9bf99c1fb0b579152e334a7a8218f7c21.png?width=750&format=png&optimize=medium)

*Anatomy of a title*

<a id="usage-types"></a>

## Types

<a id="usage-header-levels"></a>

### Header Levels

Six semantic header levels are available, ranging from H1 (highest) to H6 (lowest). The higher the level and the larger the font size, the more important the title is.

Even if titles appear in a different order or size for design reasons (for example, H1 \= 20 and H3 \= 30), it’s important to assign them to the correct heading levels (like H1, H2, H3). This helps screen readers understand the structure of the page and guide users through the content properly.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/title/media_13768fb8d1d9a868f88cb1bbafb6d5678bcd0927a.png?width=750&format=png&optimize=medium)

*Title variants for different header levels*

The style of each header level depends on the theme being used and the specific use case. As a result, different styles may be used for titles with the same header level.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/title/media_14e44d03926c03438539aa5d36cb5b47ae41768de.png?width=750&format=png&optimize=medium)

*Header levels with different header styles*

<a id="usage-title-as-a-link"></a>

### Title as a Link

A title can also be used as a link.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/title/media_188b1072bb1cf30fd43c9b58a59891a40f7d736fe.png?width=750&format=png&optimize=medium)

*Title on different title level as a link.*

hint

To add a link to the title:

- Use the content aggregation.
- Add a [link](link.md#page-top) to it.

The content aggregation accepts any control that implements the sap.ui.core.ITitleContent interface.

<a id="usage-responsiveness"></a>

## Responsiveness

You can define whether the text should wrap or truncate directly (property: wrapping). If hyphenation or truncation is not set, the text of the title is wrapped word by word.

For more information on using wrapping and truncation, see [Wrapping and Truncating Text](../foundations/writing-and-wording/ux-writing/wrapping-and-truncating-text.md#page-top).

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/title/media_14ced07484dc40dc123a3b24a81e4b509c5ff9d52.png?width=750&format=png&optimize=medium)

*Truncated title*

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/title/media_173e057e8f6ec5a62a0e2fe85070e5ac55a7024d4.png?width=750&format=png&optimize=medium)

*Wrapped title*

<a id="usage-hyphenation"></a>

### Hyphenation

The title control also supports hyphenation for wrapped texts (property: wrappingtype \= Hyphenated). Switching on hyphenation activates it for all languages that have hyphenation support.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/title/media_13da780fffc9a37001b217091872f7ff6bf4ab95f.png?width=750&format=png&optimize=medium)

*Wrapped, hyphenated title*

guideline

- When using the title in the [dynamic page header](../page-types/page-layouts/dynamic-page-layout.md#page-top), use wrapping in expanded mode and truncation in collapsed mode.
- In other places, such as toolbars or dialog headers, do not use wrapping. Truncate the title instead.

<a id="usage-localization"></a>

## Localization

The title control supports left-to-right (LTR) and right-to-left (RTL) reading directions.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/title/media_15f8f969d8feefda5c16db549c926f8b99ec80e63.png?width=750&format=png&optimize=medium)

*Title – left-to-right*

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/title/media_11f625a1187769f2248cb979fdf496f105f2dab27.png?width=750&format=png&optimize=medium)

*Title – right-to-left*

<a id="usage-related-links"></a>

## Related Links

<a id="usage-elements-and-controls-1"></a>

#### Elements and Controls

- [Toolbar](toolbar-overview.md#page-top) (guidelines)
- [Panel](panel.md#page-top) (guidelines)
- [List](list-overview.md#page-top) (guidelines)

<a id="usage-implementation-1"></a>

#### Implementation

- [Title](https://ui5.sap.com/#/entity/sap.m.Title/sample/sap.m.sample.Title) (SAPUI5 samples)
- [Title](https://ui5.sap.com/#/api/sap.m.Title%23constructor) (SAPUI5 API reference)
- [Hyphenation for Text Controls](https://ui5.sap.com/#/topic/6322164936f047de941ec522b95d7b70) (SAPUI5 documentation)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/title/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/title": {"": "page-top", "title": "page-top", "sapmtitle": "page-sapmtitle", "usage": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "header-levels": "usage-header-levels", "title-as-a-link": "usage-title-as-a-link", "responsiveness": "usage-responsiveness", "hyphenation": "usage-hyphenation", "localization": "usage-localization", "related-links": "usage-related-links", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/title/usage": {"": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "header-levels": "usage-header-levels", "title-as-a-link": "usage-title-as-a-link", "responsiveness": "usage-responsiveness", "hyphenation": "usage-hyphenation", "localization": "usage-localization", "related-links": "usage-related-links", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}} -->
