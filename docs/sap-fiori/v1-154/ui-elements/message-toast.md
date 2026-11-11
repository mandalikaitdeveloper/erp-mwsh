# Message Toast

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/message-toast)

A message toast (sap.m.MessageToast) is a small, non-disruptive popup for success messages that disappears automatically after a few seconds.

<a id="page-sapmmessagetoast"></a>

#### sap.m.MessageToast

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/message-toast/usage)

This guideline now covers both SAPUI5 and SAP Web Components. [Learn more](../discover/get-started/ui-elements-sap-design-system.md#page-transition-to-unified-component-guidelines).

Information

Icon

false

<a id="usage-intro"></a>

## Intro

The toast is a small, non-disruptive popup that confirms a successful action and disappears automatically.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/message-toast/media_1889ac71722a42ee1e963413458d7d95d1334c522.png?width=750&format=png&optimize=medium)

Message toast

<a id="usage-component-availability"></a>

### Component availability

This component is available in the following libraries:

\<div\> \<div data-valign\="middle"\>Library\</div\> \<div data-valign\="middle"\>Technical Name\</div\> \<div data-valign\="middle"\>Identifier\</div\> \</div\> \<div\> \<div data-valign\="middle"\>SAPUI5 Demo Kit\</div\> \<div data-valign\="middle"\>\<a href\="https%3A%2F%2Fopenui5nightly.hana.ondemand.com%2F%23%2Fentity%2Fsap.m.MessageToast"\>sap.m.MessageToast\</a\>\</div\> \<div data-valign\="middle"\>\<u\>:badge, info, large, \_, SAPUI5:\</u\>\</div\> \</div\> \<div\> \<div data-valign\="middle"\>SAP Web Components\</div\> \<div data-valign\="middle"\>\<a href\="https%3A%2F%2Fui5.github.io%2Fwebcomponents%2Fcomponents%2FToast%2F"\>ui5-toast\</a\>\</div\> \<div data-valign\="middle"\>\<u\>:badge, info, large, \_, SAP Web Components:\</u\>\</div\> \</div\> \<div\> \<div data-valign\="middle"\>SAP Fiori for Web UI Kit (Figma)\</div\> \<div data-valign\="middle"\>\<a href\="https%3A%2F%2Fwww.figma.com%2Fcommunity%2Ffile%2F1494295794601744471"\>Toast\</a\>\</div\> \<div data-valign\="middle"\>\<u\>:badge, info, large, \_, Figma:\</u\>\</div\> \</div\>

<a id="usage-when-to-use"></a>

## When to Use

**Do**

Use the toast to:

- Display a short success message.
- Confirm a successful action.
- Display non-disruptive feedback without interrupting the user.

**Don't**

Don't use the toast to:

- Display an error or warning message.
- Prompt a user action or confirmation.
- Require users to read or acknowledge the message.
- Provide the ability to copy message content (for example, a product or transaction number); use a a [success message dialog](message-box.md#page-top) instead.

toptip

- Use a toast to display a short success message.
- Use a toast only for non-critical feedback.
- Use a toast when the message can be dismissed without user action.
- Use a success message dialog when users need to copy the message content.
- Choose a success message dialog for important information that users might need to revisit.

<a id="usage-anatomy"></a>

## Anatomy

The toast component consists of two parts:

1. **Container:** Displays the background frame that contains the message.
2. **Text:** Displays the message content.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/message-toast/media_1d9e4ecc2b0fe609b740556aef1b339cfac7baac8.png?width=750&format=png&optimize=medium)

Message toast

<a id="usage-types"></a>

## Types

<a id="usage-component-types"></a>

### Component types

The toast uses a single type and consistent design. Additional types are not supported.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/message-toast/media_1f5c3fc725ff98e32ad052da1151c5a5a7cc855f0.png?width=750&format=png&optimize=medium)

Toast notification

<a id="usage-states"></a>

## States

<a id="usage-component-states"></a>

### Component states

Focus states indicate which element is currently active.

**A. Unfocused state:** Displays the default state.

**B. Focus state:** Displays an additional border around the toast.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/message-toast/media_1a24f3d95b624ef9e64700578c392b4fad5826a5a.png?width=750&format=png&optimize=medium)

Toast focus state

For more information, see [Component States](../foundations/interaction/states/interaction-foundations-component-states.md#page-top).

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

<a id="usage-triggering-a-toast"></a>

### Triggering a toast

The following example demonstrates the toast trigger interaction.

**A. No toast on screen:** Default state

**B. Toast appears:** Appears automatically after a successful action without interrupting the user.

**C. Toast dismisses:** Disappears after a short duration.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/message-toast/media_154482111d18508741bacfde29347c2ab33c7a29f.png?width=750&format=png&optimize=medium)

Toast notification appears after a successful action and disappears after a short time.

<a id="usage-selection-of-text"></a>

### Selection of text

Text selection follows the same behavior as toast triggering.

<a id="usage-responsiveness"></a>

## Responsiveness

The toast maintains the same size in cozy and compact modes.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/message-toast/media_1c4b7d6a6a90f79c84fdaca814c9aa92fb53115aa.png?width=750&format=png&optimize=medium)

Toast responsiveness

For more information, see [Content Density](../foundations/visual/cozy-compact.md#page-top).

<a id="usage-accessibility"></a>

## Accessibility

SAP follows international standards, such as WCAG and WAI-ARIA, and strives to make our business solutions accessible and inclusive.

For more information, see [Accessibility in SAP Fiori](https://www.sap.com/design-system/fiori-design-web/discover/sap-design-system/product-standards/accessibility-in-sap-fiori) and the [Accessibility Design Tools Handbook](https://www.sap.com/documents/2023/11/bc210d8b-977e-0010-bca6-c68f7e60039b.html).

<a id="usage-keyboard-navigation"></a>

### Keyboard navigation

The following keyboard combinations are supported by the SAPUI5 Toast component.

\<div\> \<div data-valign\="middle"\>Key Combination\</div\> \<div data-valign\="middle"\>What It Does\</div\> \</div\> \<div\> \<div data-valign\="middle"\>\<strong\>Shift\</strong\> \+ \<strong\>Ctrl\</strong\> \+ \<strong\>M\</strong\>\</div\> \<div data-valign\="middle"\> \<ul\> \<li\>Moves focus to the toast regardless of current focus.\</li\> \<li\>Closes the toast and returns focus to the previously focused control.\</li\> \</ul\> \</div\> \</div\> \<div\> \<div data-valign\="middle"\>\<strong\>Esc\</strong\>\</div\> \<div data-valign\="middle"\>Closes the toast and returns focus to the previously focused control.\</div\> \</div\>

<a id="usage-screen-reader-support"></a>

### Screen reader support

For additional details on screen reader support and Accessible Rich Internet Applications (ARIA), see the [UI5 Screen Reader Support](https://ui5.sap.com/#/topic/33fae3482358438e93daea5232527093) and [WAI-ARIA Authoring](https://www.w3.org/TR/wai-aria-1.2/).

<a id="usage-content"></a>

## Content

<a id="usage-localization"></a>

### Localization

The toast component supports both left-to-right (LTR) and right-to-left (RTL) reading directions.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/message-toast/media_1cd6dbbcae0096551b36146c1a334acdd37d3e61f.png?width=750&format=png&optimize=medium)

Toast in left-to-right mode

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/message-toast/media_1f1de3ab02aa689d63ae367322690004103b6eb46.png?width=750&format=png&optimize=medium)

Toast in right-to-left mode

<a id="usage-features"></a>

## Features

<a id="usage-placement"></a>

### Placement

The toast supports flexible placement based on layout, workflow, and message priority.\
\
**Available Positions:**

- beginTop
- beginCenter
- beginBottom
- centerTop
- centerCenter
- centerBottom
- endTop
- endCenter
- endBottom

These positions align relative to the screen, a container, or a UI element.\
\
**Alignment variants**

The same position names also control which edge of the toast (top, center, bottom, left, or right) attaches to the target location. This enables precise positioning of the toast.\
\
Here are a few examples showing different positioning options:

Toast centre bottom placement

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/message-toast/media_18cb0560e3b81120c77dd04530f230889ce03d1fc.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/message-toast/media_11ae5c9ba9cc1aecb3636ba76fb3ee403d1f26bc0.png?width=750&format=png&optimize=medium)

Toast end (RTL) bottom placement

<a id="usage-duration"></a>

### Duration

The duration setting controls how long the toast stays visible before it disappears automatically. Set the duration in milliseconds. The minimum duration is 500 ms. If a lower value is set, the toast still displays for 500 ms to ensure readability.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/message-toast/media_1fafcb266383074a077faa8202ce56c46d1d4081d.png?width=750&format=png&optimize=medium)

Toast duration

<a id="usage-animation"></a>

### Animation

**Close Animation Easing**

This controls how the toast animation behaves when it closes. You can choose from: ease, linear, ease-in, ease-out, or ease-in-out. Each option adjusts the animation speed.\
\
**Close Animation Duration**

This sets the duration of the toast closing animation in milliseconds. Set a positive value. Set the duration to 0 to disable the animation.

<a id="usage-framework-comparison-overview"></a>

## Framework Comparison Overview

There are no differences between SAPUI5 and SAP Web Components regarding thе component's behaviors and framework-specific patterns.

<a id="usage-related-links"></a>

## Related Links

<a id="usage-guidelines-1"></a>

#### Guidelines

**Components**\
[Dialog](dialog.md#page-top)\
[Messaging](../foundations/best-practices/global-patterns/messaging/messaging.md#page-top)\
[Message Box](message-box.md#page-top)

<a id="usage-implementation-1"></a>

#### Implementation

**SAPUI5**\
[Toast](https://sapui5untested.int.sap.eu2.hana.ondemand.com/demokit/#/entity/sap.m.MessageToast) (samples)\
[Toast](https://sapui5untested.int.sap.eu2.hana.ondemand.com/demokit/#/api/sap.m.MessageToast) (API reference)

**SAP Web Components**\
[Bar](https://ui5.github.io/webcomponents/components/main/Bar/)

<a id="usage-ui-kit-figma"></a>

#### UI Kit (Figma)

[SAP Fiori for Web UI Kit](https://www.figma.com/community/file/1494295794601744471) / Toast

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/message-toast/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/message-toast": {"": "page-top", "message-toast": "page-top", "sapmmessagetoast": "page-sapmmessagetoast", "usage": "tab-usage", "intro": "usage-intro", "component-availability": "usage-component-availability", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "component-types": "usage-component-types", "states": "usage-states", "component-states": "usage-component-states", "behavior-and-interaction": "usage-behavior-and-interaction", "triggering-a-toast": "usage-triggering-a-toast", "selection-of-text": "usage-selection-of-text", "responsiveness": "usage-responsiveness", "accessibility": "usage-accessibility", "keyboard-navigation": "usage-keyboard-navigation", "screen-reader-support": "usage-screen-reader-support", "content": "usage-content", "localization": "usage-localization", "features": "usage-features", "placement": "usage-placement", "duration": "usage-duration", "animation": "usage-animation", "framework-comparison-overview": "usage-framework-comparison-overview", "related-links": "usage-related-links", "guidelines-1": "usage-guidelines-1", "implementation-1": "usage-implementation-1", "ui-kit-figma": "usage-ui-kit-figma"}, "/design-system/fiori-design-web/v1-154/ui-elements/message-toast/usage": {"": "tab-usage", "intro": "usage-intro", "component-availability": "usage-component-availability", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "component-types": "usage-component-types", "states": "usage-states", "component-states": "usage-component-states", "behavior-and-interaction": "usage-behavior-and-interaction", "triggering-a-toast": "usage-triggering-a-toast", "selection-of-text": "usage-selection-of-text", "responsiveness": "usage-responsiveness", "accessibility": "usage-accessibility", "keyboard-navigation": "usage-keyboard-navigation", "screen-reader-support": "usage-screen-reader-support", "content": "usage-content", "localization": "usage-localization", "features": "usage-features", "placement": "usage-placement", "duration": "usage-duration", "animation": "usage-animation", "framework-comparison-overview": "usage-framework-comparison-overview", "related-links": "usage-related-links", "guidelines-1": "usage-guidelines-1", "implementation-1": "usage-implementation-1", "ui-kit-figma": "usage-ui-kit-figma"}} -->
