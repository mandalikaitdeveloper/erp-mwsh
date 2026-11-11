# Tag

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/tag-web-component)

A tag provides additional information about an object, such as a number or KPI.

<a id="page-ui5-tag"></a>

#### ui5-tag

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/tag-web-component/usage)

<a id="usage-intro"></a>

## Intro

A tag provides additional information about an object, such as a number or a KPI (Key Performance Indicator). It directs the user’s attention to specific details like state, quantity, or condition and can include both icons and text.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/tag-web-component/media_1475fdf622d3b1064b36d82694496c72b7fd95166.png?width=750&format=png&optimize=medium)

Tag examples

<a id="usage-when-to-use"></a>

## When to Use

Do

Use the tag:

- To display complementary information for an object, such as a number or a KPI.
- To show certain information (such as a category or status) in a compact form.

Don't

Don’t use the tag:

- To represent [tokens](https://sap.github.io/ui5-webcomponents/components/Token/) in the [input](input-web-component.md#page-top) component.
- To represent a [badge](button-web-component.md) for a button.

toptip

- Avoid adding too much text to a tag.
- Don't use single letters or numbers on a tag (minimum width applies).
- Use only one icon in an icon-only design.
- Don’t overuse tags on pages.

<a id="usage-anatomy"></a>

## Anatomy

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/tag-web-component/media_1e52781f3b26bc13557fd22b6b88b0e313d7735d1.png?width=750&format=png&optimize=medium)

Tag anatomy

1. **Background:** Different background colors allow customization or semantic coloring.
2. **Text/Icon:** Describes or visualizes the information displayed. You can show both an icon and text, only an icon, or only text.

<a id="usage-types"></a>

## Types

<a id="usage-size-and-semantic-meaning"></a>

### Size and Semantic Meaning

The tag component offers a range of visualizations to cover different use cases, including small/large sizes and [value states](../foundations/interaction/states/interaction-foundations-value-states.md#page-top). Small is the default size, and is often used in tables and lists to indicate a general status. Large is typically used in object headers.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/tag-web-component/media_1eb10c301c94789059b025a5ff0c81431c301b38b.png?width=750&format=png&optimize=medium)

Tag sizing and semantic meaning

<a id="usage-variants"></a>

### Variants

The tag can contain only an icon, only text, or both an icon and text.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/tag-web-component/media_192e58223d13b86b9e2282a3849f2412648610eda.png?width=750&format=png&optimize=medium)

Tag variants

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

<a id="usage-states"></a>

### States

The tag component has an “Active” state that should only be used to display additional information (typically in a [popover](popover.md#page-top)) using the progressive disclosure technique.

<a id="usage-responsiveness"></a>

## Responsiveness

Text in a tag can be wrapped by word or truncated with the ellipses. For more information, see [Wrapping and Truncation](../foundations/interaction/wrapping-and-truncation.md#page-top).

<a id="usage-related-links"></a>

## Related Links

<a id="usage-guidelines-1"></a>

#### Guidelines

- [Value States](../foundations/interaction/states/interaction-foundations-value-states.md#page-top)
- [Wrapping and Truncation](../foundations/interaction/wrapping-and-truncation.md#page-top)

<a id="usage-implementation-1"></a>

#### Implementation

- [Tag](https://sap.github.io/ui5-webcomponents/components/Tag/) (SAP Web Components)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/tag-web-component/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/tag-web-component": {"": "page-top", "tag": "page-top", "ui5-tag": "page-ui5-tag", "usage": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "size-and-semantic-meaning": "usage-size-and-semantic-meaning", "variants": "usage-variants", "behavior-and-interaction": "usage-behavior-and-interaction", "states": "usage-states", "responsiveness": "usage-responsiveness", "related-links": "usage-related-links", "guidelines-1": "usage-guidelines-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/tag-web-component/usage": {"": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "size-and-semantic-meaning": "usage-size-and-semantic-meaning", "variants": "usage-variants", "behavior-and-interaction": "usage-behavior-and-interaction", "states": "usage-states", "responsiveness": "usage-responsiveness", "related-links": "usage-related-links", "guidelines-1": "usage-guidelines-1", "implementation-1": "usage-implementation-1"}} -->
