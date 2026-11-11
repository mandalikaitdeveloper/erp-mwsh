# Expandable Text

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/expandable-text)

The expandable text control provides access to truncated text.

<a id="page-sapmexpandabletext"></a>

#### sap.m.ExpandableText

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/expandable-text/usage)

<a id="usage-intro"></a>

## Intro

The expandable text component lets users view longer pieces of content without taking up too much space in the layout. It shows a short preview of the text by default, with a *Show More* link to reveal the full content and a *Show Less* link to collapse it again. Depending on the design, the text can expand inline or open in a popover.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/expandable-text/media_1ae4d6b6bfff4bbb09015027a27bf9f24a3e54743.png?width=750&format=png&optimize=medium)

*Expandable text*

**Do**

Use expandable text if:

- You need to handle long texts or descriptions inside a responsive table, list or form.
- You need to provide access to truncated text.

**Don't**

Do not use expandable text if:

- You need to display text within UI tables (grid table, tree table, analytical table) or the Gantt chart.
- You can provide short and meaningful alternatives.
- The content is critical for the user. In this case, use short descriptions that fit into the available space.

toptip

- Adapt the number of characters shown before truncation to fit your use case (default: 100 characters).
- If using a popover: make sure that the width of the popover always corresponds to the length of the text.
- If you use the expandable text in a table, set minimal padding to avoid extra white space within the rows.

<a id="usage-anatomy"></a>

## Anatomy

<a id="usage-expandable-text"></a>

### Expandable Text

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/expandable-text/media_1a638289403924b7261b6d86fefebe1526a5ec3d0.png?width=750&format=png&optimize=medium)

Expandable text anatomy

The expandable text component has two display modes \- inline and popover \- but its core structure includes the same two elements:

1. **Main text:** A collapsed text block that shows only part of the content.
2. **Expand text link:** A *Show More* or similar link that reveals the full content when activated.

<a id="usage-popover"></a>

### Popover

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/expandable-text/media_1ce5cad845d45de471f9af9303ed8f5ff735be7cd.png?width=750&format=png&optimize=medium)

Popover anatomy

The expandable text component’s popover feature consists of four parts:

1. **Main text:** Expanded main text area.
2. **Shadow:** Shadow that makes the popover stand out.
3. **Border:** Surrounding border.
4. **Pointing arrow (optional):** An optional arrow showing text relation.

<a id="usage-types"></a>

## Types

The expandable text component supports three usage types:

<a id="usage-collapsed-text"></a>

### Collapsed text

The text is truncated and a *Show More* link is shown to reveal the full content.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/expandable-text/media_1da540e1f240b0d284699eaede5b0a4943716aa59.png?width=750&format=png&optimize=medium)

Text component (collapsed)

<a id="usage-expanded-text"></a>

### Expanded text

The full text is visible with a *Show Less* link to collapse the content again.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/expandable-text/media_1632d46e208b03dc18bc85f21a11f393bdcb2e55a.png?width=750&format=png&optimize=medium)

Text component (expanded)

<a id="usage-popover-optional"></a>

### Popover (optional)

Instead of expanding inline, the full content appears in a popover. The popover can include an arrow pointer positioned on any of its four sides.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/expandable-text/media_1a01b2ce8a4960f6ef13991b7630a9ab9492a8d0f.png?width=750&format=png&optimize=medium)

Popover (optional)

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

<a id="usage-expandingcollapsing-the-text"></a>

### Expanding/Collapsing the Text

Clicking the *Show More* link reveals the full content, either inline or in a popover, depending on the implementation.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/expandable-text/media_1a9e4f035c80a1ec99dfece298dfc69466ccc3390.png?width=750&format=png&optimize=medium)

Text component (collapsed \+ expanded)

Clicking the *Show Less* link collapses the content again. If a popover is used, it can be closed by clicking *Show Less* or clicking outside the popover.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/expandable-text/media_140e78a1d636bb3e41270b965a445047c9eb5a008.png?width=750&format=png&optimize=medium)

Text component (collapsed) with a popover on hover state

When the text is fully visible, the *Show More* link is replaced by a *Show Less* link.

<a id="usage-responsiveness"></a>

## Responsiveness

In sizes S, M, L, and XL, the text can expand either on the page or in a popover. On size S (small \- typically mobile devices), popovers don’t appear as floating boxes. Instead, they expand to cover the full screen, making it easier for users to read and interact with the content.

<a id="usage-localization"></a>

## Localization

The expandable text component supports both left-to-right (LTR) and right-to-left (RTL) reading directions, adapting to the user's language settings. In each case, the text aligns with the reading flow, and the *Show More/Show Less* link appears at the end of the truncated line, positioned according to the text direction (right side for LTR, left side for RTL).

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/expandable-text/media_1b0755305cce49f83613a16b3800dbf7a867f2864.png?width=750&format=png&optimize=medium)

Expandable text in left-to-right mode

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/expandable-text/media_17df4769b5ccd67e0b5aa938958ae4854b88658e8.png?width=750&format=png&optimize=medium)

Expandable text in right-to-left mode

<a id="usage-related-links"></a>

## Related Links

<a id="usage-elements-and-controls-1"></a>

#### Elements and Controls

- [Text](text.md#page-top) (Guidelines)
- [Link](link.md#page-top) (Guidelines)
- [Popover](popover.md#page-top) (Guidelines)

<a id="usage-implementation-1"></a>

#### Implementation

- [Expandable text](https://ui5.sap.com/#/entity/sap.m.ExpandableText) (SAPUI5 Samples)
- [Expandable text](https://ui5.sap.com/#/api/sap.m.ExpandableText) (SAPUI5 API reference)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/expandable-text/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/expandable-text": {"": "page-top", "expandable-text": "page-top", "sapmexpandabletext": "page-sapmexpandabletext", "usage": "tab-usage", "intro": "usage-intro", "anatomy": "usage-anatomy", "popover": "usage-popover", "types": "usage-types", "collapsed-text": "usage-collapsed-text", "expanded-text": "usage-expanded-text", "popover-optional": "usage-popover-optional", "behavior-and-interaction": "usage-behavior-and-interaction", "expandingcollapsing-the-text": "usage-expandingcollapsing-the-text", "responsiveness": "usage-responsiveness", "localization": "usage-localization", "related-links": "usage-related-links", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/expandable-text/usage": {"": "tab-usage", "intro": "usage-intro", "anatomy": "usage-anatomy", "expandable-text": "usage-expandable-text", "popover": "usage-popover", "types": "usage-types", "collapsed-text": "usage-collapsed-text", "expanded-text": "usage-expanded-text", "popover-optional": "usage-popover-optional", "behavior-and-interaction": "usage-behavior-and-interaction", "expandingcollapsing-the-text": "usage-expandingcollapsing-the-text", "responsiveness": "usage-responsiveness", "localization": "usage-localization", "related-links": "usage-related-links", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}} -->
