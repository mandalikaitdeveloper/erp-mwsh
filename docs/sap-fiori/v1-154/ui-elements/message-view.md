# Message View

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/message-view)

You can use the message view to display messages that are not related to form or table fields.

<a id="page-sapmmessageview"></a>

#### sap.m.MessageView

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/message-view/usage)

<a id="usage-intro"></a>

## Intro

You can use the message view to display messages that are not related to form or table fields. These messages are triggered in response to a user action.

Although the message view can be embedded within various controls, we recommend that you use it only within a [dialog](dialog.md#page-top).

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/message-view/media_1297823960caa449a4bd588d12ddce9a83d802ff8.png?width=750&format=png&optimize=medium)

*Message view*

<a id="usage-usage"></a>

## Usage

<a id="usage-use-the-message-view-if"></a>

### Use the message view if:

- You want to display multiple messages triggered by an action within a disruptive [dialog](dialog.md#page-top).

<a id="usage-do-not-use-the-message-view-if"></a>

### Do not use the message view if:

- You want to display messages for form field validation. Instead, use the [message popover](message-popover.md#page-top).
- You want to display a single message that interrupts the user. Instead, use the [message box](message-box.md#page-top).

<a id="usage-responsiveness"></a>

## Responsiveness

<a id="usage-size-s-smartphone"></a>

### Size S (Smartphone)

The responsiveness of the message view is determined by the [dialog](dialog.md#usage-responsiveness) container in which it is embedded.

<a id="usage-layout"></a>

## Layout

<a id="usage-filtering"></a>

### Filtering

<a id="usage-multiple-message-types--filtering-by-message-severity"></a>

#### Multiple Message Types – Filtering by Message Severity

If different types of messages are available, users can filter messages by type (error, warning, success, and information) using the segmented buttons at the top of the message view.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/message-view/media_18c5fb617366ad2076b41413ee22f12a4cce39110.png?width=750&format=png&optimize=medium)

*Messages of different types can be filtered using the segmented buttons.*

<a id="usage-one-message-type-only--filtering-hidden"></a>

#### One Message Type Only – Filtering Hidden

The filter bar is hidden if there is only one type of message (for example, only errors).

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/message-view/media_1fd876d9a949c943367632b828edbfd3a18ea9422.png?width=750&format=png&optimize=medium)

*The filter bar is hidden if all messages are of the same type.*

<a id="usage-list"></a>

### List

*Message view list items*

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/message-view/media_1c7e063ef23f669e6deb1637f43a0d58a89779207.png?width=750&format=png&optimize=medium)

The message view list includes the following:

1. **Short Description:** a simple and helpful short message text of up to 140 characters.
2. **Subtitle:** You can use the subtitle to give your message a description that helps users to identify the object they are looking for. It has a limit of 140 characters.
3. **Navigation to Message Details:** If message details are provided, the message view automatically provides a chevron on the right-hand side for navigating to the [message details](message-view.md#usage-message-details). If the view contains only one message that also has message details, the message details page is displayed by default.
4. **Aggregating Messages:** You can aggregate messages by filling out the counter property of each list item. The message view only provides the counter property. The aggregation itself must be implemented by the app team.

<a id="usage-message-details"></a>

### Message Details

*Message view \- Details*

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/message-view/media_1f7619d51a4949e3afbe065cca28bbd5f1736bb02.png?width=750&format=png&optimize=medium)

The detail view includes the following:

1\. **Back-end short text**

2\. **Subtitle**

3\. **Back-end long text**

4\. **Optional link**

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

<a id="usage-navigation-to-message-details"></a>

#### Navigation to Message Details

If the backend contains a long text, the user can click the arrow/chevron on the right-hand side to view the full text in the message details.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/message-view/media_14c79286afe0325c9e98247d2a9f6a42b27c82593.png?width=750&format=png&optimize=medium)

*Navigation to message details*

<a id="usage-life-cycle"></a>

#### Life Cycle

We recommend that messages no longer be displayed after the user closes the dialog (sap.m.MessageBox/sap.m.Dialog).

<a id="usage-resources"></a>

## Resources

<a id="usage-elements-and-controls-1"></a>

#### Elements and Controls

- [Message Box](message-box.md#page-top) (guidelines)
- [Message Handling](../foundations/best-practices/global-patterns/messaging/messaging.md#page-top) (guidelines)
- [Message Popover](message-popover.md#page-top) (guidelines)
- [Dialog](dialog.md#page-top) (guidelines)

<a id="usage-implementation-1"></a>

#### Implementation

- [Message View](https://ui5.sap.com/#/entity/sap.m.MessageView/samples) (SAPUI5 samples)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/message-view/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/message-view": {"": "page-top", "message-view": "page-top", "sapmmessageview": "page-sapmmessageview", "usage": "tab-usage", "intro": "usage-intro", "use-the-message-view-if": "usage-use-the-message-view-if", "do-not-use-the-message-view-if": "usage-do-not-use-the-message-view-if", "responsiveness": "usage-responsiveness", "size-s-smartphone": "usage-size-s-smartphone", "layout": "usage-layout", "filtering": "usage-filtering", "multiple-message-types--filtering-by-message-severity": "usage-multiple-message-types--filtering-by-message-severity", "one-message-type-only--filtering-hidden": "usage-one-message-type-only--filtering-hidden", "list": "usage-list", "message-details": "usage-message-details", "behavior-and-interaction": "usage-behavior-and-interaction", "navigation-to-message-details": "usage-navigation-to-message-details", "life-cycle": "usage-life-cycle", "resources": "usage-resources", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/message-view/usage": {"": "tab-usage", "intro": "usage-intro", "usage": "usage-usage", "use-the-message-view-if": "usage-use-the-message-view-if", "do-not-use-the-message-view-if": "usage-do-not-use-the-message-view-if", "responsiveness": "usage-responsiveness", "size-s-smartphone": "usage-size-s-smartphone", "layout": "usage-layout", "filtering": "usage-filtering", "multiple-message-types--filtering-by-message-severity": "usage-multiple-message-types--filtering-by-message-severity", "one-message-type-only--filtering-hidden": "usage-one-message-type-only--filtering-hidden", "list": "usage-list", "message-details": "usage-message-details", "behavior-and-interaction": "usage-behavior-and-interaction", "navigation-to-message-details": "usage-navigation-to-message-details", "life-cycle": "usage-life-cycle", "resources": "usage-resources", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}} -->
