# Card

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/cards)

A card represents an app or page. It can be used to launch the app or navigate to the page content. Integration cards are a way of making application content available to end users in a consistent manner.

<a id="page-sapuiintegrationwidgetscard"></a>

#### sap.ui.integration.widgets.Card

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/cards/usage)

<a id="usage-intro"></a>

## Intro

A card represents an app or page. It can be used to launch the app or navigate to the page content. Integration cards are a way of making application content available to end users in a consistent manner.

Integration cards are similar to the cards on the [overview page](../page-types/floorplans/overview-page.md#page-top). However, unlike the overview page cards, integration cards can be used in different host environments.

A card can show details about a single app or page, or contain related information from multiple sources. An app or page can also be represented by several cards, which each focus on a different aspect of the content.

![Card examples](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/cards/media_12cff613555f634035aef58b44089d164475cab72.png?width=750&format=png&optimize=medium)

*Card examples*

<a id="usage-when-to-use"></a>

## When to Use

You can offer cards on the SAP Fiori launchpad or embed them in other controls.

Offer a card if:

- You want to give users easy access to an app or page that is relevant for a business task.
- You want to show a KPI or a preview of the most important content for the task.
- You want to let users complete a simple action right away, without navigating to the underlying app.

<a id="usage-card-anatomy"></a>

## Card Anatomy

A card comprises a [header](cards.md#usage-header) and a [content area](cards.md#usage-content-area), which are separated by a divider line. Both components are inside a card container, which includes the background and the border.

<a id="usage-header"></a>

### Header

The header shows what the card is about. There are two variants: the [default header](cards.md#usage-default-header) and the [numeric header](cards.md#usage-numeric-header).

![Card structure](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/cards/media_13bf61054035a1b6de16854e31e1cad35857e2d54.png?width=750&format=png&optimize=medium)

*Card structure*

<a id="usage-default-header"></a>

#### Default Header

The default header shows the basic information about the card and has the following components:

1. The **title** is mandatory and represents the “point of view” of the card. Titles longer than three lines are truncated with an ellipsis (…).
2. Optional: You can use a **subtitle** to qualify the title or explain the context. Subtitles that exceed two lines are truncated.
3. Optional: You can use an **[avatar](avatar.md#page-top)** to provide a visual hint on the card header (for example, an image, icon, or initials).
4. If the content area contains multiple items, a **counter** is added to the header. It shows how many items are visible on the card in relation to the total number of relevant items (for example, “6 of 12”).

![Default header](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/cards/media_139b696c8a65538ca33d2394ac402ee4be27231f4.png?width=750&format=png&optimize=medium)

*Default header*

<a id="usage-numeric-header"></a>

#### Numeric Header

Use the numeric header if you need to display numeric information.

1. Mandatory title
2. You can add a subtitle with additional qualifying information (optional).
3. If you specify a currency or unit of measurement, it also appears in the subtitle row. If you provide both a subtitle and a unit of measurement, the display format is: **\<subtitle text\> \| \<unit of measurement\>**.
4. In additional to the general information, you can configure the visualization for a numeric value, such as a KPI.
5. If required, you can also show up to two additional indicators that relate to the main KPI.
6. If required, you can display more information about the numeric value directly below it (for example, the period for which a KPI applies).

![Numeric header](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/cards/media_1a2c73b9e2c44fb723a1b1af1f9b705cef6bebf49.png?width=750&format=png&optimize=medium)

*Numeric header*

guideline

Ensure that the card title is short, clear and precise.

Provide all the information required to interpret the numeric value (specific description, currency or unit of measurement, relevant period).

- For currencies and standard units of measurement, use the dedicated unitOfMeasurement property. The unit then appears consistently in the subtitle line. If the value is a simple count (such as the number of open tasks), a precise title/subtitle text is usually sufficient.
- If the value applies to a period, use the footer area (5) to specify the period.

<a id="usage-content-area"></a>

### Content Area

The content area is reserved for showing information from the underlying source(s). Cards can represent different types of content, with several visualization options. This depends on which card type is used.

guideline

In the card content area, show the most relevant data for the task at hand.

<a id="usage-card-types"></a>

## Card Types

The card type defines how content is presented (for example, as a list or table). The embedded controls govern the layout, navigation, and interaction in the card content area.

The following card types are available:

- [List card](cards.md#usage-list-card)
- [Analytical card](cards.md#usage-analytical-card)
- [Table card](cards.md#usage-table-card)
- [Object card](cards.md#usage-object-card)
- [Timeline card](cards.md#usage-timeline-card)
- [Calendar card](cards.md#usage-calendar-card)
- [Component card](cards.md#usage-component-card)

<a id="usage-list-card"></a>

### List Card

The list card can display multiple list items of various types.

![Schematic example of a list card](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/cards/media_1da2bc32b2850bc245b6d19185bd1a52b8ef2e1e1.png?width=750&format=png&optimize=medium)

*Schematic example of a list card*

<a id="usage-analytical-card"></a>

### Analytical Card

The analytical card visualizes analytics data. It can contain a line chart, bar chart, or donut chart.

![Schematic example of an analytical card](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/cards/media_18a6fda094ed5049b707ddfb6b174307889e49c2e.png?width=750&format=png&optimize=medium)

*Schematic example of an analytical card*

<a id="usage-table-card"></a>

### Table Card

The table card displays multiple items in a table view.

![Schematic example of a table card](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/cards/media_1ff60cf98867450df3aa6c89d3f99845827814671.png?width=750&format=png&optimize=medium)

*Schematic example of a table card*

<a id="usage-object-card"></a>

### Object Card

You can use this card type to display information about an object in groups. Each group can contain as many items as needed.

![Schematic example of an object card](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/cards/media_1c89c43961bab93d26a93a910a92ed23ff582f777.png?width=750&format=png&optimize=medium)

*Schematic example of an object card*

<a id="usage-timeline-card"></a>

### Timeline Card

The timeline card displays time-related content in chronological order.

![Schematic example of a timeline card](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/cards/media_160ffc4e98376ab15452128bcf4dbb2ac72eebc82.png?width=750&format=png&optimize=medium)

*Schematic example of a timeline card*

<a id="usage-calendar-card"></a>

### Calendar Card

The [calendar card](calendar-card.md#page-top) shows the schedule for a single entity (typically a person) for a selected day.

![Schematic example of a calendar card](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/cards/media_16236d2425d5ab467fb83668326d4fa861effbb1f.png?width=750&format=png&optimize=medium)

*Schematic example of a calendar card*

<a id="usage-component-card"></a>

### Component Card

The component card allows you to display a SAPUI5 component as content. This gives you significant flexibility in configuring the content.

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

<a id="usage-card-header"></a>

### Card Header

The whole header is clickable and is the navigation area for opening the underlying source. Clicking the header opens the app or page that relates to the card.

<a id="usage-card-content"></a>

### Card Content

The content area can have several click areas with different purposes. They depend on the control used and the structure of the content.

guideline

Always provide meaningful navigation targets. Ensure that the navigation target supports the information flow that starts on the card.

![Card interaction](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/cards/media_1edaf0f4e82a8cf0c3eb1ce832cb6ffa71b53a3c2.png?width=750&format=png&optimize=medium)

*Card interaction*

<a id="usage-responsiveness"></a>

## Responsiveness

The responsive behavior for integration cards depends on the container control of the host environment (for example, SAP Fiori launchpad). The size of the card adapts dynamically to the size of the container.

<a id="usage-top-tips"></a>

## Top Tips

- Cards introduce users to the content in the underlying source. Make sure that your card focuses on the most relevant content.
- Use cards if supportive visualizations and meaningful navigations are helpful for users.
- Don’t use individual branding.
- Avoid unnecessary white space on the card.

<a id="usage-related-links"></a>

## Related Links

<a id="usage-elements-and-controls-1"></a>

#### Elements and Controls

- [SAP Fiori Launchpad Home Page](../foundations/integration-and-services/sap-fiori-launchpad/home-page.md#page-top) (guideline)
- [Calendar Card](calendar-card.md#page-top) (guideline)

<a id="usage-implementation-1"></a>

#### Implementation

- [Integration Card](https://ui5.sap.com/#/entity/sap.ui.integration.widgets.Card) (SAPUI5 samples)
- [Card Explorer](https://ui5.sap.com/test-resources/sap/ui/integration/demokit/cardExplorer/index.html) (SAPUI5)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/cards/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/cards": {"": "page-top", "card": "page-top", "sapuiintegrationwidgetscard": "page-sapuiintegrationwidgetscard", "usage": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "card-anatomy": "usage-card-anatomy", "header": "usage-header", "default-header": "usage-default-header", "numeric-header": "usage-numeric-header", "content-area": "usage-content-area", "card-types": "usage-card-types", "list-card": "usage-list-card", "analytical-card": "usage-analytical-card", "table-card": "usage-table-card", "object-card": "usage-object-card", "timeline-card": "usage-timeline-card", "calendar-card": "usage-calendar-card", "component-card": "usage-component-card", "behavior-and-interaction": "usage-behavior-and-interaction", "card-header": "usage-card-header", "card-content": "usage-card-content", "responsiveness": "usage-responsiveness", "top-tips": "usage-top-tips", "related-links": "usage-related-links", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/cards/usage": {"": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "card-anatomy": "usage-card-anatomy", "header": "usage-header", "default-header": "usage-default-header", "numeric-header": "usage-numeric-header", "content-area": "usage-content-area", "card-types": "usage-card-types", "list-card": "usage-list-card", "analytical-card": "usage-analytical-card", "table-card": "usage-table-card", "object-card": "usage-object-card", "timeline-card": "usage-timeline-card", "calendar-card": "usage-calendar-card", "component-card": "usage-component-card", "behavior-and-interaction": "usage-behavior-and-interaction", "card-header": "usage-card-header", "card-content": "usage-card-content", "responsiveness": "usage-responsiveness", "top-tips": "usage-top-tips", "related-links": "usage-related-links", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}} -->
