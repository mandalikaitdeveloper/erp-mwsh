# Illustrated Message

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/illustrated-message)

An illustrated message is a combination of a solution-oriented message, engaging illustration, and conversational tone to better communicate an empty state than just a message alone.

<a id="page-sapmillustratedmessage"></a>

#### sap.m.IllustratedMessage

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/illustrated-message/usage)

<a id="usage-intro"></a>

## Intro

The illustrated message combines a solution-oriented message, an engaging illustration, and a conversational tone. It communicates specific use cases, like an [empty state](../foundations/best-practices/global-patterns/designing-for-empty-states.md#page-top), more effectively than a message alone.

Use illustrated messages to transform situations – even negative ones – into better experiences for your users. They ensure consistency and foster deeper connections by making users feel understood, valued, and respected through a human-centered approach.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/illustrated-message/media_1c278e871809df761fe9caaea7c5022cacf586c64.png?width=750&format=png&optimize=medium)

*Generic illustrated message (use case: no search results)*

<a id="usage-when-to-use"></a>

## When to Use

Do

- Use an illustrated message to improve the user experience for empty states or message states in your application.

Don't

- Don’t use an illustrated message for decoration, as a simple image, or for other unrelated purposes. If you need to display a person or product image, use the [avatar](avatar.md#page-top) component. For other images, use the [image](image.md#page-top) component.
- Don’t select illustrated messages based solely on their visual content. They're designed for specific use cases and should be used accordingly.
- Don't use illustrated messages for problem-oriented messaging. Instead, review the [message handling](../foundations/best-practices/global-patterns/messaging/messaging.md#page-top) guidelines and [UI text guidelines for messages](../foundations/writing-and-wording/ux-writing/ui-text-guidelines-for-sap-fiori.md#page-messages).

toptip

- Before using an illustrated message, always check the [Illustrated Message Use Case Library](https://d.dam.sap.com/a/t7KAojy/IllustratedMessagesUseCaseLibrary_v1-136_ext_3.pdf?rc=10&inline=true&doi=SAP1316550).
- Never use an illustration without a message.
- Tailor the message to your use case.
- Make sure that the illustration, message, and call to action work together as one.
- Write a solution-oriented message.

<a id="usage-anatomy"></a>

## Anatomy

An illustrated message consists of the following parts:

1. **Illustration set** (highly recommended)
2. **Message headline** (mandatory)
3. **Message description** (mandatory)
4. **Call to action** (optional)

![Sample illustrated message showing numbered callouts for each part, as explained in the text.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/illustrated-message/media_14652ce4e1432165421e8cb3c841cdadb09b8faa0.png?width=750&format=png&optimize=medium)

*Anatomy of an illustrated message*

<a id="usage-illustration-set-1"></a>

### Illustration Set (1)

information

Before using an illustrated message, check the [Illustrated Message Use Case Library](https://d.dam.sap.com/a/t7KAojy/IllustratedMessagesUseCaseLibrary_v1-136_ext_3.pdf?rc=10&inline=true&doi=SAP1316550) to ensure you select the appropriate illustration for your specific use case.

Illustrated messages come in four sizes: large (L), medium (M), small (S), and extra small (XS). All sizes share the same distinct metaphor for the use case, but each size has a different level of detail and is used at different breakpoints to keep the illustration appealing, regardless of the container size.

Illustrations clarify the situation and add personality. Ensure the illustration fits the use case and container you're using, like a [dialog](dialog.md#page-top) or [card](cards.md#page-top), and handle similar use cases consistently. Each illustrated message includes a standard message headline and description, linked to a specific use case.

Illustrations are based on a themeable SVG file. They're generally non-interactive but can support user interaction with an optional call-to-action button if needed. They don't require tooltips or alternative text.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/illustrated-message/media_159b7da0c98f9316bee552ad56b816a077435a617.png?width=750&format=png&optimize=medium)

*Illustration set with all four illustration sizes: large, medium, small, and extra small*

<a id="usage-message-headline-2"></a>

### Message Headline (2)

The headline provides the main message for the illustration, preferably in a single line. Use it to convey the essence of your message in simple, engaging language. Each illustrated message comes with a default headline, which should be used unless there’s a compelling reason to change it.

Write the headline in sentence case without an ending period or other punctuation unless you need to use an exclamation mark or question mark for emphasis.

If you're using one of the standard use cases, you may adapt the default text to better fit your specific application, as long as the changes align with the intended purpose of the illustrated message.

<a id="usage-message-description-3"></a>

### Message Description (3)

The description adds details and guides the user on what to do next. Write the description in sentence case with proper punctuation, using three sentences or less. You can set links in the description using the property enableFormattedText.

If you're using one of the standard use cases, you may refine the default text to better suit your specific app use case. As for the message headline, each illustrated message includes a standard description. Modify it only when necessary.

<a id="usage-call-to-action-4"></a>

### Call to Action (4)

If there’s a clear next step or solution to the problem, include a call to action, ideally as a [button](button.md#page-top).

<a id="usage-adaptiveness"></a>

## Adaptiveness

<a id="usage-default-behavior"></a>

### Default Behavior

By default, the illustrated message component adapts its appearance according to the size of the container, such as a [dialog](dialog.md#page-top) or [card](cards.md#page-top).

<a id="usage-fixed-sizes"></a>

### Fixed Sizes

Alternatively, you can set a fixed size for the illustrated message. Do this only when a page contains multiple [empty states](../foundations/best-practices/global-patterns/designing-for-empty-states.md#page-top) in different UI elements with large illustrated message containers. This setup can lead to several larger illustrated messages on one screen, causing unnecessary scrolling. For example, long [object pages](../page-types/floorplans/object-page.md#page-top) can contain several UI elements that are initially empty. Note that the illustrated message size remains fixed even when the user resizes the window.

The illustrated message component offers the following predefined fixed sizes:

- **Base:** Smallest size, used when there’s not enough space to display an illustration.
- **Extra Small (XS):** For very small containers, like tiles, cards, and table cells.
- **Small (S):** For small containers, like cards.
- **Medium (M):** For medium-sized containers, like dialogs.
- **Large (L):** For large components, like tables and empty states for an entire screen.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/illustrated-message/media_13940f76793aa11a3eb2c3092dbf54139ecda39ff.png?width=750&format=png&optimize=medium)

*Example use case with all illustrated message sizes (base, extra small, small, medium, large)*

<a id="usage-globalization-and-localization"></a>

## Globalization and Localization

The illustrated message supports both left-to-right (LTR) and right-to-left (RTL) reading directions.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/illustrated-message/media_11752351b8c9ddf105b0a5ce72fe562f764a3f0b3.png?width=750&format=png&optimize=medium)

*Illustrated message in both reading directions – left-to-right and right-to-left*

<a id="usage-examples"></a>

## Examples

Here are some examples of how illustrated messages can enhance the user experience for different empty states.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/illustrated-message/media_197bd1eec7c54036c108f42e5379d970cbedc97d1.png?width=750&format=png&optimize=medium)

*Examples of illustrated messages for empty states: No notifications, no tasks, unable to load image, no search results*

<a id="usage-best-practices"></a>

## Best Practices

<a id="usage-stick-to-the-standard-use-cases"></a>

### Stick to the standard use cases

Before using an illustrated message, always check the [Illustrated Message Use Case Library](https://d.dam.sap.com/a/t7KAojy/IllustratedMessagesUseCaseLibrary_v1-136_ext_3.pdf?rc=10&inline=true&doi=SAP1316550) to ensure you select the most appropriate illustration for your specific use case.

<a id="usage-turn-a-negative-event-into-a-positive-one"></a>

### Turn a negative event into a positive one

Craft a solution-oriented message using clear and precise language. Ensure the chosen illustration closely aligns with your specific use case.

Ideally, a negative event in a software product shouldn’t generate negative emotions. A well-designed illustrated message can leave users feeling understood and valued, resulting in a neutral or even positive experience. Users will benefit from thoughtfully crafted illustrated messages whenever they encounter them – possibly daily.

Follow the guidelines for [UX illustrations](../foundations/visual/ux-illustrations.md#page-top) and [voice and tone](../foundations/writing-and-wording/ux-writing/ui-text-guidelines-for-sap-fiori.md#page-messages) closely for all illustrated messages.

Don't

![Error message example with negative imagery: a no entry sign, the headline "Error!", and a vague message saying no data is available with an error code and "Try again."](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/illustrated-message/media_1c74216a85e7564843f025b21a0f82b28f0732b33.png?width=750&format=png&optimize=medium)

*Unhelpful, problem-focused message with negative imagery*

**Why doesn’t this work?**

- The image ignores cultural considerations, doesn’t follow the [illustration guidelines](../foundations/visual/ux-illustrations.md#page-top), and is unlikely to delight the user.
- The illustration is a custom asset and isn't officially part of the illustrated message component.
- The message focuses too much on the problem and doesn’t offer helpful guidance. It risks leaving the user feeling unsupported and frustrated, rather than helping them find a solution.

Do

![Empty state message with illustration: a laptop showing a refresh symbol and the heading "Unable to load data," followed by suggestions to check your internet connection, try reloading, or contact your administrator.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/illustrated-message/media_13f2058829d4150ea9594b9239631bc2a14accb11.png?width=750&format=png&optimize=medium)

*Helpful message with appropriate illustration and possible solutions*

**Why is this better?**

- The image is directly relevant to the issue that occurred.
- A clear and helpful headline immediately communicates the nature of the problem.
- The supporting description text offers further context and suggests possible solutions.
- This illustrated message avoids cryptic error codes that may confuse users rather than assist them.

<a id="usage-always-write-a-coherent-solution-oriented-message"></a>

### Always write a coherent, solution-oriented message

Ensure the illustration, message, and call to action work together to clarify the situation. Always provide a message. Never use an illustration without one. A message combined with an illustration is more powerful than a message alone.

Don't

![SAP Fiori "no search results" illustration shown with the headline "Oh No!" and description "Something went wrong." – an example of unhelpful empty state messaging.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/illustrated-message/media_1aa9296f1f1ace6d61b26dbe21d690ce5568dc129.png?width=750&format=png&optimize=medium)

The illustration is paired with a headline lacking meaningful context and a description that doesn't offer practical guidance.

Do

![SAP Fiori "no search results" illustration shown with the headline "No results found" and supporting text "Try changing your search criteria." – an example of helpful empty state messaging.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/illustrated-message/media_1f4404c794321994d60f3276cf8139a9191bdc523.png?width=750&format=png&optimize=medium)

*Matching message and illustration*

<a id="usage-tailor-your-message-to-your-use-case"></a>

### Tailor your message to your use case

- Always make sure the default text fits the context. If you need to deviate from the standard, replace or refine the text to make it more specific.\
  **Example:**\
  Default text: *No results found / Try changing your search criteria.*\
  Adapted text (use case: supplier table with a filter bar): *No suppliers found / Try adjusting your search and filter criteria.*
- Recommended: **Replace generic terms like “data” and “object” with your specific business object.**\
  **Example:**\
  Default text: *There’s no data yet / When there is you’ll see it here.*\
  Adapted text: *There are no orders yet / When there are, you’ll see them here.*

<a id="usage-additional-tips"></a>

### Additional tips

- **Never** use other icons, images, or illustrations for an illustrated message. Always follow the guidelines for using [UX illustrations](../foundations/visual/ux-illustrations.md#page-top).
- Don't use predefined illustrations for use cases other than those they're designed for. This dilutes the strength and recognizability of the illustration in its defined use case.
- Don’t use an illustrated message purely for decorative purposes. Illustrated messages are meant to support specific UX use cases, not solely for visual enhancement.
- Don’t use an illustrated message just for its visual function, such as using the globe illustration as a metaphor for language selection. Always refer to the defined use cases and ensure illustrated messages are applied accordingly.

<a id="usage-related-links"></a>

## Related Links

<a id="usage-guidelines-1"></a>

#### Guidelines

- [Illustrated Message Use Case Library](https://d.dam.sap.com/a/t7KAojy/IllustratedMessagesUseCaseLibrary_v1-136_ext_3.pdf?rc=10&inline=true&doi=SAP1316550)
- [Empty States](../foundations/best-practices/global-patterns/designing-for-empty-states.md#page-top) (guidelines)
- [UX Illustrations](../foundations/visual/ux-illustrations.md#page-top) (guidelines)
- [Button](button.md#page-top) (guidelines)

<a id="usage-implementation-1"></a>

#### Implementation

- [Illustrated Message](https://ui5.sap.com/#/entity/sap.m.IllustratedMessage) (SAPUI5 samples)
- [Illustrated Message](https://ui5.sap.com/#/api/sap.m.IllustratedMessage) (SAPUI5 API reference)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/illustrated-message/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/illustrated-message": {"": "page-top", "illustrated-message": "page-top", "sapmillustratedmessage": "page-sapmillustratedmessage", "usage": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "illustration-set-1": "usage-illustration-set-1", "message-headline-2": "usage-message-headline-2", "message-description-3": "usage-message-description-3", "call-to-action-4": "usage-call-to-action-4", "adaptiveness": "usage-adaptiveness", "default-behavior": "usage-default-behavior", "fixed-sizes": "usage-fixed-sizes", "globalization-and-localization": "usage-globalization-and-localization", "examples": "usage-examples", "best-practices": "usage-best-practices", "stick-to-the-standard-use-cases": "usage-stick-to-the-standard-use-cases", "turn-a-negative-event-into-a-positive-one": "usage-turn-a-negative-event-into-a-positive-one", "always-write-a-coherent-solution-oriented-message": "usage-always-write-a-coherent-solution-oriented-message", "tailor-your-message-to-your-use-case": "usage-tailor-your-message-to-your-use-case", "additional-tips": "usage-additional-tips", "related-links": "usage-related-links", "guidelines-1": "usage-guidelines-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/illustrated-message/usage": {"": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "illustration-set-1": "usage-illustration-set-1", "message-headline-2": "usage-message-headline-2", "message-description-3": "usage-message-description-3", "call-to-action-4": "usage-call-to-action-4", "adaptiveness": "usage-adaptiveness", "default-behavior": "usage-default-behavior", "fixed-sizes": "usage-fixed-sizes", "globalization-and-localization": "usage-globalization-and-localization", "examples": "usage-examples", "best-practices": "usage-best-practices", "stick-to-the-standard-use-cases": "usage-stick-to-the-standard-use-cases", "turn-a-negative-event-into-a-positive-one": "usage-turn-a-negative-event-into-a-positive-one", "always-write-a-coherent-solution-oriented-message": "usage-always-write-a-coherent-solution-oriented-message", "tailor-your-message-to-your-use-case": "usage-tailor-your-message-to-your-use-case", "additional-tips": "usage-additional-tips", "related-links": "usage-related-links", "guidelines-1": "usage-guidelines-1", "implementation-1": "usage-implementation-1"}} -->
