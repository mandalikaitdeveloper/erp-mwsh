# Toggle Button

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/toggle-button)

A toggle button allows users to toggle between two states: active (pressed) and inactive (not pressed).

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/toggle-button/usage)

This guideline now covers both SAPUI5 and SAP Web Components. [Learn more](../discover/get-started/ui-elements-sap-design-system.md#page-transition-to-unified-component-guidelines).

Information

Icon

false

<a id="usage-intro"></a>

## Intro

The toggle button is a UI component that switches between two states: active and inactive.

Use the toggle button for secondary actions like showing or hiding a screen element or providing a filtered view of a dataset.

![Toggle Button examples showing text and icon-only variants in default (unselected) and selected states.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/toggle-button/media_1c88a96f3d55e9e22272d4523d43029f21e8f0e16.png?width=750&format=png&optimize=medium)

Toggle button

<a id="usage-component-availability"></a>

### Component availability

The toggle button is available in the following libraries:

\<div\> \<div data-valign\="middle"\>Library\</div\> \<div data-valign\="middle"\>Technical Name\</div\> \<div data-valign\="middle"\>Identifier\</div\> \</div\> \<div\> \<div data-valign\="middle"\>SAPUI5 Demo Kit\</div\> \<div\>\<a href\="https%3A%2F%2Fui5.sap.com%2F%23%2Fentity%2Fsap.m.ToggleButton"\>sap.m.ToggleButton\</a\>\</div\> \<div data-valign\="middle"\>:badge, info, large, \_, SAPUI5:\</div\> \</div\> \<div\> \<div data-valign\="middle"\>SAP Web Components\</div\> \<div data-valign\="middle"\>\<a href\="https%3A%2F%2Fui5.github.io%2Fwebcomponents%2Fcomponents%2FToggleButton%2F"\>ui5-toggle-button\</a\>\</div\> \<div data-valign\="middle"\>:badge, info, large, \_, SAP Web Components:\</div\> \</div\> \<div\> \<div data-valign\="middle"\>SAP Fiori for Web UI Kit (Figma)\</div\> \<div data-valign\="middle"\>\<a href\="https%3A%2F%2Fwww.figma.com%2Fcommunity%2Ffile%2F1494295794601744471"\>Toggle Button\</a\>\</div\> \<div data-valign\="middle"\>:badge, info, large, \_, Figma:\</div\> \</div\>

The guideline covers the toggle button component. For other button types, see the [Buttons Overview](../foundations/best-practices/ui-elements/buttons-overview.md#page-top).

<a id="usage-when-to-use"></a>

## When to Use

**Do**

Use the toggle button to:

- Switch between two states.
- Activate or deactivate an element in a toolbar.

**Don't**

Don’t use the toggle button to:

- Trigger an activity, flow, or process (such as *Create*, *Edit*, or *Save*). Use a [button](button.md#page-top) instead.
- Display a large number of options. Use a menu button instead.

toptip

- Use the standard toggle button for secondary actions.
- Use the transparent toggle button for tertiary actions.
- Always pair icon-only toggle buttons with a tooltip that labels them.

<a id="usage-anatomy"></a>

## Anatomy

The toggle button component consists of the following elements:

1. **Background:** Different background colors indicate the state of the toggle button.
2. **Text or icon:** Describes or visualizes the action triggered by the toggle button.

![Anatomy of a toggle button with numbered pointers for background and text.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/toggle-button/media_1e1062c8966ee7e0bbf784046b49057863411a861.png?width=750&format=png&optimize=medium)

Toggle button anatomy

<a id="usage-types"></a>

## Types

<a id="usage-display-types"></a>

### Display types

The toggle button supports three display types:

**A:** Text only\
**B:** Icon only\
**C:** Text and icon

![Toggle button types: text (A), icon (B), icon and text (C).](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/toggle-button/media_136921abba80cb97070038874471be2f668674737.png?width=750&format=png&optimize=medium)

Display types

<a id="usage-hierarchy-types"></a>

### Hierarchy types

The toggle button has two hierarchy types:

**A. Standard:** The standard toggle button appears with a white background and subtle gray border and is used for secondary actions.\
**B. Transparent:** The transparent toggle button appears with a transparent background and no border and is used for tertiary actions.

![Toggle Button hierarchy types: standard with white background and gray border (A) and transparent with no border (B).](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/toggle-button/media_174e5bce760b8e684c61d606381f1ebdc14c168b7.png?width=750&format=png&optimize=medium)

Hierarchy types

<a id="usage-states"></a>

## States

<a id="usage-component-states"></a>

### Component states

The toggle button supports two component states: enabled and disabled. Each state can appear as untoggled or toggled.

**A. Enabled:** The toggle button is interactive, enabling the user to select it and trigger its associated action.\
**B. Disabled:** The toggle button is not interactive and cannot be selected or triggered by the user.

![Toggle Button component states: enabled (A) and disabled (B), each shown in untoggled and toggled variants.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/toggle-button/media_17748b68ff75d905ffec4c8abe61d0f97ea1ed39e.png?width=750&format=png&optimize=medium)

Component states: enabled (A) and disabled (B)

For more information, see [Component States](../foundations/interaction/states/interaction-foundations-component-states.md#page-top).

<a id="usage-interaction-states"></a>

### Interaction states

The toggle button supports three interaction states: regular, hover, and down. Each state appears as untoggled or toggled.

<a id="usage-regular-states"></a>

#### Regular states

**A. Regular untoggled:** Displays the default, unselected state.\
**B. Regular toggled:** Displays the selected state.

![Toggle Button regular states: untoggled (A) and toggled (B).](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/toggle-button/media_1bcf1f7fad84f9cba1600af30580775f5e49e5ebe.png?width=750&format=png&optimize=medium)

Regular states: untoggled (A) and toggled (B)

<a id="usage-hover-states"></a>

#### Hover states

**A. Hover untoggled:** Displays a hover state when the cursor moves over an enabled, unselected toggle button.\
**B. Hover toggled:** Displays a hover state when the cursor moves over an enabled, selected toggle button.

![Toggle Button hover states: untoggled on hover (A) and toggled on hover (B).](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/toggle-button/media_11c5f046a613c52f61fdfbef8da6976590464e659.png?width=750&format=png&optimize=medium)

Hover states: untoggled on hover (A) and toggled on hover (B)

<a id="usage-down-state"></a>

#### Down state

**Down untoggled:** Displays a down state while the user is pressing an unselected toggle button.

![Toggle Button down state: untoggled while pressed.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/toggle-button/media_1ff3efab714f35a0c4338fc2dea4c139279c5d85a.png?width=750&format=png&optimize=medium)

Down untoggled state

For more information, see [Interaction States](../foundations/interaction/states/interaction-foundations-interaction-states.md#page-top).

<a id="usage-focus-state"></a>

### Focus state

The focus state indicates that the toggle button is focused and displays a visible focus highlight.

The focus state appears with an additional border.

When interaction begins, the focus state appears on the active toggle button.

![Toggle button focus state: focused untoggled (A) and focused toggled (B), each shown with an additional focus border.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/toggle-button/media_156741629f41773a8e916882db309088bbde46a75.png?width=750&format=png&optimize=medium)

Focused untoggled (A) and focused toggled (B) states

For more information, see [Focus States](../foundations/interaction/states/interaction-foundations-focus-states.md#page-top).

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

<a id="usage-mouse-interaction"></a>

### Mouse interaction

<a id="usage-toggling-a-toggle-button"></a>

#### Toggling a toggle button

Clicking an untoggled toggle button switches it to the toggled state.

**A:** The user starts pressing an untoggled toggle button.\
**B:** When the user releases the toggle button, it toggles, triggers its action, and retains focus.\
**C:** After the user moves the cursor away from the toggle button, it becomes regular toggled.

![Toggle button interaction sequence: press (A), release to toggle and retain focus (B), and regular toggled state after hover ends (C).](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/toggle-button/media_1ad39c662b9171fe8287a60861e9e171ade38e990.png?width=750&format=png&optimize=medium)

Toggling interaction

<a id="usage-untoggling-a-toggle-button"></a>

#### Untoggling a toggle button

Clicking a toggled toggle button switches it to the untoggled state.

<a id="usage-touch-interaction"></a>

### Touch interaction

On touch devices, tapping the toggle button toggles its state. Hover and focus states are not supported.

<a id="usage-tooltips"></a>

### Tooltips

When designing icon-only toggle buttons, always pair them with a tooltip that labels them.

![Icon-only toggle button displaying a tooltip label on hover.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/toggle-button/media_17c779a553fbd65850cf6202ea5c2f209472d9190.png?width=750&format=png&optimize=medium)

Icon-only toggle button with tooltip

For more information, see [Using Tooltips](../foundations/best-practices/ui-elements/using-tooltips.md#page-top).

<a id="usage-responsiveness"></a>

## Responsiveness

By default, the toggle button expands and shrinks with the width of the text or icon.

![Toggle button in 3 variants—icon-only, text-only, and icon plus text—each with a fitting button width.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/toggle-button/media_1c52d0011a1197410e8eb5a02b155a0be3c99fc7d.png?width=750&format=png&optimize=medium)

Toggle button with different lengths

The toggle button supports cozy and compact content densities.

![Toggle button in compact (A) and cozy (B) content densities, showing different vertical spacing and height.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/toggle-button/media_1f0355a10bfdf5c01734475fc175d62e807df8f94.png?width=750&format=png&optimize=medium)

Compact (A) and cozy (B) content densities

For more information, see [Content Density](../foundations/visual/cozy-compact.md#page-top).

<a id="usage-accessibility"></a>

## Accessibility

SAP follows international standards, such as WCAG and WAI-ARIA, and strives to make our business solutions accessible and inclusive.

For more information, see [Accessibility in SAP Fiori](https://www.sap.com/design-system/fiori-design-web/discover/sap-design-system/product-standards/accessibility-in-sap-fiori) and the [Accessibility Design Tools Handbook](https://www.sap.com/documents/2023/11/bc210d8b-977e-0010-bca6-c68f7e60039b.html).

<a id="usage-keyboard-navigation"></a>

### Keyboard navigation

The following keyboard combinations are supported by the SAPUI5 Toggle Button component.

\<div\> \<div\>Key Combination\</div\> \<div\>What it Does\</div\> \</div\> \<div\> \<div\>\<strong\>Tab\</strong\>\</div\> \<div\>Moves the focus to the toggle button. If the focus is already there, the focus is moved to the next UI element.\</div\> \</div\> \<div\> \<div\>\<strong\>Shift \+ Tab\</strong\>\</div\> \<div\>Backward navigation.\</div\> \</div\> \<div\> \<div\>\<strong\>Enter/ Return\</strong\> or \<strong\>Spacebar\</strong\>\</div\> \<div\>Toggles the button's state.\</div\> \</div\>

<a id="usage-screen-reader-support"></a>

### Screen reader support

For additional details on screen reader support and Accessible Rich Internet Applications (ARIA), see [UI5 Screen Reader Support](https://ui5.sap.com/#/topic/33fae3482358438e93daea5232527093) and [WAI-ARIA Authoring](https://www.w3.org/TR/wai-aria-1.2/).

<a id="usage-content"></a>

## Content

<a id="usage-localization"></a>

### Localization

The toggle button supports left-to-right (LTR) and right-to-left (RTL) reading directions.

![Toggle button in left-to-right (LTR) layout, with a left-aligned icon followed by text.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/toggle-button/media_1517a0a284ec9eccd3a42f70b36720fbfb646a05b.png?width=750&format=png&optimize=medium)

Toggle button – left-to-right

![Toggle button in right-to-left (RTL) layout, with a right-aligned icon followed by text.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/toggle-button/media_13744e57cf0aa81a0d7c66b7e0ee4421b6b645dcf.png?width=750&format=png&optimize=medium)

Toggle button – right-to-left

<a id="usage-framework-comparison"></a>

## Framework Comparison

There are no differences between SAPUI5 and SAP Web Components regarding thе component's behaviors and framework-specific patterns.

<a id="usage-related-links"></a>

## Related Links

<a id="usage-guidelines-1"></a>

#### Guidelines

**Components**\
[Button](button.md#page-top)

<a id="usage-implementation-1"></a>

#### Implementation

**SAPUI5**\
[Toggle Button](https://ui5.sap.com/#/entity/sap.m.ToggleButton) (samples)\
[Toggle Button](https://ui5.sap.com/#/api/sap.m.ToggleButton) (API reference)

**SAP Web Components**\
[Toggle Button](https://ui5.github.io/webcomponents/components/ToggleButton/)

<a id="usage-ui-kit-figma"></a>

#### UI Kit (Figma)

[SAP Fiori for Web UI Kit](https://www.figma.com/community/file/1494295794601744471/sap-fiori-for-web-ui-kit) / Toggle Button

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/toggle-button/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/toggle-button": {"": "page-top", "toggle-button": "page-top", "usage": "tab-usage", "intro": "usage-intro", "component-availability": "usage-component-availability", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "display-types": "usage-display-types", "hierarchy-types": "usage-hierarchy-types", "states": "usage-states", "component-states": "usage-component-states", "interaction-states": "usage-interaction-states", "regular-states": "usage-regular-states", "hover-states": "usage-hover-states", "down-state": "usage-down-state", "focus-state": "usage-focus-state", "behavior-and-interaction": "usage-behavior-and-interaction", "mouse-interaction": "usage-mouse-interaction", "toggling-a-toggle-button": "usage-toggling-a-toggle-button", "untoggling-a-toggle-button": "usage-untoggling-a-toggle-button", "touch-interaction": "usage-touch-interaction", "tooltips": "usage-tooltips", "responsiveness": "usage-responsiveness", "accessibility": "usage-accessibility", "keyboard-navigation": "usage-keyboard-navigation", "screen-reader-support": "usage-screen-reader-support", "content": "usage-content", "localization": "usage-localization", "framework-comparison": "usage-framework-comparison", "related-links": "usage-related-links", "guidelines-1": "usage-guidelines-1", "implementation-1": "usage-implementation-1", "ui-kit-figma": "usage-ui-kit-figma"}, "/design-system/fiori-design-web/v1-154/ui-elements/toggle-button/usage": {"": "tab-usage", "intro": "usage-intro", "component-availability": "usage-component-availability", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "display-types": "usage-display-types", "hierarchy-types": "usage-hierarchy-types", "states": "usage-states", "component-states": "usage-component-states", "interaction-states": "usage-interaction-states", "regular-states": "usage-regular-states", "hover-states": "usage-hover-states", "down-state": "usage-down-state", "focus-state": "usage-focus-state", "behavior-and-interaction": "usage-behavior-and-interaction", "mouse-interaction": "usage-mouse-interaction", "toggling-a-toggle-button": "usage-toggling-a-toggle-button", "untoggling-a-toggle-button": "usage-untoggling-a-toggle-button", "touch-interaction": "usage-touch-interaction", "tooltips": "usage-tooltips", "responsiveness": "usage-responsiveness", "accessibility": "usage-accessibility", "keyboard-navigation": "usage-keyboard-navigation", "screen-reader-support": "usage-screen-reader-support", "content": "usage-content", "localization": "usage-localization", "framework-comparison": "usage-framework-comparison", "related-links": "usage-related-links", "guidelines-1": "usage-guidelines-1", "implementation-1": "usage-implementation-1", "ui-kit-figma": "usage-ui-kit-figma"}} -->
