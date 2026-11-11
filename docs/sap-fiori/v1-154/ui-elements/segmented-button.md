# Segmented Button

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/segmented-button)

A segmented button is a group of buttons that can be toggled.

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/segmented-button/usage)

This guideline now covers both SAPUI5 and SAP Web Components. [Learn more](../discover/get-started/ui-elements-sap-design-system.md#page-transition-to-unified-component-guidelines).

Information

Icon

false

<a id="usage-intro"></a>

## Intro

A segmented button is a group of connected buttons that users can select. The group appears as a single component divided into multiple segments.

![Segmented button with four options: New, In Progress, Completed, and On Hold, with In Progress selected.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/segmented-button/media_1a88004a6d5aae1cde06a0e34da2e4d0b82cbbd1f.png?width=750&format=png&optimize=medium)

Segmented button

<a id="usage-component-availability"></a>

### Component availability

This component is available in the following libraries:

\<div\> \<div data-valign\="middle"\>Library\</div\> \<div data-valign\="middle"\>Technical Name\</div\> \<div data-valign\="middle"\>Identifier\</div\> \</div\> \<div\> \<div data-valign\="middle"\>SAPUI5 Demo Kit\</div\> \<div\>\<a href\="https%3A%2F%2Fui5.sap.com%2F%23%2Fentity%2Fsap.m.SegmentedButton"\>sap.m.SegmentedButton\</a\>\</div\> \<div data-valign\="middle"\>:badge, info, large, \_, SAPUI5:\</div\> \</div\> \<div\> \<div data-valign\="middle"\>SAP Web Components\</div\> \<div data-valign\="middle"\>\<a href\="https%3A%2F%2Fui5.github.io%2Fwebcomponents%2Fcomponents%2FSegmentedButton%2F"\>ui5-segmented-button\</a\>\</div\> \<div data-valign\="middle"\>:badge, info, large, \_, SAP Web Components:\</div\> \</div\> \<div\> \<div data-valign\="middle"\>SAP Fiori for Web UI Kit (Figma)\</div\> \<div data-valign\="middle"\>\<a href\="https%3A%2F%2Fwww.figma.com%2Fcommunity%2Ffile%2F1494295794601744471"\>Segmented Button\</a\>\</div\> \<div data-valign\="middle"\>:badge, info, large, \_, Figma:\</div\> \</div\>

The guideline covers the segmented button component. For other button types, see the [Buttons Overview](../foundations/best-practices/ui-elements/buttons-overview.md#page-top).

<a id="usage-when-to-use"></a>

## When to Use

**Do**

Use the segmented button to:

- Let users choose from a small set of related options, such as “Year, Month, Day” or “Small, Medium, Large”.

**Don't**

Don’t use the segmented button to:

- Display a large number of options. Use a [split menu button](button.md) or [radio button](radio-button.md#page-top) group instead.

toptip

- Use single selection mode when users should be able to select only one segment at a time.
- Use multiple selection mode when users should be able to select any combination of segments (SAP Web Components only).
- Start with no selection when appropriate.
- For icon-only segmented buttons, add a tooltip to each segment with a clear label.

<a id="usage-anatomy"></a>

## Anatomy

The segmented button component consists of the following elements:

1. **Background:** Different background colors visualize the state of the segmented button and indicate the interactive areas (segments).
2. **Text or icon:** Describes the action associated with each segment.

![Anatomy of a segmented button (New, In Progress, Completed) with numbered pointers indicating background (1) and text (2); In Progress is selected.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/segmented-button/media_15cf68761f86a3a6a79cc65746e529a1550c2154b.png?width=750&format=png&optimize=medium)

Anatomy of a segmented button

<a id="usage-types"></a>

## Types

<a id="usage-display-types"></a>

### Display types

The segmented button supports three display types:

**A:** Text only\
**B:** Icon only\
**C:** Text and icon

![Segmented button display types: text only A); icon only B), text and icon C).](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/segmented-button/media_17b0a7bb73e55f8c5957f4e53b2724a1e9782f09a.png?width=750&format=png&optimize=medium)

Display types

<a id="usage-selection-modes"></a>

### Selection modes

There are two types of selection mode: single selection and multiple selection (SAP Web Components only).

**A: Single selection:** When the user clicks a segment, it becomes selected. All other segments are deselected. Only one segment is selected at a time.

**B: Multiple selection** :badge, info, medium, \_, SAP Web Components: : When the user clicks a segment, it toggles between selected and unselected, without affecting the other segments. In multiple selection mode, the user can select any combination of buttons.

![Examples of segmented button selection modes: A single selection with one button selected; B multiple selection with two buttons selected.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/segmented-button/media_10b9433282a321ccaefb7f81d4e614762cd40a62b.png?width=750&format=png&optimize=medium)

Selection modes

**Note:** The segmented button can be configured to start with no segments selected.

<a id="usage-states"></a>

## States

<a id="usage-component-states"></a>

### Component states

The segments of the segmented button each have one of two states: enabled or disabled.

**A: Enabled:** In this state, the segment is interactive, enabling the user to select it and trigger its associated action.

**B: Disabled:** In this state, the segment is not interactive and cannot be selected or triggered by the user.

The segmented button can simultaneously contain both enabled and disabled segments.

![Segmented buttons showing enabled state (A) where all segments are interactive, and disabled state (B) where segments are grayed out and non-interactive.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/segmented-button/media_139d95fec47f455d6fe71afebcf9c378b8cb8d3ad.png?width=750&format=png&optimize=medium)

Component states: enabled (A) and disabled (B)

For more information, see [Component States](../foundations/interaction/states/interaction-foundations-component-states.md#page-top).

<a id="usage-interaction-states"></a>

### Interaction states

Segmented buttons feature three interaction states – regular, hover, and down – each of which is paired with either an unselected or selected state.

<a id="usage-regular-states"></a>

#### Regular states

**A: Regular unselected** is the default, unselected state for a segment.

**B: Regular selected** is the state when the segment is selected.

![Segmented buttons in regular unselected state (A) with no segments selected, and regular selected state (B) with the first segment selected (Button 1).](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/segmented-button/media_19924535b2d2ca1535b531fdf8e53c3601ba38c8b.png?width=750&format=png&optimize=medium)

Regular states: unselected (A) and selected (B)

<a id="usage-hover-states"></a>

#### Hover states

**A: Hover unselected** is the state when the cursor of a pointing device (such as a mouse or pen) is currently placed on an unselected segment that is in an enabled state.

**B: Hover selected** is the state when the cursor of a pointing device (such as a mouse or pen) is currently placed on a selected segment that is in an enabled state.

![Segmented buttons in hover unselected state (A), and hover selected state (B) where the first selected segment displays a highlighted border.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/segmented-button/media_1883f8705be7e01b176a3b39f40d9e22f704016c5.png?width=750&format=png&optimize=medium)

Hover states: unselected (A) and selected (B)

<a id="usage-down-state"></a>

#### Down state

**Down unselected** is the state when currently pressing an unselected segment.

![Segmented button in down unselected state, showing a segment being pressed.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/segmented-button/media_11a2944922b183376a87c621ab6e3ec13ecb07ca3.png?width=750&format=png&optimize=medium)

Down unselected state

For more information, see [Interaction States](../foundations/interaction/states/interaction-foundations-interaction-states.md#page-top).

<a id="usage-focus-state"></a>

### Focus state

The focus state determines which component receives input from the keyboard or another input device. Keyboard and assistive technology users rely on the focus state to follow the interaction.

The **focus** state is visualized by an additional border around the segment.

When interaction begins, focus is set on the active segment.

![Segmented buttons with focus indicator on an unselected segment (A) and on a selected segment (B), highlighted with a border around the segment.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/segmented-button/media_152f3a7b9643cea9d84790e5b09ca464509750397.png?width=750&format=png&optimize=medium)

Focused unselected (A) and focused selected (B) states

For more information, see [Focus States](../foundations/interaction/states/interaction-foundations-focus-states.md#page-top).

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

<a id="usage-mouse-interaction"></a>

### Mouse interaction

<a id="usage-single-selection"></a>

#### Single selection

On mouse down, the segment becomes active and receives focus.

**A:** The user starts pressing an unselected segment.\
**B:** When the user releases while still on the segment, the segment is selected, its action is triggered, and the previously selected segment is deselected.

![Three step sequence showing mouse interaction: default state, A) pressing a segment, B) final state with the pressed segment (Button 2\) selected and others deselected.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/segmented-button/media_112319f06d83caa0229a0269be77d94ed8fb60630.png?width=750&format=png&optimize=medium)

Single selection interactions

<a id="usage-multiple-selection-badge-info-large-_-sap-web-components-only"></a>

#### Multiple selection :badge, info, large, \_, SAP Web Components only:

**A:** The user starts pressing an unselected segment.\
**B:** When the user releases while still on the segment, the segment is selected, its action is triggered, and the other segments remain unchanged.

![Three step sequence showing mouse interaction for multiple selection: initial state, A) pressing a segment, B) final state with two segments selected.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/segmented-button/media_105a5bce81fd684cb2e32a9c099d121b3f5ff4830.png?width=750&format=png&optimize=medium)

Multiple selection interactions

<a id="usage-selection-cancellation"></a>

#### Selection cancellation

If the user releases the mouse button outside the pressed segment, all segments remain in their current interaction state, and no action is triggered. This applies to both single selection and multiple selection.

![Segmented button illustrating selection cancellation: Button 2 shows a focus state while the cursor is released outside the segment, and no selection change or action is triggered.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/segmented-button/media_1a0ce8c4a833d0b4acaeb59ab70e067978fdd7143.png?width=750&format=png&optimize=medium)

Focus appears without any action being triggered

<a id="usage-touch-interaction"></a>

### Touch interaction

On touch devices, the behavior is similar to the mouse interaction, without the hover and focus states.

<a id="usage-tooltips"></a>

### Tooltips

When designing icon-only segmented buttons, always pair them with a tooltip that labels each icon-only segment.

![Icon-only segmented button with a tooltip displayed on hover, labeling the "Completed" icon.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/segmented-button/media_11b3f7ff7552a4bdaa95fe44cc58701a81c7a4a81.png?width=750&format=png&optimize=medium)

Segmented button with tooltip – icon only

For more information, see [Using Tooltips](../foundations/best-practices/ui-elements/using-tooltips.md#page-top).

<a id="usage-responsiveness"></a>

## Responsiveness

By default, all segments share the same width, based on the longest text label. Alternatively, the component can be configured so that each individual segment adapts to the width of its text or icon.

![Segmented button responsiveness example showing two variants: on the left, all segments (New, In Progress, Completed, On Hold) share equal width based on the longest label; on the right, each segment adapts to the width of its own text label.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/segmented-button/media_148b2b71eeecd496c41bc362549a5f49103ba405c.png?width=750&format=png&optimize=medium)

Segmented button with different text lengths – default width and content fit

The segmented button supports cozy and compact [content densities](../foundations/visual/cozy-compact.md#page-top).

![Segmented buttons in compact density (A) with smaller size text and cozy density (B) with larger size text.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/segmented-button/media_186b58452d00dfdc000e13a9012aefb7e5c6cdfbd.png?width=750&format=png&optimize=medium)

Compact (A) and cozy (B) content densities

<a id="usage-accessibility"></a>

## Accessibility

SAP follows international standards, such as WCAG and WAI-ARIA, and strives to make our business solutions accessible and inclusive.

For more information, see [Accessibility in SAP Fiori](https://www.sap.com/design-system/fiori-design-web/discover/sap-design-system/product-standards/accessibility-in-sap-fiori) and the [Accessibility Design Tools Handbook](https://www.sap.com/documents/2023/11/bc210d8b-977e-0010-bca6-c68f7e60039b.html).

<a id="usage-keyboard-navigation"></a>

### Keyboard navigation

The following key combinations are supported by the segmented button component.

\<div\> \<div\>Key Combination\</div\> \<div\>What it Does\</div\> \</div\> \<div\> \<div\>\<strong\>Tab\</strong\>\</div\> \<div\>Moves the focus to the applicable segment of the segmented button. If the focus is already there, the focus is moved to the next UI element.\</div\> \</div\> \<div\> \<div\>\<strong\>Shift \+ Tab\</strong\>\</div\> \<div\>Backward navigation.\</div\> \</div\> \<div\> \<div\>\<strong\>Right Arrow\</strong\> or \<strong\>Down Arrow\</strong\>\</div\> \<div\>Moves the focus to the next segment within the segmented button.\</div\> \</div\> \<div\> \<div\>\<strong\>Left Arrow\</strong\> or \<strong\>Up Arrow\</strong\>\</div\> \<div\>Moves the focus to the previous segment within the segmented button.\</div\> \</div\> \<div\> \<div\>\<strong\>Page Up\</strong\> or \<strong\>Home\</strong\>\</div\> \<div\>Moves the focus to the first segment within the segmented button.\</div\> \</div\> \<div\> \<div\>\<strong\>Page Down\</strong\> or \<strong\>End\</strong\>\</div\> \<div\>Moves the focus to the last segment within the segmented button.\</div\> \</div\> \<div\> \<div\>\<strong\>Spacebar\</strong\> or \<strong\>Enter/Return\</strong\>\</div\> \<div\>Selects the focused segment.\</div\> \</div\>

<a id="usage-screen-reader-support"></a>

### Screen reader support

For additional details on screen reader support and Accessible Rich Internet Applications (ARIA), see [UI5 Screen Reader Support](https://ui5.sap.com/#/topic/33fae3482358438e93daea5232527093) and [WAI-ARIA Authoring](https://www.w3.org/TR/wai-aria-1.2/).

<a id="usage-content"></a>

## Content

<a id="usage-localization"></a>

### Localization

The segmented button supports left-to-right (LTR) and right-to-left (RTL) reading directions.

![Side-by-side comparison of segmented buttons in left-to-right layout, including versions with text and icons.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/segmented-button/media_15a10c03b1ff2eb4ef4bc1df0b2c41fc1a5873ffb.png?width=750&format=png&optimize=medium)

Segmented button – left-to-right

![Side-by-side comparison of segmented buttons in right-to-left layout, including versions with text and icons.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/segmented-button/media_1f5efe818fa1fe85be8dfaf1842b227b979fdb3ce.png?width=750&format=png&optimize=medium)

Segmented button – right-to-left

<a id="usage-framework-comparison"></a>

## Framework Comparison

The table below summarizes the differences between SAPUI5 and SAP Web Components and lists the framework-specific patterns.

\<div\> \<div data-valign\="middle"\>Feature\</div\> \<div data-valign\="middle"\>SAPUI5\</div\> \<div data-valign\="middle"\>SAP Web Components\</div\> \</div\> \<div\> \<div data-valign\="middle"\> \<p\>Multiple selection mode\</p\> \<p\>See \<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Fsegmented-button%2F%23selection-modes"\>Types – Selection Modes\</a\> and \<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Fsegmented-button%2F%23multiple-selection"\>Mouse Interaction – Multiple Selection\</a\>.\</p\> \</div\> \<div data-valign\="middle"\>Not аvailable\</div\> \<div data-valign\="middle"\>Available\</div\> \</div\>

<a id="usage-related-links"></a>

## Related Links

<a id="usage-guidelines-1"></a>

#### Guidelines

**Components**\
[Button](button.md#page-top)

<a id="usage-implementation-1"></a>

#### Implementation

**SAPUI5**\
[Segmented button](https://ui5.sap.com/#/entity/sap.m.SegmentedButton) (samples)\
[Segmented Button](https://ui5.sap.com/#/api/sap.m.SegmentedButton) (API reference)

**UI5 Web Components**\
[Segmented Button](https://ui5.github.io/webcomponents/components/SegmentedButton/)

<a id="usage-ui-kit-figma"></a>

#### UI Kit (Figma)

[SAP Fiori for Web UI Kit](https://www.figma.com/community/file/1494295794601744471/sap-fiori-for-web-ui-kit) / Segmented Button

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/segmented-button/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/segmented-button": {"": "page-top", "segmented-button": "page-top", "usage": "tab-usage", "intro": "usage-intro", "component-availability": "usage-component-availability", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "display-types": "usage-display-types", "selection-modes": "usage-selection-modes", "states": "usage-states", "component-states": "usage-component-states", "interaction-states": "usage-interaction-states", "regular-states": "usage-regular-states", "hover-states": "usage-hover-states", "down-state": "usage-down-state", "focus-state": "usage-focus-state", "behavior-and-interaction": "usage-behavior-and-interaction", "mouse-interaction": "usage-mouse-interaction", "single-selection": "usage-single-selection", "multiple-selection-badge-info-large-_-sap-web-components-only": "usage-multiple-selection-badge-info-large-_-sap-web-components-only", "selection-cancellation": "usage-selection-cancellation", "touch-interaction": "usage-touch-interaction", "tooltips": "usage-tooltips", "responsiveness": "usage-responsiveness", "accessibility": "usage-accessibility", "keyboard-navigation": "usage-keyboard-navigation", "screen-reader-support": "usage-screen-reader-support", "content": "usage-content", "localization": "usage-localization", "framework-comparison": "usage-framework-comparison", "related-links": "usage-related-links", "guidelines-1": "usage-guidelines-1", "implementation-1": "usage-implementation-1", "ui-kit-figma": "usage-ui-kit-figma"}, "/design-system/fiori-design-web/v1-154/ui-elements/segmented-button/usage": {"": "tab-usage", "intro": "usage-intro", "component-availability": "usage-component-availability", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "display-types": "usage-display-types", "selection-modes": "usage-selection-modes", "states": "usage-states", "component-states": "usage-component-states", "interaction-states": "usage-interaction-states", "regular-states": "usage-regular-states", "hover-states": "usage-hover-states", "down-state": "usage-down-state", "focus-state": "usage-focus-state", "behavior-and-interaction": "usage-behavior-and-interaction", "mouse-interaction": "usage-mouse-interaction", "single-selection": "usage-single-selection", "multiple-selection-badge-info-large-_-sap-web-components-only": "usage-multiple-selection-badge-info-large-_-sap-web-components-only", "selection-cancellation": "usage-selection-cancellation", "touch-interaction": "usage-touch-interaction", "tooltips": "usage-tooltips", "responsiveness": "usage-responsiveness", "accessibility": "usage-accessibility", "keyboard-navigation": "usage-keyboard-navigation", "screen-reader-support": "usage-screen-reader-support", "content": "usage-content", "localization": "usage-localization", "framework-comparison": "usage-framework-comparison", "related-links": "usage-related-links", "guidelines-1": "usage-guidelines-1", "implementation-1": "usage-implementation-1", "ui-kit-figma": "usage-ui-kit-figma"}} -->
