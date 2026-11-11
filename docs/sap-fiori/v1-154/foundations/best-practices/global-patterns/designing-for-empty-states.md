# Empty States

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/designing-for-empty-states)

<a id="page-intro"></a>

## Intro

Empty states are moments in the user experience when there is no content to display. They can appear anywhere within an application and occur most commonly when a user:

- Interacts with an application or feature for the first time
- Performs a search or filters data
- Encounters an error due to permissions, systems, or configuration issues

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/media_19f4505aa19fac28906348de6d2119371f56c59e0.png?width=750&format=png&optimize=medium)

*Empty state in a dialog*

Empty states should never feel empty or negative, especially when things aren’t working as expected. It is important to tell the user what the empty state is for, why the user is seeing it, and what the user can do next. When designed appropriately through relatable, encouraging content, empty states can enhance the user experience, add value, and be a quick UX win.

This article provides an overview of empty states and their design recommendations.

<a id="page-handling-empty-states"></a>

## Handling Empty States

Empty states occur for a variety of reasons and can require different treatments. The design should focus on the information you want to convey to the user. It’s a simple way to keep users informed and supported within an application. If possible, communicate what’s happening, while providing constructive guidance for the next steps.

An empty state can occur anywhere in the UI. The design layout for the empty state depends on the context of the situation and what is most suitable for the page layout.

Empty states can be handled by the [illustrated message](../../../ui-elements/illustrated-message.md#page-top) control.

<a id="page-types"></a>

## Types

The list below gives examples of common empty states and how to handle them.

\<div\> \<div\>Type\</div\> \<div\>When to use\</div\> \<div\>Example\</div\> \<div\>Recommendation\</div\> \</div\> \<div\> \<div\>No data\</div\> \<div\> \<p\>There is no data for the user to see or the system has nothing to display.\</p\> \<p\>First-time use of an app or feature.\</p\> \</div\> \<div\> \<p\>The “no data” state can be initiated by a user, system, or another user:\</p\> \<p\>– Before beginning a search\</p\> \<p\>– No activities\</p\> \<p\>– No mail\</p\> \<p\>– Application account setup\</p\> \</div\> \<div\> \<p\>Let users know what will be available when data has been added.\</p\> \<p\>If possible, provide information on how users can add data themselves or what to do next.\</p\> \<p\>If the user is using a feature or app for the first time, guide them through the initial actions.\</p\> \</div\> \</div\> \<div\> \<div\>User action\</div\> \<div\> \<p\>Provide feedback to the user based on some user action or interaction.\</p\> \<p\>User has completed an action.\</p\> \</div\> \<div\> \<p\>A user action empty state is created by the user:\</p\> \<p\>– No search results\</p\> \<p\>– No filter results\</p\> \<p\>– Completion of a process or task\</p\> \</div\> \<div\> \<p\>Help users understand the situation and let them know if a next step is needed.\</p\> \<p\>For success states: Indicate that the user has successfully completed a process or task.\</p\> \</div\> \</div\> \<div\> \<div\>Errors\</div\> \<div\>The system or application is unable to display information due to an error.\</div\> \<div\> \<p\>An error state is caused by missing permissions, incorrect configuration, or a system issue:\</p\> \<p\>– Unable to load\</p\> \<p\>– Unable to upload\</p\> \<p\>– Account isn’t available\</p\> \</div\> \<div\> \<p\>Help users understand the problem and, if possible, what corrective actions to take.\</p\> \<p\>Provide a sufficient level of detail to help users resolve the issue.\</p\> \</div\> \</div\>

guideline

Before using an illustrated message for an empty state, always check the [Illustrated Message Use-Case Library](https://d.dam.sap.com/a/t7KAojy/IllustratedMessagesUseCaseLibrary_v1-136_ext_3.pdf?rc=10&inline=true&doi=SAP1316550).

<a id="page-best-practices"></a>

## Best Practices

<a id="page-message-writing"></a>

### Message Writing

Provide a primary message (headline) and a description.

- Primary message: Explain the reason for the empty state, preferably in a single line. Keep the text short to make it quick to read and understand.
- Description: Provide context and tell the user what to do next, in three lines or less.

Note: Consider how translations to other languages may increase the amount of text.

More Information:

- [Illustrated Message](../../../ui-elements/illustrated-message.md#page-top)
- [Message Handling](messaging/messaging.md#page-top)
- [UI Text Guidelines for SAP Fiori Apps](../../writing-and-wording/ux-writing/ui-text-guidelines-for-sap-fiori.md#page-top)

<a id="page-call-to-action"></a>

### Call to Action

Give the user direct access to a relevant action, where appropriate. It can turn an empty state into a situation that is helpful to the user.

- If there is a clear next step, include an action, ideally in the form of a secondary button or text link. Be sure that the user has permission for the next step.
- Do not use the primary action button for empty states.

More information:

- [Button](../../../ui-elements/button.md#page-top)
- [UX Illustrations](../../visual/ux-illustrations.md#page-top)
- [Illustrated message](../../../ui-elements/illustrated-message.md#page-top)

<a id="page-illustration-choice"></a>

### Illustration Choice

When appropriate, support the message with an illustration. It’s a great way to convey the meaning of the message more immediately and show personality through the distinctive visual language used for SAP Fiori UX illustrations.

Before adding an illustration, ask yourself these questions:

- Does the illustration enhance the communication of the message you want to deliver to the user?
- Is the illustration relevant and appropriate in other cultures or geographic locations?
- Do the illustration, message, and call to action work as one clarify the situation?

Only add an illustration if the empty state has enough space for it. Otherwise, use text messages only.

Do not use a UX illustration for UI elements that are smaller than a medium size card, such as tiles, message toasts, message strips, or other smaller UI elements. Use a headline and supporting message only.

More information:

- [Illustrated Message](../../../ui-elements/illustrated-message.md#page-top)
- [UX Illustrations](../../visual/ux-illustrations.md#page-top)

Do

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/media_1c0443104df8dced2aca5c98f3d765165db11213b.png?width=750&format=png&optimize=medium)

*When space is limited, use text only.*

Don't

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/media_119f622666d0bf3d4f851d028bea8eb03a3eb58b4.png?width=750&format=png&optimize=medium)

*Don't use UX illustrations for small UI elements, such as tiles or message toasts.*

<a id="page-multiple-empty-states"></a>

### Multiple Empty States

When designing for a screen, consider how multiple empty states may impact the user experience. Attempt to mitigate scenarios where multiple empty state illustrations occur simultaneously on a screen. Think about which messages to prioritize first.

<a id="page-top-tips"></a>

## Top Tips

- An empty state should never feel empty or negative, especially when things aren’t working as expected.
- Keep the user informed, supported, and on a productive path through relatable messaging that communicates what the user would see if they had data.
- If possible, provide the user with guidance for the next step – either in the message or through a button or text link. In a situation without solutions, explain what is going on so the user can attempt to troubleshoot.
- Empty states must have a message (headline with supporting description). An illustration and call-to-action are optional.
- Carefully consider the context and layout when using illustrations and calls to action.
- Check out the [Illustrated Message](../../../ui-elements/illustrated-message.md#page-top) guidelines.

<a id="page-reference-examples"></a>

## Reference Examples

Here are some examples of how empty states occur in different containers.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/media_1fa5b8061d05522416940ae8b93d11e931c177c58.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/media_1d621233ed4680022366d6f2ab0a976568ecc4514.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/media_1cba34ddc87a411a9d43920b65c2756e6b29cf741.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/media_15a88e0780cc855dd828772ce883d662926f997b6.png?width=750&format=png&optimize=medium)

<a id="page-related-links"></a>

## Related Links

<a id="page-elements-and-controls-1"></a>

#### Elements and Controls

- [Message Handling](messaging/messaging.md#page-top)
- [UI Text Guidelines for SAP Fiori](../../writing-and-wording/ux-writing/ui-text-guidelines-for-sap-fiori.md#page-top)
- [UX Illustrations](../../visual/ux-illustrations.md#page-top)
- [Illustrated Message](../../../ui-elements/illustrated-message.md#page-top)

<a id="page-implementation-1"></a>

#### Implementation

- [Illustrated Message](https://ui5.sap.com/#/entity/sap.f.IllustratedMessage) (SAPUI5 samples)
- [Illustrated Message](https://ui5.sap.com/#/api/sap.f.IllustratedMessage) (SAPUI5 API reference)

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/designing-for-empty-states": {"": "page-top", "empty-states": "page-top", "intro": "page-intro", "handling-empty-states": "page-handling-empty-states", "types": "page-types", "best-practices": "page-best-practices", "message-writing": "page-message-writing", "call-to-action": "page-call-to-action", "illustration-choice": "page-illustration-choice", "multiple-empty-states": "page-multiple-empty-states", "top-tips": "page-top-tips", "reference-examples": "page-reference-examples", "related-links": "page-related-links", "elements-and-controls-1": "page-elements-and-controls-1", "implementation-1": "page-implementation-1"}} -->
