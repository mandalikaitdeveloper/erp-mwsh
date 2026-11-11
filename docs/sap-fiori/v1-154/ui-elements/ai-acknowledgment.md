# AI Acknowledgment

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/ai-acknowledgment)

Informs users about the opportunities, risks, and limitations of an AI service.

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/ai-acknowledgment/usage)

<a id="usage-intro"></a>

## Intro

The AI acknowledgment pattern informs users during onboarding about the presence of AI capabilities in the product. It provides a standardized message using predefined UI components to ensure clarity, accessibility, and consistency across SAP products.

![Message box with a semantic header icon “information” showing a primary message “SAP CX AI Toolkit now provides embedded AI services” with a link to the SAP Help Portal “For more information, see SAP Help Product Overview”, a secondary Title “Disclaimer” and secondary message “Artificial Intelligence (AI) generates results based on multiple sources. Outputs may contain errors and inaccuracies. Consider reviewing all generated results and adjust as necessary.”, and a checkbox option “Don’t ask me again”. The finalizing action of the message are “Accept” and “Cancel”.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/ai-acknowledgment/media_176cee28492673485e3f40e0650e889b96d30ce5b.png?width=750&format=png&optimize=medium)

AI acknowledgment message box on new SAP CX AI toolkit capabilities

<a id="usage-when-to-use"></a>

## When to Use

**Do**

Use the AI acknowledgment pattern to:

- Inform the user about a present AI service or function.
- Educate the user on important properties of the AI system.

**Don't**

Don’t use the AI acknowledgment pattern to:

- Notify the user about failed or successful AI processes.
- Send marketing or advertisement information about the AI service.
- Display any other system-related information.

<a id="usage-high-stakes-situations"></a>

### High-stakes situations

AI acknowledgment is highly recommended in situations where educated user decisions on AI-created results are critical. In other words, the risks associated with such an action are usually high.\
\
Examples of high-stake scenarios include:

- Financial forecasting
- Contract recommendations
- Human resources insights
- Customer communications

<a id="usage-low-stakes-situations"></a>

### Low-stakes situations

AI acknowledgment may be optionally used in situations where the risks associated with applied actions are usually low and can be easily reverted at any time. Other patterns, such as AI explainability and AI notice, may already provide enough visual cues to inform the user of possible AI involvement in the provided content.\
\
Examples of low-stake scenarios include:

- Entertainment
- Recipe/lifestyle suggestions
- Generic communication responses and greetings

<a id="usage-anatomy"></a>

## Anatomy

The AI acknowledgment pattern extends the [dialog](dialog-web-component.md#page-top) ([message box](message-box.md#page-top)) component to enable new AI-specific interactions.

![Message box with layout structure annotations. 1\. Container with message box component. 2\. Intro or primary message that describes what the message is about. 3\. Details or link to relevant documentation defined by the product. 4\. Title with the disclaimer headline. 5\. Disclaimer text with the standard AI notice message text. 6\. Optional checkbox for Don't show this message again.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/ai-acknowledgment/media_11a4baf128862b78877f6c4f1e3424bbf5907f6a3.png?width=750&format=png&optimize=medium)

Structure of the AI acknowledgment message

1. **Container:** Dialog component (message box type).
2. **Intro/primary message:** Describe what the message is about. Tailor it to the given context.
3. **Details/link:** Link to relevant documentation defined by the product.
4. **Title:** *Disclaimer* headline.
5. **Disclaimer text:** Standard AI notice message text.
6. **Checkbox (optional):** *Don’t show me again.*

<a id="usage-types"></a>

## Types

The AI acknowledgment provides a standard message text. We advise adhering to the suggested wording to maintain consistency and ensure user familiarity. Modify the text only if necessary.

<a id="usage-recommended-message-text"></a>

### Recommended message text

<a id="usage-purpose"></a>

#### Purpose

<a id="usage-message-text"></a>

#### Message Text

Onboarding/welcome message

Show this message when a user opens an AI-enabled application for the first time.

\<Application\> now provides embedded AI services. For more information, see \<link\>.

Disclaimer

Artificial Intelligence (AI) generates results based on multiple sources. Outputs may contain errors and inaccuracies. Consider reviewing all generated results and adjust as necessary.

☑ Don’t show me again

<a id="usage-footer-actions"></a>

### Footer actions

Footer actions should align with the purpose of the message.

**Informational only (no action required):**

Message with *Close* (tertiary) button.

![Message box with AI disclaimer and single “Close” button; no confirmation required.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/ai-acknowledgment/media_11d6daae83362a84e318041d7e5107d71744048ea.png?width=750&format=png&optimize=medium)

*Informational only*

**Informational with** ***Don’t show me again*** **option:**

Message with *OK* (primary) button and a checkbox to hide future messages.

![Message box with AI disclaimer, single “OK” button, and checkbox to hide future messages.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/ai-acknowledgment/media_176cee28492673485e3f40e0650e889b96d30ce5b.png?width=750&format=png&optimize=medium)

Informational with “Don’t show me again” option

**Acknowledgment required with** ***Don’t show me again*** **option:**

Message with *Accept* (primary) and *Dismiss* (tertiary) buttons, with a checkbox to hide future messages.

![Modal message box with AI disclaimer, “Accept” and “Dismiss” buttons, and checkbox to hide future messages.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/ai-acknowledgment/media_1be833ed5869a052d34e9df490b53a4401802d23b.png?width=750&format=png&optimize=medium)

Acknowledgment required with “Don’t show me again” option

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

<a id="usage-trigger-and-events"></a>

### Trigger and events

The AI acknowledgment dialog is displayed when the user opens a screen that provides AI-enabled features.

<a id="usage-dont-show-me-again-option"></a>

### “Don’t show me again” option

You can provide a *Don’t show me again* option in the acknowledgment popover to avoid the repetition of identical messages. If this option is activated, the message is no longer displayed in future sessions in the same application locally, or for the same AI service globally. It does not prevent other messages from showing up.

We recommend providing a dedicated location where users can retrieve this information again at any time.

![Checkbox with “Don’t show me again” label in horizontal alignment.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/ai-acknowledgment/media_1e86b4031141c9a3ad22498844f3c7612ea1c2ff0.png?width=750&format=png&optimize=medium)

Checkbox with “Don’t show me again” label

<a id="usage-when-to-show-again"></a>

### When to show again

The message box can be displayed again if the status or properties of the AI service have changed significantly, even if the user has selected *Don’t show me again*. We recommend displaying the AI acknowledgment again when:

- An application that previously had no AI features is now enhanced with AI capabilities.
- An application with existing AI features has been upgraded with a new AI capability.

information

This behavior might be configured and personalized by the customer. Customers might also choose to communicate the related information through different means.

<a id="usage-responsive-behavior"></a>

## Responsive Behavior

The AI acknowledgment builds on the foundation of the message box. To learn more about the responsive behavior of the AI acknowledgment, refer to the [dialog](dialog-web-component.md#page-top) ([message box](message-box.md#page-top)) guidance.

<a id="usage-localization"></a>

## Localization

To learn more about the support for left-to-right (LTR) and right-to-left (RTL) languages in the AI acknowledgment, refer to the [dialog](dialog-web-component.md#page-top) ([message box](message-box.md#page-top)) guidance.

<a id="usage-responsible-ai"></a>

## Responsible AI

**Communicate clearly**

Use clear, simple language to ensure users understand the meaning of the message and linked information. Avoid technical jargon or legal language that may confuse users.

<a id="usage-related-links"></a>

## Related Links

<a id="usage-guidelines-1"></a>

#### Guidelines

- [Dialog](dialog-web-component.md#page-top)
- [Message Box](message-box.md#page-top)

<a id="usage-implementation-1"></a>

#### Implementation

- [AI Acknowledgment](https://sap.github.io/ui5-webcomponents/nightly/components/patterns/AI%20Acknowledgement/) (UI5 Web Components documentation)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/ai-acknowledgment/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/ai-acknowledgment": {"": "page-top", "ai-acknowledgment": "page-top", "usage": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "high-stakes-situations": "usage-high-stakes-situations", "low-stakes-situations": "usage-low-stakes-situations", "anatomy": "usage-anatomy", "types": "usage-types", "recommended-message-text": "usage-recommended-message-text", "purpose": "usage-purpose", "message-text": "usage-message-text", "footer-actions": "usage-footer-actions", "behavior-and-interaction": "usage-behavior-and-interaction", "trigger-and-events": "usage-trigger-and-events", "dont-show-me-again-option": "usage-dont-show-me-again-option", "when-to-show-again": "usage-when-to-show-again", "responsive-behavior": "usage-responsive-behavior", "localization": "usage-localization", "responsible-ai": "usage-responsible-ai", "related-links": "usage-related-links", "guidelines-1": "usage-guidelines-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/ai-acknowledgment/usage": {"": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "high-stakes-situations": "usage-high-stakes-situations", "low-stakes-situations": "usage-low-stakes-situations", "anatomy": "usage-anatomy", "types": "usage-types", "recommended-message-text": "usage-recommended-message-text", "purpose": "usage-purpose", "message-text": "usage-message-text", "footer-actions": "usage-footer-actions", "behavior-and-interaction": "usage-behavior-and-interaction", "trigger-and-events": "usage-trigger-and-events", "dont-show-me-again-option": "usage-dont-show-me-again-option", "when-to-show-again": "usage-when-to-show-again", "responsive-behavior": "usage-responsive-behavior", "localization": "usage-localization", "responsible-ai": "usage-responsible-ai", "related-links": "usage-related-links", "guidelines-1": "usage-guidelines-1", "implementation-1": "usage-implementation-1"}} -->
