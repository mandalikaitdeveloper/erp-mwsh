# Color Pickers - Overview

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/color-pickers-overview)

This guideline now covers both SAPUI5 and SAP Web Components. [Learn more](../../../discover/get-started/ui-elements-sap-design-system.md#page-transition-to-unified-component-guidelines).

Information

Icon

false

<a id="page-intro"></a>

## Intro

Color pickers are UI components used to select colors. They support both predefined color selection and custom color input.

In the SAP Design System for Web, color selection is supported by the following components:

- Color Palette
- Color Palette Popover
- Color Picker

Each component supports a different level of customization and interaction. Use this overview to choose the appropriate component for your use case.

<a id="page-variants"></a>

## Variants

<a id="page-color-palette"></a>

### Color Palette

A UI component for selecting predefined colors.

- **Use when:** Users need to select a color from a predefined palette.
- **Behavior:** Displays up to 15 predefined colors and supports color selection.
- **Example:** Color palette displaying 15 predefined colors.

![Color palette showing 15 predefined color swatches arranged in 3 rows.](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/media_1b68eb34572278ca720628062933435cb612ebd77.png?width=750&format=png&optimize=medium)

Color palette

For complete guidance, see the [Color Palette](../../../ui-elements/color-palette.md#page-top).

<a id="page-color-palette-popover"></a>

### Color Palette Popover

A popover for selecting predefined colors or creating custom colors.

- **Use when:** Users need to both select colors from a predefined set, or create their own.
- **Behavior:** Supports selecting a default color, a predefined color, a custom color, or one of up to 5 recent colors.
- **Example:** Color palette popover showing a selected color and its appearance in recently used colors.

![Color palette popover showing a selected color, a Default Color section, a More Colors link, and recently used color swatches.](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/media_18dc1eb9059f272fb439c5622c58841dffe8f4bb3.png?width=750&format=png&optimize=medium)

Color palette popover

For complete guidance, see the [Color Palette Popover](../../../ui-elements/color-palette-popover.md#page-top).

<a id="page-color-picker"></a>

### Color Picker

A UI component for creating custom colors.

- **Use when:** Users need to define their own colors.
- **Behavior:** Supports full color customization with RGBA and HSLA input modes, including transparency.
- **Example:** Color picker popover with selected blue hue through the color picker circle, hue and transparency sliders, hex code, and RGBA inputs.

![Color picker showing a selected blue color, hue and transparency sliders, a hex color value field, and RGBA input fields.](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/media_19e605b4f23f400de4b832321e7f1e2759ba0d802.png?width=750&format=png&optimize=medium)

Color picker

For complete guidance, see the [Color Picker](../../../ui-elements/color-picker.md#page-top).

<a id="page-component-usage-guidance"></a>

## Component Usage Guidance

\<div\> \<div\>Component\</div\> \<div\>Use when...\</div\> \<div\>Behavior\</div\> \<div\>Example\</div\> \</div\> \<div\> \<div\>\<strong\>Color Palette\</strong\>\</div\> \<div\>Selecting colors.\</div\> \<div\>Displays a set of predefined colors.\</div\> \<div\>Selecting the color light sea green.\</div\> \</div\> \<div\> \<div\>\<strong\>Color Palette Popover\</strong\>\</div\> \<div\>Selecting a default color, predefined color, or custom color.\</div\> \<div\>Supports selecting a default or predefined color, creating a new one, or selecting from recent colors.\</div\> \<div\>Selecting light sea green from recently used colors.\</div\> \</div\>\</div\> \</div\> \<div\> \<div\>\<strong\>Color Picker\</strong\>\</div\> \<div\>Creating custom colors.\</div\> \<div\>Supports full color customization with RGB(A) and HSL(A) inputs and transparency.\</div\> \<div\>Selecting a blue hue and adding transparency to it.

For detailed design guidelines, see the individual pages for each component variant.

<a id="page-related-links"></a>

## Related Links

<a id="page-guidelines"></a>

#### Guidelines

**Components**\
[Color Palette](../../../ui-elements/color-palette.md#page-top)\
[Color Palette Popover](../../../ui-elements/color-palette-popover.md#page-top)\
[Color Picker](../../../ui-elements/color-picker.md#page-top)

<a id="page-implementation"></a>

#### Implementation

**SAPUI5**\
[Color Palette](https://ui5.sap.com/#/entity/sap.m.ColorPalette) (samples)\
[Color Palette](https://ui5.sap.com/#/api/sap.m.ColorPalette) (API reference)\
[Color Palette Popover](https://ui5.sap.com/#/entity/sap.m.ColorPalette/sample/sap.m.sample.ColorPalettePopover) (samples)\
[Color Palette Popover](https://ui5.sap.com/#/api/sap.m.ColorPalettePopover) (API reference)\
[Color Picker](https://ui5.sap.com/#/entity/sap.ui.unified.ColorPicker) (samples)\
[Color Picker](https://ui5.sap.com/#/api/sap.ui.unified.ColorPicker) (API reference)

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/color-pickers-overview": {"": "page-top", "color-pickers---overview": "page-top", "intro": "page-intro", "variants": "page-variants", "color-palette": "page-color-palette", "color-palette-popover": "page-color-palette-popover", "color-picker": "page-color-picker", "component-usage-guidance": "page-component-usage-guidance", "related-links": "page-related-links", "guidelines": "page-guidelines", "implementation": "page-implementation"}} -->
