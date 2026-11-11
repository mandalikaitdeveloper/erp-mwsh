# Color Palette Popover

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/color-palette-popover)

The color palette popover encapsulates the color palette and the color picker within a popover.

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/color-palette-popover/usage)

This guideline now covers both SAPUI5 and SAP Web Components. [Learn more](../discover/get-started/ui-elements-sap-design-system.md#page-transition-to-unified-component-guidelines).

Information

Icon

false

<a id="usage-intro"></a>

## Intro

The color palette popover is a UI component that contains the [color palette](color-palette.md#page-top) and the [color picker](color-picker.md#page-top) within a [popover](popover.md#page-top). Use it to provide color selection in [toolbars](toolbar-overview.md#page-top) (for example, triggered by a [button](button.md#page-top)). The popover supports selecting from up to 15 predefined colors or defining a custom color if needed.

The color palette popover is also used inside the [rich text editor](rich-text-editor.md#page-top) for changing text and background colors.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/color-palette-popover/media_16a5320784a7c8669ee2623ca54638a302274c946.png?width=750&format=png&optimize=medium)

Color palette popover

<a id="usage-component-availability"></a>

### Component availability

The color palette popover component is available in the following libraries:

\<div\> \<div data-valign\="middle"\>Library\</div\> \<div data-valign\="middle"\>Technical Name\</div\> \<div data-valign\="middle"\>Identifier\</div\> \</div\> \<div\> \<div data-valign\="middle"\>SAPUI5 Demo Kit\</div\> \<div\>\<a href\="https%3A%2F%2Fui5.sap.com%2F%23%2Fentity%2Fsap.m.ColorPalette"\>sap.m.ColorPalette\</a\>\</div\> \<div data-valign\="middle"\>:badge, info, large, \_, SAPUI5:\</div\> \</div\> \<div\> \<div data-valign\="middle"\>SAP Web Components\</div\> \<div data-valign\="middle"\>\<a href\="https%3A%2F%2Fui5.github.io%2Fwebcomponents%2Fcomponents%2FColorPalettePopover%2F"\>ui5-color-palette-popover\</a\>\</div\> \<div data-valign\="middle"\>:badge, info, large, \_, SAP Web Components:\</div\> \</div\> \<div\> \<div data-valign\="middle"\>SAP Fiori for Web UI Kit (Figma)\</div\> \<div data-valign\="middle"\>\<a href\="https%3A%2F%2Fwww.figma.com%2Fcommunity%2Ffile%2F1494295794601744471"\>Color Palette Popover\</a\>\</div\> \<div data-valign\="middle"\>:badge, info, large, \_, Figma:\</div\> \</div\>

The guideline covers the color palette popover component. For other color picker types, see the [Color Pickers Overview](../foundations/best-practices/ui-elements/color-pickers-overview.md#page-top).

<a id="usage-when-to-use"></a>

## When to Use

**Do**

Use the color palette popover to:

- Let users select a color from a predefined palette and define their own colors.
- Enable color selection as part of a toolbar action. Use a [button](button.md#page-top) or [menu button](menu-button.md#page-top) to trigger the color palette popover.

**Don't**

Don’t use the color palette popover to:

- Enable users to select colors directly on the page (for example, inside a [form](form.md#page-top)). Use the [color palette](color-palette.md#page-top) or the [color picker](color-picker.md#page-top) instead.
- Address scenarios where users rarely use colors from a predefined palette and almost always define custom colors instead. In this case, use the [color picker popover](color-picker-popover.md#page-top).

toptip

- Use a [button](button.md#page-top), [link,](link.md#page-top) or a value help icon from an [input field](input-field.md#page-top) to trigger the color palette popover.
- Display the selected color in another location (for example, as a color value inside the triggering [input field](input-field.md#page-top)).
- Selecting the default color applies the predefined application color. Default color availability and behavior are application-specific and optional.
- The color picker displays the last 5 selected colors to support quick reselection.
- Adding more than five colors overrides existing ones from left to right.
- The color picker dialog uses white as a default color if no color is selected.
- Display tooltips with the swatch name on hover.
- Place the color palette popover in a responsive container to support different screen sizes.

<a id="usage-anatomy"></a>

## Anatomy

1. **Color palette container:** Contains all elements within the popover.
2. ***Default Color*** **button (optional):** Supports selecting or reverting to a predefined default color. Use one of the predefined colors in the swatch container as the default color.
3. **Swatch container:** A set of predefined colors for easy selection. Supports defining between 2 and 15 colors.
4. **Swatch:** Single color, part of the palette.
5. **Recent colors (optional):** Displays the last 5 selected colors.
6. ***More Colors...*** **button (optional):** A [link](link.md#page-top) that opens a [color picker](color-picker.md#page-top) in a [dialog](dialog.md#page-top).

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/color-palette-popover/media_16d03bd278fd67570871df20f0e829137d6dd6cfb.png?width=750&format=png&optimize=medium)

Color palette popover anatomy

<a id="usage-types"></a>

## Types

The color palette popover has five different types based on which anatomy elements are included:

**А.** Color palette popover with all anatomy elements**\
B.** Color palette popover with *Default Color* button and recent colors section**\
C.** Color palette popover with *More Colors...* button and recent colors section**\
D.** Color palette popover with recent colors section**\
E.** Color palette with color swatches for the predefined colors

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/color-palette-popover/media_16ee635f7b0610cba0277d98a4c717251a89bc7eb.png?width=750&format=png&optimize=medium)

Color palette popover types

<a id="usage-states"></a>

## States

<a id="usage-component-states"></a>

### Component states

The color palette popover has only one component state: enabled.

**Enabled state:** The swatches are interactive and can be used for color selection.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/color-palette-popover/media_1b41c2e20b68635c46338c292edae4451a60fc3fd.png?width=750&format=png&optimize=medium)

Enabled component state

For more information, see [Component states](../foundations/interaction/states/interaction-foundations-component-states.md#page-top).

<a id="usage-interaction-states"></a>

### Interaction states

The swatches have two interaction states: regular and hover.

**A. Regular:** The default state of the swatch.\
**B. Hover:** Displays the hover state when the cursor is over an enabled swatch.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/color-palette-popover/media_106ffef0fd304142b6fef28831913dbde1ad1250b.png?width=750&format=png&optimize=medium)

Regular and hover swatch states

The buttons have three interaction states: regular, hover, and down.

**A. Regular:** The default state of the button.\
**B. Hover:** A state when the cursor of a pointing device is placed over an enabled button.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/color-palette-popover/media_124757da07a49431a286ac3ff1e7eab4752a2f956.png?width=750&format=png&optimize=medium)

Regular and hover button states

**C. Down:** Displays the pressed state while the button is pressed.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/color-palette-popover/media_1c2c9947189ada30028926161e4874e1c637b5e0e.png?width=750&format=png&optimize=medium)

Down button state

For more information, see [Interaction States](../foundations/interaction/states/interaction-foundations-interaction-states.md#page-top).

<a id="usage-selection-states"></a>

### Selection states

The color palette popover has two selection states: unselected and selected.

**A. Unselected:** Displays the default state.\
**B. Selected:** Indicates the selected element with a gray border.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/color-palette-popover/media_1a22e42858615151af1aa425e72211ed5de5d3017.png?width=750&format=png&optimize=medium)

Selection states

For more information, see [Selection States](../foundations/interaction/states/interaction-foundations-selection-states.md#page-top).

<a id="usage-focus-state"></a>

### Focus state

The focus state indicates which element is currently active. Keyboard and assistive technology users rely on the focus state to follow the interaction.

**Focus:** Appears as an additional blue border around the swatch.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/color-palette-popover/media_1656cc5787fdeb389d5b7d6a9fc9acc1cda311f1b.png?width=750&format=png&optimize=medium)

Focus state

For more information, see [Focus States](../foundations/interaction/states/interaction-foundations-focus-states.md#page-top).

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

<a id="usage-mouse-interaction"></a>

### Mouse interaction

<a id="usage-opening-a-color-palette-popover"></a>

#### Opening a color palette popover

The color palette popover supports triggering from elements such as a [button](button.md#page-top) or a [link](link.md#page-top). The example below demonstrates a button as the triggering element.

**A:** The color palette popover is closed by default.\
**B:** Hovering over a button or link shows the hover state.\
**C:** Left-clicking the button applies down and focus states.\
**D:** Releasing the button or link opens the color palette popover and moves focus to the *Default Color* button.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/color-palette-popover/media_1716aac56bf5bf2b3f2ed59658f2d0abe5fcfc532.png?width=750&format=png&optimize=medium)

Opening a color palette popover

<a id="usage-selecting-a-default-color"></a>

#### Selecting a default color

Selecting the default color applies the application's predefined color. The availability, behavior, and configuration of this default are application-specific and may not always be set.

**A:** When the user left-clicks the *Default Color* button, it receives a down state and keeps its focus.\
**B:** After the user releases the click, the color palette popover closes, and the selected color applies.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/color-palette-popover/media_1b2a96a54909ea9d7655373cf84712dbd5862b8e6.png?width=750&format=png&optimize=medium)

Selecting the “Default Color” button

**C:** When the cursor is over the link or button, it receives hover state.\
**D:** When the user reopens the color palette popover, the lately used default color goes in the list with recently used colors.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/color-palette-popover/media_15229afa1ef522dc9a46c826e963462246c8ba4c5.png?width=750&format=png&optimize=medium)

The selected default color appears in recent colors section upon reopening the color palette popover

<a id="usage-selecting-a-color-from-the-predefined-color-palette"></a>

#### Selecting a color from the predefined color palette

**A:** When the user moves the cursor over a color swatch, it receives a hover state.\
**B:** When the user left-clicks the color swatch, it receives selected and focus states. After releasing the click, the color palette popover closes and the selected color applies.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/color-palette-popover/media_11857f613215667b6d4595e082e6807a4bcf3e028.png?width=750&format=png&optimize=medium)

Selecting a color swatch from the predefined color palette

After reopening the color palette popover, focus will return to the swatch that was last selected. Additionally, this color will be added to the recently used colors list.

<a id="usage-selecting-a-recent-color"></a>

#### Selecting a recent color

If colors have been selected previously, they appear below the main palette for reuse.

**A:** Clicking a swatch from the recently used colors list displays the selected state on that swatch and moves focus to it.\
**B:** Releasing the click closes the color palette popover and applies the selected color.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/color-palette-popover/media_12d42d98f5e8b475c3024a61c0a5d134053d3fbe8.png?width=750&format=png&optimize=medium)

Selecting a recent color from the color palette popover

If the user hasn't selected any colors, the recent colors section remains empty and cannot be interacted with.

<a id="usage-adding-more-colors"></a>

#### Adding more colors

To add a color different from the predefined set, the user can use the *More Colors...* button which opens a color picker dialog. The additional colors will appear in the list with recent colors at the bottom of the color palette popover. The available color slots are limited to five and if the user adds more than five colors, the new colors override the existing ones from left to right.

**A:** When the user left-clicks the *More Colors...* button, it receives a down and focus states. The previously selected swatch remains in selected state but looses its focus.\
**B:** After choosing the *More Colors...* button, the color picker dialog opens.

- **If no color is selected:** White is used as a default color.
- **If a recent color is already selected:** The dialog loads that color's settings.

In both cases, all sliders and input fields display the corresponding values, and focus is automatically set to the hue slider handle.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/color-palette-popover/media_11f1f347281597066b14beda50464038a509db91c.png?width=750&format=png&optimize=medium)

Opening the color picker dialog

**C:** Moving the color picker circle updates the hue slider, hex code, color preview, and HSL(A) or RGB(A) values.\
**D:** Clicking the *OK* button shows the pressed and focus states. Releasing the click closes the color picker dialog and applies the new color.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/color-palette-popover/media_16726949cd8497819340531b95a1cd1aeb242de2f.png?width=750&format=png&optimize=medium)

Changing color via the color picker

**E:** Reopening the color palette popover sets initial focus to the previously selected swatch. The recent colors list updates with the latest selection, replacing the oldest color from left to right.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/color-palette-popover/media_195853e0660a4e855f058d6d91bfcf7f1090becd6.png?width=750&format=png&optimize=medium)

Reopening the color palette sets initial focus to the previously selected swatch

<a id="usage-touch-interaction"></a>

### Touch interaction

On touch devices, the behavior is similar to the mouse interaction, without the hover state.

For more information, see [Gestures](../foundations/interaction/gestures.md#page-top).

<a id="usage-tooltips"></a>

### Tooltips

Display tooltips with the corresponding swatch name when users hover over swatches.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/color-palette-popover/media_1583403084e1a1c0a558dcc15d1eac9f61a2adf09.png?width=750&format=png&optimize=medium)

Color swatch tooltip

For more information, see [Using Tooltips](../foundations/best-practices/ui-elements/using-tooltips.md#page-top).

guideline

Predefined swatch colors are not themeable, but use their web-standard color names for tool-tipping. For custom colors, use one of the 140 standard web CSS colors. For non-standard colors, use hexadecimal color codes.

For more information, see [Colors](../foundations/visual/colors-overview.md#page-top).

<a id="usage-responsiveness"></a>

## Responsiveness

The color palette popover supports cozy and compact content densities.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/color-palette-popover/media_1c8eea40e27aca8e3b5fbfb59d54d28c2b5c13794.png?width=750&format=png&optimize=medium)

Compact (A) and cozy (B) content densities

The color palette popover is not responsive. Place it in a responsive container so it adapts to screen size.

For more information, see [Content Density](../foundations/visual/cozy-compact.md#page-top).

On mobile devices, the color palette popover expands to a full-screen [dialog](dialog.md#page-top).

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/color-palette-popover/media_1d6065b859c7b5cc4906594ac2ccd507f96f64a26.png?width=750&format=png&optimize=medium)

Color palette popover on mobile screen

<a id="usage-accessibility"></a>

## Accessibility

SAP follows international standards, such as WCAG and WAI-ARIA, and strives to make our business solutions accessible and inclusive.

For more information, see [Accessibility in SAP Fiori](https://www.sap.com/design-system/fiori-design-web/discover/sap-design-system/product-standards/accessibility-in-sap-fiori) and the [Accessibility Design Tools Handbook](https://www.sap.com/documents/2023/11/bc210d8b-977e-0010-bca6-c68f7e60039b.html).

<a id="usage-keyboard-navigation"></a>

### Keyboard navigation

The following keyboard combinations are supported by the color palette popover component.

\<div\> \<div\>Key Combination\</div\> \<div\>What it Does\</div\> \</div\> \<div\> \<div\>\<strong\>Tab\</strong\>\</div\> \<div\>Focus is on a swatch item, confirms the selection and closes the popup.\<br\>Focus is on \<em\>Default Color\</em\>, confirms the default color and closes the popup.\<br\>Focus is on \<em\>More Colors...\</em\>, closes the popup, \<em\>More colors\</em\> is not triggered, this action requires a dedicated \<strong\>Enter\</strong\> or \<strong\>Space\</strong\>. The previous color value is still valid, as a new color was not explicitly confirmed by the user via \<strong\>Enter\</strong\> or \<strong\>Space\</strong\>.\</div\> \</div\> \<div\> \<div\>\<strong\>Shift \+ Tab\</strong\>\</div\> \<div\>Same as \<strong\>Tab\</strong\> \- confirms, and navigates the focus back to the UI element which triggered the color palette popover.\</div\> \</div\> \<div\> \<div\>\<strong\>Space\</strong\> or \<strong\>Enter\</strong\>\</div\> \<div\>Selects a color palette swatch item, confirms and closes the color palette popover. If focus is on the item \<em\>More Colors...\</em\> it triggers the link.\</div\> \</div\> \<div\> \<div\>\<strong\>Esc\</strong\>\</div\> \<div\>Cancels the task to select a color palette item, closes the popup and returns focus to the UI element which triggered the color palette popover.\</div\> \</div\> \<div\> \<div\>\<strong\>Left Arrow\</strong\>\<br\>\<strong\>Up Arrow\</strong\>\<br\>\<strong\>Right Arrow\</strong\>\<br\>\<strong\>Down Arrow\</strong\>\</div\> \<div\>Arrow keys navigate focus into the according direction of the key. The buttons \<em\>Default Color\</em\> and \<em\>More colors...\</em\> are handled as color palette items, these are also part of the arrow key navigation.\</div\> \</div\> \<div\> \<div\>\<strong\>Home\</strong\>\</div\> \<div\>Moves focus to the first item of the current row.\<br\>If the focus is already on the first item of the current row, move the focus onto the very first swatch of the popup, typically the \<em\>Default Color\</em\> item.\</div\> \</div\> \<div\> \<div\>\<strong\>End\</strong\>\</div\> \<div\>Moves focus to the last item of the current row.\<br\>If the focus is already on the last item, and the key is pressed again, move focus onto the last swatch item in the popup, typically the \<em\>More Colors\</em\> item.\</div\> \</div\>

<a id="usage-screen-reader-support"></a>

### Screen reader support

For additional details on screen reader support and Accessible Rich Internet Applications (ARIA), see [UI5 Screen Reader Support](https://ui5.sap.com/#/topic/33fae3482358438e93daea5232527093) and [WAI-ARIA Authoring](https://www.w3.org/TR/wai-aria-1.2/).

<a id="usage-framework-comparison"></a>

## Framework Comparison

There are no differences between SAPUI5 and SAP Web Components regarding the component’s behaviors and framework-specific patterns.

<a id="usage-related-links"></a>

## Related Links

<a id="usage-guidelines-1"></a>

#### Guidelines

**Components**\
[Color Palette](color-palette.md#page-top)\
[Color Picker](color-picker.md#page-top)\
[Rich Text Editor](rich-text-editor.md#page-top)

<a id="usage-implementation-1"></a>

#### Implementation

**SAPUI5**\
[Color Palette Popover](https://ui5.sap.com/#/entity/sap.m.ColorPalette/sample/sap.m.sample.ColorPalettePopover) (samples)\
[Color Palette Popover](https://ui5.sap.com/#/api/sap.m.ColorPalettePopover) (API reference)

**UI5 Web Components**\
[Color Palette Popover](https://ui5.github.io/webcomponents/components/ColorPalettePopover/)

<a id="usage-ui-kit-figma"></a>

#### UI Kit (Figma)

[SAP Fiori for Web UI Kit](https://www.figma.com/community/file/1494295794601744471/sap-fiori-for-web-ui-kit) / Color Palette Popover

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/color-palette-popover/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/color-palette-popover": {"": "page-top", "color-palette-popover": "page-top", "usage": "tab-usage", "intro": "usage-intro", "component-availability": "usage-component-availability", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "states": "usage-states", "component-states": "usage-component-states", "interaction-states": "usage-interaction-states", "selection-states": "usage-selection-states", "focus-state": "usage-focus-state", "behavior-and-interaction": "usage-behavior-and-interaction", "mouse-interaction": "usage-mouse-interaction", "opening-a-color-palette-popover": "usage-opening-a-color-palette-popover", "selecting-a-default-color": "usage-selecting-a-default-color", "selecting-a-color-from-the-predefined-color-palette": "usage-selecting-a-color-from-the-predefined-color-palette", "selecting-a-recent-color": "usage-selecting-a-recent-color", "adding-more-colors": "usage-adding-more-colors", "touch-interaction": "usage-touch-interaction", "tooltips": "usage-tooltips", "responsiveness": "usage-responsiveness", "accessibility": "usage-accessibility", "keyboard-navigation": "usage-keyboard-navigation", "screen-reader-support": "usage-screen-reader-support", "framework-comparison": "usage-framework-comparison", "related-links": "usage-related-links", "guidelines-1": "usage-guidelines-1", "implementation-1": "usage-implementation-1", "ui-kit-figma": "usage-ui-kit-figma"}, "/design-system/fiori-design-web/v1-154/ui-elements/color-palette-popover/usage": {"": "tab-usage", "intro": "usage-intro", "component-availability": "usage-component-availability", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "states": "usage-states", "component-states": "usage-component-states", "interaction-states": "usage-interaction-states", "selection-states": "usage-selection-states", "focus-state": "usage-focus-state", "behavior-and-interaction": "usage-behavior-and-interaction", "mouse-interaction": "usage-mouse-interaction", "opening-a-color-palette-popover": "usage-opening-a-color-palette-popover", "selecting-a-default-color": "usage-selecting-a-default-color", "selecting-a-color-from-the-predefined-color-palette": "usage-selecting-a-color-from-the-predefined-color-palette", "selecting-a-recent-color": "usage-selecting-a-recent-color", "adding-more-colors": "usage-adding-more-colors", "touch-interaction": "usage-touch-interaction", "tooltips": "usage-tooltips", "responsiveness": "usage-responsiveness", "accessibility": "usage-accessibility", "keyboard-navigation": "usage-keyboard-navigation", "screen-reader-support": "usage-screen-reader-support", "framework-comparison": "usage-framework-comparison", "related-links": "usage-related-links", "guidelines-1": "usage-guidelines-1", "implementation-1": "usage-implementation-1", "ui-kit-figma": "usage-ui-kit-figma"}} -->
