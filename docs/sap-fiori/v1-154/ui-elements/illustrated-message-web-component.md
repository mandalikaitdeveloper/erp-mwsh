# Illustrated Message

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/illustrated-message-web-component)

An illustrated message is a combination of a solution-oriented message, engaging illustration, and conversational tone to better communicate an empty state than just a message alone.

<a id="page-ui5-illustrated-message"></a>

#### ui5-illustrated-message

## Usage

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/illustrated-message-web-component/usage)

<a id="usage-intro"></a>

### Intro

Use illustrated messages to communicate empty states more effectively. An illustrated message combines an engaging illustration with a solution-oriented message in a conversational tone. This approach gives users more context than a text message alone.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/illustrated-message-web-component/media_17910771d548c327d6bad6ec15492a9867f14c623.png?width=750&format=png&optimize=medium)

*Illustrated message*

<a id="usage-when-to-use"></a>

### When to Use

Do

- Use an illustrated message to improve the user experience for empty states or message states in your application.

Don't

- Don’t use an illustrated message for decoration or as a simple image.
- Don’t use an illustrated message if you want to show a person or a product image. Use the [avatar](avatar-web-component.md#page-top) component instead.
- Don’t use an illustrated message for problem-oriented messages.

toptip

- Before using an illustrated message, always check the [Illustrated Message Use Case Library](https://d.dam.sap.com/a/t7KAojy/IllustratedMessagesUseCaseLibrary_v1-136_ext_3.pdf?rc=10&inline=true&doi=SAP1316550).
- Never use an illustration without a message.
- Tailor the message to your use case.
- Make sure that the illustration, message, and call to action work together as one.
- Write a solution-oriented message.

<a id="usage-anatomy"></a>

### Anatomy

1. **Illustration:** Clarifies the situation. Always pair illustrations with a message.
2. **Headline:** Explains the reason for the empty state – preferably in a single line.
3. **Description:** Adds details and, where relevant, tells users what to do next. Keep the description to three lines or less.
4. **Button (optional):** If there’s a clear next step, include a call-to-action button.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/illustrated-message-web-component/media_14652ce4e1432165421e8cb3c841cdadb09b8faa0.png?width=750&format=png&optimize=medium)

*Anatomy of an illustrated message*

<a id="usage-types"></a>

### Types

An illustrated message includes a set of five UX illustrations per use case: large (L), medium (M), small (S), extra small (XS), and base. Each variant has a different size and level of detail. Illustration sizes are used at different breakpoints – ensuring that the illustration remains appealing regardless of the container size.

<a id="usage-large-l"></a>

#### Large (L)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/illustrated-message-web-component/media_17452d21bfb6f1bc4fc70dcca306f04acddc613aa.png?width=750&format=png&optimize=medium)

*Illustrated message – Size L in an empty page*

<a id="usage-medium-m"></a>

#### Medium (M)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/illustrated-message-web-component/media_1939072c97a4e7d3b187096d0f14540d6c9bcf7cf.png?width=750&format=png&optimize=medium)

*Illustrated message – Size M*

<a id="usage-small-s"></a>

#### Small (S)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/illustrated-message-web-component/media_1888cee138e6a741563c41ece10a6dca4bb3ce6de.png?width=750&format=png&optimize=medium)

*Illustrated message \- Size S for small containers, such as cards*

<a id="usage-extra-small-xs"></a>

#### Extra Small (XS)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/illustrated-message-web-component/media_1a1a13072bbd52f8dfd648d6a6ceea6c12a0b0361.png?width=750&format=png&optimize=medium)

*Illustrated message – Size XS for small cards or tiles*

<a id="usage-base"></a>

#### Base

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/illustrated-message-web-component/media_1f827a28853f1d86ca854e790236191b2b65a6020.png?width=750&format=png&optimize=medium)

*Illustrated message \- Base size with no image (for example, in a table cell)*

<a id="usage-core-illustration-set"></a>

### Core Illustration Set

We have defined a set of core illustrations that are linked to standard use cases.

You can explore the standard use cases in the [Illustrated Message Use Case Library](https://d.dam.sap.com/a/t7KAojy/IllustratedMessagesUseCaseLibrary_v1-136_ext_3.pdf?rc=10&inline=true&doi=SAP1316550). Each use case comprises an illustration and corresponding message text (heading and description).

guideline

- **Only use the core illustrations for the designated use cases**.
- If you need to deviate from the default text, you may replace or refine the text to make it more specific. However, your message should always follow the intent of the designated use case.

<a id="usage-behavior-and-interaction"></a>

### Behavior and Interaction

The illustrated message uses a [button](button-web-component.md#page-top) for the call to action.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/illustrated-message-web-component/media_17910771d548c327d6bad6ec15492a9867f14c623.png?width=750&format=png&optimize=medium)

*Illustrated message with a call-to-action button*

<a id="usage-globalization-and-localization"></a>

### Globalization and Localization

The illustrated message supports both left-to-right (LTR) and right-to-left (RTL) reading directions.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/illustrated-message-web-component/media_121fd7dd3bc6bcedd8ce4425f86484252bf0cc0d6.png?width=750&format=png&optimize=medium)

*Illustrated message in both LTR and RTL reading directions*

<a id="usage-related-links"></a>

### Related Links

<a id="usage-guidelines-1"></a>

##### Guidelines

- [Illustrated Message Use Case Library](https://d.dam.sap.com/a/t7KAojy/IllustratedMessagesUseCaseLibrary_v1-136_ext_3.pdf?rc=10&inline=true&doi=SAP1316550)
- [UX Illustrations](../foundations/visual/ux-illustrations.md#page-top)
- [Button](button-web-component.md#page-top)

<a id="usage-implementation-1"></a>

##### Implementation

- [Illustrated Message](https://sap.github.io/ui5-webcomponents/components/fiori/IllustratedMessage/)\
  (UI5 Web Components documentation)

## Style

<a id="tab-style"></a>

[Sumber Style](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/illustrated-message-web-component/style)

<a id="style-accessing-the-component-in-the-sap-web-ui-kit"></a>

### Accessing the Component in the SAP Web UI Kit

The SAP Web UI Kit represents the visual appearance of the component. Design characteristics such as color, metrics and general states can be directly inspected. All the variants of the component can be turned on and off when used in a design file via the property list on the right side of the canvas.

[https://www.figma.com/proto/sJJYBiIu2FVY2MFYmvM1Gx/%CD%8F?page-id\=445%3A9860\&node-id\=445-11274\&viewport\=138%2C161%2C0.6\&t\=RI46Kohhw5UH4lae-1\&scaling\=scale-down-width\&content-scaling\=fixed](https://www.figma.com/proto/sJJYBiIu2FVY2MFYmvM1Gx/%CD%8F?page-id=445%3A9860&node-id=445-11274&viewport=138%2C161%2C0.6&t=RI46Kohhw5UH4lae-1&scaling=scale-down-width&content-scaling=fixed)

<a id="style-related-links"></a>

### Related Links

[Design Language Basics](../foundations/visual/look-feel-and-wording.md#page-top)

Check the Visual Foundations section for design language essentials.

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/illustrated-message-web-component/usage /design-system/fiori-design-web/v1-154/ui-elements/illustrated-message-web-component/style -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/illustrated-message-web-component": {"": "page-top", "illustrated-message": "page-top", "ui5-illustrated-message": "page-ui5-illustrated-message", "usage": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "large-l": "usage-large-l", "medium-m": "usage-medium-m", "small-s": "usage-small-s", "extra-small-xs": "usage-extra-small-xs", "base": "usage-base", "core-illustration-set": "usage-core-illustration-set", "behavior-and-interaction": "usage-behavior-and-interaction", "globalization-and-localization": "usage-globalization-and-localization", "related-links": "usage-related-links", "guidelines-1": "usage-guidelines-1", "implementation-1": "usage-implementation-1", "style": "tab-style", "accessing-the-component-in-the-sap-web-ui-kit": "style-accessing-the-component-in-the-sap-web-ui-kit"}, "/design-system/fiori-design-web/v1-154/ui-elements/illustrated-message-web-component/usage": {"": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "large-l": "usage-large-l", "medium-m": "usage-medium-m", "small-s": "usage-small-s", "extra-small-xs": "usage-extra-small-xs", "base": "usage-base", "core-illustration-set": "usage-core-illustration-set", "behavior-and-interaction": "usage-behavior-and-interaction", "globalization-and-localization": "usage-globalization-and-localization", "related-links": "usage-related-links", "guidelines-1": "usage-guidelines-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/illustrated-message-web-component/style": {"": "tab-style", "accessing-the-component-in-the-sap-web-ui-kit": "style-accessing-the-component-in-the-sap-web-ui-kit", "related-links": "style-related-links"}} -->
