# Overview Page – List Card

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/cards/overview-page-list-cards)

List cards display items or links in various formats, including list, bar chart, and link types, with options for icons and images.

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/cards/overview-page-list-cards/usage)

<a id="usage-intro"></a>

## Intro

**Lists with Different Flavors**

List cards display a set of items or links in a list format. The [overview page](../../../../ui-elements/list-overview.md#page-top) supports three types of list card: list card, bar chart list card, and link list card. You can also show icons and images. For general information on cards, see [Cards](../overview-page-card.md#page-top).

<a id="usage-list-card"></a>

## List Card

<a id="usage-overview-page---list-cards"></a>

#### Overview Page \- List Cards

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/cards/overview-page-list-cards/media_19dae5546ee097bd20ec8112dffc72b37b7e88287.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/cards/overview-page-list-cards/media_17af43d1e6291a059bbc607682caf843456c91cbe.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/cards/overview-page-list-cards/media_12d5e4bf3eae5aa3372b5b6d852521b2af437e2fc.png?width=750&format=png&optimize=medium)

List cards are a type of [object group card](../resizable-card-layout-overview-page.md), and display a set of items in a vertical list. List cards use the [sap.m.List](../overview-page-card.md#page-top) container in the content area.

<a id="usage-navigation"></a>

### Navigation

Clicking the **header** area of a list card opens the parent application, which uses the same filter as the annotated card, and shows a list of all the objects returned for the result set. The counter indicates how many items are showing on the card in relation to the total number of relevant items: *\[Items on Card\] of \[Total Items\]*, as in *5 of 40*.

Clicking a **list item** (row) on the card opens the detail view for that specific item in the same parent application. Only aggregate list items in exceptional cases.

Because the header area and line items are based on the same result set, they must always link to the same target application. You can also integrate a [view switch](../overview-page-card.md#usage-view-switch) inside the content area of a card.

<a id="usage-list-item-types"></a>

### List Item Types

Two different list item types are available:

- The **standard list item** always shows 3 pieces of information and inherits the properties of the SAPUI5 control [sap.m.StandardListItem](../../../../ui-elements/standard-list-item.md#page-top).\
  You can also show an (optional) icon or image on the left.
- The **extended list item** can show up to 6 pieces of information and inherits the properties of the SAPUI5 control [sap.m.ObjectListItem](../../../../ui-elements/object-list-item.md#page-top).

In addition, you can display the data on the right-hand side in [semantic colors](../../../../ui-elements/carousel.md).

You can only use one type of list item on any given card.

![Standard list item](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/cards/overview-page-list-cards/media_183d4b8e783bcb07661c99f3a02d2f7969e35550a.png?width=750&format=png&optimize=medium)

*Standard list item*

![Extended list item](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/cards/overview-page-list-cards/media_145f4436e69fa280ff352cdda4d1fa01020d9e1a7.png?width=750&format=png&optimize=medium)

*Extended list item*

<a id="usage-size-of-a-list-card"></a>

### Size of a List Card

The [fixed card layout](../overview-page-fixed-card-layout.md#page-top) defines a specific size. The height of list cards can vary, depending on the number of text fields. Show no more than five standard list items and no more than three extended list items on one card. To see the full result set, the user needs to navigate to the parent app.

In the [resizable card layout](../resizable-card-layout-overview-page.md#page-top), users can see more content/insights by resizing the cards.

<a id="usage-bar-chart-list-card"></a>

## Bar Chart List Card

<a id="usage-overview-page---bar-chart-list-cards"></a>

#### Overview Page \- Bar Chart List Cards

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/cards/overview-page-list-cards/media_10c0878453205239c8f1ab221c1cb32fb75b7512d.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/cards/overview-page-list-cards/media_1626d4385fc38445f32089ef5e0bc8a46db4549f9.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/cards/overview-page-list-cards/media_16085e947be0185efa424873d28561ebb8621c6bc.png?width=750&format=png&optimize=medium)

Bar chart list cards are a type of [object group card](https://wiki.wdf.sap.corp/wiki/display/fioritech/OVP+List+Card#object-group-cards), and display a set of items in a vertical list. Unlike list cards, bar chart list cards are embedded in another component: the [comparison micro chart](https://wiki.wdf.sap.corp/wiki/display/fioritech/OVP+Link+List+Card). This allows you to display negative values and use [semantic colors](../../../../ui-elements/comparison-micro-chart.md).

<a id="usage-navigation-1"></a>

### Navigation

Clicking the **header** area of a list card opens the parent application, which uses the same filter as the annotated card, and shows a list of all the objects returned for the result set. The counter indicates how many items are showing on the card in relation to the total number of relevant items: *\[Items on Card\] of \[Total Items\]*, as in *5 of 35*.

Clicking a **list item** (row) on the card opens the detail view for that specific item in the same parent application. Only aggregate list items in exceptional cases.

Because the header area and line items are based on the same result set, they must always link to the same target application. You can also integrate a [view switch](https://help.sap.com/viewer/DRAFT/96880755e4e64fcd96c12694f430fece/Internal/en-US/56f39e077efb477d9e851cd082b7760c.html#view-switch) inside the content area of a card.

<a id="usage-bar-chart-list-item-types"></a>

### Bar Chart List Item Types

Three different list item types are available:

- The **standard list item** always shows 3 pieces of information.
- The **condensed list item** can show up to 4 pieces of information.
- The **extended list item** can show up to 6 pieces of information.

You can only use one type of list item on any given card.

![Standard list item](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/cards/overview-page-list-cards/media_110ff3242a7b15b6b34a21e8e1555d71a214dd5cf.png?width=750&format=png&optimize=medium)

*Standard list item*

![Condensed list item](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/cards/overview-page-list-cards/media_1fd326440eb35392b101fbe994d62bf29f2f864ff.png?width=750&format=png&optimize=medium)

*Condensed list item*

![Extended list item](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/cards/overview-page-list-cards/media_182f92366cb83bc5edf70d8b89f9c7404b3076ab4.png?width=750&format=png&optimize=medium)

*Extended list item*

<a id="usage-size-of-a-bar-chart-list-card"></a>

### Size of a Bar Chart List Card

The [fixed card layout](../overview-page-fixed-card-layout.md#page-top) defines a specific size. The height can vary, depending on the number of text fields. Show no more than five standard/condensed list items and no more than three extended list items on one card. To see the full result set, the user needs to navigate to the parent app.

In the [resizable card layout](../../../../foundations/visual/colors/colors.md#page-top), users can see more content/insights by resizing the cards.

<a id="usage-link-list-card"></a>

## Link List Card

Link list cards allow you to display a collection of links or images that can reference both internal and external targets. Links and images are handled as two separate variants: list and image.

<a id="usage-variant-type-list"></a>

### Variant Type: List

<a id="usage-overview-page---link-list-cards-list-variant"></a>

#### Overview Page \- Link List Cards (List Variant)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/cards/overview-page-list-cards/media_19fd78216245dabb3df2c7a721626aaa145558ea7.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/cards/overview-page-list-cards/media_127f41b04ac5bca893c804d1327a3a22dbcb2620e.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/cards/overview-page-list-cards/media_10a696ce1a9f138f13147542de586c5afb930365c.png?width=750&format=png&optimize=medium)

The list variant shows a collection of [links](https://sapui5.hana.ondemand.com/) that can navigate to a target or open a popover with additional information. You can also show an optional subtitle below the link with a description or additional information. The link text and subtitle are each limited to one line.

You can display an icon or image before each link. For example, you might want to include app icons for set of links to recently-used apps, or images for a list of recent contacts. Use icons and images consistently:

- If you opt to use icons, show an icon before every link.
- If you include images, use a placeholder for images that are not available.

<a id="usage-variant-type-image"></a>

### Variant Type: Image

![Overview page \- Link list card (image variant)](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/cards/overview-page-list-cards/media_19c45c8d5f9a414fef831cc6270dbb263c492603e.png?width=750&format=png&optimize=medium)

*Overview page \- Link list card (image variant)*

The image variant uses the [sap.m.Carousel](../../../../ui-elements/link.md#page-top) control to display one or more images. If the carousel contains only one image, the *Previous* and *Next* icons and the paging indicator are not visible. The link and an optional subtitle are displayed above the carousel. The link text and subtitle are each limited to one line.

<a id="usage-size-of-a-link-list-card"></a>

### Size of a Link List Card

In the [fixed card layout](../overview-page-fixed-card-layout.md#page-top), link list cards with the variant type “list” can have a maximum of 6 links. There is no maximum limit for cards with the variant type “image”.

In the [resizable card layout](../../overview-page.md#page-top), there is no maximum limit. Users can see more links by resizing the cards.

<a id="usage-resources"></a>

## Resources

Want to dive deeper? Follow the links below to find out more about the SAP Fiori overview page.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/cards/overview-page-list-cards/media_1e0edb2fd52cc331a3f53d053d39e503c6846bdbd.png?width=750&format=png&optimize=medium)

Elements and Controls

[https://sapui5.hana.ondemand.com/](https://sapui5.hana.ondemand.com/)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/cards/overview-page-list-cards/media_18e0a2757fc71452ee1cdf1b4952cc62ab9d46c0a.png?width=750&format=png&optimize=medium)

Implementation

[/design-system/fiori-design-web/page-types/floorplans/overview-page-ovp/overview-page-card](../overview-page-card.md#page-top)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/cards/overview-page-list-cards/media_1537412e133baca3c8240fc7ff7e16c5c5d13c86d.png?width=750&format=png&optimize=medium)

Visual Design

[https://wiki.wdf.sap.corp/wiki/display/fioritech/OVP\+Link\+List\+Card](https://wiki.wdf.sap.corp/wiki/display/fioritech/OVP+Link+List+Card)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/cards/overview-page-list-cards/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/cards/overview-page-list-cards": {"": "page-top", "overview-page--list-card": "page-top", "usage": "tab-usage", "intro": "usage-intro", "list-card": "usage-list-card", "overview-page---list-cards": "usage-overview-page---list-cards", "navigation": "usage-navigation", "list-item-types": "usage-list-item-types", "size-of-a-list-card": "usage-size-of-a-list-card", "bar-chart-list-card": "usage-bar-chart-list-card", "overview-page---bar-chart-list-cards": "usage-overview-page---bar-chart-list-cards", "navigation-1": "usage-navigation-1", "bar-chart-list-item-types": "usage-bar-chart-list-item-types", "size-of-a-bar-chart-list-card": "usage-size-of-a-bar-chart-list-card", "link-list-card": "usage-link-list-card", "variant-type-list": "usage-variant-type-list", "overview-page---link-list-cards-list-variant": "usage-overview-page---link-list-cards-list-variant", "variant-type-image": "usage-variant-type-image", "size-of-a-link-list-card": "usage-size-of-a-link-list-card", "resources": "usage-resources"}, "/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/cards/overview-page-list-cards/usage": {"": "tab-usage", "intro": "usage-intro", "list-card": "usage-list-card", "overview-page---list-cards": "usage-overview-page---list-cards", "navigation": "usage-navigation", "list-item-types": "usage-list-item-types", "size-of-a-list-card": "usage-size-of-a-list-card", "bar-chart-list-card": "usage-bar-chart-list-card", "overview-page---bar-chart-list-cards": "usage-overview-page---bar-chart-list-cards", "navigation-1": "usage-navigation-1", "bar-chart-list-item-types": "usage-bar-chart-list-item-types", "size-of-a-bar-chart-list-card": "usage-size-of-a-bar-chart-list-card", "link-list-card": "usage-link-list-card", "variant-type-list": "usage-variant-type-list", "overview-page---link-list-cards-list-variant": "usage-overview-page---link-list-cards-list-variant", "variant-type-image": "usage-variant-type-image", "size-of-a-link-list-card": "usage-size-of-a-link-list-card", "resources": "usage-resources"}} -->
