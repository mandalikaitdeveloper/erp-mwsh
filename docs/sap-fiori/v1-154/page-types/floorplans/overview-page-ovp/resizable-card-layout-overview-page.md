# Overview Page – Resizable Card Layout

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/resizable-card-layout-overview-page)

The resizable card layout allows users to personalize card position and size, adapting content to fit business needs and available space.

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/resizable-card-layout-overview-page/usage)

<a id="usage-intro"></a>

## Intro

<a id="usage-unlimited-possibilities-for-designing-cards"></a>

#### Unlimited Possibilities for Designing Cards

The resizable card layout is a layout for the . It enables users to define a personalized card layout by changing not only the position of a card, but also its size, and thus how the card content is presented.

This layout gives users much greater flexibility in tailoring the overview page to their specific business needs. And it allows app teams to offer varying levels of detail for any given card. Whenever the size of a card changes, the content adapts automatically to show the most relevant information in the available space.

<a id="usage-at-a-glance"></a>

#### At a Glance

- Flexible card dimensions (grid-based)
- More flexibility to define individual card layouts
- Responsive and adaptive card content
- Applying progressive disclosure principles

![Overview page – Resizable card layout](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/resizable-card-layout-overview-page/media_1f84367ccc20ddf2a8de9303ddb246c94201e3d8d.png?width=750&format=png&optimize=medium)

*Overview page – Resizable card layout*

Unlike the [fixed card layout](overview-page-fixed-card-layout.md#page-top), cards in the resizable card layout do not have fixed dimensions. In addition, the number of columns in the resizable layout is no longer limited (also see [letterboxing](resizable-card-layout-overview-page.md#usage-letterboxing)).

The cards are positioned on an underlying [grid](resizable-card-layout-overview-page.md#usage-grid), making it possible to arrange and resize cards in a flexible, yet guided manner. You can offer different views of the card content for different dimensions of the various card types. For example, you can show more items, zoom in or out, or change the granularity of a dataset.

The resizable card layout does **not** replace the [fixed card layout](overview-page-fixed-card-layout.md#page-top).

<a id="usage-usage"></a>

## Usage

<a id="usage-use-the-resizable-card-layout-if"></a>

### Use the resizable card layout if:

- You want to give users the **flexibility** to rearrange and adapt their overview page as they need.
- You want to **help users focus** by applying progressive disclosure principles.
- You want to make use of **different card sizes**.
- You want to **show more content** (for example, more items or an additional level of detail)

<a id="usage-do-not-use-the-resizable-card-layout-if"></a>

### Do not use the resizable card layout if:

- Your card content doesn’t react properly to a change in size. Use the [fixed card layout](overview-page-fixed-card-layout.md#page-top) instead.
- You are not able to invest UX and development resources for creating and prioritizing additional content. Use the [fixed card layout](overview-page-fixed-card-layout.md#page-top) instead.
- You want to use the resizing functionality on mobile devices. Resizing and rearranging cards is currently not possible on mobile devices.

<a id="usage-flexible-card-sizes"></a>

## Flexible Card Sizes

<a id="usage-grid"></a>

### Grid

Cards can be increased and decreased vertically in rows of 1 rem and horizontally in steps of 20 rem (minimum width). These dimensions facilitate both a high degree of flexibility and measured guidance. The card content responds immediately to a change in size.

The grid provides a guided resizing and repositioning experience. This ensures that the cards are always correctly aligned on the overview page as the user moves or resizes them.

![Resizable card layout – Grid](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/resizable-card-layout-overview-page/media_191076620592c7a455b8948b6cef83993f2e63ef2.png?width=750&format=png&optimize=medium)

*Resizable card layout – Grid*

<a id="usage-card-anatomy"></a>

### Card Anatomy

A [card](overview-page-card.md#page-top) is made up of a mandatory header and a content area.

<a id="usage-mini-header"></a>

#### Mini Header

The smallest representation of the card is the header. The card can be collapsed to only its header height. We call this the “mini header” card height.

<a id="usage-mini-content"></a>

#### Mini Content

The “mini content” height of a card is defined by the next suitable size for a card when it is resized. The minimum height for the card content depends on the card type, and must be as high as the smallest representation of the content. In a list card, for example, first list item needs to fit in.

To avoid states with cut or unsubstantial content, there are no resizing steps between mini header and mini content.

![Card anatomy](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/resizable-card-layout-overview-page/media_15868284c07e739ba99d0f814bfa991818a730f53.png?width=750&format=png&optimize=medium)

*Card anatomy*

![Minimum heights for a card in the resizable card layout](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/resizable-card-layout-overview-page/media_1ece124b9a50602b1092459ac4256d370ace22f69.png?width=750&format=png&optimize=medium)

*Minimum heights for a card in the resizable card layout*

![Example of Card Sizes](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/resizable-card-layout-overview-page/media_1decc20a0141e256cc96283a9158c3d20ecc14f57.png?width=750&format=png&optimize=medium)

*Example of Card Sizes*

<a id="usage-dealing-with-white-space"></a>

### Dealing with White Space

If no additional content is available, the user still can make the card bigger, resulting in white space.

<a id="usage-resizing-parameters"></a>

## Resizing Parameters

The card content depends on the available space, which in turn determines how many items are shown, how each item is displayed, and the level of detail (granularity). How the content is resized depends on the type of card. For example, table cards can have fewer columns when the size of the card is decreased. By contrast, the content shown for each item on list cards remains the same.

<a id="usage-space"></a>

### Space

When a card is resized, the content adapts responsively.

*Example: List card* When the size of a card is reduced, texts might be truncated or wrapped. When the card size is increased again, the text is shown in full and previously wrapped text moves back onto one line. The line item content itself is unchanged.

![Resizing for a list card](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/resizable-card-layout-overview-page/media_1d820b7cb44d7665a2f587f70ca220944d0eb29d3.png?width=750&format=png&optimize=medium)

*Resizing for a list card*

<a id="usage-items"></a>

### Items

When you increase the size of a list or table card, more line items are shown.

![Resizing for a table card](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/resizable-card-layout-overview-page/media_148a81d60ee9207d3ddad20b6d794b9981512df74.png?width=750&format=png&optimize=medium)

*Resizing for a table card*

<a id="usage-granularity"></a>

### Granularity

If you increase the size of an analytical card, more data points are revealed. In this example, the donut chart on the larger card shows more individual product categories.

![Resizing for an analytical card (donut chart)](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/resizable-card-layout-overview-page/media_1e84dbb30fbdae5940c2967b3f1ffa0a9b2b73d32.png?width=750&format=png&optimize=medium)

*Resizing for an analytical card (donut chart)*

<a id="usage-rearranging-cards--behavior"></a>

## Rearranging Cards – Behavior

When a user long presses on a card instead of just clicking, the mouse cursor changes to indicate that the card can be dragged. Cards can be dragged from both the header and content areas.

Cards always strive towards the top of the page (uplift mode). When you move or stretch cards horizontally, the existing cards you displace are pushed downwards.

[https://main--builder-prospect--sapudex.hlx.page/design-system/images/resizing-cards.gif](https://www.sap.com/design-system/images/resizing-cards.gif)

*Resizing cards / rearranging cards using drag and drop*

<a id="usage-getting-started"></a>

## Getting Started

<a id="usage-ux-and-dev-investment-required"></a>

### UX and DEV Investment Required

To enable users to benefit fully from the resizable card functionality, you need to define additional content that is revealed progressively as the card size grows. You will need to develop a content strategy to prioritize the chunks of information for each card type, and hence the order in which these additional chunks of information appear. For instance, the content strategy for a table card should answer the following questions:

- What should be the [initial size](resizable-card-layout-overview-page.md#usage-set-initial-card-sizes) of the card in the layout?
- Which table columns do you want to show in the card with the minimum width?
- Which table columns do you want to add when the card width is increased by one, two, three, … horizontal steps?

Keep in mind that the overview page is an [SAP Fiori element](../../../discover/frameworks/sap-fiori-elements/smart-templates.md#page-top).

hint

If you want to enable the resizable card layout for an existing overview page with the fixed card layout, consider the investment you’ll need to make in additional and meaningful content.

<a id="usage-set-initial-card-sizes"></a>

### Set Initial Card Sizes

Set an initial order and initial dimensions for each card as a default. Do this for the mini header, the mini content, and for bigger card sizes. In cards with content, define the exact number of items included in the content area.

Consider the best practices for designing an [overview page](../overview-page.md#page-top) and the principles for resizing the cards. It’s important to provide a meaningful starting point for users. If users change the card size or order, the initial app default can always be restored using the [Manage Cards setting](../overview-page.md#usage-personalized-selection-of-cards) in the [user actions menu](../../../foundations/integration-and-services/sap-fiori-launchpad/launchpad.md).

**Important: Do not provide only mini headers in the initial layout for your overview page.**

<a id="usage-block-card-resizing"></a>

### Block Card Resizing

App teams can block the resize feature for each card individually. In this case, the cards can’t be resized by users and the resize icon is not shown on the card. Use this feature judiciously and only if you really have to. The majority of cards should be resizable. Otherwise, users are likely to be confused, and might feel driven to check the resizing behavior for each card.

*Alternative approach*

If you want to make use of the different card sizes, but don’t want to allow resizing for users at all, you can block the resizing function for all cards (independently of the [initial card size](resizable-card-layout-overview-page.md#usage-set-initial-card-sizes)). This allows you to use different card sizes and the same (limited) personalization features as in the [fixed card layout](overview-page-fixed-card-layout.md#page-top). Because none of the cards are resizable, users won’t be confused.

<a id="usage-letterboxing"></a>

### Letterboxing

The resizable card layout uses different letterboxing behavior than the [fixed card layout](overview-page-fixed-card-layout.md#page-top): to handle different card sizes more flexibly, the resizable card layout does not have a fixed number of columns. Cards take up the the available screen real estate and adapt accordingly (also see [responsiveness](resizable-card-layout-overview-page.md#usage-responsiveness)). As a result, larger screens can be almost completely filled.

<a id="usage-responsiveness"></a>

## Responsiveness

information

Resizing is not supported on mobile devices. However, users can resize cards freely in smaller windows on a desktop device.

UI controls inside the cards react responsively when cards are resized. On mouse-release, additional content might be loaded, or content might be removed to reflect the new dimensions.

The number of grid columns in the layout is dependent on the width of the browser window. The breakpoints are defined as follows:

\<div\> \<div\>Width of Browser Window\</div\> \<div\>Number of Card Columns Displayed\</div\> \</div\> \<div\> \<div\>Less than 656 px\</div\> \<div\>1 column\</div\> \</div\> \<div\> \<div\>656 – 975 px\</div\> \<div\>2 columns\</div\> \</div\> \<div\> \<div\>976 – 1359 px\</div\> \<div\>3 columns\</div\> \</div\> \<div\> \<div\>1360 – 1679 px\</div\> \<div\>4 columns\</div\> \</div\> \<div\> \<div\>1680 – 1999 px\</div\> \<div\>5 columns\</div\> \</div\> \<div\> \<div\>More than 2000 px\</div\> \<div\>6 columns or more\</div\> \</div\>

There is no limitation to the number of columns. You can also design for bigger screens.

![Resizable card layout – Size L](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/resizable-card-layout-overview-page/media_1e01db922c85cb4adb512d8b2e7478cd7e3b1c526.png?width=750&format=png&optimize=medium)

*Resizable card layout – Size L*

![Resizable card layout – Size M](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/resizable-card-layout-overview-page/media_1ff12cf6e233d28015188ff56e8cb43ccd884a804.png?width=750&format=png&optimize=medium)

*Resizable card layout – Size M*

![Resizable card layout – Size S](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/resizable-card-layout-overview-page/media_15b13b6d6a7b12fa31aa513388e7f1e439f59751b.png?width=750&format=png&optimize=medium)

*Resizable card layout – Size S*

<a id="usage-resources"></a>

## Resources

Want to dive deeper? Follow the links below to find out more about the SAP Fiori overview page.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/resizable-card-layout-overview-page/media_1e0edb2fd52cc331a3f53d053d39e503c6846bdbd.png?width=750&format=png&optimize=medium)

Elements and Controls

[/design-system/fiori-design-web/discover/frameworks/sap-fiori-elements/smart-templates](../../../discover/frameworks/sap-fiori-elements/smart-templates.md#page-top)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/resizable-card-layout-overview-page/media_18e0a2757fc71452ee1cdf1b4952cc62ab9d46c0a.png?width=750&format=png&optimize=medium)

Implementation

[https://help.sap.com/viewer/DRAFT/96880755e4e64fcd96c12694f430fece/Internal/en-US/c64ef8c6c65d4effbfd512e9c9aa5044.html](https://help.sap.com/viewer/DRAFT/96880755e4e64fcd96c12694f430fece/Internal/en-US/c64ef8c6c65d4effbfd512e9c9aa5044.html)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/resizable-card-layout-overview-page/media_1537412e133baca3c8240fc7ff7e16c5c5d13c86d.png?width=750&format=png&optimize=medium)

Visual Design

[https://wiki.wdf.sap.corp/wiki/display/GDD/Resizable\+Layout](https://wiki.wdf.sap.corp/wiki/display/GDD/Resizable+Layout)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/resizable-card-layout-overview-page/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/resizable-card-layout-overview-page": {"": "page-top", "overview-page--resizable-card-layout": "page-top", "usage": "tab-usage", "intro": "usage-intro", "unlimited-possibilities-for-designing-cards": "usage-unlimited-possibilities-for-designing-cards", "at-a-glance": "usage-at-a-glance", "use-the-resizable-card-layout-if": "usage-use-the-resizable-card-layout-if", "do-not-use-the-resizable-card-layout-if": "usage-do-not-use-the-resizable-card-layout-if", "flexible-card-sizes": "usage-flexible-card-sizes", "grid": "usage-grid", "card-anatomy": "usage-card-anatomy", "mini-header": "usage-mini-header", "mini-content": "usage-mini-content", "dealing-with-white-space": "usage-dealing-with-white-space", "resizing-parameters": "usage-resizing-parameters", "space": "usage-space", "items": "usage-items", "granularity": "usage-granularity", "rearranging-cards--behavior": "usage-rearranging-cards--behavior", "getting-started": "usage-getting-started", "ux-and-dev-investment-required": "usage-ux-and-dev-investment-required", "set-initial-card-sizes": "usage-set-initial-card-sizes", "block-card-resizing": "usage-block-card-resizing", "letterboxing": "usage-letterboxing", "responsiveness": "usage-responsiveness", "resources": "usage-resources"}, "/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/resizable-card-layout-overview-page/usage": {"": "tab-usage", "intro": "usage-intro", "unlimited-possibilities-for-designing-cards": "usage-unlimited-possibilities-for-designing-cards", "at-a-glance": "usage-at-a-glance", "usage": "usage-usage", "use-the-resizable-card-layout-if": "usage-use-the-resizable-card-layout-if", "do-not-use-the-resizable-card-layout-if": "usage-do-not-use-the-resizable-card-layout-if", "flexible-card-sizes": "usage-flexible-card-sizes", "grid": "usage-grid", "card-anatomy": "usage-card-anatomy", "mini-header": "usage-mini-header", "mini-content": "usage-mini-content", "dealing-with-white-space": "usage-dealing-with-white-space", "resizing-parameters": "usage-resizing-parameters", "space": "usage-space", "items": "usage-items", "granularity": "usage-granularity", "rearranging-cards--behavior": "usage-rearranging-cards--behavior", "getting-started": "usage-getting-started", "ux-and-dev-investment-required": "usage-ux-and-dev-investment-required", "set-initial-card-sizes": "usage-set-initial-card-sizes", "block-card-resizing": "usage-block-card-resizing", "letterboxing": "usage-letterboxing", "responsiveness": "usage-responsiveness", "resources": "usage-resources"}} -->
