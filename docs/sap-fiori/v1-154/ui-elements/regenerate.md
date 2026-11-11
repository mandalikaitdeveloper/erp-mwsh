# Regenerate

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/regenerate)

Allows users to iterate and refine AI-generated content.

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/regenerate/usage)

<a id="usage-intro"></a>

## Intro

The regenerate pattern provides a general approach for using AI to create or modify content across different scenarios. It lets users generate alternative AI results or update existing AI-generated content, such as text, images, or other digital items, with the help of AI. Users can also iteratively refine the results to better match their needs or preferences.

<a id="usage-when-to-use"></a>

## When to Use

**Do**

Use the regenerate pattern:

- To rerun the generation of information for a defined content element.
- To re-initiate the generation of content based on a form that provides further configuration options to control the final output.

**Don't**

Don’t use the regenerate button:

- For non-AI functions.

toptip

- Use clear, meaningful labels that make the purpose of each action easy to understand in context.
- Always check if the generic labels used in this guideline are sufficient or if you need to apply more descriptive labels to guide your users.
- Message the user before overwriting the existing content.
- Inform the user where to retrieve previous variants if you use versioning.
- Use loading indicators, busy state and messaging patterns to inform users that new content is being generated.
- Consider user needs, subscription costs, and sustainability when enabling content regeneration.

<a id="usage-components"></a>

## Components

This pattern is based on the following key elements to support regeneration scenarios:

**Foundational AI patterns**

- [Quick prompts](quick-prompts.md#page-top)
- [Guided prompts](guided-prompts.md#page-top)

**Global patterns**

- [Action placement](../foundations/best-practices/global-patterns/action-placement.md#page-top)
- [Messaging overview](../foundations/best-practices/global-patterns/messaging/messaging.md#page-top)
- [Handling busy states](../foundations/best-practices/ui-elements/busy-handling.md#page-top)

**Components**

- [AI button](ai-button.md#page-top)

<a id="usage-ai-button"></a>

### AI Button

The [AI button](ai-button.md#page-top) is the base component for placing AI-related actions in the user interface.

![On the screen, there are two types of the Regenerate button: the AI Button and the AI Split Menu button. The AI Button features an AI icon alongside the "Regenerate" label. The AI Split Menu Button consists of two components: the Regenerate action and a dropdown menu offering fine-tuning options.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/regenerate/media_116bb96a54e4e5a371437b0f72388f96d5c9b0617.png?width=750&format=png&optimize=medium)

*AI button and AI split button in the regenerate pattern*

information

The AI button component extends common base components like [button](button-web-component.md#page-top), [menu button](menu-button-web-component.md#page-top), [split button](split-button-web-component.md#page-top), and [menu](menu-web-component.md#page-top). For more information, see the [AI button](ai-button.md#page-top) component guideline.

<a id="usage-guidelines"></a>

### Guidelines

<a id="usage-icon-usage"></a>

#### Icon Usage

Only use the standard icons as described in the [AI button](ai-button.md#page-top) guideline.

Don't

![The screen displays two buttons. The first features a regenerate button with a refresh icon. The second showcases a regenerate button with a synchronize icon.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/regenerate/media_1bebd2d2c7dfcfca0e15c6ea5b52c6fda247bffa5.png?width=750&format=png&optimize=medium)

*Don’t use alternative icons on the ‘Regenerate’ button*

<a id="usage-button-types"></a>

#### Button Types

Don’t use the icon button for regenerate use cases. Always use buttons with both an icon and a label.

Don't

![The screen displays three icon buttons. The first button includes a refresh icon, the second has a synchronize icon, and the third displays an AI icon.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/regenerate/media_1c7bf01cb27f755cd78d0d6efab07b00ec82ee549.png?width=750&format=png&optimize=medium)

*Don’t use an icon-only ‘Regenerate’ button*

<a id="usage-label"></a>

#### Label

Use the generic term *Regenerate* only if the outcome of the action is obvious or explained through the context.

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

<a id="usage-regenerate"></a>

### Regenerate

When an AI action is triggered, the user is passed through the following steps:

- **Event:** Content regeneration can be triggered by a user activating an AI action, by a system event (such as auto-generation), or through interaction with Joule.
- **Send request:** The results provided by AI might be influenced by given directions (prompts) as well as available and accessible contextual information (for example, document data, user inputs, or relational data).
- **Response time:** If the response takes too long, inform the user and let them choose to either cancel the request or continue processing it in the background and get notified when it’s ready. For more information, see the guidance for [message handling](../foundations/best-practices/global-patterns/messaging/messaging.md#page-top).
- **Process time:** AI results might be provided using a batch job approach. However, we recommend enabling content streaming and allowing for asynchronous processing to shorten the perceived waiting time for the user. Alternatively, the target element may be set to [placeholder loading](placeholder-loading.md#page-top) or [busy state](../foundations/best-practices/ui-elements/busy-handling.md#page-top) if the generation process is ongoing.
- **Delivery:** The final AI result can be provided in different ways, as outlined in the [output handling](regenerate.md#usage-output-handling) section of this guideline.
- **Finalization:** The user may need to provide explicit approval, either through a confirmation [dialog](dialog-web-component.md#page-top) or by selecting which AI-generated result should be applied.
- **Implementation:** Some implemented AI results might receive additional visible and invisible markup to ensure compliance with public legal regulations, as well as to increase user trust and ensure proper user control over AI results.

![A dialog with generic content is displayed, showing a title, a text area and a footer with primary action ‘Save’ and tertiary action ‘Cancel’ available. The regenerate action is available in the AI menu button on the top right of the text area. Clicking the regenerate action triggers AI content regeneration, showing a busy indicator. The button changes to a ‘Stop’ default button. Once the generation is complete, AI-generated text is displayed, replacing the original content. The AI menu button with regenerate action replaces the ‘Stop’ button in the text area.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/regenerate/media_1bb674efe4618dd7a3c3045bcec186fbb6cb2b5f5.gif?width=750&format=gif&optimize=medium)

*Regenerate pattern applied to a text area in a dialog*

<a id="usage-output-handling"></a>

### Output Handling

This pattern might be applied in the following setups:

<a id="usage-overwriting"></a>

#### Overwriting

Results provided by AI are implemented directly and overwrite any existing data in the affected target element. Always notify users before overwriting content. We recommend providing options to easily revert previous actions (such as an *Undo* button).

<a id="usage-preserving-content"></a>

#### Preserving Content

- **Versioning:** Results are provided in addition to existing data. The user chooses their preferred option **within the affected target element** before finalizing.
- **Sandbox:** Results are first provided in a separate, safe environment before they are implemented in the target destination. For example, a sandbox can be any UI element like a dialog or side-panel, or an element inside the Joule conversational UI. The output can then be compared with any existing content, refined, and optimized. Once approved, the finished content is transferred to the final destination.

warning

Versioning is currently only supported within the [AI writing assistant](ai-writing-assistant.md#page-top) experience.

<a id="usage-update-after-changed-context"></a>

### Update after Changed Context

<a id="usage-change-contextual-information"></a>

#### Change Contextual Information

Generated results might become invalid due to changes in the data used by the AI system to generate the result – known as the context. We recommend [messaging](../foundations/best-practices/global-patterns/messaging/messaging.md#page-top) the user if the information on which the output was based has changed. New context can lead to different outcomes, and relying on outdated information may result in undesirable consequences.

<a id="usage-time-and-status-stamps"></a>

#### Time and Status Stamps

AI results might receive additional status and time attributes to let the user know when they were generated or when they expired.

guideline

- When versioning is not supported, it's important to inform users that regenerating will replace existing content. For details, see [Overwriting](regenerate.md#usage-overwriting).
- In mixed forms that contain both user input and AI-generated content, the regeneration process should replace only the AI-generated fields to ensure that user content is preserved.

<a id="usage-placement"></a>

## Placement

In most cases, the placement of the *Regenerate* action is defined by the global [action placement](../foundations/best-practices/global-patterns/action-placement.md#page-top) guidance. However, there are a few additional aspects to consider:

<a id="usage-principles"></a>

### Principles

- AI flows **are always optional.** Users must always have the option to complete the task manually or through traditional, non-AI, methods. This means most AI buttons are non-primary actions.
- *Generate* and *Regenerate* actions can only be primary if they are a consecutive or finalizing step of a defined AI flow (for example, *Generate* as a finalizing action for preceding action *Generate Job Description*).
- Related actions that lead to the same or similar end goal should be grouped together, **regardless of whether they are AI or non-AI functions** (for example, *Create Report* opens the options *Menu, From Document*, and *Generate*). Avoid individual placement of multiple AI functions in the same toolbar.
- In most cases, the *Regenerate* button should replace the *Generate* button if the AI has previously provided results in the same session, keeping its original position.

<a id="usage-placement-on-the-page"></a>

### Placement on the Page

AI actions can be placed in [toolbars](toolbar-overview.md#page-top) at any hierarchy level of the page, depending on the affected target of the AI action.

guideline

It is considered a best practice to place actions near their associated target element. For example, if your AI action provides generative functions that affect the entire page, place it in the header toolbar. If your AI feature only affects a specific text field within a page section, place your embedded AI action close to the target field.

![In the image, there is a skeleton of a full page. A default “Regenerate” button with an AI icon is placed on the right side of the header.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/regenerate/media_164cd6a59de6f0b21201920b65bc600c2d52c51df.png?width=750&format=png&optimize=medium)

*‘Regenerate’ for a full page*

![In the image, there is a skeleton of a full page. A default 'Regenerate' button with an AI icon is placed on the top right corner of a section.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/regenerate/media_1004c3ec0cfe96371ef4187597c4495c958ebc6c0.png?width=750&format=png&optimize=medium)

*‘Regenerate’ as part of a section*

<a id="usage-placement-in-the-object-page-footer-bar"></a>

#### Placement in the Object Page Footer Bar

The object page footer bar is reserved for finalizing actions applied to the entire object. We don’t recommend placing AI functions in the footer bar as primary actions. In alignment with our AI design principles, AI interaction is always optional and should not block users from achieving their task through traditional non-AI methods.

<a id="usage-placement-in-dialogs"></a>

### Placement in Dialogs

You can place AI actions in dialogs to support regeneration functions. See the guideline on [dialogs](dialog-web-component.md#page-top) for proper action placement.

<a id="usage-in-the-dialog-body"></a>

#### In the Dialog Body

Use a secondary button embedded in a toolbar to regenerate individual editable parts of content inside the body of the dialog.

<a id="usage-in-the-dialog-footer"></a>

#### In the Dialog Footer

Use a secondary button to regenerate all of the content within the dialog. Use a primary button to regenerate content outside of the dialog.

![Dialog skeleton features a footer with three buttons: 'Save' as the primary button, 'Regenerate' as the secondary button, and 'Cancel' as the tertiary button.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/regenerate/media_1f18ab9ac8ad439b24d9603da1fcd8ed3db73d52e.png?width=750&format=png&optimize=medium)

*Dialog with secondary ‘Regenerate’ action*

![Dialog skeleton includes a footer with two buttons: 'Regenerate' as the primary button and 'Cancel' as the tertiary button.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/regenerate/media_140bbdf58a046a98028a8e4348b1584d7e685d425.png?width=750&format=png&optimize=medium)

*Dialog with primary ‘Regenerate’ action*

<a id="usage-placement-on-a-single-element"></a>

### Placement on a Single Element

To enable regeneration of single elements, place the *Regenerate* button as close to the content as possible, following the [action placement](../foundations/best-practices/global-patterns/action-placement.md#page-top) guidelines. If additional customization options are available, consider using [quick prompts](quick-prompts.md#page-top).

![Dialog skeleton displaying regenerate split-menu button as secondary action embedded in the tool bar section of the content area. Features a footer with two buttons.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/regenerate/media_16b456c41ef6a01c34147b2d48816d171989a878b.png?width=750&format=png&optimize=medium)

*Regenerate split button attached to text area*

guideline

Placing dedicated AI functions directly on individual elements should be the exception, not the standard. Consider whether this placement is truly necessary, or if the same value can be achieved by integrating the function into the common toolbar of the next higher-level wrapping element (for example, form, subsection, or section toolbar).

<a id="usage-messaging"></a>

## Messaging

<a id="usage-pending-request"></a>

### Pending Request

You may inform the user if the system is under heavy load and can’t process requests immediately.

**Example**

*“The system is taking longer than usual. We’ll notify you as soon as your request is complete.”*

![There is a information dialog that states, 'The system is taking longer than usually. We will notify you once your request is complete. Below the content, there is a footer bar containing two buttons: 'OK' as the primary button and 'Cancel Request' as the tertiary button.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/regenerate/media_1371c3daa78e90c626e33f1683d6bc4fd9dc6c9af.png?width=750&format=png&optimize=medium)

*Info message dialog*

<a id="usage-overwriting-1"></a>

### Overwriting

When versioning is not supported, use a message [dialog](dialog-web-component.md#page-top) to inform users about content replacement and data loss. For a consistent user experience, we recommend using the following warning message:

**Example**

*“Regenerating will overwrite all fields with AI-generated content. Do you want to continue?*”

![There is a warning dialog that states, 'Regenerating will overwrite all fields with AI-generated content. Do you want to continue?' with a checkbox below the text that says, 'Don’t ask me again' Below the content, there is a footer bar containing two buttons: 'Regenerate' as the primary AI button and 'Cancel' as the tertiary button.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/regenerate/media_142c6cde7535aadd579e3b00ff2a08e2e4af5bf48.png?width=750&format=png&optimize=medium)

*Warning message dialog*

<a id="usage-finalization"></a>

### Finalization

Some AI application scenarios require explicit confirmation or selection from the user before AI results are finalized, or the page is exited. You may notify the user about any unconfirmed results and ask how they should be handled.

**Example**

*“You have \<number\> unconfirmed recommendations. Unconfirmed AI results will be lost.*”

![There is a warning dialog that states, 'You have \<number\> unconfirmed recommendations. Unconfirmed AI results will be lost.' with a checkbox below the text that says, 'Don’t show me again' Below the content, there is a footer bar containing two buttons: 'Save' as the primary button and 'Cancel' as the tertiary button.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/regenerate/media_12102ebe9d2a261587946ba80e0bbee5bdc14b68a.png?width=750&format=png&optimize=medium)

*Confirmation message dialog*

For low-impact scenarios where repeated warnings are unnecessary, include an option to skip the message in the future (*Don’t ask me again* or *Don't show me again)*.

<a id="usage-warning-message-strip"></a>

### Warning Message Strip

In scenarios where a warning needs to be shown permanently, use a message strip after showing the initial warning dialog.

For more information, see the guidelines for the [message box](message-box.md#page-top) and [message strip](message-strip-web-component.md#page-top).

![On the screen, there is a skeleton of a full page. Between the page header and the content, there is a yellow warning message strip that reads, 'Regenerating will overwrite all fields with AI-generated content,' accompanied by a warning icon and a dismissal icon.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/regenerate/media_1e693821292b3e8f59cd656bc6e3157597ba1df00.png?width=750&format=png&optimize=medium)

*Warning message strip in a full page*

<a id="usage-related-links"></a>

## Related Links

<a id="usage-guidelines-2"></a>

#### Guidelines

- [AI Button](ai-button.md#page-top)
- [Menu](menu-web-component.md#page-top)
- [Quick Prompts](quick-prompts.md#page-top)

<a id="usage-implementation-1"></a>

#### Implementation

- [Button](https://sap.github.io/ui5-webcomponents/nightly/components/ai/Button/) (UI5 Web Components documentation)
- [Menu Button](https://ui5.sap.com/#/entity/sap.m.MenuButton) (SAPUI5 samples)
- [AI Button](https://sap.github.io/ui5-webcomponents/nightly/components/ai/Button/) (UI5 Web Components documentation)
- [Regenerate](https://ui5.github.io/webcomponents/nightly/components/patterns/AI%20Regenerate/) (UI5 Web Components documentation)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/regenerate/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/regenerate": {"": "page-top", "regenerate": "page-top", "usage": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "components": "usage-components", "ai-button": "usage-ai-button", "guidelines": "usage-guidelines", "icon-usage": "usage-icon-usage", "button-types": "usage-button-types", "label": "usage-label", "behavior-and-interaction": "usage-behavior-and-interaction", "output-handling": "usage-output-handling", "overwriting": "usage-overwriting", "preserving-content": "usage-preserving-content", "update-after-changed-context": "usage-update-after-changed-context", "change-contextual-information": "usage-change-contextual-information", "time-and-status-stamps": "usage-time-and-status-stamps", "placement": "usage-placement", "principles": "usage-principles", "placement-on-the-page": "usage-placement-on-the-page", "placement-in-the-object-page-footer-bar": "usage-placement-in-the-object-page-footer-bar", "placement-in-dialogs": "usage-placement-in-dialogs", "in-the-dialog-body": "usage-in-the-dialog-body", "in-the-dialog-footer": "usage-in-the-dialog-footer", "placement-on-a-single-element": "usage-placement-on-a-single-element", "messaging": "usage-messaging", "pending-request": "usage-pending-request", "overwriting-1": "usage-overwriting-1", "finalization": "usage-finalization", "warning-message-strip": "usage-warning-message-strip", "related-links": "usage-related-links", "guidelines-2": "usage-guidelines-2", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/regenerate/usage": {"": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "components": "usage-components", "ai-button": "usage-ai-button", "guidelines": "usage-guidelines", "icon-usage": "usage-icon-usage", "button-types": "usage-button-types", "label": "usage-label", "behavior-and-interaction": "usage-behavior-and-interaction", "regenerate": "usage-regenerate", "output-handling": "usage-output-handling", "overwriting": "usage-overwriting", "preserving-content": "usage-preserving-content", "update-after-changed-context": "usage-update-after-changed-context", "change-contextual-information": "usage-change-contextual-information", "time-and-status-stamps": "usage-time-and-status-stamps", "placement": "usage-placement", "principles": "usage-principles", "placement-on-the-page": "usage-placement-on-the-page", "placement-in-the-object-page-footer-bar": "usage-placement-in-the-object-page-footer-bar", "placement-in-dialogs": "usage-placement-in-dialogs", "in-the-dialog-body": "usage-in-the-dialog-body", "in-the-dialog-footer": "usage-in-the-dialog-footer", "placement-on-a-single-element": "usage-placement-on-a-single-element", "messaging": "usage-messaging", "pending-request": "usage-pending-request", "overwriting-1": "usage-overwriting-1", "finalization": "usage-finalization", "warning-message-strip": "usage-warning-message-strip", "related-links": "usage-related-links", "guidelines-2": "usage-guidelines-2", "implementation-1": "usage-implementation-1"}} -->
