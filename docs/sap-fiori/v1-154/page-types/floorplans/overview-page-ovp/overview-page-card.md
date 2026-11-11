# Overview Page – Cards

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/overview-page-card)

Cards on the overview page organize key app content, offering a focused, non-editable view of relevant data from multiple sources in various formats.

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/overview-page-card/usage)

<a id="usage-intro"></a>

## Intro

**Cards – Harmonized and Powerful Information**

Each task or topic on an [overview page](cards/overview-page-list-cards.md#page-top) is represented by a card. The overview page acts as a UI framework for organizing multiple cards for one role on a single page .

Cards are containers for app content, and represent an entry-level view of the most pertinent app data for a given topic or issue. Technically, a card is a smart component that uses UI annotations to render its content. Cards allow you to show application content from different sources side by side – without requiring the user to switch screens. Cards differ in the content they display: They can show a chart, a list, a table, informative text, or a combination of two elements. However, cards never have editable fields.

Cards can focus on a [single object](../../../foundations/best-practices/ui-elements/formatting/formatting-dates.md) or topic, or on a [group of objects](../overview-page.md). Cards can also vary in size, depending on the selected [layout](resizable-card-layout-overview-page.md).

The overview page can contain several cards that reference the same (parent) application. However, each card must bring added value to the user, and not just repeat information already offered on another card.

Before you start designing cards for an overview page, see the [best practices](overview-page-card.md).

**At a Glance**

- Cards are small previews of application content.
- Each card represents a specific topic, task, or perspective.
- Cards help users to focus by applying progressive disclosure principles.
- Cards are powerful and beautiful.
- Cards offer a variety of visualizations.

![Overview page with different card types (extract)](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/overview-page-card/media_131dabdf0dfcb36a4fba27a03d9791a8773875eef.png?width=750&format=png&optimize=medium)

*Overview page with different card types (extract)*

<a id="usage-card-anatomy"></a>

## Card Anatomy

Each card comprises two components: a header area and a content area. The header and content areas are mandatory. A footer area is only used for [actions in the quick view card](../../../ui-elements/select.md).

The interactive navigation in the header and content areas is represented by a hover effect.

When designing cards, make sure that you define and format the texts on all the cards consistently. For details , check out the [UI text guidelines for the overview page](cards/overview-page-list-cards.md#page-top).

![Card anatomy](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/overview-page-card/media_1499ad2a6a4f7a33e5e99f88477b968599f98e6c6.png?width=750&format=png&optimize=medium)

*Card anatomy*

<a id="usage-card-header"></a>

### Card Header

The card header area is mandatory, and serves the following purposes:

- It indicates what the card is about.
- It functions as a navigation area for opening the parent app, whereby the whole header area is clickable. We highly recommend offering this navigation to enable users to move seamlessly to the app details without losing focus on the task in hand (exception: [link list card](cards/overview-page-stack-card-quick-view-card.md)).
- A counter shows how many items are on the card in relation to the total number of relevant items.
- An overflow menu with options to add the card to the My Home page or to refresh only the data in the card, not the entire page.

The height of the header area is variable; it expands vertically to accommodate the text. The header area can contain two text fields: a mandatory title, and an optional subtitle. The primary purpose of the header area is to identify the content source, summarize the focus of the card (title), show any relevant parameters (subtitle), and offer navigation to the content source (parent app).

<a id="usage-title"></a>

#### Title

The title is mandatory and represents the card’s “point of view”. In one or two words, it explains why this card exists and why a user might want to use it. It is a natural language reflection of the annotated view. Titles that exceed three lines are truncated with the ellipsis (*…*).

<a id="usage-subtitle"></a>

#### Subtitle

The subtitle is optional. You can use it to qualify the title, offer an explanation, or show a status. The use of the subtitle can differ, depending on the card type. Subtitles that exceed one line are truncated with the ellipsis (…).

![Card header with counter](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/overview-page-card/media_16a33cb60534dcf0ec1ebf966ac077dc246853b21.png?width=750&format=png&optimize=medium)

*Card header with counter*

<a id="usage-counter"></a>

#### Counter

The counter in the header area indicates how many items are showing on the card in relation to the total number of relevant items:

Format: *\[Items on Card\] of \[Total Items\]* Example: *5 of 40*

The counter is right-aligned and is never truncated (the title wraps instead). The width of the counter is flexible, depending on the amount of data. *\[Items on Card\]* can show a maximum three digits, and *\[Total Items\]* a maximum of four digits. For larger numbers, a scaling factor is shown. If all the relevant items are visible on the card, no counter is shown. There is also no counter if there is an issue loading a card, or no items are found for the filter criteria.

In the [resizable card layout](resizable-card-layout-overview-page.md#page-top), the card counter adapts to the card size. If the user increases the size of a card with a scaled counter, the counter shows the exact number of items (without the scaling factor). The scaling factor appears when values exceed 1000\.

![Card counter in different cases](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/overview-page-card/media_1e81c5f3ac3cc95228932a786a32abdd132a65d0a.png?width=750&format=png&optimize=medium)

*Card counter in different cases*

<a id="usage-overflow-menu"></a>

#### Overflow Menu

The overflow menu lets users perform the following actions:

- Refresh: refresh only the data in the card, not the entire page.
- Add Card to My Home: add the card to the Insights area of the My Home page.

<a id="usage-card-content"></a>

### Card Content

The content area is mandatory and is reserved for application content. Content is currently displayed on cards by embedding SAPUI5 controls that specify the properties and data format. For example, an embedded [standard list](cards/overview-page-stack-card-quick-view-card.md#page-top) control provides formatting, such as row height, font sizes, and the number of text blocks.

The resizable card layout also has a special kind of the content area, called [mini content](overview-page-card.md). It describes the minimum height for the card content.

<a id="usage-card-types"></a>

## Card Types

The overview page supports the following standard card types:

- [Analytical Card](../../../ui-elements/analytical-card.md#page-top)
- [List Card](cards/overview-page-list-cards.md#page-top)
- [Bar Chart List Card](cards/overview-page-list-cards.md#usage-bar-chart-list-card)
- [Link List Card](cards/overview-page-list-cards.md#usage-link-list-card)
- [Table Card](cards/overview-page-table-card.md#page-top)
- [Stack Card](cards/overview-page-stack-card-quick-view-card.md#page-top) \| [Quick View Card](cards/overview-page-stack-card-quick-view-card.md#usage-quick-view-card)

You also have the option of creating [custom cards](https://www.sap.com/design-system/fiori-design-web/page-types/floorplans/overview-page-ovp/cards/overview-page-custom-cards). Custom cards allow you to define the appearance and the type of content within the content area of a card.

**Important:** Only use custom cards if the features required for your use case are not offered **in any way** by the standard cards for the overview page. If your basic requirements can be reasonably covered by one of the standard cards, always use the standard card, even if there are technical or visual limitations.

<a id="usage-appearance"></a>

## Appearance

<a id="usage-texts-in-cards"></a>

### Texts in Cards

Make sure that you define and format the texts on all the cards consistently. Check the [UI text guidelines for the overview page](cards/overview-page-stack-card-quick-view-card.md#page-top) for details.

<a id="usage-formatting-dates-times-amounts-and-currencies"></a>

### Formatting Dates, Times, Amounts, and Currencies

Apply the following formats:

- **Dates**: The default is the [relative date format](cards/overview-page-list-cards.md) (for example, *Today*). However, you can also use the [medium date format](overview-page-card.md) (such as *Aug 7, 2015*).
- **Times**: Times are not visible by default, but if you need to show a time, use the [short format](../../../ui-elements/analytical-card.md) (for example, *11:28 AM*).
- **Integers**/**Float**/**Currencies**: Use the [short format](cards/overview-page-table-card.md#page-top) (for example, *1K* for 1000).

<a id="usage-refresh-behavior"></a>

### Refresh Behavior

You can set a specific refresh interval for the card content. All cards are refreshed at once.

Keep the user in mind: the shorter the refresh interval, the more disruptive it is for users.

<a id="usage-navigation-and-interaction"></a>

## Navigation and Interaction

The navigation and interaction depends on the technical card type:

- [Single-object cards](cards/overview-page-table-card.md)
- [Object group cards](overview-page-card.md)
- [Link list cards](cards/overview-page-stack-card-quick-view-card.md)
- [Stack cards](https://wiki.wdf.sap.corp/wiki/display/fioritech/OVP+Cards#stackcards)

The [view switch](cards/overview-page-table-card.md) enables you to reduce the number of similar cards and avoid repeating information.

<a id="usage-single-object-cards"></a>

#### Single-Object Cards

Cards that feature content with a single focal point, detail, or entity are called single-object cards. An example is a [quick view card](https://wiki.wdf.sap.corp/wiki/display/visualcore/2.+OVP+Cards#quick-view-card) with information about a particular product. [Analytical cards](../overview-page.md#page-top) are also single-object cards. The header area of this card type always navigates to this specific focal point, detail, or entity. The content area can also have interaction areas (for example, a section in a chart, or a telephone number for a contact). However, only quick view cards can have [actions in the footer area](../../../discover/frameworks/sap-fiori-elements/smart-templates.md).

![Interaction for a single-object card](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/overview-page-card/media_1d9910ffbf0516976367885a242ed794fea8ce3af.png?width=750&format=png&optimize=medium)

*Interaction for a single-object card*

<a id="usage-object-group-cards"></a>

#### Object Group Cards

Cards that feature a subset of items grouped by a common criterion are called object group cards. A typical example would be a list of purchase orders grouped by delivery date, amount, or supplier. The cards do not have actions, but each row or list item is selectable, thus providing direct navigation to the object details within the parent application. The header area of this card type always navigates to all items in the list or table. Object group cards include all types of [list cards](cards/overview-page-list-cards.md#page-top), [bar chart list cards](https://help.sap.com/viewer/DRAFT/96880755e4e64fcd96c12694f430fece/Internal/en-US/74332d5d829b413f9d7c0950dc6a71d2.html#bar-chart-list-card), and [table cards](../../../ui-elements/analytical-card.md#page-top).

![Interaction for an object group card](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/overview-page-card/media_19293b2f6e892bf82a3103cbe9602e525a3fed42a.png?width=750&format=png&optimize=medium)

*Interaction for an object group card*

<a id="usage-link-list-cards"></a>

#### Link List Cards

Link list cards allow you to display a collection of links or images that can reference both internal and external targets.

- **Links** can navigate to a target or open a popover with additional information.
- Clicking an **image** opens an [image carousel](../../../ui-elements/carousel.md#page-top).

![Interaction for a link list card](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/overview-page-card/media_12310223a4ea9f20f5153c421c415051bf2b26278.png?width=750&format=png&optimize=medium)

*Interaction for a link list card*

<a id="usage-stack-cards"></a>

#### Stack Cards

A stack card is a special card type for showing a collection of single-object cards. Stack cards have 3 components with different navigation areas:

- The top-level [stack card](../overview-page.md#page-top) opens the collection and contains two clickable areas: the left area navigates to the parent app (with the list of all items), and the right area opens the object stream.
- The [object stream](../../../foundations/writing-and-wording/ux-writing/overview-page-ui-text-guidelines.md) shows individual cards that represent objects from the parent application. The object stream heading links to the parent application, while individual cards can contain links and actions relating to the respective object. A *Close* button returns the user to the stack card.
- The last card in the object stream is the [placeholder card](overview-page-card.md). The entire card is navigable and leads the user directly to the parent application.

![Interaction for a stack card](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/overview-page-card/media_1e3d85915b446c3fb570441d7cc19140a29281d4b.png?width=750&format=png&optimize=medium)

*Interaction for a stack card*

![Interaction for a placeholder card](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/overview-page-card/media_1e4409ff717e4a592074574e40c1b608f6a4b136b.png?width=750&format=png&optimize=medium)

*Interaction for a placeholder card*

<a id="usage-view-switch"></a>

#### View Switch

You can use a view switch to offer several different content areas on one card, which can help to reduce the number of cards on the overview page. The user chooses the view using a [select control](https://www.sap.com/design-system/fiori-design-web/page-types/floorplans/overview-page-ovp/cards/overview-page-custom-cards). You can only combine views that have a common denominator. The options offered by the select control merely offer different perspectives. For example, a card “Purchasing Spend” (title in the header area) could offer two views “By Material Group” and “By Supplier” (options in the select control). The view switch is located in the upper part of the content area.

You can use the view switch for the following cards:

- [Analytical card](../../../foundations/writing-and-wording/ux-writing/overview-page-ui-text-guidelines.md#page-top)
- [List card](overview-page-card.md#page-top)
- [Bar chart list card](cards/overview-page-list-cards.md#usage-bar-chart-list-card)
- [Table card](../../../ui-elements/standard-list-item.md#page-top)

![View switch](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/overview-page-card/media_12845d8483e683d9e16f0dbaee6b4fd99c5069a8d.png?width=750&format=png&optimize=medium)

*View switch*

<a id="usage-resources"></a>

## Resources

Want to dive deeper? Follow the links below to find out more about the SAP Fiori Overview Page.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/overview-page-card/media_1e0edb2fd52cc331a3f53d053d39e503c6846bdbd.png?width=750&format=png&optimize=medium)

Elements and Controls

[https://sapui5.hana.ondemand.com/](https://sapui5.hana.ondemand.com/)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/overview-page-card/media_18e0a2757fc71452ee1cdf1b4952cc62ab9d46c0a.png?width=750&format=png&optimize=medium)

Implementation

[/design-system/fiori-design-web/page-types/floorplans/overview-page-ovp/overview-page-card](overview-page-card.md#page-top)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/overview-page-card/media_1537412e133baca3c8240fc7ff7e16c5c5d13c86d.png?width=750&format=png&optimize=medium)

Visual Design

[/design-system/fiori-design-web/foundations/best-practices/ui-elements/formatting/formatting-dates](../../../foundations/best-practices/ui-elements/formatting/formatting-dates.md#page-top)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/overview-page-card/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/overview-page-card": {"": "page-top", "overview-page--cards": "page-top", "usage": "tab-usage", "intro": "usage-intro", "card-anatomy": "usage-card-anatomy", "card-header": "usage-card-header", "title": "usage-title", "subtitle": "usage-subtitle", "counter": "usage-counter", "overflow-menu": "usage-overflow-menu", "card-content": "usage-card-content", "card-types": "usage-card-types", "appearance": "usage-appearance", "texts-in-cards": "usage-texts-in-cards", "formatting-dates-times-amounts-and-currencies": "usage-formatting-dates-times-amounts-and-currencies", "refresh-behavior": "usage-refresh-behavior", "navigation-and-interaction": "usage-navigation-and-interaction", "single-object-cards": "usage-single-object-cards", "object-group-cards": "usage-object-group-cards", "link-list-cards": "usage-link-list-cards", "stack-cards": "usage-stack-cards", "view-switch": "usage-view-switch", "resources": "usage-resources"}, "/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/overview-page-card/usage": {"": "tab-usage", "intro": "usage-intro", "card-anatomy": "usage-card-anatomy", "card-header": "usage-card-header", "title": "usage-title", "subtitle": "usage-subtitle", "counter": "usage-counter", "overflow-menu": "usage-overflow-menu", "card-content": "usage-card-content", "card-types": "usage-card-types", "appearance": "usage-appearance", "texts-in-cards": "usage-texts-in-cards", "formatting-dates-times-amounts-and-currencies": "usage-formatting-dates-times-amounts-and-currencies", "refresh-behavior": "usage-refresh-behavior", "navigation-and-interaction": "usage-navigation-and-interaction", "single-object-cards": "usage-single-object-cards", "object-group-cards": "usage-object-group-cards", "link-list-cards": "usage-link-list-cards", "stack-cards": "usage-stack-cards", "view-switch": "usage-view-switch", "resources": "usage-resources"}} -->
