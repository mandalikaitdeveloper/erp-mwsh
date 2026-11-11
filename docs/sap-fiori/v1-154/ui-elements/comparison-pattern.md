# Comparison Pattern

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/comparison-pattern)

The comparison pattern allows users to select items from a list and display them side-by-side. This makes it easier to compare the characteristics of multiple items.

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/comparison-pattern/usage)

<a id="usage-intro"></a>

## Intro

The comparison pattern allows users to select items from a list and display them side-by-side. This makes it easier to compare the characteristics of multiple items.

<a id="usage-show-comparison-for-selected-items"></a>

#### Show Comparison for Selected Items

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/comparison-pattern/media_1c240b529e72e2fa053c6626e59d9cc68e9fe8645.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/comparison-pattern/media_1f75d4156862def73563bea9dfb2cabfc8ce3e63c.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/comparison-pattern/media_1be038700bc5c44f340832e62a7d25707fcad41b1.png?width=750&format=png&optimize=medium)

<a id="usage-when-to-use"></a>

## When to Use

<a id="usage-use-the-comparison-pattern-if"></a>

### Use the comparison pattern if:

- Users need to compare two or more similar items.
- Users need to compare versions of the same item.
- You are using the [Dynamic Page Layout](../page-types/page-layouts/dynamic-page-layout.md#page-top).

<a id="usage-do-not-use-the-comparison-pattern-if"></a>

### Do not use the comparison pattern if:

- There is no business need for displaying items side-by-side. Don’t use the pattern purely for visualization.
- You want to display only one item. In this case, use the [Object Page Floorplan](../page-types/floorplans/object-page.md#page-top) instead.

<a id="usage-components"></a>

## Components

The comparison pattern comprises the following components. All are mandatory:

- **Triggering action**: Opens the comparison view for the selected items.
- **Header area**: Shows the most important characteristics for identifying and comparing items. Each item is represented by a card.
- **Content area**: Shows all characteristics needed for comparison. Each item is represented by a panel.

<a id="usage-triggering-action"></a>

### Triggering Action

The comparison is triggered by a button (1) on a selection screen (for example, in a table toolbar).

guideline

Use the action text *Compare* or *Compare \[Objects\]*. In parentheses, include a counter for the number of selected items.

For example:\
***Compare (3)***\
***Compare Products (3)***

![Comparison pattern \- Triggering action](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/comparison-pattern/media_1a1bad369233201e6f8eeb12276bccb3b9cc5de5d.png?width=750&format=png&optimize=medium)

*Comparison pattern \- Triggering action*

<a id="usage-header-area"></a>

### Header Area

The [dynamic page header](../page-types/page-layouts/dynamic-page-layout.md#usage-dynamic-page-header) holds the header area of the comparison pattern. To show more of the actual page content, the header content can collapse or expand using defined triggers ([snap on scroll](../page-types/page-layouts/dynamic-page-layout.md) and [snap on click](../page-types/page-layouts/dynamic-page-layout.md)). When launching the app, the header is expanded by default. Users can fix the expanded header content while scrolling through the page content with the [pin feature](../page-types/page-layouts/dynamic-page-layout.md). For more information about the basic behavior of the header, see [Dynamic Page Layout – Dynamic Page Header](../page-types/page-layouts/dynamic-page-layout.md#usage-dynamic-page-header).

The header area of the comparison pattern has two main components:

<a id="usage-carousel"></a>

#### 1\. Carousel

The [carousel control](carousel.md#page-top) displays the items in cards (1).

If there is not enough space to show all cards, paging buttons are displayed. Each time a user navigates left or right, the previous or next card is displayed. This also affects the respective panels in the content area. They are updated with the details of the item represented by the card.

hint

Always show the paging indicator when there is navigation between the cards (property showPageIndicator \= true).

<a id="usage-card"></a>

#### 2\. Card

The card contains the most important characteristics for an item (2). It consists of the card header and the card content.

guideline

- Apply the same size and structure for all cards.
- In the **header area**, show at least a title. A subtitle and image/avatar are optional. Do not show any other information.
- For a lighter and more convenient comparison, limit the details you display in the **card content**. This keeps the cards shorter and easier to read. Use the panels to show more information.

When the header snaps, the information in the header area stays and the card content hides.

![Comparison pattern \- Expanded header](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/comparison-pattern/media_143d009c3a5717257567f4c8abf1186e3e0c84a62.png?width=750&format=png&optimize=medium)

*Comparison pattern \- Expanded header*

![Comparison pattern \- Collapsed header](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/comparison-pattern/media_1ba8fe9dcf9cf09069ffb593203ff99f886b81088.png?width=750&format=png&optimize=medium)

*Comparison pattern \- Collapsed header*

<a id="usage-content-area"></a>

### Content Area

The dynamic page content area holds the content area of the comparison pattern.

The content area must contain at least two panels. For easier and faster comparison, use up to 10 panels to display the specifics of the selected items.

<a id="usage-panel"></a>

#### Panel

The [expandable panel](panel.md) (1) is used to display all comparable characteristics in columns. A column is aligned with the respective card.

The first column of each panel should contain the characteristics of the item represented with the first card, the second column the item represented with the second card, and so on.

A panel must have a title that describes the characteristics. When collapsed (2), the panel displays only the title toolbar.

guideline

- Show at least two panels in the content area.
- For easier and faster comparison, use up to 10 panels to display the specifics of the selected items.
- If an item is missing a characteristic, leave the corresponding field blank. Learn more [here](../foundations/writing-and-wording/ux-writing/ui-text-guidelines-for-sap-fiori.md#page-table-content).

![Comparison pattern \- Content area](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/comparison-pattern/media_1e12ba8b59fd1c613890ea490506e5e18a488886b.png?width=750&format=png&optimize=medium)

*Comparison pattern \- Content area*

![Comparison pattern content area \- Expanded and collapsed panels](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/comparison-pattern/media_17ca99b60d5ed4e25ee0f4e67de1e78c045c02b00.png?width=750&format=png&optimize=medium)

*Comparison pattern content area \- Expanded and collapsed panels*

![Comparison pattern content area \- Missing characteristics](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/comparison-pattern/media_169ca6b9ebee6ed04452914f64c26b519be543baa.png?width=750&format=png&optimize=medium)

*Comparison pattern content area \- Missing characteristics*

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

The expand/collapse header and pin/unpin header features work as described in the [Dynamic Page article](../page-types/page-layouts/dynamic-page-layout.md#usage-behavior-and-interaction).

<a id="usage-adding-more-items"></a>

### Adding More Items

If your users need to add more items while comparing, place an *Add to Comparison* action in the header. For more information, see [Dynamic Page Layout – Header Title](../page-types/page-layouts/dynamic-page-layout.md#usage-header-title).

For adding more items, either show a dialog or the original page the user started from. Make sure that you display the items that are already in the comparison: in the dialog, also show the previously selected items; in the original page, keep the items selected.

<a id="usage-responsiveness"></a>

## Responsiveness

The comparison pattern adapts the number of visible items based on the screen size. If a card is no longer in the visible area, also hide its corresponding column in the panels.

On **size S**, there is only one visible card in the header area and its corresponding panels in the content area. Users can navigate left or right to see the next or previous item.

The comparison pattern maintains the scrolling position of the page when switching to the next or previous item. This feature helps the user focus on a certain characteristic while navigating through the items.

On **size M and larger**, always show two or more cards with their corresponding panel columns in the visible area.

![Size S](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/comparison-pattern/media_10f5040bb2304668d2ce372a46e48408970fd4b41.png?width=750&format=png&optimize=medium)

*Size S*

![Size S \- Snapped header](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/comparison-pattern/media_10fa5fabf470f550788e1d98b053bbe132a0e9abe.png?width=750&format=png&optimize=medium)

*Size S \- Snapped header*

![Size M](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/comparison-pattern/media_19b3e884c60b0afb0e5e25f38274604d1e1760345.png?width=750&format=png&optimize=medium)

*Size M*

![Size M \- Snapped header](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/comparison-pattern/media_1fcd4ed99b77fe13bdfe2bf9cf65caf90c0b6a283.png?width=750&format=png&optimize=medium)

*Size M \- Snapped header*

![Size L](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/comparison-pattern/media_1c0846bcda97560b06be2603f25d4f93072cdac76.png?width=750&format=png&optimize=medium)

*Size L*

![Size L \- Snapped header](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/comparison-pattern/media_1f0f1ff0dd3a85ca4db363c65fd61f30158755c59.png?width=750&format=png&optimize=medium)

*Size L \- Snapped header*

<a id="usage-example"></a>

## Example

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/comparison-pattern/media_13069b3a1a8a77785982960894872c5b18f572c2a.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/comparison-pattern/media_10699030605fe2fb22ce9a39adf6c1414e615d8e2.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/comparison-pattern/media_14ee8dc7c2733b2214127d595a72e4d74b978ff87.png?width=750&format=png&optimize=medium)

<a id="usage-top-tips"></a>

## Top Tips

Compare apples with apples.

<a id="usage-wording"></a>

### Wording

- For triggering the comparison, use a meaningful button text with the number of selected items in brackets. We recommend “Compare (\<number of selected items\>)”, for example, *Compare (3)*.
- Use a page title that describes the task. We recommend “Compare \<selected object type\>”, for example, *Compare Products*.
- Use precise panel titles to describe the characteristics.

<a id="usage-cards"></a>

### Cards

- Show only the most important information for an item on the card.
- If the cards contain only a title, subtitle, and image/avatar, show the dynamic page header in collapsed mode when starting the app.
- Link each item’s object page (if available) to the header area of the card. This gives users access to all the characteristics for a specific item to help them make a final decision.

<a id="usage-related-topics"></a>

## Related Topics

<a id="usage-elements-and-controls"></a>

#### Elements and Controls

- [Carousel](carousel.md#page-top) (guidelines)
- [Panel](panel.md#page-top) (guidelines)

<a id="usage-implementation"></a>

#### Implementation

- [Comparison Pattern](https://ui5.sap.com/#/entity/sap.m.ComparisonPattern) (SAPUI5 samples)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/comparison-pattern/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/comparison-pattern": {"": "page-top", "comparison-pattern": "page-top", "usage": "tab-usage", "intro": "usage-intro", "show-comparison-for-selected-items": "usage-show-comparison-for-selected-items", "when-to-use": "usage-when-to-use", "use-the-comparison-pattern-if": "usage-use-the-comparison-pattern-if", "do-not-use-the-comparison-pattern-if": "usage-do-not-use-the-comparison-pattern-if", "components": "usage-components", "triggering-action": "usage-triggering-action", "header-area": "usage-header-area", "carousel": "usage-carousel", "card": "usage-card", "content-area": "usage-content-area", "panel": "usage-panel", "behavior-and-interaction": "usage-behavior-and-interaction", "adding-more-items": "usage-adding-more-items", "responsiveness": "usage-responsiveness", "example": "usage-example", "top-tips": "usage-top-tips", "wording": "usage-wording", "cards": "usage-cards", "related-topics": "usage-related-topics", "elements-and-controls": "usage-elements-and-controls", "implementation": "usage-implementation"}, "/design-system/fiori-design-web/v1-154/ui-elements/comparison-pattern/usage": {"": "tab-usage", "intro": "usage-intro", "show-comparison-for-selected-items": "usage-show-comparison-for-selected-items", "when-to-use": "usage-when-to-use", "use-the-comparison-pattern-if": "usage-use-the-comparison-pattern-if", "do-not-use-the-comparison-pattern-if": "usage-do-not-use-the-comparison-pattern-if", "components": "usage-components", "triggering-action": "usage-triggering-action", "header-area": "usage-header-area", "carousel": "usage-carousel", "card": "usage-card", "content-area": "usage-content-area", "panel": "usage-panel", "behavior-and-interaction": "usage-behavior-and-interaction", "adding-more-items": "usage-adding-more-items", "responsiveness": "usage-responsiveness", "example": "usage-example", "top-tips": "usage-top-tips", "wording": "usage-wording", "cards": "usage-cards", "related-topics": "usage-related-topics", "elements-and-controls": "usage-elements-and-controls", "implementation": "usage-implementation"}} -->
