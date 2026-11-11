# Overview Page – Fixed Card Layout

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/overview-page-fixed-card-layout)

The fixed card layout offers predefined card sizes in responsive, collapsible columns for a compact and focused overview page display.

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/overview-page-fixed-card-layout/usage)

<a id="usage-intro"></a>

## Intro

**Self-Contained Cards**

The fixed card layout is a layout for the [overview page](cards/overview-page-stack-card-quick-view-card.md#page-top). It comes with predefined card characteristics that support automatic, easy and fast card design. The cards have a fixed width, and the height is determined by the card type and the embedded control.

The cards are ordered in responsive and collapsible columns. The number of columns is also fixed to keep the focus on the middle of the screen and show the set of cards in a compact display (a kind of letterboxing). For more information, see [Responsiveness](cards/overview-page-table-card.md).

The fixed card layout is one of two layout options for the overview page. The other is the [resizable card layout](../overview-page.md#page-top).

Before you start designing cards for an overview page, see the [best practices](../overview-page.md).

**At a Glance**

- Easy and fast card design using predefined card framework
- Fixed card width and predefined height
- Arbitrary card order

![Overview page – Fixed card layout](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/overview-page-fixed-card-layout/media_173f728a2e69fa938ed97f2485e481d8797b5d91a.png?width=750&format=png&optimize=medium)

*Overview page – Fixed card layout*

<a id="usage-usage"></a>

## 

<a id="usage-use-the-fixed-card-layout-if"></a>

###

<a id="usage-do-not-use-the-fixed-card-layout-if"></a>

###

<a id="usage-fixed-card-sizes"></a>

## Fixed Card Sizes

<a id="usage-grid"></a>

### Grid

The grid is based on rows and columns. The spacing of 1 rem between the cards is always stable. Furthermore, there is a minimum width of 20 rem per card (corresponding to the column width). The columns with the cards adapt to the available screen real estate (also see [Responsiveness](https://sapui5.hana.ondemand.com/#responsiveness)).

Based on the underlying grid, users can rearrange the cards (see [Rearranging Cards – Behavior](https://help.sap.com/viewer/DRAFT/96880755e4e64fcd96c12694f430fece/Internal/en-US/c64ef8c6c65d4effbfd512e9c9aa5044.html#rearranging)).

![Fixed card layout – Grid](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/overview-page-fixed-card-layout/media_132da9d789ff22e0057af5e89a46fd83063565b35.png?width=750&format=png&optimize=medium)

*Fixed card layout – Grid*

The cards are arranged as a “Z” flow: cards are ordered from left to right, starting with the first card on the top left of the page. For example, if a 5-column layout is reduced to 4-column layout, the fifth card drops to the next row, assuming the leftmost position underneath the first card.

There is no limit on the number of cards included. However, be careful not to overwhelm your users.

For general information on cards, see [Cards](overview-page-card.md#page-top).

![Fixed card layout – Z flow](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/overview-page-fixed-card-layout/media_12b4d436ed767bbc6789bdaa10bf2424b21c8877b.png?width=750&format=png&optimize=medium)

*Fixed card layout – Z flow*

<a id="usage-card-sizes-per-type"></a>

### Card Sizes per Type

The card size is determined by the predefined card characteristics and maximum content for a given card type. As a result, the card types differ in height. The [stack card](https://wiki.wdf.sap.corp/wiki/display/fioritech/Fixed+Layout+Design) and corresponding [quick view card](cards/overview-page-stack-card-quick-view-card.md#usage-quick-view-card) are handled independently.

<a id="usage-list-card"></a>

#### List Card

The height of [list cards](cards/overview-page-list-cards.md#page-top) can vary, depending on the number of text fields. Show no more than five standard list items and no more than three extended list items on one card. To see the full result set, the user needs to navigate to the parent app.

![Standard list item](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/overview-page-fixed-card-layout/media_1387601e89846e879a269cdec8aaf22d80d792101.png?width=750&format=png&optimize=medium)

*Standard list item*

![Extended list item](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/overview-page-fixed-card-layout/media_13d8b978e1db92aded8e1191defedabcdeb0e123e.png?width=750&format=png&optimize=medium)

*Extended list item*

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/overview-page-fixed-card-layout/media_1fa8714973c6d9dca147588b5e366edde06e9630f.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/overview-page-fixed-card-layout/media_132d359bf0579efd1ff6e0bb00ed53c6e2ba63fda.png?width=750&format=png&optimize=medium)

<a id="usage-bar-chart-list-card"></a>

#### Bar Chart List Card

The height of [bar chart list cards](cards/overview-page-list-cards.md#usage-bar-chart-list-card) can vary, depending on the number of text fields. Show no more than five standard/condensed list items and no more than three extended list items on one card. To see the full result set, the user needs to navigate to the parent app.

![Standard list item](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/overview-page-fixed-card-layout/media_1c176d8d5b96996fcfea9fa7537bc3c67cfc73016.png?width=750&format=png&optimize=medium)

*Standard list item*

![Condensed list item](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/overview-page-fixed-card-layout/media_1d7e36b7dc012eca42db648babe6fb94c026e6288.png?width=750&format=png&optimize=medium)

*Condensed list item*

![Extended list item](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/overview-page-fixed-card-layout/media_115b48020d2ed55334858479699f5e0bec0a751f9.png?width=750&format=png&optimize=medium)

*Extended list item*

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/overview-page-fixed-card-layout/media_17de1618f313ab8b3a8dae7f380ea118ebf8de5bb.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/overview-page-fixed-card-layout/media_1dfb84daa2bd800e72d86e447406c8b449b58e053.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/overview-page-fixed-card-layout/media_16bcf4c5d610b6793d0c7bd075bc500a49865a95b.png?width=750&format=png&optimize=medium)

<a id="usage-link-list-card-variant-type-list"></a>

#### Link List Card (Variant Type “List”)

The [link list card with the variant type “list”](cards/overview-page-list-cards.md#usage-variant-type-list) is limited to a maximum of six links. There is no limit to the number of links for the [variant type “image”](overview-page-fixed-card-layout.md).

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/overview-page-fixed-card-layout/media_144a1a0991245c0c860632cbd2d265f79e3a7bdc6.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/overview-page-fixed-card-layout/media_1799513a7f6764ae2fbdb8c851c4e7af855e1218a.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/overview-page-fixed-card-layout/media_13827fe643113aa03a9a72bf3cd0bbbdba0ac7d79.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/overview-page-fixed-card-layout/media_1fae0cf45a797eb4b3215d007ddee1f298c6727e9.png?width=750&format=png&optimize=medium)

<a id="usage-table-card"></a>

#### Table Card

The height of [table cards](resizable-card-layout-overview-page.md#page-top) can vary, depending on the number of table cells. Tables are limited to a maximum of 3 columns and 3 rows, with a maximum of 3 lines of text per row. To see the full result set, the user needs to navigate to the parent app.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/overview-page-fixed-card-layout/media_14231368f331f2d7ddbde5e2553d0b41d6ceaaa92.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/overview-page-fixed-card-layout/media_178751b4d6f90cec98a6aa1943e0797f9b0f7f459.png?width=750&format=png&optimize=medium)

<a id="usage-rearranging-cards--behavior"></a>

## Rearranging Cards – Behavior

<a id="usage-drag-and-drop"></a>

### Drag and Drop

Users can reposition cards on the overview page by dragging them to a different location. As the user drags a card, it swaps places with any cards in its path. As soon as a neighbouring card is touched, the position of that card becomes the new target location for the card being dragged. A dashed line offers a preview of the new position.

To drag a card, the user has to long press on a card instead of just clicking. It doesn’t matter where the cursor is positioned – cards can be dragged from both the header and content areas. The mouse cursor also changes to indicate that the card can be dragged. Releasing the mouse or lifting the finger from the touch surface completes the move. To avoid gaps, cards always snap to the next free space in the row, or to the start of the next row.

In addition, users can [personalize](resizable-card-layout-overview-page.md) their own overview page by hiding cards.

![Fixed card layout – Drag and drop](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/overview-page-fixed-card-layout/media_159e817cef3b3eb6fe886a9e0de573b654b73c360.png?width=750&format=png&optimize=medium)

*Fixed card layout – Drag and drop*

<a id="usage-getting-started"></a>

## Getting Started

In the fixed card layout, you can’t influence the amount of information on each card. However, you can define the card order. Before you design your overview page, take a look at the [best practices](overview-page-fixed-card-layout.md), which outline how to best use cards for an optimal user experience.

hint

<a id="usage-responsiveness"></a>

## Responsiveness

The fixed card layout uses padding on both sides. The cards are displayed inside collapsible columns, making the page fully responsive. When the user resizes the browser or uses a smaller screen, the columns containing the cards collapse. To view all the cards, the user just scrolls down. In this way, the layout can accommodate typical laptop screens, larger desktop monitors, and mobile devices.

The width of the cards is tied to the column width. Breakpoints for the different screen resolutions determine whether the column width is 20 or 25 rem. The cards inside the columns adapt their width and content automatically. By contrast, the height of the cards is flexible, and depends on the content and type of card (see [Card Sizes per Type](overview-page-fixed-card-layout.md)).

- Phone: 1 column
- Tablet (portrait): 2 columns
- Laptop / tablet (landscape): 3 columns
- Large desktop: 4 columns
- Extended monitor: 5 columns (maximum)

![Fixed card layout – Size S](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/overview-page-fixed-card-layout/media_1fcc56aa87a5e084b10aacae2e13a10ad9bc0c88d.png?width=750&format=png&optimize=medium)

*Fixed card layout – Size S*

![Fixed card layout – Size M](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/overview-page-fixed-card-layout/media_1626fabd7de43b8930f8ae9faacd508af2a2cdaeb.png?width=750&format=png&optimize=medium)

*Fixed card layout – Size M*

![Fixed card layout – Size L](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/overview-page-fixed-card-layout/media_12f4460468da7a07f95b3ad2580652481355db4b6.png?width=750&format=png&optimize=medium)

*Fixed card layout – Size L*

<a id="usage-resources"></a>

## Resources

Want to dive deeper? Follow the links below to find out more about the SAP Fiori overview page.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/overview-page-fixed-card-layout/media_1e0edb2fd52cc331a3f53d053d39e503c6846bdbd.png?width=750&format=png&optimize=medium)

Elements and Controls

[/design-system/fiori-design-web/discover/frameworks/sap-fiori-elements/smart-templates](../../../discover/frameworks/sap-fiori-elements/smart-templates.md#page-top)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/overview-page-fixed-card-layout/media_18e0a2757fc71452ee1cdf1b4952cc62ab9d46c0a.png?width=750&format=png&optimize=medium)

Implementation

[/design-system/fiori-design-web/page-types/floorplans/overview-page](../overview-page.md#page-top)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/overview-page-fixed-card-layout/media_1537412e133baca3c8240fc7ff7e16c5c5d13c86d.png?width=750&format=png&optimize=medium)

Visual Design

[https://wiki.wdf.sap.corp/wiki/display/visualcore/Fixed\+Layout](https://wiki.wdf.sap.corp/wiki/display/visualcore/Fixed+Layout)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/overview-page-fixed-card-layout/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/overview-page-fixed-card-layout": {"": "page-top", "overview-page--fixed-card-layout": "page-top", "usage": "tab-usage", "intro": "usage-intro", "use-the-fixed-card-layout-if": "usage-use-the-fixed-card-layout-if", "do-not-use-the-fixed-card-layout-if": "usage-do-not-use-the-fixed-card-layout-if", "fixed-card-sizes": "usage-fixed-card-sizes", "grid": "usage-grid", "card-sizes-per-type": "usage-card-sizes-per-type", "list-card": "usage-list-card", "bar-chart-list-card": "usage-bar-chart-list-card", "link-list-card-variant-type-list": "usage-link-list-card-variant-type-list", "table-card": "usage-table-card", "rearranging-cards--behavior": "usage-rearranging-cards--behavior", "drag-and-drop": "usage-drag-and-drop", "getting-started": "usage-getting-started", "responsiveness": "usage-responsiveness", "resources": "usage-resources"}, "/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/overview-page-fixed-card-layout/usage": {"": "tab-usage", "intro": "usage-intro", "usage": "usage-usage", "use-the-fixed-card-layout-if": "usage-use-the-fixed-card-layout-if", "do-not-use-the-fixed-card-layout-if": "usage-do-not-use-the-fixed-card-layout-if", "fixed-card-sizes": "usage-fixed-card-sizes", "grid": "usage-grid", "card-sizes-per-type": "usage-card-sizes-per-type", "list-card": "usage-list-card", "bar-chart-list-card": "usage-bar-chart-list-card", "link-list-card-variant-type-list": "usage-link-list-card-variant-type-list", "table-card": "usage-table-card", "rearranging-cards--behavior": "usage-rearranging-cards--behavior", "drag-and-drop": "usage-drag-and-drop", "getting-started": "usage-getting-started", "responsiveness": "usage-responsiveness", "resources": "usage-resources"}} -->
