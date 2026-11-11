# Color Picker

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/color-picker)

The color picker is a UI component used to select colors using different input methods.

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/color-picker/usage)

This guideline now covers both SAPUI5 and SAP Web Components. [Learn more](../discover/get-started/ui-elements-sap-design-system.md#page-transition-to-unified-component-guidelines).

Information

Icon

false

<a id="usage-intro"></a>

## Intro

The color picker is a UI component used to select colors using different input methods.

![Color picker with a rectangular gradient ranging from black through shades of blue to white, a horizontal color spectrum beneath it, and Hex and RGBA input fields.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/color-picker/media_1fd35da547762099fe11746576ce877c794051e60.png?width=750&format=png&optimize=medium)

Color picker

<a id="usage-component-availability"></a>

### Component availability

The color picker component is available in the following libraries:

\<div\> \<div data-valign\="middle"\>Library\</div\> \<div data-valign\="middle"\>Technical Name\</div\> \<div data-valign\="middle"\>Identifier\</div\> \</div\> \<div\> \<div data-valign\="middle"\>SAPUI5 Demo Kit\</div\> \<div\>\<a href\="https%3A%2F%2Fui5.sap.com%2F%23%2Fentity%2Fsap.ui.unified.ColorPicker"\>sap.ui.unified.ColorPicker\</a\>\</div\> \<div data-valign\="middle"\>:badge, info, large, \_, SAPUI5:\</div\> \</div\> \<div\> \<div data-valign\="middle"\>SAP Web Components\</div\> \<div data-valign\="middle"\>\<a href\="https%3A%2F%2Fui5.github.io%2Fwebcomponents%2Fcomponents%2FColorPicker%2F"\>ui5-color-picker\</a\>\</div\> \<div data-valign\="middle"\>:badge, info, large, \_, SAP Web Components:\</div\> \</div\> \<div\> \<div data-valign\="middle"\>SAP Fiori for Web UI Kit (Figma)\</div\> \<div data-valign\="middle"\>\<a href\="https%3A%2F%2Fwww.figma.com%2Fcommunity%2Ffile%2F1494295794601744471"\>Color Picker\</a\>\</div\> \<div data-valign\="middle"\>:badge, info, large, \_, Figma:\</div\> \</div\>

The guideline covers the color picker component. For other color picker types, see the [Color Pickers Overview](../foundations/best-practices/ui-elements/color-pickers-overview.md#page-top).

<a id="usage-when-to-use"></a>

## When to Use

**Do**

Use the color picker to:

- Select any color freely.

**Don't**

Don’t use the color picker to:

- Select a color from a predefined set. Use the [color palette](color-palette.md#page-top) instead.
- Select a color from a predefined set, with an option to define custom colors. Use the [color palette popover](color-palette-popover.md#page-top) instead.

toptip

- Use the default color picker to offer full color customization, including RGBA and HSLA inputs and alpha channel for transparency.
- Use the simplified color picker to provide a focused color selection experience.
- The component adjusts values that exceed or fall below allowed HSLA or RGBA ranges.
- Provide a tooltip for each swatch item in the color picker.
- Place the color picker in a responsive container to support different screen sizes.

<a id="usage-anatomy"></a>

## Anatomy

The color picker consists of the following elements:

1. **Color picker container:** Sets lightness and saturation.
2. **Color picker circle:** Selects a color.
3. **Hue slider:** Adjusts the hue.
4. **Transparency slider:** Adjusts the transparency (“alpha channel”).
5. **Hex input:** Sets the color using a hexadecimal value.
6. **Color mode switching button:** Switches between RGBA and HSLA mode.
7. **Color mode panel:** Displays HSLA, RGBA, or both input sets.
8. **Comparison color fields:** Display the current and selected colors .

![Color picker with eight numbered callouts pointing to elements of the color gradient, color spectrum, and HEX and RGBA input fields.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/color-picker/media_1bafa186a7cd0fe0f143e7cb01105df98c9ff6cbc.png?width=750&format=png&optimize=medium)

Color picker anatomy

<a id="usage-types"></a>

## Types

<a id="usage-default-color-picker"></a>

### Default color picker

The default color picker supports full color customization, including transparency through the alpha channel. It provides two sets of input controls:

**A:** Red / Green / Blue / Alpha (RGBA)\
**B:** Hue / Saturation / Lightness / Alpha (HSLA)

Users can toggle between RGBA and HSLA input modes based on task requirements. Use this type for advanced scenarios that require precise color and transparency control.

![Two color pickers labeled A and B: (A) input fields labeled R, G, B, and A, and (B) input fields labeled H, S, L, and A.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/color-picker/media_1dba9518bb0d480ff63ce9495c3b2323b8d67b94e.png?width=750&format=png&optimize=medium)

Default color picker

<a id="usage-simplified-color-picker"></a>

### Simplified color picker

The simplified color picker supports hue, saturation, and lightness, without an alpha channel.

Displays the current and selected colors for comparison. Supports text input for hex values only. Use this component for scenarios that require a focused color selection experience without RGBA or advanced input options.

![Color picker with a rectangular color gradient at the top, a horizontal color spectrum beneath it, a color preview swatch in the bottom-left corner, and a Hex input field on the right.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/color-picker/media_126e3b2dee1cdc92bb9978b9b82649dc83d44218d.png?width=750&format=png&optimize=medium)

Simplified color picker

<a id="usage-states"></a>

## States

<a id="usage-component-states"></a>

### Component states

The color picker has only one component state: enabled.

**Enabled:** Displays the interactive state for color selection.

![Color picker displaying a blue color gradient at the top, a horizontal color spectrum beneath it, a color preview swatch in the bottom-left corner, and Hex and RGBA input fields on the right.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/color-picker/media_11e0241871815d5127615f022236687adc86cc9b9.png?width=750&format=png&optimize=medium)

Component state

For more information, see [Component States](../foundations/interaction/states/interaction-foundations-component-states.md#page-top).

<a id="usage-interaction-states"></a>

### Interaction states

<a id="usage-slider-interaction-states"></a>

#### Slider interaction states

The slider has two interaction states: regular and hover.

**A. Regular:** Displays the default state of the slider.\
**B. Hover:** Displays the hover state when the cursor is over the slider.

![Color picker with callout A pointing to the color gradient at the top and callout B pointing to the horizontal color spectrum beneath it.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/color-picker/media_10ff776bfe6c2afb1d48a1a70f94f85b4a73c86b1.png?width=750&format=png&optimize=medium)

Slider interaction states

<a id="usage-color-mode-switching-button-interaction-states"></a>

#### Color mode switching button interaction states

The color mode switching button has three interaction states: regular, hover, and down.

**A. Regular:** Displays the default state.\
**B. Hover:** Displays the hover state when the cursor is over an enabled button.\
**C. Down:** Displays the down state while the button is being pressed.

![Three color pickers labeled A, B, and C, each displaying a blue color gradient, a horizontal color spectrum, and RGBA input fields. Callouts A, B, and C point to the up and down arrow controls beside the alpha input field: (A) without a border, (B) with a gray background and border, and (C) with a white background and blue border.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/color-picker/media_13a39edab857b3d68176c043aac0cccd822ce3c07.png?width=750&format=png&optimize=medium)

"Color mode switching button” interaction states

For more information, see [Interaction States](../foundations/interaction/states/interaction-foundations-interaction-states.md#page-top).

<a id="usage-focus-states"></a>

### Focus states

The focus state indicates which element is active, helping keyboard and assistive technology users follow the interaction.

**Focus** appears as an additional border around the slider handle.

![Color picker displaying a blue color gradient at the top, a horizontal color spectrum beneath it, a transparency slider with its handle outlined by a pink circle, a color preview swatch in the bottom-left corner, and Hex and RGBA input fields on the right.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/color-picker/media_1aa4f05a79b04c8de8441ceb951c8359c653add94.png?width=750&format=png&optimize=medium)

Focus state

For more information, see [Focus States](../foundations/interaction/states/interaction-foundations-focus-states.md#page-top).

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

<a id="usage-mouse-interaction"></a>

### Mouse interaction

<a id="usage-picking-a-color-in-the-color-picker-box"></a>

#### Picking a color in the color picker box

**A:** If no color is selected, white is used as the default color. The hex always contains a value and cannot remain empty.\
**B:** To select a different color, the user drags the color picker circle to the desired position.\
**C:** When the user drags the color picker circle, the hex code, RGBA values, and comparison color fields update in real time to reflect the current color selection.

![Three color pickers labeled A, B, and C: (A) a blue color gradient with Hex value #ffffff and a cursor to its right, (B) the same gradient with the cursor pointing to its bottom-right corner, and (C) a light blue gradient with Hex value #bed8ed and the cursor pointing to its upper-right area.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/color-picker/media_1a94dede7160c828ef53de1714688a14c4a9839b6.png?width=750&format=png&optimize=medium)

Picking a color with the color picker circle

<a id="usage-setting-a-different-transparency"></a>

#### Setting a different transparency

**A:** The transparency slider is set to 100%. The user can drag the slider horizontally to decrease transparency.\
**B:** Decreasing transparency updates the alpha value (for example, to 0.5) and the comparison color fields.

![Two color pickers labeled A and B: (A) a light blue color with alpha value 1, and (B) the same color with alpha value 0.5.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/color-picker/media_17301027739b7b169504f6d5fa133a90f56de96f8.png?width=750&format=png&optimize=medium)

Changing the transparency

<a id="usage-setting-a-different-hue"></a>

#### Setting a different hue

**A:** The hue slider starts at red. The user can drag the slider horizontally to adjust the hue.\
**B:** The hex code, RGBA values, and comparison color fields update accordingly.

![Two color pickers labeled A and B: (A) a pink-toned gradient with Hex value #eac3c0, and (B) a blue-toned gradient with Hex value #bed8ed.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/color-picker/media_18ff2a12935be7a734870918b405ea5ae3a1147df.png?width=750&format=png&optimize=medium)

Changing the hue

<a id="usage-changing-the-color-mode-panel"></a>

#### Changing the color mode panel

**A:** The current color mode is set to RGBA.\
**B:** Hovering over the color mode switching button displays the hover state.

![Two color pickers labeled A and B, both displaying Hex value #38b7fa and RGBA values 201, 95, 60, and 0.3, with (B) showing a cursor over the up and down arrow controls beside the alpha input field.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/color-picker/media_176bb01df0ffcd05f7ee1b4ba534fc57b4bc259cd.png?width=750&format=png&optimize=medium)

Moving the cursor over the color mode switching button

**C:** Clicking the color mode switching button applies down and focus states and initiates the switch to HSLA.\
**D:** Releasing the pointer keeps the down state and and completes the mode switch from RGBA to HSLA.

![Two color pickers labeled C and D: (C) input fields labeled R, G, B, and A, with a cursor pointing to the up and down arrow controls beside the alpha input field and a mouse icon; (D) input fields labeled H, S, L, and A.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/color-picker/media_14ea01253662b0ee3ba8bf6863143a57d6f3622cf.png?width=750&format=png&optimize=medium)

Changing the color mode from RGBA to HSLA

<a id="usage-interacting-with-the-rgba-inputs-maximum-valid-value"></a>

#### Interacting with the RGBA inputs maximum valid value

Users can also select colors by entering values directly into the HSLA, RGBA, or hex inputs. Entering a value above the allowed range automatically adjusts it to the maximum valid value.

**A:** Displays the open color picker with current RGBA and hex values.\
**B:** When hovered over, the green (G) input field receives a hover state.

![Two color pickers labeled A and B, both displaying a light blue gradient with Hex value #bed8ed and RGBA values 190, 216, 237, and 1\. In B, the cursor is positioned over the G input field, which is outlined with a blue border, with a mouse icon below it.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/color-picker/media_1375e80afa104186d954bdc59a3fdaa1e013d0d11.png?width=750&format=png&optimize=medium)

Hovering over the green (G) input field

**C:** Double-tapping the green (G) input field applies the active state for quick editing.\
**D:** Entering a value of 300 exceeds the maximum value of 255\.\
**E:** Upon confirming the entry, the system automatically corrects the value to 255 and updates the hex code, RGBA values, and comparison color fields.

![Three color pickers labeled C, D, and E: (C) RGBA values 190, 216, 237, and 1, (D) the green value changed to 300, and (E) the green value displayed as 255\.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/color-picker/media_12d5e27fd554140e57fea57156cc9a349a49c3b37.png?width=750&format=png&optimize=medium)

Changing the value of the green (G) input field

<a id="usage-interacting-with-the-rgba-inputs-minimum-valid-value"></a>

#### Interacting with the RGBA inputs minimum valid value

When entering a value less than 0 in the HSLA or RGBA input fields, the component automatically adjusts the value to 0\.

<a id="usage-interacting-with-the-hsla-inputs-maximum-and-minimum-valid-value"></a>

#### Interacting with the HSLA inputs maximum and minimum valid value

When entering a value greater than 360 or lower than 0 (the allowed HSLA inputs value), the component automatically adjusts the value to the allowed one.

<a id="usage-touch-interaction"></a>

### Touch interaction

On touch devices, the behavior matches mouse interaction without the hover state. Users can interact via one finger tap and drag gestures.

For more information, see [Gestures](../foundations/interaction/gestures.md#page-top).

<a id="usage-tooltip"></a>

### Tooltip

Provide a tooltip for each swatch item.

![Color picker with hand cursors positioned above tooltips labeled Hue, Alpha, Hex, New Color, Current Color, and Change Color Mode.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/color-picker/media_16c0e6e48c407c3de12f05f5f68743aeccfae0431.png?width=750&format=png&optimize=medium)

Color picker tooltips

For more information, see [Using Tooltips](../foundations/best-practices/ui-elements/using-tooltips.md#page-top).

<a id="usage-responsiveness"></a>

## Responsiveness

The color picker supports cozy and compact content densities.

![Two color pickers labeled A and B: (A) a compact layout with a color gradient, spectrum, and input fields, and (B) a wider layout with the same elements.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/color-picker/media_104cc6179fe0266cf311b2957ba1c72f1c9c2af33.png?width=750&format=png&optimize=medium)

Compact (A) and cozy (B) content densities

The color picker does not adapt responsively. Place it in a responsive container to support different screen sizes.

For more information, see [Content Density](../foundations/visual/cozy-compact.md#page-top).

On mobile devices, the color picker appears as a full-screen [dialog](dialog.md#page-top).

![Color Picker dialog with a blue color gradient at the top, a horizontal color spectrum and transparency slider beneath it, a vertical color preview swatch on the right, four numeric input fields showing 201, 95%, 60%, and 0.33, and OK and Cancel buttons at the bottom.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/color-picker/media_1ef51ca69be1b42ece97f34d430efece1802eecd4.png?width=750&format=png&optimize=medium)

Color picker on mobile screen

<a id="usage-accessibility"></a>

## Accessibility

SAP follows international standards, such as WCAG and WAI-ARIA, and strives to make our business solutions accessible and inclusive.

For more information, see [Accessibility in SAP Fiori](https://www.sap.com/design-system/fiori-design-web/discover/sap-design-system/product-standards/accessibility-in-sap-fiori) and the [Accessibility Design Tools Handbook](https://www.sap.com/documents/2023/11/bc210d8b-977e-0010-bca6-c68f7e60039b.html).

<a id="usage-keyboard-navigation"></a>

### Keyboard navigation

The following keyboard combinations are supported by the color picker component.

\<div\> \<div\>Key Combination\</div\> \<div\>What it Does\</div\> \</div\> \<div\> \<div\>\<strong\>Tab\</strong\>\</div\> \<div\>Moves focus to the next focusable UI element.\</div\> \</div\> \<div\> \<div\>\<strong\>Shift \+ Tab\</strong\>\</div\> \<div\>Backwards navigation.\</div\> \</div\> \<div\> \<div\>\<strong\>Right Arrow\</strong\> or\<br\>\<strong\>Up Arrow\</strong\>\</div\> \<div\>If focus is on the slider, increases slider value by one step.\</div\> \</div\> \<div\> \<div\>\<strong\>Left Arrow or\</strong\>\<br\>\<strong\>Down Arrow\</strong\>\</div\> \<div\>If focus is on the slider, decreases slider value by one step.\</div\> \</div\> \<div\> \<div\>\<strong\>Space\</strong\>\</div\> \<div\>If the focus is on the *Color Mode Switching* button by pressing *Enter* the mode changes.\</div\> \</div\> \<div\> \<div\>\<strong\>Enter\</strong\>\</div\> \<div\>On key down: same as "Space".\</div\> \</div\> \<div\> \<div\>\<strong\>Home\</strong\>\</div\> \<div\>If the focus is on the handle of a horizontal slider, pressing *Home* sets slider to its minimum value.\</div\> \</div\> \<div\> \<div\>\<strong\>End\</strong\>\</div\> \<div\>If the focus is on the handle of a horizontal slider, pressing *End* sets slider to its maximum value.\</div\> \</div\> \<div\> \<div\>\<strong\>Page Up\</strong\>\</div\> \<div\>If the focus is on the handle of a horizontal slider, pressing *Page Up* increases slider value multiple steps. In this slider, jumps 36 steps.\</div\> \</div\> \<div\> \<div\>\<strong\>Page Down\</strong\>\</div\> \<div\>If the focus is on the handle of a horizontal slider, pressing *Page Down* decreases slider value multiple steps. In this slider, jumps 36 steps.\</div\> \</div\>

<a id="usage-screen-reader-support"></a>

### Screen reader support

For additional details on screen reader support and Accessible Rich Internet Applications (ARIA), see [UI5 Screen Reader Support](https://ui5.sap.com/#/topic/33fae3482358438e93daea5232527093) and [WAI-ARIA Authoring](https://www.w3.org/TR/wai-aria-1.2/).

<a id="usage-framework-comparison"></a>

## Framework Comparison

There are no differences between SAPUI5 and SAP Web Components regarding thе component's behaviors and framework-specific patterns.

<a id="usage-related-links"></a>

## Related Links

<a id="usage-guidelines-1"></a>

#### Guidelines

**Components**\
[Color Palette](color-palette.md#page-top)\
[Color Palette Popover](color-palette-popover.md#page-top)

<a id="usage-implementation-1"></a>

#### Implementation

**SAPUI5**\
[Color Picker](https://ui5.sap.com/#/entity/sap.ui.unified.ColorPicker) (samples)\
[Color Picker](https://ui5.sap.com/#/api/sap.ui.unified.ColorPicker) (API reference)

**UI5 Web Components**\
[Color Picker](https://ui5.github.io/webcomponents/components/ColorPicker/)

<a id="usage-ui-kit-figma"></a>

#### UI Kit (Figma)

[SAP Fiori for Web UI Kit](https://www.figma.com/community/file/1494295794601744471/sap-fiori-for-web-ui-kit) / Color Picker

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/color-picker/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/color-picker": {"": "page-top", "color-picker": "page-top", "usage": "tab-usage", "intro": "usage-intro", "component-availability": "usage-component-availability", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "default-color-picker": "usage-default-color-picker", "simplified-color-picker": "usage-simplified-color-picker", "states": "usage-states", "component-states": "usage-component-states", "interaction-states": "usage-interaction-states", "slider-interaction-states": "usage-slider-interaction-states", "color-mode-switching-button-interaction-states": "usage-color-mode-switching-button-interaction-states", "focus-states": "usage-focus-states", "behavior-and-interaction": "usage-behavior-and-interaction", "mouse-interaction": "usage-mouse-interaction", "picking-a-color-in-the-color-picker-box": "usage-picking-a-color-in-the-color-picker-box", "setting-a-different-transparency": "usage-setting-a-different-transparency", "setting-a-different-hue": "usage-setting-a-different-hue", "changing-the-color-mode-panel": "usage-changing-the-color-mode-panel", "interacting-with-the-rgba-inputs-maximum-valid-value": "usage-interacting-with-the-rgba-inputs-maximum-valid-value", "interacting-with-the-rgba-inputs-minimum-valid-value": "usage-interacting-with-the-rgba-inputs-minimum-valid-value", "interacting-with-the-hsla-inputs-maximum-and-minimum-valid-value": "usage-interacting-with-the-hsla-inputs-maximum-and-minimum-valid-value", "touch-interaction": "usage-touch-interaction", "tooltip": "usage-tooltip", "responsiveness": "usage-responsiveness", "accessibility": "usage-accessibility", "keyboard-navigation": "usage-keyboard-navigation", "screen-reader-support": "usage-screen-reader-support", "framework-comparison": "usage-framework-comparison", "related-links": "usage-related-links", "guidelines-1": "usage-guidelines-1", "implementation-1": "usage-implementation-1", "ui-kit-figma": "usage-ui-kit-figma"}, "/design-system/fiori-design-web/v1-154/ui-elements/color-picker/usage": {"": "tab-usage", "intro": "usage-intro", "component-availability": "usage-component-availability", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "default-color-picker": "usage-default-color-picker", "simplified-color-picker": "usage-simplified-color-picker", "states": "usage-states", "component-states": "usage-component-states", "interaction-states": "usage-interaction-states", "slider-interaction-states": "usage-slider-interaction-states", "color-mode-switching-button-interaction-states": "usage-color-mode-switching-button-interaction-states", "focus-states": "usage-focus-states", "behavior-and-interaction": "usage-behavior-and-interaction", "mouse-interaction": "usage-mouse-interaction", "picking-a-color-in-the-color-picker-box": "usage-picking-a-color-in-the-color-picker-box", "setting-a-different-transparency": "usage-setting-a-different-transparency", "setting-a-different-hue": "usage-setting-a-different-hue", "changing-the-color-mode-panel": "usage-changing-the-color-mode-panel", "interacting-with-the-rgba-inputs-maximum-valid-value": "usage-interacting-with-the-rgba-inputs-maximum-valid-value", "interacting-with-the-rgba-inputs-minimum-valid-value": "usage-interacting-with-the-rgba-inputs-minimum-valid-value", "interacting-with-the-hsla-inputs-maximum-and-minimum-valid-value": "usage-interacting-with-the-hsla-inputs-maximum-and-minimum-valid-value", "touch-interaction": "usage-touch-interaction", "tooltip": "usage-tooltip", "responsiveness": "usage-responsiveness", "accessibility": "usage-accessibility", "keyboard-navigation": "usage-keyboard-navigation", "screen-reader-support": "usage-screen-reader-support", "framework-comparison": "usage-framework-comparison", "related-links": "usage-related-links", "guidelines-1": "usage-guidelines-1", "implementation-1": "usage-implementation-1", "ui-kit-figma": "usage-ui-kit-figma"}} -->
