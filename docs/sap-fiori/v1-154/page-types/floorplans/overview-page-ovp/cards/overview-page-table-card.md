# Overview Page – Table Card

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/cards/overview-page-table-card)

Table cards display items in a table format using the responsive SAPUI5 control.

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/cards/overview-page-table-card/usage)

<a id="usage-intro"></a>

## Intro

Table cards are a type of [object group card](../overview-page-card.md#usage-object-group-cards), and display a set of items in a table format. Table cards use the responsive SAPUI5 control [sap.m.Table](https://sapui5nightly.int.sap.eu2.hana.ondemand.com/#/api/sap.m.Table). For general information on cards, see [Cards](../overview-page-card.md#page-top).

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/cards/overview-page-table-card/media_1ac4602c707a49ca57137ad2e4968389b3e407a7b.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/cards/overview-page-table-card/media_108bbefc29d4cabbbfad0715926c8b5f761c85710.png?width=750&format=png&optimize=medium)

<a id="usage-navigation"></a>

## Navigation

Clicking the **header** area of a table card opens the parent application, which uses the same filter as the annotated card, and shows a list of all the objects returned for the result set. The [counter](../overview-page-card.md#usage-counter) indicates how many items are showing on the card in relation to the total number of relevant items: *\[Items on Card\] of \[Total Items\]*, as in 3 *of 10*.

Clicking a **list item** (row) on the card opens the detail view for that specific object in the same parent application. You can also use the [smart link control](../../../../ui-elements/smart-link.md#page-top) in table cards. However, only use smart links if they add genuine value in your use case. Otherwise, you risk confusing users by offering too many navigation targets.

All three columns can show either a data field or a data point. Data points can use [semantic colors](../../../../foundations/visual/colors/colors.md#page-semantic-colors).

Because the header area and line items are based on the same result set, they must always link to the same target application. You can also integrate a [view switch](../overview-page-card.md#usage-view-switch) inside the content area of a card.

<a id="usage-size-of-a-table-card"></a>

### Size of a Table Card

The [fixed card layout](../overview-page-fixed-card-layout.md#page-top) defines a specific size. The height can vary depending on the number of table cells. Tables are limited to a maximum of 3 columns and 3 rows, with a maximum of 3 lines of text per row. To see the full result set, the user needs to navigate to the parent app.

In the [resizable card layout](../resizable-card-layout-overview-page.md#page-top), users can see more content/insights by resizing the cards.

<a id="usage-resources"></a>

## Resources

Want to dive deeper? Follow the links below to find out more about the SAP Fiori overview page.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/cards/overview-page-table-card/media_1e0edb2fd52cc331a3f53d053d39e503c6846bdbd.png?width=750&format=png&optimize=medium)

Elements and Controls

[/design-system/fiori-design-web/page-types/floorplans/overview-page](../../overview-page.md#page-top)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/cards/overview-page-table-card/media_18e0a2757fc71452ee1cdf1b4952cc62ab9d46c0a.png?width=750&format=png&optimize=medium)

Implementation

[https://help.sap.com/viewer/DRAFT/96880755e4e64fcd96c12694f430fece/Internal/en-US/167bf7ccbb084afab7d846e1fa30b49c.html](https://help.sap.com/viewer/DRAFT/96880755e4e64fcd96c12694f430fece/Internal/en-US/167bf7ccbb084afab7d846e1fa30b49c.html)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/cards/overview-page-table-card/media_1537412e133baca3c8240fc7ff7e16c5c5d13c86d.png?width=750&format=png&optimize=medium)

Visual Design

[https://wiki.wdf.sap.corp/wiki/display/visualcore/Card\+%28Fiori\+3%29\+-\+Table\+Card](https://wiki.wdf.sap.corp/wiki/display/visualcore/Card+%28Fiori+3%29+-+Table+Card)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/cards/overview-page-table-card/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/cards/overview-page-table-card": {"": "page-top", "overview-page--table-card": "page-top", "usage": "tab-usage", "intro": "usage-intro", "navigation": "usage-navigation", "size-of-a-table-card": "usage-size-of-a-table-card", "resources": "usage-resources"}, "/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/cards/overview-page-table-card/usage": {"": "tab-usage", "intro": "usage-intro", "navigation": "usage-navigation", "size-of-a-table-card": "usage-size-of-a-table-card", "resources": "usage-resources"}} -->
