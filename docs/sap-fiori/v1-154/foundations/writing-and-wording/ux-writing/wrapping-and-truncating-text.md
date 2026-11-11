# Wrapping and Truncating Text

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/writing-and-wording/ux-writing/wrapping-and-truncating-text)

<a id="page-intro"></a>

## Intro

Wrapping and truncation define how text behaves when the length of the text exceeds the available space. The responsive behavior is device-independent and is the same on all form factors. Different controls make use of wrapping and/or truncation. This article provides an overview of best practices.

<a id="page-types"></a>

## Types

There are three types of responsive behavior for text that doesn’t fit onto a line:

- Wrapping
- Truncation
- A combination of wrapping and truncation

<a id="page-wrapping"></a>

### Wrapping

Excess text moves down to the next line.

Note: If you switch on hyphenation, there is always a minimum of 3 characters at the end of the line before wrapping and at the start of the next line after wrapping.

![Text wraps](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/writing-and-wording/ux-writing/media_1d419f1924f835e221e06091f91571998b352d747.png?width=750&format=png&optimize=medium)

*Text wraps*

<a id="page-truncation"></a>

### Truncation

Excess text is cut off and is no longer visible. A truncation indicator appears at the end of the line (…).

Note: The truncation indicator for multiple lines depends on the browser line clamping support. For browsers that support it, this will be shown as ellipsis (…), whereas in other browsers, the overflowing text will just be cut off.

![Text truncates](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/writing-and-wording/ux-writing/media_1e29568ed00b003da1cde02abdccaa828d6265be2.png?width=750&format=png&optimize=medium)

*Text truncates*

<a id="page-wrapping-and-truncation"></a>

### Wrapping and Truncation

Wrapping and truncation are combined. For example, a text might wrap over two lines and then truncate.

![Combination: The text wraps over three lines and then truncates](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/writing-and-wording/ux-writing/media_173d3be88e6d8755e17c159d14d4cf0952a7f31ab.png?width=750&format=png&optimize=medium)

*Combination: The text wraps over three lines and then truncates*

<a id="page-usage"></a>

## Usage

Follow the best practices below to decide whether to use truncation, wrapping, or a combination of both for your use case.

<a id="page-use-wrapping-if"></a>

### Use wrapping if:

- The information is crucial for the user.
- The user is required to read the full text (for example, in consent forms).
- You are uncertain about how important the text is for the user.
- You want to display numbers in a piece of continuous text. In this case, use the [text](../../../ui-elements/text.md#page-top) control to avoid truncated numbers.
- You are using the title control outside of [toolbars](../../../ui-elements/toolbar-overview.md#page-top), the [launchpad shell bar](../../../ui-elements/shell-bar.md#page-top), and the [dialog header](../../../ui-elements/dialog.md).
- The text for a list item is crucial for the user. In this case, use the [custom list item](../../../ui-elements/list-overview.md#usage-custom-list-items) in combination with the [text](../../../ui-elements/text.md#page-top) control.
- You are using a [label](../../../ui-elements/label.md#page-top), [object status](../../../ui-elements/object-display-elements.md#usage-object-status), or [link](../../../ui-elements/link.md#page-top). For these controls, use a short, precise text.

<a id="page-use-truncation-if"></a>

### Use truncation if:

- The text contains only secondary information. In this case, provide the user with a quick way to see the full text **with one interaction**, such as one click. An example might be a text link that opens a [popover](../../../ui-elements/popover.md#page-top) with the full text and additional information.
- The control is designed to save vertical space, and only allows one line of text with a limited width (for example, the title of a [toolbar](../../../ui-elements/toolbar-overview.md#page-top)).
- You use complex tables, such as the [grid table](../../../ui-elements/grid-table.md#page-top), [analytical table](../../../ui-elements/analytical-table-alv.md#page-top), or [tree table](../../../ui-elements/tree-table.md#page-top) to avoid performance issues.
- You use the standard list item, object list item, input list item, display list item, or action list item. Provide the truncated information in the header of the linked page. If the item has no navigation target, provide the user with another way of displaying the truncated information. One option might be to provide a text link that opens a popover with the full text and additional information, for example. Do not use a [tooltip](../../best-practices/ui-elements/using-tooltips.md#page-do-not-use-a-tooltip-if) to show the full text.\
  **SAP S/4HANA Only:**\
  You can opt to offer tooltips for the column headers of tables. This allows users to read the full column header text without resizing.

<a id="page-use-a-combination-of-wrapping-and-truncation-if"></a>

### Use a combination of wrapping and truncation if:

- The text is a teaser or serves as an appetizer for a longer text, such as an article. In this case, use the [text](../../../ui-elements/text.md#page-top) control with the property MaxLines.
- The control is designed to save vertical space, and only allows a limited number of lines, with a limited width (for example, [tiles](../../../ui-elements/tile.md#page-top) with 2 lines for the title).

<a id="page-do-not-use-wrapping-truncation-or-the-combination-of-both-techniques-if"></a>

### Do not use wrapping, truncation, or the combination of both techniques if:

- You want to show a standalone numeric value, such as 1,000.00 EUR. Use the [object number](../../../ui-elements/object-display-elements.md#page-top) with a formatter and a short or medium format instead.
- The text is inside another UI element that is not intended to wrap (such as a [button](../../../ui-elements/button.md#page-top)).

<a id="page-resources"></a>

## Resources

Want to dive deeper? Follow the links below to find out more about related controls, the SAPUI5 implementation, and the visual design.

<a id="page-elements-and-controls"></a>

#### Elements and Controls

- [Text](../../../ui-elements/text.md#page-top) (guidelines)
- [Label](../../../ui-elements/label.md#page-top) (guidelines)
- [Object Display Components](../../../ui-elements/object-display-elements.md#page-top) (guidelines)
- [Link](../../../ui-elements/link.md#page-top) (guidelines)

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/foundations/writing-and-wording/ux-writing/wrapping-and-truncating-text": {"": "page-top", "wrapping-and-truncating-text": "page-top", "intro": "page-intro", "types": "page-types", "wrapping": "page-wrapping", "truncation": "page-truncation", "wrapping-and-truncation": "page-wrapping-and-truncation", "usage": "page-usage", "use-wrapping-if": "page-use-wrapping-if", "use-truncation-if": "page-use-truncation-if", "use-a-combination-of-wrapping-and-truncation-if": "page-use-a-combination-of-wrapping-and-truncation-if", "do-not-use-wrapping-truncation-or-the-combination-of-both-techniques-if": "page-do-not-use-wrapping-truncation-or-the-combination-of-both-techniques-if", "resources": "page-resources", "elements-and-controls": "page-elements-and-controls"}} -->
