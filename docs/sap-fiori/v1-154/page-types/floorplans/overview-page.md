# Overview Page (OVP) Floorplan

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page)

The overview page (OVP) is a data-driven SAP Fiori app that organizes task-specific cards, allowing users to efficiently view, filter, and act on information based on their role.

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page/usage)

information

This floorplan is implemented with [SAP Fiori Elements](../../discover/frameworks/sap-fiori-elements.md#page-top).

To explore the design capabilities of SAP Fiori elements for OData V4 and experiment with their behavior, see [Overview Page](https://sapui5.hana.ondemand.com/test-resources/sap/fe/core/fpmExplorer/index.html#/topic/floorplanOverviewPage/overviewPage) in the [SAP Fiori Development Portal](https://sapui5.hana.ondemand.com/test-resources/sap/fe/core/fpmExplorer/index.html#/topic/introduction).

<a id="usage-intro"></a>

## Intro

<a id="usage-view-filter-and-take-immediate-action"></a>

#### View, Filter, and Take Immediate Action

The overview page (OVP) is a data-driven SAP Fiori app type and floorplan that provides all the information a user needs in a single page, based on the user’s specific domain or role. It allows the user to focus on the most important tasks, and view, filter, and react to information quickly.

Each task or topic is represented by a card (or content container). The overview page acts as a UI framework for organizing multiple cards on a single page.

The overview page is based on [SAP Fiori elements](../../discover/frameworks/sap-fiori-elements/smart-templates.md#page-top) technology, and uses annotated views of app data, meaning that the app content can be tailored to the domain or role. Different types of card allow you to visualize information in an attractive and efficient way.

<a id="usage-at-a-glance"></a>

#### At a Glance

- Entry-level view of content on cards
- One specific context and task area for one role
- Content from different sources shows side by side – no need to switch screens
- Information can be visualized on cards in different ways (texts, charts, lists, tables)
- Micro actions let users react on the spot

![Overview page](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page/media_10987990b7b041e44a914b702aa39e51da4b32342.png?width=750&format=png&optimize=medium)

*Overview page*

<a id="usage-when-to-use"></a>

## When to Use

<a id="usage-use-the-overview-page-if"></a>

### Use the overview page if:

- You want to provide an entry-level view of content related to a **specific domain or role**.
- Users needs to filter and react to **information from at least two different applications** to complete their role-specific tasks.
- You want to offer **different information formats** (such as charts, lists, and tables) on a single page.
- You plan to have **at least three cards**. These cards should not all be of the same type.

<a id="usage-do-not-use-the-overview-page-if"></a>

### Do not use the overview page if:

- A high-level or birds-eye view of application content is sufficient.
- You just want the user to launch an application. In this case, use the [SAP Fiori launchpad home page](../../foundations/integration-and-services/sap-fiori-launchpad/home-page.md#page-top).
- You want to show information about one object only. In this case, use the [object page](object-page.md#page-top).
- You just represent one application and less than three cards. In this case, use the [object page](object-page.md#page-top).

<a id="usage-sap-fiori-launchpad-home-page-overview-page-and-object-page"></a>

#### SAP Fiori Launchpad Home Page, Overview Page, and Object Page

The [launchpad home page](../../foundations/integration-and-services/sap-fiori-launchpad/home-page.md#page-top) contains **all of a user’s favorite apps** and offers access to them via [tiles](../../ui-elements/tile.md#page-top). This covers all the roles that a user might have, such as employee, manager, production worker, or quality manager.

An overview page focuses on the **key tasks for a specific role**, and contains only the most frequently-used apps for that role. The overview page uses cards, which display more (preview) information than tiles because of their size, properties, and interaction areas. One card type also allows users to perform simple actions. Cards represent an entry-level view of application content.

<a id="usage-launchpad-home-page-vs-overview-page"></a>

#### Launchpad Home Page vs. Overview Page

\<div\> \<div\>Launchpad Home Page\</div\> \<div\>Overview Page\</div\> \</div\> \<div\> \<div\>Framework (given)\</div\> \<div\>SAP Fiori application (optional)\</div\> \</div\> \<div\> \<div\>“Birds-eye” view\</div\> \<div\>“Street-level” view\</div\> \</div\> \<div\> \<div\>Single point of entry\</div\> \<div\>Specific business context for a role\</div\> \</div\> \<div\> \<div\>One SAP Fiori launchpad per user\</div\> \<div\>Multiple overview pages per user possible\</div\> \</div\> \<div\> \<div\>Access to all the user’s favourite applications\</div\> \<div\>Selected applications are presented as cards\</div\> \</div\> \<div\> \<div\>Uses tiles\</div\> \<div\>Uses cards\</div\> \</div\> \<div\> \<div\>No actions\</div\> \<div\>Micro actions\</div\> \</div\>

The overview page is always role-based. The user sees a heterogeneous set of information related to a specific business context and the tasks associated with a specific role. This is not the case with the [object page](object-page.md#page-top), which contains homogenous, object-based information.

<a id="usage-overview-page-vs-object-page"></a>

#### Overview Page vs. Object Page

\<div\> \<div\>Overview Page\</div\> \<div\>Object Page\</div\> \</div\> \<div\> \<div\>Role-based\</div\> \<div\>Object-based\</div\> \</div\> \<div\> \<div\>“Street-level” view\</div\> \<div\>“Details” view\</div\> \</div\> \<div\> \<div\>Heterogeneous information\</div\> \<div\>Homogeneous information\</div\> \</div\>

<a id="usage-role-specific-overview-pages"></a>

#### Role-Specific Overview Pages

As you can see in the picture, the overall content scope (shown in gray) becomes more focused with each interaction step. An overview page brings together information from different sources that support a specific task or information need. Only provide an overview app for a role if it makes sense to do so.

If a role or user has several main tasks that each require a specific set of information, the role or user might also have multiple overview apps. For example, one overview app could be used to reflect the user’s role as manager, with information for managing team performance reviews. Another overview app could be used to track quality issues and other relevant information pertaining to the machines that the user is responsible for in the role of quality manager.

![Metaphor – Different entry points in SAP Fiori](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page/media_1e03719eb541429e1846e42f71321658b4b3585a2.png?width=750&format=png&optimize=medium)

*Metaphor – Different entry points in SAP Fiori*

<a id="usage-components"></a>

## Components

The basic structure and appearance of the overview page is governed by the [dynamic page layout](../page-layouts/dynamic-page-layout.md#usage-components), and is divided into a header area and a content area.

This enables you to use variant management, text, and a smart filter bar in the upper part of the screen (dynamic page header). The content of the overview page is presented using [cards](overview-page-ovp/overview-page-card.md#page-top).

Two different [layouts](overview-page.md#usage-overview-page-layout) are available, which determine the size and position of the cards: [fixed card layout](overview-page-ovp/overview-page-fixed-card-layout.md#page-top) and [resizable card layout](overview-page-ovp/resizable-card-layout-overview-page.md#page-top).

![Overview page – Basic structure](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page/media_13b03051394eb8057141c75d0b86bc14efefe8b77.png?width=750&format=png&optimize=medium)

*Overview page – Basic structure*

<a id="usage-dynamic-page"></a>

### Dynamic Page

The [dynamic page header](../page-layouts/dynamic-page-layout.md#usage-dynamic-page-header) comprises the header title and expandable/collapsible header content. Three different header variants are available for overview pages.

In the overview page, the header content is used for the [smart filter bar](../../ui-elements/filter-bar.md#page-top) with the live update mode (variant 1 and variant 2): the results are updated immediately whenever the user changes a filter field. As a result, there is no *Go* button for the filter bar.

Users can expand/collapse and pin the header content with the two icon buttons below the smart filter bar:

1. [Expand/collapse header](../page-layouts/dynamic-page-layout.md): :icon-slim-arrow-down or:icon-slim-arrow-up
2. [Pin/unpin header content](../page-layouts/dynamic-page-layout.md#usage-pinning-the-header-content)::icon-pushpin-off

<a id="usage-filter-summary"></a>

#### Filter Summary

<a id="usage-dynamic-page-variants-for-the-overview-page"></a>

#### Dynamic Page Variants for the Overview Page

The header title (either text or variant management) is mandatory, while the header content (smart filter bar) is optional. Variant 3 shows only a text in the header title.

\<div\> \<div\>\</div\> \<div\>Variant 1\</div\> \<div\>Variant 2\</div\> \<div\>Variant 3\</div\> \</div\> \<div\> \<div\>Dynamic page header\</div\> \<div\>Yes\</div\> \<div\>Yes\</div\> \<div\>Yes\</div\> \</div\> \<div\> \<div\>Header title\</div\> \<div\>Variant Management\</div\> \<div\>Text\</div\> \<div\>Text\</div\> \</div\> \<div\> \<div\>Header content\</div\> \<div\>Smart Filter Bar\</div\> \<div\>Smart Filter Bar\</div\> \<div\>–\</div\> \</div\> \<div\> \<div\>Page content\</div\> \<div\>Cards\</div\> \<div\>Cards\</div\> \<div\>Cards\</div\> \</div\>

Variant 1 – Variant Management and Smart Filter Bar (default)

In this variant, the header title contains [variant management](../../ui-elements/variant-management.md#page-top) and the header content includes the [smart filter bar](../../ui-elements/filter-bar.md#page-top). The [initial default](../page-layouts/dynamic-page-layout.md#usage-dynamic-page-header) uses the collapsed mode, because content is already available on the cards, and users can start right away. When the user scrolls or clicks, the header content expands as defined. The [header title](../page-layouts/dynamic-page-layout.md) offers the [*Share* menu](../../ui-elements/header-toolbar.md), which enables the actions *Send Email* and *Save as Tile*.

*Dynamic page variant 1 – Expanded mode*

Variant 2– Text in the Header Title and Smart Filter Bar

In this variant, the header title contains a [text](../../ui-elements/text.md#page-top) (*Header Title* in the example below) and the header content area contains the [smart filter bar](../../ui-elements/filter-bar.md#page-top). The [initial default](../page-layouts/dynamic-page-layout.md#usage-dynamic-page-header) uses the collapsed mode, because content is already available on the cards, and users can start right away. When the user scrolls or clicks, the header content snaps as defined.

*Dynamic page variant 2 – Expanded mode*

Variant 3 – Text in the Header Title

In the third variant, the header title contains a [text](../../ui-elements/text.md#page-top) (*Header Title* in the example below). This text serves the same purpose as the former page subtitle. The header content is empty (auto hidden) and therefore doesn’t snap. The content area displays the overview page cards.

*Dynamic page variant 3 – Expanded/collapsed mode*

![Dynamic page variant 3 – Expanded/collapsed mode](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page/media_1f60ac705bbae8a4d3ec8d291235e5de2e6dfe320.png?width=750&format=png&optimize=medium)

![Dynamic page variant 2 – Expanded mode](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page/media_19b49269edecdb2dca97beef1dd1db981b8a4282f.png?width=750&format=png&optimize=medium)

![Dynamic page variant 1 – Expanded mode](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page/media_1edaaa404de6454ad179919cbf40c4a5dafa4ac8f.png?width=750&format=png&optimize=medium)

<a id="usage-overview-page-layout"></a>

### Overview Page Layout

![Fixed card layout](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page/media_173f728a2e69fa938ed97f2485e481d8797b5d91a.png?width=750&format=png&optimize=medium)

*Fixed card layout*

![Resizable card layout](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page/media_1f84367ccc20ddf2a8de9303ddb246c94201e3d8d.png?width=750&format=png&optimize=medium)

*Resizable card layout*

The overview page layout describes the position, size, and characteristics of cards in the content area below the dynamic page header.

There are two layout variants:

- [Fixed card layout](overview-page-ovp/overview-page-fixed-card-layout.md#page-top)
- [Resizable card layout](overview-page-ovp/resizable-card-layout-overview-page.md#page-top)

Only place [cards](overview-page-ovp/overview-page-card.md#page-top) on the overview page. Never add [tiles](../../ui-elements/tile.md#page-top).

<a id="usage-fixed-card-layout-vs-resizable-card-layout"></a>

#### Fixed Card Layout vs. Resizable Card Layout

\<div\> \<div\>Fixed Card Layout\</div\> \<div\>Resizable Card Layout\</div\> \</div\> \<div\> \<div\>Fixed card width and predefined height\</div\> \<div\>Resizable card sizes (grid-based)\</div\> \</div\> \<div\> \<div\>Users can’t influence the card size\</div\> \<div\>Users can influence the card size individually\</div\> \</div\> \<div\> \<div\>Predefined static card characteristics\</div\> \<div\>Flexible content insights (such as more items, zoom, or different levels of detail)\</div\> \</div\> \<div\> \<div\>Lower implementation effort – defined card patterns\</div\> \<div\>Higher implementation effort – content strategy required\</div\> \</div\> \<div\> \<div\>Self-contained cards\</div\> \<div\>Highly interactive and flexible cards\</div\> \</div\> \<div\> \<div\>Fast overview and navigation\</div\> \<div\>Fast overview, navigation, and investigation\</div\> \</div\> \<div\> \<div\>Cards can be swapped\</div\> \<div\>Drag and drop supported for cards\</div\> \</div\> \<div\> \<div\>Maximum of 5 card columns (letterboxing)\</div\> \<div\>Unlimited number of columns\</div\> \</div\>

<a id="usage-personalized-selection-of-cards"></a>

### Personalized Selection of Cards

Users can also hide cards. The corresponding setting is in the [user actions menu](../../foundations/integration-and-services/sap-fiori-launchpad/launchpad.md) under *Manage Cards*. A dialog appears on the overview page, and lists the different card names. Users can opt to show or hide the cards using a [switch control](../../ui-elements/switch.md#page-top). *Restore* reinstates the default setup. The personalized setup stays until the user next changes it.

Each overview page app has its own *Manage Cards* setting. Users who work with several overview pages can personalize the cards shown for each one.

![Overview page – 'Manage Cards' dialog after initial loading](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page/media_183ba0fd60018ab0ce0f82c6918ebe01320a1e86e.png?width=750&format=png&optimize=medium)

*Overview page – 'Manage Cards' dialog after initial loading*

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

As for any other SAP Fiori app, users open overview page apps by selecting a tile on the [SAP Fiori launchpad home page](../../foundations/integration-and-services/sap-fiori-launchpad/home-page.md#page-top), or by bookmarking the direct link in a browser. From the overview page the user decides which issues need attention, and navigates via cards to the relevant SAP Fiori apps. In addition, users can also access the [navigation menu](../../ui-elements/shell-bar.md) in the shell bar, which allows fast and easy navigation to other apps. The overview page supports navigation to both SAP Fiori and non-SAP Fiori apps. For SAP Fiori apps, it uses intent-based navigation. Non-SAP Fiori apps open in a new browser window.

In the screen flow, always position the overview page app between the SAP Fiori launchpad home page and the SAP Fiori app. The overview page doesn’t replace the SAP Fiori launchpad home page. Never start overview page apps from another SAP Fiori app.

The picture below illustrates the complete interaction flow:\
SAP Fiori launchpad home page ➝ SAP Fiori overview app ➝ SAP Fiori app or non-SAP Fiori app

![Overview page – Interaction flow](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page/media_1e80a9771f1b748312e5cb7ee942aee18eef24aa6.png?width=750&format=png&optimize=medium)

*Overview page – Interaction flow*

<a id="usage-initial-focus"></a>

#### Initial Focus

When the overview page is loaded, set the initial focus as follows:

- If no cards are loaded, and the filter bar is in manual mode, set the focus on the *Go* button or on the first filter field.
- If no cards are loaded, the filter bar is in manual mode, and a mandatory field is still empty, set the focus on the mandatory field.
- When all cards are loaded, set the focus either on the first card or the header of the first card.

<a id="usage-dedicated-floorplan"></a>

#### Dedicated Floorplan

While other floorplans like the list report and object page can be combined in a single app, there is a **1:1 relationship between the overview page floorplan and the corresponding overview app**. The overview page floorplan is never combined with other floorplans. Because of this, the terms “overview page floorplan” and “overview (page) app” are often used synonymously.

<a id="usage-cards"></a>

## Cards

![Overview page – Different card types (selection)](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page/media_1b165959147d62d2ab1c0a702615a28017db660ab.png?width=750&format=png&optimize=medium)

*Overview page – Different card types (selection)*

Cards are containers for app content, and represent an entry-level view of the most pertinent app data for a given topic or issue. The overview page can contain several cards that reference the same underlying application. However, each card must bring added value to the user, and not just repeat information already offered on another card.

Cards can display different types of content. They can show a chart, a list, a table, informative text, or a combination of two elements. Cards can also vary in size, depending on the selected [layout](overview-page.md#usage-overview-page-layout). However, cards never have editable fields.

When designing cards, make sure that you define and format the texts on all the cards consistently. Check the [UI text guidelines for the overview page](../../foundations/writing-and-wording/ux-writing/overview-page-ui-text-guidelines.md#page-top) for details.

For more information about the [cards](overview-page-ovp/overview-page-card.md#page-top) and [card types](overview-page-ovp/overview-page-card.md#usage-card-types) available for the overview page, see the dedicated topics:

- [Analytical Card](../../ui-elements/analytical-card.md#page-top)
- [List Card](overview-page-ovp/cards/overview-page-list-cards.md#page-top)
- [Bar Chart List Card](overview-page-ovp/cards/overview-page-list-cards.md#usage-bar-chart-list-card)
- [Link List Card](overview-page-ovp/cards/overview-page-list-cards.md#usage-link-list-card)
- [Table Card](overview-page-ovp/cards/overview-page-table-card.md#page-top)
- [Stack Card](overview-page-ovp/cards/overview-page-stack-card-quick-view-card.md#page-top) \| [Quick View Card](overview-page-ovp/cards/overview-page-stack-card-quick-view-card.md#usage-quick-view-card)
- [Custom Card](https://www.sap.com/design-system/fiori-design-web/page-types/floorplans/overview-page-ovp/cards/overview-page-custom-cards)

information

Please note that the [integration cards](../../ui-elements/cards.md#page-top) cannot be consumed by the overview page.

<a id="usage-responsiveness"></a>

## Responsiveness

The overview page is fully responsive and can accommodate typical laptop screens as well as larger desktop monitors. The responsive behavior differs for the two layout types – [fixed card layout](overview-page-ovp/overview-page-fixed-card-layout.md#usage-responsiveness) and the [resizable card layout](overview-page-ovp/resizable-card-layout-overview-page.md#usage-responsiveness).

Both feature responsive (collapsible) “columns” of cards that can scale all the way down to tablet or phone screen sizes. For more information on each card type, follow the respective links.

<a id="usage-top-tips"></a>

## Top Tips

Before you start designing an overview page, familiarize yourself with following best practices to optimize the user experience. They reflect the basic findings of multiple usability tests across different scenarios and user groups.

- **Make a conscious decision on the number of cards:** Show only cards that really support the specific role context or task.
- **Accentuate the most important information:** Semantic colors in texts, charts, attract more attention. The same applies to larger cards.
- **Offer a well-balanced mixture of card types**: Diversity makes it easy to recognize, select, and read information.
- **Define a deliberate card order:** Users assume that bigger cards and cards at the top of the page are more important than others.
- **Group similar topics:** Users assume that related cards will be shown next to each other.
- **Choose easy-to-read and actionable texts**: If the user needs to take action, use the active voice (for example “Reorder Soon” when stocks are running low).
- **Be semantically consistent:** Users expect crucial terms like “Urgent” or “Out of Stock” to be highlighted with semantic colors.

<a id="usage-related-links"></a>

## Related Links

<a id="usage-guidelines-1"></a>

#### Guidelines

**General**\
[Introduction to SAP Fiori Elements](../../discover/frameworks/sap-fiori-elements/smart-templates.md#page-top)

**Overview Page Layout**\
[Fixed Card Layout](overview-page-ovp/overview-page-fixed-card-layout.md#page-top)\
[Resizable Card Layout](overview-page-ovp/resizable-card-layout-overview-page.md#page-top)

**Overview Page Cards**\
[Cards – Overview](overview-page-ovp/overview-page-card.md#page-top)\
[Analytical Card](../../ui-elements/analytical-card.md#page-top)\
[List Card](overview-page-ovp/cards/overview-page-list-cards.md#page-top)\
[Table Card](overview-page-ovp/cards/overview-page-table-card.md#page-top)\
[Stack Card \| Quick View Card](overview-page-ovp/cards/overview-page-stack-card-quick-view-card.md#page-top)

**Content**\
[Overview Page UI Text Guidelines](../../foundations/writing-and-wording/ux-writing/overview-page-ui-text-guidelines.md#page-top)

<a id="usage-implementation-1"></a>

#### Implementation

**SAPUI5**\
[Overview Pages](https://ui5.sap.com/#/topic/c64ef8c6c65d4effbfd512e9c9aa5044) (documentation)\
[SAP Fiori Elements Feature Map](https://ui5.sap.com/#/topic/62d3f7c2a9424864921184fd6c7002eb) (documentation)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page": {"": "page-top", "overview-page-ovp-floorplan": "page-top", "usage": "tab-usage", "intro": "usage-intro", "view-filter-and-take-immediate-action": "usage-view-filter-and-take-immediate-action", "at-a-glance": "usage-at-a-glance", "when-to-use": "usage-when-to-use", "use-the-overview-page-if": "usage-use-the-overview-page-if", "do-not-use-the-overview-page-if": "usage-do-not-use-the-overview-page-if", "sap-fiori-launchpad-home-page-overview-page-and-object-page": "usage-sap-fiori-launchpad-home-page-overview-page-and-object-page", "launchpad-home-page-vs-overview-page": "usage-launchpad-home-page-vs-overview-page", "overview-page-vs-object-page": "usage-overview-page-vs-object-page", "role-specific-overview-pages": "usage-role-specific-overview-pages", "components": "usage-components", "dynamic-page": "usage-dynamic-page", "filter-summary": "usage-filter-summary", "dynamic-page-variants-for-the-overview-page": "usage-dynamic-page-variants-for-the-overview-page", "overview-page-layout": "usage-overview-page-layout", "fixed-card-layout-vs-resizable-card-layout": "usage-fixed-card-layout-vs-resizable-card-layout", "personalized-selection-of-cards": "usage-personalized-selection-of-cards", "behavior-and-interaction": "usage-behavior-and-interaction", "initial-focus": "usage-initial-focus", "dedicated-floorplan": "usage-dedicated-floorplan", "cards": "usage-cards", "responsiveness": "usage-responsiveness", "top-tips": "usage-top-tips", "related-links": "usage-related-links", "guidelines-1": "usage-guidelines-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page/usage": {"": "tab-usage", "intro": "usage-intro", "view-filter-and-take-immediate-action": "usage-view-filter-and-take-immediate-action", "at-a-glance": "usage-at-a-glance", "when-to-use": "usage-when-to-use", "use-the-overview-page-if": "usage-use-the-overview-page-if", "do-not-use-the-overview-page-if": "usage-do-not-use-the-overview-page-if", "sap-fiori-launchpad-home-page-overview-page-and-object-page": "usage-sap-fiori-launchpad-home-page-overview-page-and-object-page", "launchpad-home-page-vs-overview-page": "usage-launchpad-home-page-vs-overview-page", "overview-page-vs-object-page": "usage-overview-page-vs-object-page", "role-specific-overview-pages": "usage-role-specific-overview-pages", "components": "usage-components", "dynamic-page": "usage-dynamic-page", "filter-summary": "usage-filter-summary", "dynamic-page-variants-for-the-overview-page": "usage-dynamic-page-variants-for-the-overview-page", "overview-page-layout": "usage-overview-page-layout", "fixed-card-layout-vs-resizable-card-layout": "usage-fixed-card-layout-vs-resizable-card-layout", "personalized-selection-of-cards": "usage-personalized-selection-of-cards", "behavior-and-interaction": "usage-behavior-and-interaction", "initial-focus": "usage-initial-focus", "dedicated-floorplan": "usage-dedicated-floorplan", "cards": "usage-cards", "responsiveness": "usage-responsiveness", "top-tips": "usage-top-tips", "related-links": "usage-related-links", "guidelines-1": "usage-guidelines-1", "implementation-1": "usage-implementation-1"}} -->
