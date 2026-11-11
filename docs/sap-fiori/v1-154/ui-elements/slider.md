# Slider

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/slider)

A slider is a component that enables the user to adjust single values within a specified numerical range.

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/slider/usage)

This guideline now covers both SAPUI5 and SAP Web Components. [Learn more](../discover/get-started/ui-elements-sap-design-system.md#page-transition-to-unified-component-guidelines).

Information

Icon

false

<a id="usage-intro"></a>

## Intro

The slider lets users select a value within a predefined numeric or non-numeric interval by dragging a handle along a track.

![Slider with handle on track for selecting a value within a predefined range.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/slider/media_1f601a55be91b62963251f0deb97ca3d7e2cf6caf.png?width=750&format=png&optimize=medium)

Slider component

<a id="usage-component-availability"></a>

### Component availability

The component is available in the following libraries:

\<div\> \<div data-valign\="middle"\>Library\</div\> \<div data-valign\="middle"\>Technical Name\</div\> \<div data-valign\="middle"\>Identifier\</div\> \</div\> \<div\> \<div data-valign\="middle"\>SAPUI5 Demo Kit\</div\> \<div\>\<a href\="https%3A%2F%2Fui5.sap.com%2F%23%2Fentity%2Fsap.m.Slider"\>sap.m.Slider\</a\>\</div\> \<div data-valign\="middle"\>:badge, info, large, \_, SAPUI5:\</div\> \</div\> \<div\> \<div data-valign\="middle"\>SAP Web Components\</div\> \<div data-valign\="middle"\>\<a href\="https%3A%2F%2Fui5.github.io%2Fwebcomponents%2Fcomponents%2FSlider%2F"\>ui5-slider\</a\>\</div\> \<div data-valign\="middle"\>:badge, info, large, \_, SAP Web Components:\</div\> \</div\> \<div\> \<div data-valign\="middle"\>SAP Fiori for Web UI Kit (Figma)\</div\> \<div data-valign\="middle"\>\<a href\="https%3A%2F%2Fwww.figma.com%2Fcommunity%2Ffile%2F1494295794601744471"\>Slider\</a\>\</div\> \<div data-valign\="middle"\>:badge, info, large, \_, Figma:\</div\> \</div\>

<a id="usage-when-to-use"></a>

## When to Use

**Do**

Use the slider to:

- Adjust a value along a continuous or gradual range.
- Handle values that change smoothly, such as volume or brightness.
- Allow people to make quick adjustments without typing.
- Provide immediate visual feedback as the handle moves.

**Don't**

Don’t use the slider to:

- Make specific choices, such as selecting a category or an item from a list. Consider using [radio buttons](radio-button.md#page-top) or [checklists](checkbox.md#page-top) instead.
- Make selections without full accessibility support. Ensure keyboard interaction, visible value indicators, and clear min and max labels. Alternatively, use [dropdowns](select.md#page-top) or [input fields](input-field.md#page-top).
- Make selections when space is limited. On small screens, sliders can take up too much room. Consider using smaller [input](input-field.md#page-top) options when the screen is crowded.

toptip

- Always label the slider to indicate what the selected value represents.
- When using custom sliders, keep labels short and meaningful to maintain a clear, easy-to-read, and visually balanced descriptive scale.
- Use steps that match the required precision. Smaller steps help users choose more exact values when necessary.
- If relevant, display the unit of measurement next to or inside the slider or its related input field (for example, %, kg, or °C).
- Display the current value near the slider or in a connected input field to enhance clarity and ease of use.

<a id="usage-anatomy"></a>

## Anatomy

1. **Start point:** Minimum value of the slider range.
2. **Track (active or inactive):** Shows the slider range. The active track extends from the start point to the current value, and the inactive track covers the remainder of the range.
3. **Value indicator (optional):** Displays the current value and can switch to an input field for direct editing.
4. **Tick marks (optional):** Represent the value steps. Each tick mark corresponds to a selectable value.
5. **End point:** Maximum value of the slider range.
6. **Labels (optional):** Display the values for selected tick marks along the slider.
7. **Slider handle:** Draggable grip used to select a value.

![Anatomy of a slider with numbered pointers referencing its different elements: start point, track, value indicator, tick marks, end point, labels, and slider handle.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/slider/media_105d11546210ff4b19f16650dfeef28f01decb811.png?width=750&format=png&optimize=medium)

Anatomy of a slider

<a id="usage-types"></a>

## Types

<a id="usage-basic-slider"></a>

### Basic slider

Standard slider with a handle and track for selecting a value within a defined range. It includes no additional elements, such as a value indicator or tick marks. Use when the value selection is simple, and no additional visual guidance is required.

![Basic slider with handle on a track without tick marks and labels.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/slider/media_1d21871c53c1c9e93ea271183eeeba98f2c028d70.png?width=750&format=png&optimize=medium)

Basic slider

<a id="usage-slider-without-progress-bar"></a>

### Slider without progress bar

A slider without a progress bar is useful when visual emphasis on the current value is not required.

![Slider with a handle, without progress bar and without tick marks and labels.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/slider/media_13137a5d6327210ee170c15ab978c8ac4c7c17d16.png?width=750&format=png&optimize=medium)

Slider without progress bar

<a id="usage-slider-with-value-indicator"></a>

### Slider with value indicator

The value indicator appears above the handle to show or edit the current value. Use this option when precise feedback or direct manual entry is required.

**A. Value indicator:** Displays the current value above the handle.

**B. Editable value indicator:** Displays the current value above the handle in an input field that users can edit directly.

![Two sliders with value indicators above the handles showing current value in display (A) and edit mode (B).](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/slider/media_16e752440a9672058d70d4178f5313b9fb74cc678.png?width=750&format=png&optimize=medium)

Slider with value Indicator – display and edit mode

<a id="usage-slider-with-tick-marks-and-labels"></a>

### Slider with tick marks and labels

Tick marks appear along the track to represent value steps. Labels can be added to selected tick marks to show their values. Use this variant when the range includes predefined or incremental values.

![Slider with a handle and tick marks, labels and incremental value steps.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/slider/media_1323ad3cd9f6ee3dfd0c9e9b6d6729e20c0df285f.png?width=750&format=png&optimize=medium)

Slider with tick marks and labels

<a id="usage-custom-scale-and-custom-value-indicators"></a>

### Custom scale and custom value indicators

The slider supports custom scales and value indicators, allowing descriptive labels instead of numeric values. Labels should be concise and meaningful to ensure clarity and usability. When labels are longer, the number of tick marks should be reduced to prevent visual clutter.

![Slider with custom scale using descriptive labels instead of numbers and a custom value indicator above the handle.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/slider/media_1679103489a5e1337fb8f44bd32fe4839195c85fb.png?width=750&format=png&optimize=medium)

Slider with custom scale and value indicator

hint

To use custom scales in a slider, you must map them to the floats for the slider scale.

<a id="usage-states"></a>

## States

Components change their appearance based on their state, which helps users predict outcomes and understand how to interact with them.

<a id="usage-component-states"></a>

### Component states

The slider supports two component states: enabled and disabled.

**A. Enabled:** The slider is interactive and the user can adjust the value.

**B. Disabled:** The slider is non-interactive and cannot be adjusted.

For more information, see [Component States](../foundations/interaction/states/interaction-foundations-component-states.md#page-top).

![Two sliders in different component states: enabled (A) and disabled (B), where the latter appears faded and non-interactive.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/slider/media_141af7f86791f9496bd30eb695af2924d7d1e5130.png?width=750&format=png&optimize=medium)

Slider component states

<a id="usage-interaction-states"></a>

### Interaction states

The slider has three interaction states: regular, hover, and down.

**A. Regular:** The default state for a component.

**B. Hover:** When the cursor is over the handle, it highlights to indicate it can be adjusted.

**C. Down:** Shown while the handle is pressed or being dragged.

For more information, see [Interaction States](../foundations/interaction/states/interaction-foundations-interaction-states.md#page-top).

![Three sliders in different interaction states: regular (A), hover (B), and down (C).](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/slider/media_1bf79ebb9c5fd5fb0efa19bd33699a50ba356759a.png?width=750&format=png&optimize=medium)

Slider interaction states

<a id="usage-focus-state"></a>

### Focus state

When the handle is focused, it displays a visible border with a transparent fill, so the current value remains visible beneath it.

For more information, see [Focus States](../foundations/interaction/states/interaction-foundations-focus-states.md#page-top).

![Slider in focus state displaying a visible border on the handle with a transparent fill.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/slider/media_1c128a1b8d066529457f6ccac2401026e0b53c6e0.png?width=750&format=png&optimize=medium)

Slider focus state

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

<a id="usage-dragging-the-handle-to-adjust-the-value"></a>

### Dragging the handle to adjust the value

Users can drag the handle to precisely adjust the value within a defined range. The behavior follows these steps:

**A. Default state:** The slider is in its default state. The handle is placed either at a default range value (such as 0 and 100\) or at a position defined by your application.

**B. Clicking the handle:** When a user clicks on the handle, it becomes transparent, ensuring that the current value underneath remains visible and easy to track.

**C. Dragging the handle:** The user can drag the handle along the track to adjust the value. If the value indicator is enabled, it remains visible throughout the interaction and provides real-time feedback by continuously updating as the user moves the handle.

This behavior offers direct manipulation and immediate feedback, making the slider ideal for scenarios where continuous value adjustment is necessary, such as setting a volume level, a percentage, or a specific range.

![Three-step sequence demonstrating dragging a handle on a track: default state (A), clicking handle (B), dragging it to adjust the value with real-time feedback (C).](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/slider/media_16b8c62c77724757f9500268fac86402085f37890.png?width=750&format=png&optimize=medium)

Dragging a handle to adjust a value

<a id="usage-clicking-on-the-track-to-adjust-the-value"></a>

### Clicking on the track to adjust the value

Users can also adjust a value by interacting directly with the track itself. Clicking the track moves the handle to the clicked position.

**A. Start of interaction:** The slider is in its default state, with either a predefined value or a value that was previously modified.

**B. End of interaction:** When a user clicks anywhere on the track, the component instantly repositions the handle to that clicked location. This new position then becomes the slider’s current value, and the component updates accordingly.

This functionality is ideal for scenarios where users need to make quick, approximate selections or large jumps in value, rather than fine-tuned adjustments. For example, a user might click the track to jump from 20% to 80% quickly, then drag the handle for a precise adjustment from 80% to 83%.

![Two-step sequence showing clicking on a track: default state (A), handle moves to clicked position (B).](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/slider/media_1bca5e045560cd4f06c3846f45004b0a11da51e3b.png?width=750&format=png&optimize=medium)

Clicking or tapping the track moves the handle to a new point

<a id="usage-snapping"></a>

### Snapping

The snapping mechanism in a slider is based on preconfigured step intervals. When the user drags the handle or clicks the track, the handle snaps to the nearest value according to the configured step interval. This feature helps users make accurate adjustments with ease and confidence, minimizing the likelihood of errors.

**A. Start of interaction:** As the user drags the handle to a new position, or after they click on the track, the component determines the intended value.

**B. End of interaction:** When the user releases the handle or after the click is registered, the handle automatically snaps to the nearest tick mark according to the component’s configured step interval. Simultaneously, the value indicator updates accordingly.

This snapping functionality is ideal for scenarios where continuous, free-form value selection is not desired. For example, you might use snapping to select quantities in whole numbers, adjust time intervals in 15-minute increments, or set percentages with specific jumps like 25%, 50%, 75%, and 100%. It reduces user error by only allowing valid selections and provides immediate visual confirmation of the chosen increment.

![Two-step sequence demonstrating snapping: dragging handle (A) and releasing it to snap to the nearest tick mark (B) on the track.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/slider/media_1220383170f6763964f87d758fcc177a7999611b5.png?width=750&format=png&optimize=medium)

Tick marks snapping by handle dragging

<a id="usage-editable-value-indicator"></a>

### Editable value indicator

If the value indicator is editable, it switches to an input field, so the user can type a specific value instead of dragging the handle.

**A. Start of interaction:** The component allows the user to directly click on the value indicator, which then transforms into an input field. The user types a new value and then presses the **Enter** key to confirm their input.

**B. End of interaction:** The handle moves to its new position, and the value indicator updates accordingly.

This functionality provides flexibility. It’s ideal for scenarios where numeric precision is crucial, or when users find typing more efficient than visual adjustment.

![Two-step sequence demonstrating editable value indicators: click to transform the value indicator to an input field, enter a new value (A) and confirm (hit Enter) to move the handle (B) to its new position.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/slider/media_17494f4802e899d53d5d53eecfefb6039070395b9.png?width=750&format=png&optimize=medium)

Editing a value using the value indicator

<a id="usage-responsiveness"></a>

## Responsiveness

By default, the slider takes the width of its parent container. It supports both [cozy and compact](../foundations/visual/cozy-compact.md#page-top) form factors.

<a id="usage-tick-marks-and-labels"></a>

### Tick marks and labels

When space becomes limited, the slider hides labels and tick marks to prevent overlap. The first and last labels always remain visible.

**A. Original size:** All tick marks and labels are visible.

**B. Reduced size:** Some tick marks and labels are visible.

**C. Further reduced size:** Only a few tick marks and labels remain visible.

Tick marks and labels hidden progressively as space decreases

![Three different sliders in different sizes showing all tick marks and labels (A), some tick marks (B) and only the start and end points (C) on the track to demonstrate how tick marks and labels get hidden to prevent overlap.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/slider/media_108b269826baba5954c556c784181a647795bfb76.png?width=750&format=png&optimize=medium)

<a id="usage-accessibility"></a>

## Accessibility

SAP follows international standards, such as WCAG and WAI-ARIA, and strives to make our business solutions accessible and inclusive.

For more information, see [Accessibility in SAP Fiori](https://www.sap.com/design-system/fiori-design-web/discover/sap-design-system/product-standards/accessibility-in-sap-fiori) and the [Accessibility Design Tools Handbook](https://www.sap.com/documents/2023/11/bc210d8b-977e-0010-bca6-c68f7e60039b.html).

<a id="usage-keyboard-navigation"></a>

### Keyboard navigation

The following keyboard combinations are supported by the SAPUI5 Slider component.

\<div\> \<div\>Key Combination\</div\> \<div\>What It Does\</div\> \</div\> \<div\> \<div\>\<strong\>Tab\</strong\>\</div\> \<div\>Moves the focus to the handle.\</div\> \</div\> \<div\> \<div\>\<strong\>Shift \+ Tab\</strong\>\</div\> \<div\>Backward navigation.\</div\> \</div\> \<div\> \<div\>\<strong\>Right Arrow or Up Arrow / \+\</strong\>\</div\> \<div\>If the focus is the handle, its value is increased by one unit.\</div\> \</div\> \<div\> \<div\>\<strong\>Left Arrow or Down Arrow / -\</strong\>\</div\> \<div\>If the focus is on the handle, its value is decreased by one unit.\</div\> \</div\> \<div\> \<div\>\<strong\>Ctrl \+ Right Arrow or Ctrl \+ Up Arrow or Page Up\</strong\>\</div\> \<div\>Increases the value of the slider by a large increment. The handle moves to the right.\</div\> \</div\> \<div\> \<div\>\<strong\>Ctrl \+ Left Arrow or Ctrl \+ Down Arrow or Page Down\</strong\>\</div\> \<div\>Decreases the value of the slider by a large increment. The handle moves to the left.\</div\> \</div\> \<div\> \<div\>\<strong\>Home\</strong\>\</div\> \<div\>Sets the minimum value. The handle moves to the minimum position.\</div\> \</div\> \<div\> \<div\>\<strong\>End\</strong\>\</div\> \<div\>Sets the maximum value. The handle moves to the maximum position.\</div\> \</div\> \<div\> \<div\>\<strong\>Esc\</strong\>\</div\> \<div\>Sets the handle back to the value which it had when it got the focus.\</div\> \</div\> \<div\> \<div\>\<strong\>F2\</strong\>\</div\> \<div\>Accesses the editable value indicator of the focused handle. The user can type the value they want to set.\</div\> \</div\>

<a id="usage-screen-reader-support"></a>

### Screen reader support

For details on screen reader support and Accessible Rich Internet Applications (ARIA), see the [UI5 Screen Reader Support](https://ui5.sap.com/#/topic/33fae3482358438e93daea5232527093) and [WAI-ARIA Authoring](https://www.w3.org/TR/wai-aria-1.2/).

<a id="usage-content"></a>

## Content

<a id="usage-wrapping-and-truncation"></a>

### Wrapping and truncation

If the content exceeds the container width, it will be truncated automatically. Define an appropriate label width to maintain clarity and avoid unnecessary truncation.

![Slider showing a truncated label when its content exceeds available width.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/slider/media_15ea8587c76d8a225aa348fadf9e3f29ea22bbd0c.png?width=750&format=png&optimize=medium)

Slider with truncating labels

<a id="usage-localization"></a>

### Localization

The slider supports both left-to-right and right-to-left layouts. In right-to-left mode, the track direction and handle movement mirror the reading flow.

![Slider in left-to-right (LTR) layout with values increasing from left to right.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/slider/media_18e50825823c4fbd14c94541d54023f945af27b31.png?width=750&format=png&optimize=medium)

Slider in left-to-right mode

![Slider in right-to-left (RTL) layout with values increasing from right to left.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/slider/media_17f03cd5b733f135d0e43eaeca190e73e43629be1.png?width=750&format=png&optimize=medium)

Slider in right-to-left mode

<a id="usage-framework-comparison"></a>

## Framework Comparison

There are no differences between SAPUI5 and SAP Web Components regarding the component's behaviors and framework-specific patterns.

<a id="usage-related-links"></a>

## Related Links

<a id="usage-guidelines-1"></a>

#### Guidelines

**Components**

[Range Slider](range-slider.md#page-top)\
[Input Field](input-field.md#page-top)

<a id="usage-implementation-1"></a>

#### Implementation

**SAPUI5**

[Slider](https://ui5.sap.com/#/entity/sap.m.Slider) (samples)\
[Slider](https://ui5.sap.com/#/api/sap.m.Slider) (API reference)

**UI5 Web Components**

[Slider](https://ui5.github.io/webcomponents/components/Slider/)

<a id="usage-ui-kit-figma"></a>

#### UI Kit (Figma)

[SAP Fiori for Web UI Kit](https://www.figma.com/community/file/1494295794601744471) / Slider

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/slider/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/slider": {"": "page-top", "slider": "page-top", "usage": "tab-usage", "intro": "usage-intro", "component-availability": "usage-component-availability", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "basic-slider": "usage-basic-slider", "slider-without-progress-bar": "usage-slider-without-progress-bar", "slider-with-value-indicator": "usage-slider-with-value-indicator", "slider-with-tick-marks-and-labels": "usage-slider-with-tick-marks-and-labels", "custom-scale-and-custom-value-indicators": "usage-custom-scale-and-custom-value-indicators", "states": "usage-states", "component-states": "usage-component-states", "interaction-states": "usage-interaction-states", "focus-state": "usage-focus-state", "behavior-and-interaction": "usage-behavior-and-interaction", "dragging-the-handle-to-adjust-the-value": "usage-dragging-the-handle-to-adjust-the-value", "clicking-on-the-track-to-adjust-the-value": "usage-clicking-on-the-track-to-adjust-the-value", "snapping": "usage-snapping", "editable-value-indicator": "usage-editable-value-indicator", "responsiveness": "usage-responsiveness", "tick-marks-and-labels": "usage-tick-marks-and-labels", "accessibility": "usage-accessibility", "keyboard-navigation": "usage-keyboard-navigation", "screen-reader-support": "usage-screen-reader-support", "content": "usage-content", "wrapping-and-truncation": "usage-wrapping-and-truncation", "localization": "usage-localization", "framework-comparison": "usage-framework-comparison", "related-links": "usage-related-links", "guidelines-1": "usage-guidelines-1", "implementation-1": "usage-implementation-1", "ui-kit-figma": "usage-ui-kit-figma"}, "/design-system/fiori-design-web/v1-154/ui-elements/slider/usage": {"": "tab-usage", "intro": "usage-intro", "component-availability": "usage-component-availability", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "basic-slider": "usage-basic-slider", "slider-without-progress-bar": "usage-slider-without-progress-bar", "slider-with-value-indicator": "usage-slider-with-value-indicator", "slider-with-tick-marks-and-labels": "usage-slider-with-tick-marks-and-labels", "custom-scale-and-custom-value-indicators": "usage-custom-scale-and-custom-value-indicators", "states": "usage-states", "component-states": "usage-component-states", "interaction-states": "usage-interaction-states", "focus-state": "usage-focus-state", "behavior-and-interaction": "usage-behavior-and-interaction", "dragging-the-handle-to-adjust-the-value": "usage-dragging-the-handle-to-adjust-the-value", "clicking-on-the-track-to-adjust-the-value": "usage-clicking-on-the-track-to-adjust-the-value", "snapping": "usage-snapping", "editable-value-indicator": "usage-editable-value-indicator", "responsiveness": "usage-responsiveness", "tick-marks-and-labels": "usage-tick-marks-and-labels", "accessibility": "usage-accessibility", "keyboard-navigation": "usage-keyboard-navigation", "screen-reader-support": "usage-screen-reader-support", "content": "usage-content", "wrapping-and-truncation": "usage-wrapping-and-truncation", "localization": "usage-localization", "framework-comparison": "usage-framework-comparison", "related-links": "usage-related-links", "guidelines-1": "usage-guidelines-1", "implementation-1": "usage-implementation-1", "ui-kit-figma": "usage-ui-kit-figma"}} -->
