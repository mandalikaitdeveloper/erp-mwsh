# Message Popover

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/message-popover)

The message popover control can display multiple messages of different types in one list.

<a id="page-sapmmessagepopover"></a>

#### sap.m.messagePopover

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/message-popover/usage)

<a id="usage-intro"></a>

## Intro

The message popover control can display multiple messages of different types in one list. For example, it might show several messages related to entries in a form, or messages triggered by a finalizing action, such as *Save*.

The message popover is used in conjunction with a technical message manager, which populates the message list. If an error occurs at a validation point, the corresponding message is added to the message popover automatically, without interrupting the user.

Users can browse messages by type and navigate to the message details. In some cases, they can also jump directly from the message to the affected field on the UI.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/message-popover/media_13fdba32a3548ad4a64980691267ecabacade7d6c.png?width=750&format=png&optimize=medium)

*Message popover*

<a id="usage-when-to-use"></a>

## When to Use

<a id="usage-use-the-message-popover-if"></a>

### Use the message popover if:

- You want to display multiple messages to the user.
- You do not want to interrupt users while they are performing an action.
- Form fields are hidden when scrolling and issues may not be visible otherwise.

<a id="usage-do-not-use-the-message-popover-if"></a>

### Do not use the message popover if:

- You need to interrupt the user. In this case, use a [message box](message-box.md#page-top).\
  (Typically, interrupting the user is only necessary for technical problems, such as network errors and connection issues.)
- You are using a small dialog. Showing a message popover would obscure important information, such as form fields that are in focus. In this case, rely on highlighting and inline messages to show issues with content fields. For more information, see [Form Field Validation](form-field-validation.md).

<a id="usage-components"></a>

## Components

1. Filter bar
2. Section/subsection on the UI
3. Short description
4. Subtitle
5. Message button
6. Navigation to message details
7. Counter for aggregated messages

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/message-popover/media_17835e40afc83d56763bb44f58b3716998fc06bc2.png?width=750&format=png&optimize=medium)

*Components of the message popover*

<a id="usage-filter-bar"></a>

### Filter Bar

Initially, the filter bar shows all the different message types in the list (1).

Segmented buttons at the top of the message popover allow the user to filter the messages by type (error, warning, success, and information).

<a id="usage-list-1"></a>

### List (1)

<a id="usage-short-description-2"></a>

#### Short Description (2)

A simple and helpful short message text. It’s the same message as the one attached to the UI control where the issue occurred.

<a id="usage-subtitle-3"></a>

#### Subtitle (3)

You can use the subtitle to give your message an identifier. If the message relates to a specific field, show the label of the field where the error occurred. Based on the subtitle, the user should be able to identify the corresponding UI control on the UI (for example, the input field in a form).

When issues are in a table, the subtitle area can contain the identifiers of the row and column containing the issue (see [Messaging for Tables](message-popover.md#usage-messaging-for-tables)).

<a id="usage-sectionsubsection-4"></a>

#### Section/Subsection (4)

Messages in the list are grouped by the section and subsection on the UI. This helps the user to find the part of the UI that triggered the message.

Usually, the grouping reflects the hierarchy of the page. However, some messages relate to issues that do not belong to a particular field on a page, but result from an action. In this case, the group title is as follows:

- **Last Action: \<Action Label\>** (Example: *Last Action: Save*)
- **Last Action** (fallback solution)

When issues are in a table, the group header can contain the table name, along with title of the page section (see [Messaging for Tables](message-popover.md#usage-messaging-for-tables)).

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/message-popover/media_177413a459757252a803a4da96b794f39f7636368.png?width=750&format=png&optimize=medium)

*'Last Action' group in the message list*

<a id="usage-navigation-to-message-details-6"></a>

#### Navigation to Message Details (6)

If message details are provided, the message popover automatically provides a chevron on the right-hand side for navigating to the [message details](message-popover.md#usage-message-details) page.

If the popover contains only one message that also has message details, the message details page is displayed by default (see [Behavior and Interaction](message-popover.md#usage-behavior-and-interaction)).

<a id="usage-aggregated-messages-7"></a>

#### Aggregated Messages (7)

If you want to aggregate messages, you can use the counter property of each list item.

- The message popover only provides the counter property. The aggregation itself must be implemented by the app team.
- When 2 or more messages are aggregated, the message short text cannot be a link because there would be multiple targets.

<a id="usage-message-button"></a>

### Message Button

If there are messages to display, the message button indicates the most critical message status in the list (5).

For example, if the list contains error messages, the message button inherits the error icon and semantic color. If the most critical message in the list is a warning, the message button shows the warning icon and corresponding semantic color, and so on.

In addition, the button contains a count indicating the number of messages of the most critical type.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/message-popover/media_12c60f2a98266a9b64fd7b48e4a30f73162e92951.png?width=750&format=png&optimize=medium)

*Message button types \- Error, warning, success, information*

If there are no messages to display, there is no message button. In this case, the footer toolbar contains only the “normal” actions for the task.

<a id="usage-message-details"></a>

### Message Details

The message details page shows:

1. **Message short text**
2. **Message subtitle**
3. **More detailed message text** to explain the issue and propose a solution
4. **An optional link to more information,** such as app documentation

*Details page of the message popover*

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/message-popover/media_1e0939fc43b50caf66d856446974645df48f56621.png?width=750&format=png&optimize=medium)

<a id="usage-messaging-for-tables"></a>

### Messaging for Tables

The message popover includes information for locating issues in tables.

1. The **group header** contains the section name and table name. If the issue appears in a specific view, the group header also contains the view name.
2. The **subtitle** shows the identifiers of the row and column containing the issue.

   - If the row or column is currently hidden (for example, by table personalization), a “Hidden” text is shown.
   - If the field doesn’t show in the table itself but is part of a sub-object, only the row identifier is displayed (3).

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/message-popover/media_19e572ea1e0b5b1dba904d0d28b961deba1a307f1.png?width=750&format=png&optimize=medium)

*Message popover displaying messages for a table*

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

<a id="usage-when-does-the-message-popover-open"></a>

### When Does the Message Popover Open?

<a id="usage-form-field-validation"></a>

#### Form Field Validation

If one or more errors occur when the user fills out a form, the message button appears, indicating the message type of the most critical message. The message popover **does not open automatically**. For more information on the different validation points, see [Form Field Validation](form-field-validation.md#page-top).

*Form field validation behavior*

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/message-popover/media_17f1c821e0556193e3544ad0d9d0c7c40688ff63e.png?width=750&format=png&optimize=medium)

<a id="usage-finalizing-actions"></a>

#### Finalizing Actions

If the user activates a finalizing action (such as *Create, Save,* or *Submit*), the message popover **opens automatically** to inform the user about the errors on the UI that need to be resolved first.

*Message popover triggered by a finalizing 'Save' action*

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/message-popover/media_1e856a4d7706d923df63505ce4eebb12e9ffa78fd.png?width=750&format=png&optimize=medium)

If the popover contains only one message that also has message details, the message details page is displayed by default.

<a id="usage-navigation-to-message-details"></a>

### Navigation to Message Details

If the message provides a long text from the back-end system, the user can navigate to the message details. There, the user will typically find more information and help.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/message-popover/media_1d4ab11a127370af927b6073f9dad89bb38ebb5c5.png?width=750&format=png&optimize=medium)

<a id="usage-navigation-to-the-relevant-field"></a>

### Navigation to the Relevant Field

<a id="usage-in-page-navigation"></a>

#### In-Page Navigation

The navigation link takes users directly to the field on the UI that triggered the message. The message popover is hidden and the page scrolls to the field, as required. The field can be in the visible area or somewhere else on the same page. The user can show the message popover at any time by clicking the button in the footer bar or using the keyboard command SHIFT\+CTRL\+M.

*Navigation to the relevant field*

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/message-popover/media_1d75488f7a90825f461bf2cde3cc54bf5dc884408.png?width=750&format=png&optimize=medium)

guideline

Always add a navigation link, where possible.

hint

Set the navigation link with the activeTitlePress event. This allows users to click the message text in both the first and second page of the message popover.

<a id="usage-navigation-to-a-subobject-or-an-external-application"></a>

#### Navigation to a Subobject or an External Application

Some errors are not visible on the page where the message popover is. They can be located on a subobject page (an item in a table, for instance).

In that case, the navigation link leads to the target page with focus on the affected field.

If possible, provide a [breadcrumb](breadcrumb.md#page-top) navigation on the target page. Also, make sure that the back button of the [shell bar](shell-bar.md#page-top) returns to the page where the message popover was.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/message-popover/media_10b9f6632fb3961d777aa97e79c10205045b3c40b.png?width=750&format=png&optimize=medium)

<a id="usage-responsiveness"></a>

## Responsiveness

<a id="usage-size-s-smartphone"></a>

### Size S (Smartphone)

On smartphones, the message popover is automatically shown in full screen mode.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/message-popover/media_1a5353a35a08382dbc298731627afab5f14fc42a5.png?width=750&format=png&optimize=medium)

*Full screen message popover on a smartphone*

<a id="usage-top-tips"></a>

## Top Tips

- Whenever possible, provide a navigation link from the message to the relevant field on the UI.
- Use the message subtitle to indicate the field label.
- In forms, also highlight the individual fields, and change their value state according to the type of message. For more information, see [Form Field Validation](form-field-validation.md#page-top).

<a id="usage-related-links"></a>

## Related Links

<a id="usage-components-2"></a>

#### Components

- [Message Handling](../foundations/best-practices/global-patterns/messaging/messaging.md#page-top) (guidelines)
- [Message Box](message-box.md#page-top) (guidelines)
- [Form Field Validation](form-field-validation.md#page-top) (guidelines)

Implementation

- [Message Popover](https://ui5.sap.com//#/entity/sap.m.MessagePopover) (SAPUI5 samples)
- [Message Popover](https://ui5.sap.com//#/api/sap.m.MessagePopover) (SAPUI5 API reference)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/message-popover/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/message-popover": {"": "page-top", "message-popover": "page-top", "sapmmessagepopover": "page-sapmmessagepopover", "usage": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "use-the-message-popover-if": "usage-use-the-message-popover-if", "do-not-use-the-message-popover-if": "usage-do-not-use-the-message-popover-if", "components": "usage-components", "filter-bar": "usage-filter-bar", "list-1": "usage-list-1", "short-description-2": "usage-short-description-2", "subtitle-3": "usage-subtitle-3", "sectionsubsection-4": "usage-sectionsubsection-4", "navigation-to-message-details-6": "usage-navigation-to-message-details-6", "aggregated-messages-7": "usage-aggregated-messages-7", "message-button": "usage-message-button", "message-details": "usage-message-details", "messaging-for-tables": "usage-messaging-for-tables", "behavior-and-interaction": "usage-behavior-and-interaction", "when-does-the-message-popover-open": "usage-when-does-the-message-popover-open", "form-field-validation": "usage-form-field-validation", "finalizing-actions": "usage-finalizing-actions", "navigation-to-message-details": "usage-navigation-to-message-details", "navigation-to-the-relevant-field": "usage-navigation-to-the-relevant-field", "in-page-navigation": "usage-in-page-navigation", "navigation-to-a-subobject-or-an-external-application": "usage-navigation-to-a-subobject-or-an-external-application", "responsiveness": "usage-responsiveness", "size-s-smartphone": "usage-size-s-smartphone", "top-tips": "usage-top-tips", "related-links": "usage-related-links", "components-2": "usage-components-2"}, "/design-system/fiori-design-web/v1-154/ui-elements/message-popover/usage": {"": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "use-the-message-popover-if": "usage-use-the-message-popover-if", "do-not-use-the-message-popover-if": "usage-do-not-use-the-message-popover-if", "components": "usage-components", "filter-bar": "usage-filter-bar", "list-1": "usage-list-1", "short-description-2": "usage-short-description-2", "subtitle-3": "usage-subtitle-3", "sectionsubsection-4": "usage-sectionsubsection-4", "navigation-to-message-details-6": "usage-navigation-to-message-details-6", "aggregated-messages-7": "usage-aggregated-messages-7", "message-button": "usage-message-button", "message-details": "usage-message-details", "messaging-for-tables": "usage-messaging-for-tables", "behavior-and-interaction": "usage-behavior-and-interaction", "when-does-the-message-popover-open": "usage-when-does-the-message-popover-open", "form-field-validation": "usage-form-field-validation", "finalizing-actions": "usage-finalizing-actions", "navigation-to-message-details": "usage-navigation-to-message-details", "navigation-to-the-relevant-field": "usage-navigation-to-the-relevant-field", "in-page-navigation": "usage-in-page-navigation", "navigation-to-a-subobject-or-an-external-application": "usage-navigation-to-a-subobject-or-an-external-application", "responsiveness": "usage-responsiveness", "size-s-smartphone": "usage-size-s-smartphone", "top-tips": "usage-top-tips", "related-links": "usage-related-links", "components-2": "usage-components-2"}} -->
