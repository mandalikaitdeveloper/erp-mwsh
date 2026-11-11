# Message Handling – Overview

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/messaging/messaging)

<a id="page-intro"></a>

## Intro

Carefully orchestrated messages are key to the user experience: they guide and validate user actions, and serve to both pre-empt and help resolve problems. But messages also distract users and interrupt their flow, so it’s important to always use messages consistently and optimize the interaction as a whole.

SAP Fiori comes with a range of different message types and controls. This article provides an overview of the message formats available and how to use them in common messaging scenarios.

<a id="page-basic-principles"></a>

## Basic Principles

- Indicate errors and warnings clearly on the UI.
- Think carefully about how prominent your message needs to be and when you need to interrupt the user. Don’t interrupt users unnecessarily.
- Help the user to recognize, diagnose, and resolve the issue.

<a id="page-message-types"></a>

## Message Types

The following message types are available:

\<div\> \<div\>Icon\</div\> \<div\>Message Type\</div\> \<div\>When to Use\</div\> \<div\>Example\</div\> \</div\> \<div\> \<div\>\<span class\="icon icon-error"\>\</span\>\</div\> \<div\>Error\</div\> \<div\>An issue has occurred that prevents further processing. The user must resolve the issue to continue.\</div\> \<div\>A value has been entered in the wrong format.\</div\> \</div\> \<div\> \<div\>\<span class\="icon icon-alert"\>\</span\>\</div\> \<div\>Warning\</div\> \<div\>A problem or inconsistency has arisen. Users can carry on working, but might run into an error later on.\</div\> \<div\>An action can’t be applied to some of the selected items, but can still be performed for the rest.\</div\> \</div\> \<div\> \<div\>\<span class\="icon icon-sys-enter-2"\>\</span\>\</div\> \<div\>Success\</div\> \<div\>An action has been performed without errors or warnings.\</div\> \<div\>A business partner has been created.\</div\> \</div\> \<div\> \<div\>\<span class\="icon icon-information"\>\</span\>\</div\> \<div\>Information\</div\> \<div\>You want to provide additional, non-critical information. Processing is not blocked.\</div\> \<div\>Highlight and explain a system recommendation.\</div\> \</div\> \<div\> \<div\>\<span class\="icon icon-sys-help-2"\>\</span\>\</div\> \<div\>Confirmation\</div\> \<div\>You want to prompt the user to confirm an action before it is executed.\</div\> \<div\>Confirm approval of a vacation request.\</div\> \</div\>

<a id="page-message-controls"></a>

## Message Controls

SAP Fiori uses the following message controls and visualizations:

- [Message box](messaging.md#page-message-box)
- [Message popover](messaging.md#page-message-popover)
- [Message view](messaging.md#page-message-view)
- [Message toast](messaging.md#page-message-toast)
- [Message strip](messaging.md#page-message-strip)
- [Illustrated message](messaging.md#page-illustrated-message)
- [Value states for input fields](messaging.md#page-value-states-for-input-fields)
- [Quick confirmation popover](messaging.md#page-quick-confirmation-popover)

<a id="page-message-box"></a>

### Message Box

The message box (sap.m.MessageBox) displays a message dialog that interrupts the user in the course of an action. It forces the user to acknowledge the information or make a decision.

<a id="page-usage"></a>

#### Usage

Use the message box to display messages that are not related to a field on the UI, or when you require a user decision.

More information:\
[Message Box](../../../../ui-elements/message-box.md#page-top)\
[Text Guidelines – Word Choice for Actions](../../../writing-and-wording/ux-writing/ui-text-guidelines-for-sap-fiori.md#page-word-choice)

![Error message box](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/messaging/media_139884682f4371430549515bb250c4886df56dc47.png?width=750&format=png&optimize=medium)

*Error message box*

<a id="page-message-popover"></a>

### Message Popover

The message popover (sap.m.messagePopover) can display multiple messages of different types (error, warning, information, or success).

Messages are added to the popover automatically, without interrupting the user.

<a id="page-usage-1"></a>

#### Usage

The message popover is used to collect messages relating to **form fields** and **table fields**.

More information:\
[Message Popover](../../../../ui-elements/message-popover.md#page-top)\
[Form Field Validation](../../../../ui-elements/form-field-validation.md#page-top)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/messaging/media_16d269c67bb6db5ba798debec4c1bb56da7373bc9.png?width=750&format=png&optimize=medium)

*Message popover for a form*

<a id="page-message-view"></a>

### Message View

The message view can contain multiple messages of different types (error, warning, information, or success). It is typically embedded in a dialog and interrupts the user action.

<a id="page-usage-2"></a>

#### Usage

Use a message view to collect messages that are triggered by a user action, but are **not related to form or table fields**.

More information: [Message View](../../../../ui-elements/message-view.md#page-top)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/messaging/media_115944c5e8ee3e64747060214ce821c1e6a725f25.png?width=750&format=png&optimize=medium)

*Message view*

<a id="page-message-toast"></a>

### Message Toast

A message toast (sap.m.MessageToast) is a small, non-disruptive popup that disappears automatically after a few seconds.

<a id="page-usage-3"></a>

#### Usage

The message toast is the standard message component for **success messages**.

More information: [Message Toast](../../../../ui-elements/message-toast.md#page-top)

![Message toast](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/messaging/media_1bd86217d43f9c3aa36f06bf433795550fea74a51.png?width=750&format=png&optimize=medium)

*Message toast*

<a id="page-message-strip"></a>

### Message Strip

The message strip is an information bar that can be placed within the content area of a page. It can contain error, warning, success, or information messages. The message strip can be static or interactive.

<a id="page-usage-4"></a>

#### Usage

You can use the message strip to display general information or inform about the status of an object.

More information: [Message Strip](../../../../ui-elements/message-strip.md#page-top)

![Message strip with warning message](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/messaging/media_152d22fbd15e8dfa8212a5f2203ce81e7c03ebe49.png?width=750&format=png&optimize=medium)

*Message strip with warning message*

<a id="page-illustrated-message"></a>

### Illustrated Message

An illustrated message combines a message, a supportive illustration, and an (optional) call to action.

<a id="page-usage-5"></a>

#### Usage

You can use illustrated messages to improve the user experience for [empty states](../designing-for-empty-states.md#page-top) within UI elements. Illustrated messages adjust to the size of the container (such as a card, dialog, or full page).

More information: [Illustrated Message](../../../../ui-elements/illustrated-message.md#page-top)

![Illustrated message](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/messaging/media_1f8ec8dd2609402cf8e10d694a71ddd911f9ff2f7.png?width=750&format=png&optimize=medium)

*Illustrated message*

<a id="page-value-states-for-input-fields"></a>

### Value States for Input Fields

Value states give feedback on user entries at field level. After input validation, affected fields are highlighted using semantic colors for the message type (error, warning, success, information). Clicking a field displays a corresponding in-place message.

<a id="page-usage-6"></a>

#### Usage

Value state messages are used for input fields, typically in [forms](../../../../ui-elements/form.md#page-top).

More information:\
[UI Element States – Value States](../../ui-elements/ui-element-states.md#page-value-states)\
[Form Field Validation](../../../../ui-elements/form-field-validation.md#page-top)

![Form fields with error value state](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/messaging/media_1370d67f84567805163408635cc163ffa7abe0725.png?width=750&format=png&optimize=medium)

*Form fields with error value state*

<a id="page-quick-confirmation-popover"></a>

### Quick Confirmation Popover

The quick confirmation popover displays a confirmation prompt adjacent to the triggering action.

<a id="page-usage-7"></a>

#### Usage

Use the quick confirmation popover when the user leaves the create or edit screen for an object by pressing *Cancel*.

![Quick confirmation popover](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/messaging/media_154de99c949ff778f5eedd44bb769a39b9aac6e60.png?width=750&format=png&optimize=medium)

*Quick confirmation popover*

<a id="page-common-message-patterns"></a>

## Common Message Patterns

Standard message patterns have been defined for certain scenarios. Here’s an overview of the main patterns and where to find more information.

\<div\> \<div\>Message Pattern\</div\> \<div\>Summary\</div\> \<div\>More Information\</div\> \</div\> \<div\> \<div\> \<h4 id\="validation"\>Validation\</h4\> \</div\> \<div\>\</div\> \<div\>\</div\> \</div\> \<div\> \<div\>For specific fields\</div\> \<div\>SAPUI5 provides a set of controls to guide users when completing forms, including in-place value state messages for fields and a full list of all messages in a popover.\</div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Fform-field-validation%2F"\>Form Field Validation\</a\>\</div\> \</div\> \<div\> \<div\>For actions (not field-related)\</div\> \<div\>In edit mode, messages that do not relate to a particular field on a page, but result from an action, appear in the message popover.\</div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Fmessage-popover%2F%23sectionsubsection-4"\>Message Popover\</a\>\</div\> \</div\> \<div\> \<div\>For multiple selection scenarios\</div\> \<div\>If multiple items are selected, the user is made aware of all issues and warnings in one place. The exact format depends on the available messaging controls and infrastructure.\</div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Ffoundations%2Fbest-practices%2Fglobal-patterns%2Fmessaging%2Fprocessing-multiple-items"\>Processing Multiple Items\</a\>\<br\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Ffoundations%2Fbest-practices%2Fglobal-patterns%2Fobject-handling%2Fdraft-handling%23message-patterns-actions-for-multiple-items"\>Draft Handling\</a\>\</div\> \</div\> \<div\> \<div\> \<h4 id\="data-loss-warning"\>Data loss warning\</h4\> \</div\> \<div\>\</div\> \<div\>\</div\> \</div\> \<div\> \<div\>Triggered by \<em\>Cancel\</em\>\</div\> \<div\> \<p\>If there is a risk of losing unsaved data, a warning message is provided as soon as the \<em\>Cancel\</em\> action is triggered.\</p\> \<p\>For JavaScript UI5 implementations, see Information note below.\</p\> \</div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Fmessage-box%2F%23Messaging-FormFieldValidation2"\>Message Box\</a\>\</div\> \</div\> \<div\> \<div\>Triggered by navigation\</div\> \<div\> \<p\>If there is a risk of losing unsaved data, a warning message is provided as soon as the user navigates away from the page using in-app controls.\</p\> \<p\>For JavaScript UI5 implementations, see Information note below.\</p\> \</div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Fmessage-box%2F%23Messaging-FormFieldValidation2"\>Message box\</a\>\</div\> \</div\> \<div\> \<div\> \<h4 id\="intelligent-systems"\>Intelligent systems\</h4\> \</div\> \<div\>\</div\> \<div\>\</div\> \</div\> \<div\> \<div\>Situation handling\</div\> \<div\>Situation handling is a concept for bringing business issues to the attention of specific user groups. It helps the user to recognize, understand, and resolve the situation by gathering all relevant information and proposing solutions.\</div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fsap-products%2Fsap-s4hana-only%2Fsituation-handling"\>Situation Handling\</a\>\</div\> \</div\> \<div\> \<div\>Recommendations\</div\> \<div\>Intelligent systems can help users by recommending appropriate content or suggesting an action or input the user may “prefer”. In this case, we speak of a recommendation pattern and its impact on the UI.\</div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Ffoundations%2Fai-and-joule-design%2Fguidelines%2Frecommendations"\>Recommendations\</a\>\</div\> \</div\>

information

Note that, for technical reasons, an SAP Fiori message box **cannot be displayed with a JavaScript UI5 implementation**. Instead, only a native browser popup can be displayed.

Typically, this applies to:

- Navigation away from a page with unsaved data using browser controls, for example, when the user clicks the browser back button to leave an object page in an application without draft handling
- Closing a browser page or tab with unsaved data
- Refreshing a browser page with the browser controls

However, the message box **can be displayed** for the following the actions, as described in the SAP Fiori guidelines:

- Navigation between applications
- Navigation away from pages in full or partial edit mode

<a id="page-message-copy"></a>

## Message Copy

When formulating message texts, keep the following principles in mind:

More Information:

- [UI Text Guidelines for SAP Fiori Apps – Messages](../../../writing-and-wording/ux-writing/ui-text-guidelines-for-sap-fiori.md#page-messages)

<a id="page-top-tips"></a>

## Top Tips

- Ask yourself if you really need a message. Can the message be avoided by improving the design?
- Define and test messaging scenarios in the design phase.
- Always get your message texts (including the titles and buttons) reviewed by a user assistance developer.

<a id="page-related-links"></a>

## Related Links

<a id="page-guidelines-1"></a>

#### Guidelines

**Components and Patterns**

- [Form Field Validation](../../../../ui-elements/form-field-validation.md#page-top)
- [Illustrated Message](../../../../ui-elements/illustrated-message.md#page-top)
- [Message Box](../../../../ui-elements/message-box.md#page-top)
- [Message Popover](../../../../ui-elements/message-popover.md#page-top)
- [Message Strip](../../../../ui-elements/message-strip.md#page-top)
- [Message Toast](../../../../ui-elements/message-toast.md#page-top)
- [Message View](../../../../ui-elements/message-view.md#page-top)

**Foundations**

- [How to Use Semantic Colors](https://www.sap.com/design-system/fiori-design-web/foundations/visual/how-to-use-semantic-colors)
- [Value States](../../../interaction/states/interaction-foundations-value-states.md#page-top)

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/messaging/messaging": {"": "page-top", "message-handling--overview": "page-top", "intro": "page-intro", "basic-principles": "page-basic-principles", "message-types": "page-message-types", "message-controls": "page-message-controls", "message-box": "page-message-box", "usage": "page-usage", "message-popover": "page-message-popover", "usage-1": "page-usage-1", "message-view": "page-message-view", "usage-2": "page-usage-2", "message-toast": "page-message-toast", "usage-3": "page-usage-3", "message-strip": "page-message-strip", "usage-4": "page-usage-4", "illustrated-message": "page-illustrated-message", "usage-5": "page-usage-5", "value-states-for-input-fields": "page-value-states-for-input-fields", "usage-6": "page-usage-6", "quick-confirmation-popover": "page-quick-confirmation-popover", "usage-7": "page-usage-7", "common-message-patterns": "page-common-message-patterns", "message-copy": "page-message-copy", "top-tips": "page-top-tips", "related-links": "page-related-links", "guidelines-1": "page-guidelines-1"}} -->
