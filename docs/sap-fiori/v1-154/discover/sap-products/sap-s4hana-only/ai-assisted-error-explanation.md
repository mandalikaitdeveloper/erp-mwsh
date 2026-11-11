# AI-Assisted Error Explanation

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/sap-products/sap-s4hana-only/ai-assisted-error-explanation)

<a id="page-intro"></a>

## Intro

AI-assisted error explanation helps users understand and resolve the errors or warnings that they encounter when working on an object page in an application developed with SAP Fiori Elements.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/sap-products/sap-s4hana-only/media_1d4fd0e6f8ae46fe7f3cb2596fc4e510a9ba92199.png?width=750&format=png&optimize=medium)

Issue explanation

<a id="page-when-to-use"></a>

## When to Use

Use AI-assisted error explanation in workflows where the user encounters errors or warnings via the [message popover](../../../ui-elements/message-popover.md#page-top) on an [object page](../../../page-types/floorplans/object-page.md#page-top), and requires more details, and recommendations for resolving them.

Do

Use AI-assisted error explanation

- To provide users with a more detailed explanation for the errors or warnings that they encounter in workflows on the [object page](../../../page-types/floorplans/object-page.md#page-top)
- To recommend how to resolve the error or warning
- To speed up the users’ workflow

Don't

Don’t use AI-assisted error explanation:

- To display any system-related information
- To immediately display an explanation for an error or warning. Always let the user control when to generate an explanation with the *Explain* button.
- To explain simple errors that the user may already know how to resolve

<a id="page-anatomy"></a>

## Anatomy

AI-assisted error explanation extends the dialog component to enable new AI-specific interactions.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/sap-products/sap-s4hana-only/media_13cb3b557a1d2aff5f69d7361f01f11e7403279d3.png?width=750&format=png&optimize=medium)

*Structure of AI assisted error explanation dialog*

1. **Dialog Container**
2. **Short description of the error**
3. **Understanding the Issue** – an AI-generated explanation of the error
4. **“Show more” button –** For progressive disclosure of a lengthy description.
5. **Resolving the issue –** AI-generated recommendations on resolving the issue
6. **AI Notice**
7. **Feedback icons**
8. **Footer –** with *Copy All* and *Close* buttons

<a id="page-behavior--interaction"></a>

## Behavior \& Interaction

When the user encounters an error or warning on the object page in edit mode, it appears in the message popover. The user can navigate to the message and trigger an AI-generated explanation with the *Explain* button.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/sap-products/sap-s4hana-only/media_1ae552ff1697083be793e8dad49bf9eb156ffdd05.png?width=750&format=png&optimize=medium)

Message popover with ‘Explain’ button

<a id="page-during-generation"></a>

### During Generation

**Busy indicator:** The *Issue Explanation* dialog shows a busy indicator to inform the user that AI is generating the explanation.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/sap-products/sap-s4hana-only/media_1a01b0430fe7df23c3e293533868d0cae59b5368a.png?width=750&format=png&optimize=medium)

Generating an error explanation (generation)

<a id="page-after-generation"></a>

### After generation

When generation is complete, the error explanation text is displayed in the dialog. The text headings ensure easy readability, and consistency. The user can share the explanation with the *Copy All* button.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/sap-products/sap-s4hana-only/media_1d4fd0e6f8ae46fe7f3cb2596fc4e510a9ba92199.png?width=750&format=png&optimize=medium)

Generation of error explanation completed

<a id="page-responsive-behavior"></a>

## Responsive Behavior

The AI-assisted error explanation builds on the foundation of the dialog and its responsive behavior. For more on the responsive behavior of the AI-assisted error explanation dialog, see [Dialog](../../../ui-elements/dialog.md#usage-responsiveness).

<a id="page-related-links"></a>

## Related Links

<a id="page-elements-and-controls"></a>

#### Elements and Controls

- [Dialog](../../../ui-elements/dialog.md#usage-responsiveness) (guidelines)
- [Message Popover](../../../ui-elements/message-popover.md#page-top) (guidelines)

<a id="page-implementation"></a>

#### Implementation

- [Dialog](https://sapui5.hana.ondemand.com/#/entity/sap.m.Dialog) (SAPUI5 samples
- [Message Popover](https://sapui5.hana.ondemand.com/#/entity/sap.m.MessagePopover) (SAPUI5 samples)

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/discover/sap-products/sap-s4hana-only/ai-assisted-error-explanation": {"": "page-top", "ai-assisted-error-explanation": "page-top", "intro": "page-intro", "when-to-use": "page-when-to-use", "anatomy": "page-anatomy", "behavior--interaction": "page-behavior--interaction", "during-generation": "page-during-generation", "after-generation": "page-after-generation", "responsive-behavior": "page-responsive-behavior", "related-links": "page-related-links", "elements-and-controls": "page-elements-and-controls", "implementation": "page-implementation"}} -->
