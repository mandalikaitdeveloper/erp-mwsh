# Color Picker Popover

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/color-picker-popover)

The color picker popover consists of a color picker within a popover.

<a id="page-sapuiunifiedcolorpickerpopover"></a>

#### sap.ui.unified.ColorPickerPopover

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/color-picker-popover/usage)

<a id="usage-intro"></a>

## Intro

The color picker popover consists of a [color picker](color-picker.md#page-top) within a [popover](popover.md#page-top). It enables the user to choose a color from the color spectrum or define it numerically using hex, RGB(A), HSL(A), or HSV(A) values. You can use it to offer color selectors on [toolbars](toolbar-overview.md#page-top) (for example, triggered by a [button](button.md#page-top)).

![Color picker popover](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/color-picker-popover/media_1a848c35dcc69fb71fb037a1ff2ab8d67c4815745.png?width=750&format=png&optimize=medium)

*Color picker popover*

<a id="usage-usage"></a>

## Usage

<a id="usage-use-the-color-picker-popover-if"></a>

### Use the color picker popover if:

- Selecting any color freely is the typical use case (for example, for user-created content).
- There is no need for or benefit from a predefined color palette.
- Selecting a color is needed as a toolbar action. In this case, use a [button](button.md#page-top) or [menu button](button.md) to trigger the color picker popover.

<a id="usage-do-not-use-the-color-picker-popover-if"></a>

### Do not use the color picker popover if:

- You want to let users select a color directly on the page (for example, inside a [form](form.md#page-top)). Use the [color palette](color-palette.md#page-top) instead.
- A predefined palette is beneficial. Use a [color palette popover](color-palette-popover.md#page-top) instead.

<a id="usage-responsiveness"></a>

## Responsiveness

The color picker popover supports cozy and compact [content densities](../foundations/visual/cozy-compact.md#page-top). On a phone, the color picker popover turns into a full-screen [dialog](dialog.md#page-top).

![Size S](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/color-picker-popover/media_151ee38127f1cd35dcc03afd6d2d44bbf2af24466.png?width=750&format=png&optimize=medium)

*Size S*

![Size M](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/color-picker-popover/media_19652beed7641e7064314d7f85ba23c160d340522.png?width=750&format=png&optimize=medium)

*Size M*

![Size L](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/color-picker-popover/media_1a848c35dcc69fb71fb037a1ff2ab8d67c4815745.png?width=750&format=png&optimize=medium)

*Size L*

<a id="usage-layout"></a>

## Layout

The color picker popover consists of a [popover](popover.md#page-top) containing a [color picker](color-picker.md#page-top) and a [toolbar](toolbar-overview.md#page-top).

The [color picker](color-picker.md#page-top) consists of the following elements:

- The **color picker box** for setting lightness and saturation
- **Sliders** for setting the hue and transparency (“alpha channel”)
- **Form elements** for:

  - Displaying the current and new color settings (Prior to any selection, the default color is white. However, the app developer can set a different predefined color using the setSelected method.)
  - Setting the color as a hexadecimal (hex) value
  - Setting the color as red/green/blue (RGB) value (0 to 255 each)
  - Setting the color as hue/saturation/lightness (HSL) value (hue: 0 to 360 degrees, saturation: 0% to 100%, lightness: 0% to 100%)
  - Setting the transparency (“alpha channel”) value of the color (0.00 for full transparency to 1.00 for opaque)

The [toolbar](toolbar-overview.md#page-top) contains two [buttons](button.md#page-top): *OK* (emphasized) and *Cancel*.

<a id="usage-types"></a>

## Types

The color picker popover comes in 3 variants with different levels of complexity:

- **Simplified**: The simplified color picker offers basic color manipulation represented only with a hex value, without an alpha value. It shows the current and new color. Text input is only possible for hex values.

!['Simplified' color picker popover](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/color-picker-popover/media_17f0d60cd69c57586691e7a7f62d032b2820dac66.png?width=750&format=png&optimize=medium)

*'Simplified' color picker popover*

- **Default**: The default color picker allows all settings. It displays input fields either for red / green / blue / alpha or for hue / saturation / lightness / alpha. End users can switch between both sets of input fields.

!['Default' color picker popover](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/color-picker-popover/media_1a848c35dcc69fb71fb037a1ff2ab8d67c4815745.png?width=750&format=png&optimize=medium)

*'Default' color picker popover*

- **Large**: The large color picker allows all settings and displays all fields at the same time.

!['Large' color picker popover](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/color-picker-popover/media_181d7b14d03f3794f855ac6c6528bf027b85ea482.png?width=750&format=png&optimize=medium)

*'Large' color picker popover*

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

Colors can be selected using mouse/touch or a keyboard:

- **Mouse/touch**: Users select a combination of saturation and lightness in the color picker box (click and drag). Hue and alpha values are selected with sliders.
- **Keyboard**: The tab key is used to set the focus on the sliders and input fields. Values are entered using the corresponding input controls. The sliders react on arrow keys, page up / page down keys, as well as on home and end keys. The color picker box is not keyboard-enabled.

The color change can be applied immediately. The *OK* [button](button.md#page-top) confirms the selection of the new color and closes the popover. The *Cancel* [button](button.md#page-top) closes the color picker popover without applying the new color.

<a id="usage-guidelines"></a>

## Guidelines

- To trigger the color picker popover, use a [button](button.md#page-top) or a value help icon from an [input field](input-field.md#page-top).
- Show the selected color in another place (for example, as a color value inside the triggering [input field](input-field.md#page-top)). The color picker popover closes as soon as a color is selected.
- Use the simplest color picker popover type that does the job.

<a id="usage-resources"></a>

## Resources

<a id="usage-elements-and-controls-1"></a>

#### Elements and Controls

- [Color Palette](color-palette.md#page-top) (guidelines)
- [Color Palette Popover](color-palette-popover.md#page-top) (guidelines)
- [Color Picker](color-picker.md#page-top) (guidelines)

<a id="usage-implementation-1"></a>

#### Implementation

- [Color Picker Popover](https://ui5.sap.com/#/entity/sap.ui.unified.ColorPicker/sample/sap.ui.unified.sample.ColorPickerPopover) (SAPUI5 samples)
- [Color Picker Popover](https://ui5.sap.com/#/api/sap.ui.unified.ColorPickerPopover) (SAPUI5 API reference)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/color-picker-popover/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/color-picker-popover": {"": "page-top", "color-picker-popover": "page-top", "sapuiunifiedcolorpickerpopover": "page-sapuiunifiedcolorpickerpopover", "usage": "tab-usage", "intro": "usage-intro", "use-the-color-picker-popover-if": "usage-use-the-color-picker-popover-if", "do-not-use-the-color-picker-popover-if": "usage-do-not-use-the-color-picker-popover-if", "responsiveness": "usage-responsiveness", "layout": "usage-layout", "types": "usage-types", "behavior-and-interaction": "usage-behavior-and-interaction", "guidelines": "usage-guidelines", "resources": "usage-resources", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/color-picker-popover/usage": {"": "tab-usage", "intro": "usage-intro", "usage": "usage-usage", "use-the-color-picker-popover-if": "usage-use-the-color-picker-popover-if", "do-not-use-the-color-picker-popover-if": "usage-do-not-use-the-color-picker-popover-if", "responsiveness": "usage-responsiveness", "layout": "usage-layout", "types": "usage-types", "behavior-and-interaction": "usage-behavior-and-interaction", "guidelines": "usage-guidelines", "resources": "usage-resources", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}} -->
