# Message Strip

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/message-strip)

The message strip is a component that is used as an information bar.

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/message-strip/usage)

This guideline now covers both SAPUI5 and SAP Web Components. [Learn more](../discover/get-started/ui-elements-sap-design-system.md#page-transition-to-unified-component-guidelines).

Information

Icon

false

<a id="usage-intro"></a>

## Intro

The message strip component displays application-related messages directly within the interface. It draws attention to important information, such as warnings or status changes, that might otherwise go unnoticed. The message strip component can be embedded within the header or detail area of an object or page, or it might apply only to a single component (for example, a table).

![A message strip example showing a sample notice "System maintenance is scheduled at midnight.” with a Learn more link at the end and a close X button on the far right.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/message-strip/media_1673a9b7d793cc55e717af9a8ec2bdf49c4e9e01e.png?width=750&format=png&optimize=medium)

*Message strip*

<a id="usage-component-availability"></a>

### Component availability

This component is available in the following libraries:

\<div\> \<div data-valign\="middle"\>Library\</div\> \<div data-valign\="middle"\>Technical Name\</div\> \<div data-valign\="middle"\>Identifier\</div\> \</div\> \<div\> \<div data-valign\="middle"\>SAPUI5 Demo Kit\</div\> \<div\>\<a href\="https%3A%2F%2Fui5.sap.com%2F%23%2Fentity%2Fsap.m.MessageStrip"\>sap.m.MessageStrip\</a\>\</div\> \<div data-valign\="middle"\>:badge, info, large, \_, SAPUI5:\</div\> \</div\> \<div\> \<div data-valign\="middle"\>SAP Web Components\</div\> \<div data-valign\="middle"\>\<a href\="https%3A%2F%2Fsap.github.io%2Fui5-webcomponents%2Fcomponents%2FMessageStrip%2F"\>ui5-message-strip\</a\>\</div\> \<div data-valign\="middle"\>:badge, info, large, \_, SAP Web Components:\</div\> \</div\> \<div\> \<div data-valign\="middle"\>SAP Fiori for Web UI Kit (Figma)\</div\> \<div data-valign\="middle"\>\<a href\="https%3A%2F%2Fwww.figma.com%2Fcommunity%2Ffile%2F1494295794601744471"\>Message Strip\</a\>\</div\> \<div data-valign\="middle"\>:badge, info, large, \_, Figma:\</div\> \</div\>

<a id="usage-when-to-use"></a>

## When to Use

**Do**

Use the message strip to:

- Display messages that apply to either the entire page or a specific section, such as an object header.
- Inform users about the status of an object, such as a process, item, or workflow.
- Display a warning message to alert users to an issue.

**Don't**

Don’t use the message strip to:

- Display information within another component (for example, a table cell or list item), or to apply the component to another small element.
- Request decisions or immediate user actions. Use a [dialog](dialog.md#page-top) instead.
- Communicate issues related to a specific input or form element. Use the component’s value state instead.

toptip

- Place message strips close to relevant content to avoid interrupting the user flow.
- Use value states consistently so users can understand the urgency and nature of each message.
- Show an icon to identify the message type.
- Include a *Close* button when the message is persistent or requires user dismissal.
- Keep text simple and concise, use formatting only when you need to emphasize or add hyperlink text.
- Add a custom icon when you need to communicate specific meaning not covered by standard value states.
- Apply a custom background color when you need to highlight special message types or match application branding.
- Ensure the message strip adapts responsively, keeping the icon on the left, the *Close* button on the right, and letting text wrap naturally.

<a id="usage-anatomy"></a>

## Anatomy

1. **Container:** Holds the icon, message text, and *Close* button.
2. **Icon (optional):** Visual indication of the message type. By default, the message strip uses standard icons for negative, critical, positive, and information messages.
3. **Text:** Displays the main message content.
4. ***Close*** **button (optional):** Lets users dismiss the message strip.

![Anatomy of a message strip with numbered pointers referencing the component’s container, icon, text, and close button.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/message-strip/media_1ec7410a449ce41e55867f062f5029b824e477dc1.png?width=750&format=png&optimize=medium)

*Anatomy of a message strip*

<a id="usage-types"></a>

## Types

<a id="usage-message-strip-with-or-without-icon"></a>

### Message strip with or without icon

A message strip can be displayed with or without an icon, depending on the context and importance of the message. Including an icon helps users quickly recognize the message type.

![Two examples of a message strip: with an icon (A) on yellow background and without an icon (B) on blue background.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/message-strip/media_12111f33b8587f6afc4b5d7013a833f196c34ced5.png?width=750&format=png&optimize=medium)

*Message strip with and without icon*

<a id="usage-message-strip-with-or-without-close-button"></a>

### Message strip with or without “Close” button

A message strip can appear with or without a *Close* button. Use the *Close* button for temporary or informational messages that users can remove, and omit for persistent messages that convey ongoing status or important system information.

![Two examples of a message strip: with an icon on the left and a close button on the right (A) and with an icon on the left, but without a close button (B) on the right.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/message-strip/media_1f687d06ba1cf43788dd3ffbbc50c9cacdf39b250.png?width=750&format=png&optimize=medium)

*Message strip with and without “Close” button*

<a id="usage-message-strip-with-or-without-formatted-text"></a>

### Message strip with or without formatted text

A message strip can include plain or formatted text. Keep messages simple and concise in both cases. Use formatting, such as bold text or inline links only to emphasize key details, not to add complexity.\
Below is an additional example to the formatted text to illustrate that links can be added to the message text.

![Two examples of a message strip: message strip with some formatted text in bold letters (A) and without any formatted text (B).](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/message-strip/media_11bb58da606a517cac7dfdf2be1d442b10fbc9cef.png?width=750&format=png&optimize=medium)

*Message strip with and without formatted text*

<a id="usage-message-strip-with-custom-icon"></a>

### Message strip with custom icon

A message strip can include a custom icon to represent a specific status or industry-related context not covered by the standard value states. You can use a custom icon when you need to convey a unique meaning or align the message with application-specific semantics.

![Message strip with a sample notice "System maintenance is scheduled at midnight.” with a custom icon on the left showing a gear.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/message-strip/media_1c8ee5359cca3716d3e96f7da3468508e0980df81.png?width=750&format=png&optimize=medium)

*Message strip with custom icon*

<a id="usage-message-strip-with-custom-background"></a>

### Message strip with custom background

Use a custom background color when you need to distinguish special message types or align with app-specific branding. For additional options, see the  [indication colors](../foundations/visual/colors/morning-horizon.md#page-indication-colors) palette.

![Message strip with a custom background color (dark red in this case) and white text and icon.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/message-strip/media_1cd112583cdb1296a0c5fb7ed71e8f1baa0f2510a.png?width=750&format=png&optimize=medium)

*Message strip with custom background color*

<a id="usage-states"></a>

## States

<a id="usage-value-states"></a>

### Value states

The message strip supports four value states: Negative, Critical, Positive, and Information. Value states appear with a specific color and icon to convey their meaning. Unlike other components, message strips always have a value state.

**A. Negative:** Indicates that an error has occurred, possibly guiding users to take corrective action.

**B. Critical:** Alerts users to potential issues that may require attention but are not errors. Users can typically continue but might run into issues later.

**C. Positive:** Confirms that a user action or system process has been successfully completed.

**D. Information:** Displays general information or guidance that is not critical but can help users complete their tasks.

![Message strip value states: negative (red) with an “X” icon, critical (orange) with an “exclamation mark” icon, positive (green) with a “check mark” icon and information (blue) with an “i” icon.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/message-strip/media_1893bac69365120700aa7132fc0a86c48276928d8.png?width=750&format=png&optimize=medium)

*Message strip value states*

guideline

Use message strips sparingly and place them near the related content, so they inform without interrupting the user flow. Consistent use of these semantic states ensures that users can quickly recognize and interpret the nature and urgency of a message across the interface.

For more information, see [Value States](../foundations/interaction/states/interaction-foundations-value-states.md#page-top).

<a id="usage-focus-state"></a>

### Focus state

All value states can have a focus. A focus state indicates that the component receives the keyboard interaction input. If a message strip contains a link, the focus first goes to the link, and then to the *Close* button.

![Message strip focus state with a blue outline around the Learn More link in the first example and a blue border around the “X” close button in the second.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/message-strip/media_179710e1f9b3f9dea630e67807eb82840e803e053.png?width=750&format=png&optimize=medium)

*Message strip focus state*

For more information, see [Focus States](../foundations/interaction/states/interaction-foundations-focus-states.md#page-top).

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

The user can dismiss a message strip from the application's UI by clicking the *Close* button located on the right-hand side. On mobile devices, the tap gesture is used for dismissal instead of mouse interaction.

<a id="usage-responsiveness"></a>

## Responsiveness

The message strip adapts to different layouts and screen sizes. Icons remain on the left and the *Close* button on the right, while text wraps automatically.

If you place the message strip within the detail area for an object, it always uses 100% of the available width and reacts to the responsiveness of the container.

![Message strip spanning the entire width of a desktop application and resized to adapt to the width of a mobile device.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/message-strip/media_1febb5fb6b644961791fd4a54136e1c5d692c3c5b.png?width=750&format=png&optimize=medium)

*Message strip – web and mobile appearance*

<a id="usage-accessibility"></a>

## Accessibility

SAP follows international standards, such as WCAG and WAI-ARIA, and strives to make our business solutions accessible and inclusive.

For more information, see [Accessibility in SAP Fiori](https://www.sap.com/design-system/fiori-design-web/discover/sap-design-system/product-standards/accessibility-in-sap-fiori) and the [Accessibility Design Tools Handbook](https://www.sap.com/documents/2023/11/bc210d8b-977e-0010-bca6-c68f7e60039b.html).

<a id="usage-keyboard-navigation"></a>

### Keyboard navigation

The following keyboard combinations are supported by the SAPUI5 message strip component.

\<div\> \<div\>Key Combination\</div\> \<div\>What It Does\</div\> \</div\> \<div\> \<div\>\<strong\>Tab\</strong\>\</div\> \<div\> \<p\>If the message strip has a \<em\>Close\</em\> button, the focus moves to it. Pressing \<strong\>Tab\</strong\> again moves the focus to the next interactive element outside the message strip.\</p\> \<p\>If the message strip contains a link, the focus moves to it.\</p\> \<p\>If there is no \<em\>Close\</em\> button, pressing \<strong\>Tab\</strong\> again moves the focus to the next interactive element outside the message strip.\</p\> \<p\>If multiple links exist, pressing \<strong\>Tab\</strong\> moves the focus sequentially through the links, after which it moves to the \<em\>Close\</em\> button, if present.\</p\> \</div\> \</div\> \<div\> \<div\>\<strong\>Shift \+ Tab\</strong\>\</div\> \<div\> \<p\>If the focus is on the \<em\>Close\</em\> button, pressing \<strong\>Shift \+ Tab\</strong\> moves the focus to the previous interactive element.\</p\> \<p\>If the message strip contains a link and the focus is on the \<em\>Close\</em\> button, the focus moves to the link.\</p\> \<p\>If the focus is on the second link, pressing \<strong\>Shift \+ Tab\</strong\> moves the focus to the first link.\</p\> \</div\> \</div\>

<a id="usage-screen-reader-support"></a>

### Screen reader support

For details on screen reader support and Accessible Rich Internet Applications (ARIA), see [UI5 Screen Reader Support](https://ui5.sap.com/#/topic/33fae3482358438e93daea5232527093) and [WAI-ARIA Authoring](https://www.w3.org/TR/wai-aria-1.2/).

<a id="usage-content"></a>

## Content

<a id="usage-text"></a>

### Text

Messages should be simple and concise. Keep the following principles in mind when formulating message texts. For more information, see [UI Text Guidelines for SAP Fiori Apps – Messages](../foundations/writing-and-wording/ux-writing/ui-text-guidelines-for-sap-fiori.md#page-general-message-guidelines).

<a id="usage-link"></a>

### Link

All link types (regular, emphasized, subtle, and so on) can be used in the message strip component. Choose the link variant that best fits your use case. However, for a custom message strip using the extended palette, the subtle link is the recommended type. For more information, see [Link](link.md#page-top).

<a id="usage-localization"></a>

### Localization

The message strip supports both left-to-right (LTR) and right-to-left (RTL) languages layout helping users to read and interact naturally. In RTL layouts, the positions of the leading icon and the trailing *Close* button are flipped to match the reading direction (icon on the right, *Close* on the left).

![Message strip in left-to-right (LTR) layout with left aligned text, an “i” icon on the left and a close “X” button on the right.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/message-strip/media_146823eaf817da31cc3432b62c8e26b12be812cdb.png?width=750&format=png&optimize=medium)

Left-to-right message strip

![Message strip in right-to-left (RTL) layout with right aligned text, an “i” icon on the right and a close “X” button on the left.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/message-strip/media_1acf703c54be0a10b982fb266f2dbc758f8f34d7c.png?width=750&format=png&optimize=medium)

Right-to-left message strip

<a id="usage-framework-comparison"></a>

## Framework Comparison

There are no differences between SAPUI5 and SAP Web Components regarding the component's behaviors and framework-specific patterns.

<a id="usage-related-links"></a>

## Related Links

<a id="usage-guidelines-1"></a>

#### Guidelines

[Message Handling](../foundations/best-practices/global-patterns/messaging/messaging.md#page-top)

<a id="usage-implementation-1"></a>

#### Implementation

**SAPUI5**\
[Message Strip](https://ui5.sap.com/#/entity/sap.m.MessageStrip) (samples)\
[Message Strip](https://ui5.sap.com/#/api/sap.m.MessageStrip) (API reference)

**SAP Web Components**\
[Message Strip](https://ui5.github.io/webcomponents/components/MessageStrip/)

<a id="usage-ui-kit-figma"></a>

#### UI Kit (Figma)

[SAP Fiori for Web UI Kit](https://www.figma.com/community/file/1494295794601744471/sap-fiori-for-web-ui-kit) / Message Strip

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/message-strip/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/message-strip": {"": "page-top", "message-strip": "page-top", "usage": "tab-usage", "intro": "usage-intro", "component-availability": "usage-component-availability", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "message-strip-with-or-without-icon": "usage-message-strip-with-or-without-icon", "message-strip-with-or-without-close-button": "usage-message-strip-with-or-without-close-button", "message-strip-with-or-without-formatted-text": "usage-message-strip-with-or-without-formatted-text", "message-strip-with-custom-icon": "usage-message-strip-with-custom-icon", "message-strip-with-custom-background": "usage-message-strip-with-custom-background", "states": "usage-states", "value-states": "usage-value-states", "focus-state": "usage-focus-state", "behavior-and-interaction": "usage-behavior-and-interaction", "responsiveness": "usage-responsiveness", "accessibility": "usage-accessibility", "keyboard-navigation": "usage-keyboard-navigation", "screen-reader-support": "usage-screen-reader-support", "content": "usage-content", "text": "usage-text", "link": "usage-link", "localization": "usage-localization", "framework-comparison": "usage-framework-comparison", "related-links": "usage-related-links", "guidelines-1": "usage-guidelines-1", "implementation-1": "usage-implementation-1", "ui-kit-figma": "usage-ui-kit-figma"}, "/design-system/fiori-design-web/v1-154/ui-elements/message-strip/usage": {"": "tab-usage", "intro": "usage-intro", "component-availability": "usage-component-availability", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "message-strip-with-or-without-icon": "usage-message-strip-with-or-without-icon", "message-strip-with-or-without-close-button": "usage-message-strip-with-or-without-close-button", "message-strip-with-or-without-formatted-text": "usage-message-strip-with-or-without-formatted-text", "message-strip-with-custom-icon": "usage-message-strip-with-custom-icon", "message-strip-with-custom-background": "usage-message-strip-with-custom-background", "states": "usage-states", "value-states": "usage-value-states", "focus-state": "usage-focus-state", "behavior-and-interaction": "usage-behavior-and-interaction", "responsiveness": "usage-responsiveness", "accessibility": "usage-accessibility", "keyboard-navigation": "usage-keyboard-navigation", "screen-reader-support": "usage-screen-reader-support", "content": "usage-content", "text": "usage-text", "link": "usage-link", "localization": "usage-localization", "framework-comparison": "usage-framework-comparison", "related-links": "usage-related-links", "guidelines-1": "usage-guidelines-1", "implementation-1": "usage-implementation-1", "ui-kit-figma": "usage-ui-kit-figma"}} -->
