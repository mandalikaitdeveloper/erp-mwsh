# Message Box

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/message-box)

The message box is a special dialog for displaying different message types.

<a id="page-sapmmessagebox"></a>

#### sap.m.MessageBox

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/message-box/usage)

<a id="usage-intro"></a>

## Intro

The message box (sap.m.MessageBox) is a special dialog that allows you to display messages to the user. Compared to the [message popover](message-popover.md#page-top) (sap.m.MessagePopover), you can use the message box to display messages that are not related to a field on the UI, such as technical errors.

hint

Create a message box using either the sap.m.MessageBox control or the sap.m.Dialog control with its type set to Message.

<a id="usage-when-to-use"></a>

## When to Use

Do

Use the message box:

- To display messages unrelated to specific UI fields.
- To interrupt users during an action.
- To show error, warning, success, confirmation, or information messages.
- To interrupt users for other reasons.
- To require user acknowledgment of a message.
- To prompt users to make a decision.

Don't

Don’t use the message box:

- If you want to display a brief success message. Use a toast instead. For more information, see [Message Toast](message-toast.md#page-top).
- If the message can be shown directly in a form field.

toptip

- Use plain language for messages, avoiding code.
- Clearly describe the issue and suggest a constructive solution.
- Help users recognize, diagnose, and recover from messages.
- Remember that no message is often better than even a well-crafted one. Design your apps to prevent issues from arising in the first place.

<a id="usage-anatomy"></a>

## Anatomy

The message box contains the following sections and options:

**Title:** Title text appears in the message box header.

**Content:** This area contains the actual content of the message box.

**Footer with actions:** The footer can contain one or more [buttons](button.md#page-top). We recommend limiting the number to two: A [primary action](../foundations/best-practices/global-patterns/action-placement.md) and a [negative path action](../foundations/best-practices/global-patterns/action-placement.md).

The message box consists of the following sections and options:

- **Title**: The title text appears in the header of the message box.
- **Content**: This section contains the main content of the message box.
- **Footer with actions**: The footer can contain one or more [buttons](button.md#page-top). We recommend a maximum of two buttons: A [primary action](../foundations/best-practices/global-patterns/action-placement.md) and a [negative path action](../foundations/best-practices/global-patterns/action-placement.md).

![Picture](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/message-box/media_1b39c8ebfd2c67de27b26b91bdc4da871f745def0.png?width=750&format=png&optimize=medium)

*Example of a message box structure*

<a id="usage-show-details-button"></a>

#### "Show Details" Button

The message box should generally provide enough information in its short message text for the user to understand what has happened. Therefore, display the *Show Details* link only if additional information, distinct from the short message text, is important for the user.

If additional details are available, the application can present them in one of three formats:

- Plain
- Formatted
- Original code format

![Picture](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/message-box/media_13d1fa5257192cafc22cac4a6337c3666ad932dd3.png?width=750&format=png&optimize=medium)

*Message details \- Plain text*

![Picture](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/message-box/media_17066787d703a369e3e60d4567f8c92dad874e9e3.png?width=750&format=png&optimize=medium)

*Message details \- Formatted text*

![Picture](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/message-box/media_13b4f1ff24ef957f672d127a8f2b0fd827253560f.png?width=750&format=png&optimize=medium)

*Message details with code excerpt*

<a id="usage-message-types"></a>

## Message Types

The available message types are:

- Error
- Warning
- Success
- Information
- Confirmation

<a id="usage-error-message"></a>

### Error Message

Trigger error messages when users enter incorrect data or a system error occurs.

These messages should interrupt the user by displaying a dialog. The user must rectify the error before finalizing actions, such as *Submit*, can be completed.

**Control**: sap.m.MessageBox\
**Icon**: sap-icon://message-error\
**Title**: Error\
**Stretch**: False (no full screen on any device)

guideline

- Don't just describe the problem; provide steps for resolution.
- Speak the end user's language in the short text and avoid system or configuration details.
- If the solution is complex or technical, add a long text.
- Don't repeat the short text in the long text, since both appear on the screen together.

![Picture](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/message-box/media_1740a12190c4dbda016ae3f8ab6546a74f76003d3.png?width=750&format=png&optimize=medium)

*Error message with one action*

![Picture](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/message-box/media_139417a9fbe810f6f366485d4da0d114f6077c014.png?width=750&format=png&optimize=medium)

*Error message with two actions*

<a id="usage-warning-message"></a>

### Warning Message

Warning messages draw attention to potential issues while allowing users to proceed. They may include scenarios like unintended data loss.

**Control**: sap.m.MessageBox\
**Icon**: sap-icon://alert\
**Title**: Warning\
**Stretch**: False (no full screen on any device)

<a id="usage-use-cases-for-warnings"></a>

#### Use Cases for Warnings

**a) No decision required**

Formulate the message as a statement.

**Button(s):** OK

![Picture](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/message-box/media_1fa0f3036bfad95a9bfbde87d24a595a2835158f6.png?width=750&format=png&optimize=medium)

*Warning message with 'OK' button*

**b) Decision to continue required**

Formulate the message as a statement.

**Button(s):** OK, Cancel

![Picture](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/message-box/media_1c70654c4ea6a913c707b05ffafb54ba6ac407886.png?width=750&format=png&optimize=medium)

*Warning message with 'OK' and 'Cancel' buttons*

**c) Specific decision required, with one action**

Use the relevant action button. The message can also be formulated as a question.

**Button(s):** Leave Page, Cancel

![Picture](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/message-box/media_195bc9543bcf7ba9f6830bf1fd56435bbdb52b1c7.png?width=750&format=png&optimize=medium)

*Warning message with action and 'Cancel' buttons*

<a id="usage-success-message"></a>

### Success Message

Success messages provide feedback to the user that an action has been executed. The user needs to acknowledge this message.

**Control:** sap.m.MessageBox\
**Icon:** sap-icon://message-success\
**Title:** Success\
**Stretch:** False (no full screen on all devices)\
**Button(s):** OK

guideline

As a rule, use a [message toast](message-toast.md#page-top) (sap.m.MessageToast) to display success messages.

Choose a message box for success messages only in exceptional cases, such as when the message contains key information that users must be able to copy.

![Picture](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/message-box/media_1cdd508236b5cf4c099003100d385195dbf63ca4d.png?width=750&format=png&optimize=medium)

*Success message*

<a id="usage-information-message"></a>

### Information Message

Information messages offer details that users need to acknowledge, without requiring a decision. The information is useful and relevant but never critical.

**Control**: sap.m.MessageBox\
**Icon**: sap-icon://message-information\
**Title**: Information\
**Stretch**: False (no full screen on any device)\
**Button(s)**: OK

![Picture](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/message-box/media_1107674155ad0f8eb739fef50071a1c68b13f959e.png?width=750&format=png&optimize=medium)

*Information message*

<a id="usage-confirmation-message"></a>

### Confirmation Message

Confirmation messages ask users to verify an action they have initiated. The message box title includes the action requiring confirmation, such as deletion or approval.

**Control**: sap.m.MessageBox\
**Icon**: sap-icon://question-mark\
**Title**: \<Action\> (such as “Approve or “Reject”)\
**Stretch**: False (no full screen on any device)\
**Button(s)**: \<Action\> (such as “Approve” or “Reject”), Cancel

![Picture](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/message-box/media_17a85e9e432f80625951c30f0ab5a3e24a767d2cc.png?width=750&format=png&optimize=medium)

*Confirmation message*

<a id="usage-confirmation-message-with-note-section"></a>

#### Confirmation Message with “Note” Section

You can add a "Note" section to confirmation messages, allowing users to include notes (for example, during a "Reject" process).

Since this feature isn’t provided by sap.m.MessageBox, use a standard [sap.m.Dialog](dialog.md#page-top) to add these controls within the confirmation message.

![Picture](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/message-box/media_1bbf7415f1701b31cef71061abf62b3944517c922.png?width=750&format=png&optimize=medium)

*Confirmation message with note*

<a id="usage-confirmation-for-delete"></a>

#### Confirmation for “Delete”

In most cases, deleting an object carries the risk of accidental data loss, which is why the standard delete confirmation dialog uses a warning icon. However, if the delete action isn’t critical, you may opt to use a regular confirmation dialog instead.

**Standard "Delete” message box**

When the user clicks "Delete," present a "Delete" dialog to confirm the delete action. This dialog combines elements of both warning and confirmation message boxes, using "Delete" as both the title and button label in a warning message box.

**Control**: sap.m.MessageBox\
**Icon**: sap-icon://alert\
**Title**: Delete\
**Stretch**: False (no full screen on any device)\
**Button(s)**: Delete, Cancel

![Picture](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/message-box/media_12759274cd6cd771ca781bf1e54a7feac90db6f14.png?width=750&format=png&optimize=medium)

*Standard 'Delete' message box*

**Exception**

If the delete action has minimal or no impact, doesn’t result in data loss, and can be easily undone, use a standard confirmation message box with "Delete" as the title and button label.

**Control**: sap.m.MessageBox\
**Icon**: sap-icon://question-mark\
**Title**: Delete\
**Stretch**: False (no full screen on any device)\
**Button(s)**: Delete, Cancel

**Example**: The user deletes the assignment of an item from the current page, and the item can easily be reassigned later.

![Picture](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/message-box/media_1265b4842ae80703ef81118287cb06b28f27865fe.png?width=750&format=png&optimize=medium)

*Exception of 'Delete' message box*

<a id="usage-use-cases"></a>

##### Use Cases

The examples below show use cases for delete confirmation messages in [list reports](../page-types/floorplans/list-report-floorplan-sap-fiori-element.md#page-top) and [object pages](../page-types/floorplans/object-page.md#page-top).

**a) No context is available**

For example, neither the ID nor the description of the business object is available at the time of deletion.

**Body text:** Delete this \<object\>?

![Picture](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/message-box/media_173409aa717b90d0191cf06468149ff378ca45d3e.png?width=750&format=png&optimize=medium)

*Confirmation for 'Delete' action*

**b) The ID of the object is available**

**Body text:** Delete \<object\> \<object ID\>?

![Picture](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/message-box/media_1c9997cf2d24d8a097d8f73fc4f24a4cedb509d10.png?width=750&format=png&optimize=medium)

*Confirmation for 'Delete' action with object ID*

**c) The object ID and description are both available** at the time of deletion

**Body text:** Delete \<object\> \<object ID\> “\<object description\>”?

![Picture](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/message-box/media_12fb10de6d24e247923011ffda245e2ba4c440d6a.png?width=750&format=png&optimize=medium)

*Confirmation for 'Delete' action with object ID and description*

**d) Deleting several objects**

If more than one object is being deleted, don’t display the object ID and description.

**Body text:** *Delete the \<n \= optional\> selected \<objects\>?*

![Picture](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/message-box/media_11aaf87656cc746dbede6d99ebf366c69ac55165a.png?width=750&format=png&optimize=medium)

*Confirmation for 'Delete' action with several objects*

hint

In SAP Fiori elements, the default text will vary slightly, typically using the term “object” to refer to the item being deleted. When working with SAP Fiori elements, replace “object” with the appropriate business object name. For more information, see [Replacing Placeholder Text](../discover/frameworks/sap-fiori-elements/replacing-placeholder-text.md#page-top).

<a id="usage-responsive-behavior"></a>

## Responsive Behavior

The sap.m.MessageBox control has the same responsive behavior as the sap.m.Dialog control. The message box should only be opened in modal mode. Its basic width is 25 rem. For more information, see [Dialog](dialog.md#page-top).

<a id="usage-related-links"></a>

## Related Links

<a id="usage-elements-and-controls-1"></a>

#### Elements and Controls

- [Message Handling](../foundations/best-practices/global-patterns/messaging/messaging.md#page-top) (guidelines)
- [Message Popover](message-popover.md#page-top) (guidelines)
- [Dialog](dialog.md#page-top) (guidelines)

<a id="usage-implementation-1"></a>

#### Implementation

- [Message Box](https://ui5.sap.com/#/entity/sap.m.MessageBox) (SAPUI5 samples)
- [Message Box](https://ui5.sap.com/#/api/sap.m.MessageBox) (SAPUI5 API reference)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/message-box/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/message-box": {"": "page-top", "message-box": "page-top", "sapmmessagebox": "page-sapmmessagebox", "usage": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "show-details-button": "usage-show-details-button", "message-types": "usage-message-types", "error-message": "usage-error-message", "warning-message": "usage-warning-message", "use-cases-for-warnings": "usage-use-cases-for-warnings", "success-message": "usage-success-message", "information-message": "usage-information-message", "confirmation-message": "usage-confirmation-message", "confirmation-message-with-note-section": "usage-confirmation-message-with-note-section", "confirmation-for-delete": "usage-confirmation-for-delete", "use-cases": "usage-use-cases", "responsive-behavior": "usage-responsive-behavior", "related-links": "usage-related-links", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/message-box/usage": {"": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "show-details-button": "usage-show-details-button", "message-types": "usage-message-types", "error-message": "usage-error-message", "warning-message": "usage-warning-message", "use-cases-for-warnings": "usage-use-cases-for-warnings", "success-message": "usage-success-message", "information-message": "usage-information-message", "confirmation-message": "usage-confirmation-message", "confirmation-message-with-note-section": "usage-confirmation-message-with-note-section", "confirmation-for-delete": "usage-confirmation-for-delete", "use-cases": "usage-use-cases", "responsive-behavior": "usage-responsive-behavior", "related-links": "usage-related-links", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}} -->
