# Overview Page – Stack Card | Quick View Card

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/cards/overview-page-stack-card-quick-view-card)

The overview page enables immediate action through integrated card types (stack card, object stream, and quick view card) that allow users to interact without leaving the page.

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/cards/overview-page-stack-card-quick-view-card/usage)

<a id="usage-intro"></a>

## Intro

**Take Action on the Overview Page**

As well as giving users access to content from multiple applications using different visualizations, the [overview page](../../overview-page.md#page-top) can also let users take immediate action. This is supported by a special interaction pattern with a set of closely-integrated card types: the [stack card](overview-page-stack-card-quick-view-card.md), [object stream](overview-page-stack-card-quick-view-card.md), and [quick view card](overview-page-stack-card-quick-view-card.md). These three card types are only ever used together, and navigation between them has been optimized to best support user needs.

A stack card is a collection of quick view cards, which provide a footer area with [actions](overview-page-stack-card-quick-view-card.md). These quick view cards are displayed in the object stream (overlay). The advantage of using stack cards is that users don’t have to leave the overview page, and therefore don’t lost their focus.

![Overview page – Navigation overview of stack card, object stream, and quick view card](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/cards/overview-page-stack-card-quick-view-card/media_111c6ce1e1577f42c93beda6db6c9fb5427184372.png?width=750&format=png&optimize=medium)

*Overview page – Navigation overview of stack card, object stream, and quick view card*

<a id="usage-explanation"></a>

#### Explanation:

1. Stack card (left side): Opens the parent application (such as a list report with all approvals).
2. Stack card (right side): Opens the object stream.
3. Heading of the object stream: A link that navigates to the parent application (such as a list report with all approvals).
4. Single quick view cards within the object stream: Offer navigation to the object details (such as an object page with the selected approval), as well as actions.
5. Placeholder card: The last card a one-click area and navigates directly to the parent application (such as a list report with all approvals).

<a id="usage-stack-card"></a>

## Stack Card

A stack card is a special collection of single-object [quick view cards](overview-page-stack-card-quick-view-card.md), based on a topic or action. Unlike the other card types, the top-level stack cards don’t show any application content. Instead, they act as an entry point to an [object stream](overview-page-stack-card-quick-view-card.md) containing multiple cards.

Stack cards have the following components:

- The **title** is the top element and is always required. It is used as the heading for the detail view, and comprises 1-2 lines of text.
- The **subtitle** is optional. You can use it to qualify the title, offer an explanation, or show a status. The purpose of the subtitle is explain the content of the stack in one line, so its usage depends on the context.
- The **stack content count** indicates the number of cards in the stack (object stream). The object stream can contain up to 20 cards. Below the number of cards in the stack, you see the total number of items returned for the annotated view (for example, “20 of 42”).

The top-level stack card contains two clickable navigation areas:

- The left area and *View All* link navigate to the parent application, where the user can see all the objects returned for the annotated view (42 in the example above). The [placeholder card](overview-page-stack-card-quick-view-card.md) and [heading](overview-page-stack-card-quick-view-card.md) inside the object stream have the same navigation target.
- The right area opens the object stream, which contains a scrollable collection of cards presented in an overlay format. The user can browse individual cards, with the option to view, inspect, or take action.

<a id="usage-overview-page--stack-card-components"></a>

#### Overview Page – Stack Card Components

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/cards/overview-page-stack-card-quick-view-card/media_15c5d943654ac2d5f21a5dff3f460c16e9eddc3dc.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/cards/overview-page-stack-card-quick-view-card/media_1db572391b636019555426d29d2a8529a0596b583.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/cards/overview-page-stack-card-quick-view-card/media_139259aacf564469be0d390d2f02df5dc8d0e6c8b.png?width=750&format=png&optimize=medium)

<a id="usage-object-stream"></a>

### Object Stream

![Overview page – Object stream](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/cards/overview-page-stack-card-quick-view-card/media_12ed1390b872ebea14d27fd5dfa5ac88159135654.jpg?width=750&format=jpg&optimize=medium)

*Overview page – Object stream*

Clicking the right-hand area of the stack card opens the object stream. The object stream appears on top of the overview page as a modeless overlay, and serves as a layer for showing [quick view cards](overview-page-stack-card-quick-view-card.md) with actions. The overlay has heading on the top left, and a *Close* button on the right. The heading is the same as the stack card title, and links to the full result set in the parent application (same target as the left-side navigation on the stack card and the navigation from the [placeholder card](overview-page-stack-card-quick-view-card.md)). Clicking outside the overlay area also closes the object stream.

The object stream can have up to 20 cards (maximum), which all get their content from the same parent application. By default, the cards are ordered chronologically, with the most recent items first. However, app developers can define the best object stream sorting option for their own needs and content. If the number of cards exceeds the available space in the overlay window, an arrow icon appears on the right for scrolling. Mobile device users can swipe to see more cards. If the object stream is empty, the stack link is not active and the overlay cannot be opened. The stack count number displays *0*. If only one item is returned, the object stream contains just a single card.

The header area of the quick view cards in the object stream navigates to the detail view for that specific object in the parent application. The footer area of the quick view cards can also offer [actions](overview-page-stack-card-quick-view-card.md).

<a id="usage-object-stream--scroll-arrows"></a>

#### Object Stream – Scroll Arrows

Scroll arrows only appear on desktop devices. If all the cards in the object stream fit on the screen, the arrows are not visible. If the number of cards exceeds the available space, an arrow icon appears on the right when the user mouses over the object stream overlay. Mousing over the arrow button area scrolls the cards across the screen from right to left. As soon as the first card on the left moves out of the visible overlay area, a second arrow appears on the left for moving in the other direction. Once the last card is in full view, the arrow on the right disappears.

<a id="usage-placeholder-card"></a>

#### Placeholder Card

If the number of items returned for the annotated view exceeds the maximum 20 cards allowed in the object stream, a placeholder card is added automatically at the end of the stream (as card 21). The entire placeholder card is navigable, and takes the user to the full result set in the parent application.

The text on the placeholder card is composed as follows:

**See all *\[total\] \[items\]* in the *“\[app name\]”* app.**

Where:

- The values for *\[total\]* and *\[app name\]* are supplied by the system.
- The term for *\[items\]* must be rephrased by the app team to reflect the type of item or business object. For more information, see [Mandatory Adjustments](../../../../discover/frameworks/sap-fiori-elements/smart-templates.md).

Examples:

- See all 42 items awaiting approval in the “Approve Leave Requests” app.
- See all 42 purchase orders awaiting approval in the “Approve Purchase Orders” app.

![Overview page – Placeholder card](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/cards/overview-page-stack-card-quick-view-card/media_197162e075d2222dacc9191228d4e110f51770c69.png?width=750&format=png&optimize=medium)

*Overview page – Placeholder card*

<a id="usage-object-stream--tablet-version"></a>

#### Object Stream – Tablet Version

On tablet devices, the modeless overlay expands horizontally. It also expands vertically to accommodate the card height and allow space for the title and *Close* button. The user can swipe through cards and perform micro actions. Swiping a card into view moves the entire object stream. Tapping the *Close* button closes the stack card and returns the user to the main overview page. There are no scroll arrows on touch devices.

![Tablet in horizontal orientation](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/cards/overview-page-stack-card-quick-view-card/media_114e3904ac73af4434e6a7a3624b98ccf5c2da41a.png?width=750&format=png&optimize=medium)

*Tablet in horizontal orientation*

![Tablet in portrait orientation](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/cards/overview-page-stack-card-quick-view-card/media_1fd5dddcec1ce46615294c4128b74dad1c6b8a2c1.png?width=750&format=png&optimize=medium)

*Tablet in portrait orientation*

<a id="usage-object-stream--phone-version"></a>

#### Object Stream – Phone Version

On smartphones, the overview page layout collapses to a single column in both portrait and landscape modes. Tapping the right-hand navigation area of a stack card opens the object stream on top of the overview page in a new full screen window.

The object stream expands horizontally and vertically to accommodate the card height, and to allow space for the title and *Close* button. The user can swipe through the cards and perform micro actions. Swiping a card moves the entire object stream. Since the cards are too large to fit on the screen in landscape mode, users can also scroll vertically to see the full card content. Tapping the *Close* button closes the stack card and returns the user to the main overview page. There are no scroll arrows on touch devices.

![Phone in horizontal orientation](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/cards/overview-page-stack-card-quick-view-card/media_12ada67a08ed3feac30662ea893d8ca2c4e8db797.png?width=750&format=png&optimize=medium)

*Phone in horizontal orientation*

![Phone in portrait orientation](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/cards/overview-page-stack-card-quick-view-card/media_12645c5103124456ffa38bd64be6b3cff50ad1aa5.png?width=750&format=png&optimize=medium)

*Phone in portrait orientation*

<a id="usage-quick-view-card"></a>

## Quick View Card

Quick view cards are single-object cards. They display the basic details for one object, such as the name, address, and phone numbers for a contact. This card type is only available within the [object stream](overview-page-stack-card-quick-view-card.md); you can’t place quick view cards on the overview page itself. The quick view card inherits the SAPUI5 element [sap.m.QuickView](https://sapui5nightly.int.sap.eu2.hana.ondemand.com/#/entity/sap.m.QuickView/samples).

The header area contains a static text, such as *Purchase Order*, and an optional dynamic text, such as *1005-3345*. In this way, each card header can show different content. Clicking on the header area of the card opens the detailed view of the object in the corresponding parent app. If the content area of a card cannot display all the information, a scrollbar appears on the right. Only the footer area of the quick view card can provide [actions](overview-page-stack-card-quick-view-card.md). The footer bar is a specific feature of the card anatomy for quick view cards.

![Card anatomy of the quick view card](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/cards/overview-page-stack-card-quick-view-card/media_128a899e1e97160b8b0cde8b37875c1c3f7c11232.png?width=750&format=png&optimize=medium)

*Card anatomy of the quick view card*

![Quick view card for a contact](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/cards/overview-page-stack-card-quick-view-card/media_1bfc23116791daab17c86ef6f41a544dc88b14a9a.png?width=750&format=png&optimize=medium)

*Quick view card for a contact*

![Quick view card for a product](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/cards/overview-page-stack-card-quick-view-card/media_18e444f43beaad062257d75bbca52d1305b049865.png?width=750&format=png&optimize=medium)

*Quick view card for a product*

![Quick view card for a purchase order](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/cards/overview-page-stack-card-quick-view-card/media_108660c76f65f776f3de9f853926ee7b28ab22c73.png?width=750&format=png&optimize=medium)

*Quick view card for a purchase order*

<a id="usage-actions-on-cards"></a>

#### Actions on Cards

Only [quick view cards](overview-page-stack-card-quick-view-card.md) within an [object stream](overview-page-stack-card-quick-view-card.md) can have actions in the footer area. The [overflow toolbar](https://sapui5nightly.int.sap.eu2.hana.ondemand.com/#/sample/sap.m.sample.OverflowToolbarSimple/preview) manages how the actions are displayed. All actions are right-aligned. Any actions that don’t fit into the available space move into the overflow action sheet, represented by the ellipsis (:icon-overflow ). A maximum of six actions are allowed in the footer area. Only offer actions the user really needs in the specific context.

![Footer area with additional actions in the overflow](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/cards/overview-page-stack-card-quick-view-card/media_1f1c2e6e30d16586235d59604053df6a478485a67.png?width=750&format=png&optimize=medium)

*Footer area with additional actions in the overflow*

There are two possible types of action: navigation and function import. Any combination of navigation and function import actions is allowed. Error or confirmation [messages](../../../../foundations/best-practices/global-patterns/messaging/messaging.md#page-top) are displayed directly on the overview page. Always overwrite the predefined default text for errors in a [message box](../../../../ui-elements/message-box.md#page-top): Formulate your message in plain language (without code), describe the issue precisely, and suggest a constructive solution.

*Type: Navigation*

Navigation is “intent-based” and takes the user to a different SAP Fiori app that specializes in executing an action. Navigation actions are always multi-click (meaning they can be repeated over and over). The destination screen opens in the same browser window, and any error or task confirmation messages are handled by the supporting application, not the overview page.

*Type: Function Import*

Function imports are custom OData service operations for actions. These actions are handled by the overview page, rather than by another SAP Fiori app. The interaction depends on whether or not the action requires user input:

- If the action requires additional user input, the input parameters are handled directly on the overview screen without further navigation. A [dialog](../../../../ui-elements/dialog.md#page-top) appears on top of the card, allowing the user to enter data or make a selection. An example of additional input might be the rejection reason for a “Reject” action.
- If the action has no input parameters, the action request is sent immediately. Once the action has been completed, the card disappears from the object stream.

*Action on Phone*

If an action on a card requires an input dialog box, use a full screen dialog on smartphones.

<a id="usage-resources"></a>

## Resources

Want to dive deeper? Follow the links below to find out more about the SAP Fiori overview page.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/cards/overview-page-stack-card-quick-view-card/media_1e0edb2fd52cc331a3f53d053d39e503c6846bdbd.png?width=750&format=png&optimize=medium)

Elements and Controls

[/design-system/fiori-design-web/page-types/floorplans/overview-page](../../overview-page.md#page-top)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/cards/overview-page-stack-card-quick-view-card/media_18e0a2757fc71452ee1cdf1b4952cc62ab9d46c0a.png?width=750&format=png&optimize=medium)

Implementation

[https://help.sap.com/viewer/DRAFT/96880755e4e64fcd96c12694f430fece/Internal/en-US/756c49c9271248e7b980bee17668f617.html](https://help.sap.com/viewer/DRAFT/96880755e4e64fcd96c12694f430fece/Internal/en-US/756c49c9271248e7b980bee17668f617.html)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/cards/overview-page-stack-card-quick-view-card/media_1537412e133baca3c8240fc7ff7e16c5c5d13c86d.png?width=750&format=png&optimize=medium)

Visual Design

[https://wiki.wdf.sap.corp/wiki/display/visualcore/OVP\+Stack\+Card](https://wiki.wdf.sap.corp/wiki/display/visualcore/OVP+Stack+Card)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/cards/overview-page-stack-card-quick-view-card/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/cards/overview-page-stack-card-quick-view-card": {"": "page-top", "overview-page--stack-card--quick-view-card": "page-top", "usage": "tab-usage", "intro": "usage-intro", "explanation": "usage-explanation", "stack-card": "usage-stack-card", "overview-page--stack-card-components": "usage-overview-page--stack-card-components", "object-stream": "usage-object-stream", "object-stream--scroll-arrows": "usage-object-stream--scroll-arrows", "placeholder-card": "usage-placeholder-card", "object-stream--tablet-version": "usage-object-stream--tablet-version", "object-stream--phone-version": "usage-object-stream--phone-version", "quick-view-card": "usage-quick-view-card", "actions-on-cards": "usage-actions-on-cards", "resources": "usage-resources"}, "/design-system/fiori-design-web/v1-154/page-types/floorplans/overview-page-ovp/cards/overview-page-stack-card-quick-view-card/usage": {"": "tab-usage", "intro": "usage-intro", "explanation": "usage-explanation", "stack-card": "usage-stack-card", "overview-page--stack-card-components": "usage-overview-page--stack-card-components", "object-stream": "usage-object-stream", "object-stream--scroll-arrows": "usage-object-stream--scroll-arrows", "placeholder-card": "usage-placeholder-card", "object-stream--tablet-version": "usage-object-stream--tablet-version", "object-stream--phone-version": "usage-object-stream--phone-version", "quick-view-card": "usage-quick-view-card", "actions-on-cards": "usage-actions-on-cards", "resources": "usage-resources"}} -->
