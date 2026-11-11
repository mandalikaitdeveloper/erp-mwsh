# Switch

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/switch)

The toggle switch mimics a physical switch. It allows users to set individual features (such as personalization or display settings) to either active or inactive.

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/switch/usage)

This guideline now covers both SAPUI5 and SAP Web Components. [Learn more](../discover/get-started/ui-elements-sap-design-system.md#page-transition-to-unified-component-guidelines).

Information

Icon

false

<a id="usage-intro"></a>

## Intro

The switch is a UI component used to toggle a setting on or off with a button. It lets users turn individual features on or off to adjust display settings or personalize the application’s appearance.

![Switch with label showing one switch in the off state in gray and one switch in the on state in blue with a check mark.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/switch/media_1e8fd779eb8193c7debbb192fcd4e24c6e9e00ef0.png?width=750&format=png&optimize=medium)

Switch with label

<a id="usage-component-availability"></a>

### Component availability

This component is available in the following libraries:

\<div\> \<div data-valign\="middle"\>Library\</div\> \<div data-valign\="middle"\>Technical Name\</div\> \<div data-valign\="middle"\>Identifier\</div\> \</div\> \<div\> \<div data-valign\="middle"\>SAPUI5 Demo Kit\</div\> \<div\>\<a href\="https%3A%2F%2Fui5.sap.com%2F%23%2Fentity%2Fsap.m.Switch"\>sap.m.Switch\</a\>\</div\> \<div data-valign\="middle"\>:badge, info, large, \_, SAPUI5:\</div\> \</div\> \<div\> \<div data-valign\="middle"\>SAP Web Components\</div\> \<div data-valign\="middle"\>\<a href\="https%3A%2F%2Fui5.github.io%2Fwebcomponents%2Fcomponents%2FSwitch%2F"\>ui5-switch\</a\>\</div\> \<div data-valign\="middle"\>:badge, info, large, \_, SAP Web Components:\</div\> \</div\> \<div\> \<div data-valign\="middle"\>SAP Fiori for Web UI Kit (Figma)\</div\> \<div data-valign\="middle"\>\<a href\="https%3A%2F%2Fwww.figma.com%2Fcommunity%2Ffile%2F1494295794601744471%2Fsap-fiori-for-web-ui-kit"\>Switch\</a\>\</div\> \<div data-valign\="middle"\>:badge, info, large, \_, Figma:\</div\> \</div\>

<a id="usage-when-to-use"></a>

## When to Use

**Do**

Use the switch to:

- Set a setting as active or inactive (for example, in a [dialog](dialog.md#page-top)).
- Clearly show the current mode or state of a setting.
- Apply changes that take effect immediately.

**Don't**

Don't use the switch to:

- Allow selection of multiple options or require extra steps for changes to take effect.
- Show a state or action when it's unclear which one the component is displaying. Use a [checkbox](checkbox.md#page-top) instead.
- Include text inside the switch component, as this can cause localization issues.

toptip

- Use a default switch when you need a simple on/off component with predefined icons and standard colors.
- Use a semantic switch when the action represents a positive or negative state.
- Add a descriptive label either above or directly before a switch component. This helps users understand which value or feature it controls.
- If the main label doesn't fully explain what "active" and "inactive" mean in your context, add a short text element (such as "On"/"Off" or status by using [text](text.md#page-top) or [object status](object-display-elements.md#page-top)) next to the switch to clarify.

<a id="usage-anatomy"></a>

## Anatomy

The switch consists of a background track and a movable handle.

1. **Track:** Displays the container for the handle.
2. **Handle:** Indicates whether the switch is on or off, depending on its position within the track.

![Anatomy of a switch component showing track (1) and handle (2).](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/switch/media_1c7cc07cf783f66486750e9824c38389600d04cbf.png?width=750&format=png&optimize=medium)

Switch anatomy

<a id="usage-types"></a>

## Types

There are four switch types: default, semantic, switch with label, and switch with optional text. While switches don’t typically support value states, the semantic type uses color to add specific meaning to the on or off states.

<a id="usage-default-switch"></a>

### Default switch

The default switch type uses an icon inside the handle and the default colors for on or off states.

![Default switch showing off and on states with icons inside the handle, using different colors – gray and blue.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/switch/media_1dd4f8bfa41e37e0dca696bb19bcc761067f34092.png?width=750&format=png&optimize=medium)

Default switch

<a id="usage-semantic-switch"></a>

### Semantic switch

The semantic switch represents a positive or negative status by using specific colors instead of the default ones: green indicates the positive (on) state, and red indicates the negative (off) state. Each semantic state also displays a system-defined icon that cannot be changed.

![Semantic switch showing negative and positive states with icons inside the handle, using red and green colors.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/switch/media_10eb4f849d959c6b69858d7e55a17aa556708d5bd.png?width=750&format=png&optimize=medium)

Switch with semantic colors

<a id="usage-switch-with-label"></a>

### Switch with label

Make it clear what value or feature the switch controls by placing a [label](label.md#page-top) above or before the switch. For example, “Enable Notifications” or “Receive Updates”.

![Default switch in gray with labels placed above and next to the switch.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/switch/media_173314cdec73967b70225dab578d995a32bd70fb3.png?width=750&format=png&optimize=medium)

Switch with label

<a id="usage-switch-with-optional-text"></a>

### Switch with optional text

Add optional text after the switch to explain what “active” and “inactive” mean for the specific use case. Keep the text short, ideally a single word.

![Gray inactive switch and blue active switch with label “Notifications” above them and optional text “Off” and “On” shown next to each.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/switch/media_1adce6a4ca2f9f0e4f562f5ef7c1959aeec074ffd.png?width=750&format=png&optimize=medium)

Switch with label and optional text

<a id="usage-states"></a>

## States

States define how components look and behave in different scenarios, helping users predict interaction outcomes.

<a id="usage-component-states"></a>

### Component states

The switch has three component states – enabled, disabled, and read-only – each defining the level of interactivity and visibility of the component.

**A. Enabled state:** The switch is interactive and the user can turn it on or off.

**B. Disabled state:** The switch is not interactive, but remains visible so the user can view its current value, either selected (on) or unselected (off).

**C. Read-only state:** The switch displays its current on/off value in edit mode, but does not allow the user to change it.

![Switch component states showing (A) enabled state with interactive toggles that the user can turn on or off, (B) disabled state with visible, non-interactive toggles, and (C) read-only state with non-interactive toggles visible only in edit mode.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/switch/media_1ba361c8ae80715964c619b65a6c4805cb50a7f4d.svg?width=750&format=svg&optimize=medium)

Enabled, disabled, and read-only switch component states

For more information, see [Component States](../foundations/interaction/states/interaction-foundations-component-states.md#page-top).

<a id="usage-interaction-states"></a>

### Interaction states

The switch has two interaction states – regular and hover. The regular and hover interaction states are supported in both the on and off modes.

**A: Regular state:** The default state of the component.

**B: Hover state:** The state when the cursor is positioned over the switch.

![Regular and hover interaction states showing switches in default appearance and with a slightly thicker border on hover.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/switch/media_1c3e18d0c4dd6c96e3846b2c454a2c5d47e8e55a2.png?width=750&format=png&optimize=medium)

Regular and hover switch interaction states

For more information, see [Interaction States](../foundations/interaction/states/interaction-foundations-interaction-states.md#page-top).

<a id="usage-focus-state"></a>

### Focus state

The focus state indicates which component is currently in focus.

**A: Unfocused state:** The switch is not in focus and does not display a focus indicator.

**B: Focused state:** The switch displays an additional border around the track to indicate focus.

![Unfocused and focused switch states showing switches in default appearance and with an additional outer border to indicate focus.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/switch/media_1a6a92d82da8499c42fb8927c491527ed2c3fd5ba.png?width=750&format=png&optimize=medium)

Unfocused and focused switch states

For more information, see [Focus States](../foundations/interaction/states/interaction-foundations-focus-states.md#page-top).

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

The switch toggles between on and off when the user clicks or taps it. Visual feedback updates immediately to reflect the new state. The component supports interaction through mouse, touch, and keyboard.

<a id="usage-turning-a-switch-on-or-off"></a>

### Turning a switch on or off

A switch toggles between on and off states through user interaction. The component supports multiple interaction methods:

- **Clicking:** Single click toggles the state.
- **Dragging:** Hold and drag the handle to transition between states.
- **Tapping (on touch devices):** Tap to toggle the state.

When toggled, the switch updates its visual appearance with a new color, icon, and handle position. A focus indicator appears during keyboard or interaction focus.

![Sequence showing mouse interaction turning a switch from gray off state to blue on state.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/switch/media_123d9811edc9dc33f2a21b1aa8d50254fc95054fa.png?width=750&format=png&optimize=medium)

Turning switch on

**Note:** Hover states are not supported on touch devices. For more information, see [tap gesture](../foundations/interaction/gestures.md#page-tap-press-and-release) and [drag gesture](https://www.sap.com/design-system/fiori-design-web/foundations/interaction/gestures%22%20%5Cl%20%22drag-tap-and-hold-move-and-release).

<a id="usage-tooltips"></a>

### Tooltips

Provide a tooltip when no label is available to give context for the switch. The label identifies what the switch controls and the effect of toggling it.

![Sequence showing a switch without a tooltip, then on mouse hover displaying a tooltip with contextual text.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/switch/media_1bf9a96691b422529d1caa0a89a25fb12627f0595.png?width=750&format=png&optimize=medium)

Switch with tooltip

<a id="usage-responsiveness"></a>

## Responsiveness

The switch does not adapt responsively, but it supports two content density modes depending on the device:

- Compact (mouse and keyboard input)
- Cozy (touch input)

![Switch in compact mode (smaller size) and cozy mode (larger size), each shown in default and active states.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/switch/media_12da917a42c8fd40fc5e28205a42f9e06d240e522.png?width=750&format=png&optimize=medium)

Switch in compact and cozy modes

For more information, see [Content Density](../foundations/visual/cozy-compact.md#page-top).

<a id="usage-accessibility"></a>

## Accessibility

SAP follows international standards, such as WCAG and WAI-ARIA, and strives to make our business solutions accessible and inclusive.

For more information, see [Accessibility in SAP Fiori](https://www.sap.com/design-system/fiori-design-web/discover/sap-design-system/product-standards/accessibility-in-sap-fiori) and the [Accessibility Design Tools Handbook](https://www.sap.com/documents/2023/11/bc210d8b-977e-0010-bca6-c68f7e60039b.html).

<a id="usage-keyboard-navigation"></a>

### Keyboard navigation

The following keyboard combinations are supported by the SAPUI5 Switch component.

\<div\> \<div\>Key Combination\</div\> \<div\>What it Does\</div\> \</div\> \<div\> \<div\>\<strong\>Tab\</strong\>\</div\> \<div\>Focus goes to the switch.\</div\> \</div\> \<div\> \<div\>\<strong\>Shift \+ Tab\</strong\>\</div\> \<div\>Navigates backward.\</div\> \</div\> \<div\> \<div\>\<strong\>Spacebar or Enter/Return\</strong\>\</div\> \<div\>Toggles between the different states of the switch.\</div\> \</div\>

<a id="usage-screen-reader-support"></a>

### Screen reader support

For additional details on screen reader support and Accessible Rich Internet Applications (ARIA), see the [UI5 Screen Reader Support](https://ui5.sap.com/#/topic/33fae3482358438e93daea5232527093) and [WAI-ARIA Authoring](https://www.w3.org/TR/wai-aria-1.2/).

<a id="usage-content"></a>

## Content

<a id="usage-localization"></a>

### Localization

The switch component supports both left-to-right (LTR) and right-to-left (RTL) reading directions.

![Switch in left-to-right mode with label on the left and switch on the right, shown in default and active states.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/switch/media_13571a97cd8c5ea53b9212d21853315768f8b5034.png?width=750&format=png&optimize=medium)

Switch in left-to-right mode

![Switch in right-to-left mode with label on the right and switch on the left, shown in default and active states.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/switch/media_16341e29732df58a8466bf157badbc9cdee4abdd6.png?width=750&format=png&optimize=medium)

Switch in right-to-left mode

<a id="usage-wrapping-and-truncation"></a>

### Wrapping and Truncation

By default, label text wraps automatically. Use truncation only when space is limited. Apply a hybrid approach when needed: allow the label to wrap for up to N lines, then truncate any remaining text. Keep labels concise, and reserve truncation for edge cases when no other option is available.

For more information, see [Wrapping \& Truncation](../foundations/interaction/wrapping-and-truncation.md#page-top).

<a id="usage-label-on-top"></a>

#### Label on top

For top labels, when the text wraps, the switch is pushed down by the additional lines. The number of wrapped lines depends on the label’s length.

![Sequence showing a switch with a top label wrapping onto more lines as the container width decreases, pushing the switch downward.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/switch/media_1d7ade516e30009d48dffda1e5b60ab3d213d14bb.png?width=750&format=png&optimize=medium)

Switch with top label wrapping

<a id="usage-label-and-optional-text"></a>

#### Label and optional text

By default, the optional text wraps. Avoid truncation and keep both the label and optional text short and concise.

![Sequence showing a switch with label above it and optional text beside it, wrapping onto multiple lines and eventually truncating as the container width decreases.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/switch/media_105136c7e364473cdc5309330ffcdd7b7044e9e0f.png?width=750&format=png&optimize=medium)

Switch with wrapping and truncation of optional text

<a id="usage-label-to-the-side"></a>

#### Label to the side

When a side label cannot fit horizontally, the switch moves below the label. The text wraps by default.

![Sequence showing a switch with a side label moving above the switch as the container width decreases, with the label wrapping and eventually truncating.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/switch/media_1b052cc06051c28fd568c86d61d42ce633df34117.png?width=750&format=png&optimize=medium)

Switch with side label repositioning

<a id="usage-framework-comparison"></a>

## Framework Comparison

There are no differences between SAPUI5 and SAP Web Components regarding thе component's behaviors and framework-specific patterns.

<a id="usage-related-links"></a>

## Related Links

<a id="usage-guidelines-1"></a>

#### Guidelines

**Components**\
[Select](select.md#page-top)\
[Radio Button](radio-button.md#page-top)\
[Checkbox](checkbox.md#page-top)

<a id="usage-implementation-1"></a>

#### Implementation

**SAPUI5**\
[Switch](https://ui5.sap.com/#/entity/sap.m.Switch) (samples)\
[Switch](https://ui5.sap.com/#/api/sap.m.Switch) (API reference)

**SAP Web Components**\
[Switch](https://ui5.github.io/webcomponents/components/Switch/)

<a id="usage-ui-kit-figma"></a>

#### UI Kit (Figma)

[SAP Fiori for Web UI Kit](https://www.figma.com/files/859487099279312422/resources/community/file/1494295794601744471/sap-fiori-for-web-ui-kit?fuid=1560258741969316030) / Switch

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/switch/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/switch": {"": "page-top", "switch": "page-top", "usage": "tab-usage", "intro": "usage-intro", "component-availability": "usage-component-availability", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "default-switch": "usage-default-switch", "semantic-switch": "usage-semantic-switch", "switch-with-label": "usage-switch-with-label", "switch-with-optional-text": "usage-switch-with-optional-text", "states": "usage-states", "component-states": "usage-component-states", "interaction-states": "usage-interaction-states", "focus-state": "usage-focus-state", "behavior-and-interaction": "usage-behavior-and-interaction", "turning-a-switch-on-or-off": "usage-turning-a-switch-on-or-off", "tooltips": "usage-tooltips", "responsiveness": "usage-responsiveness", "accessibility": "usage-accessibility", "keyboard-navigation": "usage-keyboard-navigation", "screen-reader-support": "usage-screen-reader-support", "content": "usage-content", "localization": "usage-localization", "wrapping-and-truncation": "usage-wrapping-and-truncation", "label-on-top": "usage-label-on-top", "label-and-optional-text": "usage-label-and-optional-text", "label-to-the-side": "usage-label-to-the-side", "framework-comparison": "usage-framework-comparison", "related-links": "usage-related-links", "guidelines-1": "usage-guidelines-1", "implementation-1": "usage-implementation-1", "ui-kit-figma": "usage-ui-kit-figma"}, "/design-system/fiori-design-web/v1-154/ui-elements/switch/usage": {"": "tab-usage", "intro": "usage-intro", "component-availability": "usage-component-availability", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "default-switch": "usage-default-switch", "semantic-switch": "usage-semantic-switch", "switch-with-label": "usage-switch-with-label", "switch-with-optional-text": "usage-switch-with-optional-text", "states": "usage-states", "component-states": "usage-component-states", "interaction-states": "usage-interaction-states", "focus-state": "usage-focus-state", "behavior-and-interaction": "usage-behavior-and-interaction", "turning-a-switch-on-or-off": "usage-turning-a-switch-on-or-off", "tooltips": "usage-tooltips", "responsiveness": "usage-responsiveness", "accessibility": "usage-accessibility", "keyboard-navigation": "usage-keyboard-navigation", "screen-reader-support": "usage-screen-reader-support", "content": "usage-content", "localization": "usage-localization", "wrapping-and-truncation": "usage-wrapping-and-truncation", "label-on-top": "usage-label-on-top", "label-and-optional-text": "usage-label-and-optional-text", "label-to-the-side": "usage-label-to-the-side", "framework-comparison": "usage-framework-comparison", "related-links": "usage-related-links", "guidelines-1": "usage-guidelines-1", "implementation-1": "usage-implementation-1", "ui-kit-figma": "usage-ui-kit-figma"}} -->
