# Color Palette

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/color-palette)

Use the color palette to let users choose a color from a predefined set of colors.

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/color-palette/usage)

This guideline now covers both SAPUI5 and SAP Web Components. [Learn more](../discover/get-started/ui-elements-sap-design-system.md#page-transition-to-unified-component-guidelines).

Information

Icon

false

<a id="usage-intro"></a>

## Intro

The color palette is a UI component used to select a color from a predefined set. The colors are fixed and do not change with the theme.

![Color palette with five columns and three rows of differently colored swatches.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/color-palette/media_14a648ce226c1e36ae1be548369686b2f9c695723.png?width=750&format=png&optimize=medium)

Color palette

<a id="usage-component-availability"></a>

### Component availability

The color palette component is available in the following libraries:

\<div\> \<div data-valign\="middle"\>Library\</div\> \<div data-valign\="middle"\>Technical Name\</div\> \<div data-valign\="middle"\>Identifier\</div\> \</div\> \<div\> \<div data-valign\="middle"\>SAPUI5 Demo Kit\</div\> \<div\>\<a href\="https%3A%2F%2Fui5.sap.com%2F%23%2Fentity%2Fsap.m.ColorPalette"\>sap.m.ColorPalette\</a\>\</div\> \<div data-valign\="middle"\>:badge, info, large, \_, SAPUI5:\</div\> \</div\> \<div\> \<div data-valign\="middle"\>SAP Web Components\</div\> \<div data-valign\="middle"\>\<a href\="https%3A%2F%2Fui5.github.io%2Fwebcomponents%2Fcomponents%2FColorPalette%2F"\>ui5-color-palette\</a\>\</div\> \<div data-valign\="middle"\>:badge, info, large, \_, SAP Web Components:\</div\> \</div\> \<div\> \<div data-valign\="middle"\>SAP Fiori for Web UI Kit (Figma)\</div\> \<div data-valign\="middle"\>\<a href\="https%3A%2F%2Fwww.figma.com%2Fcommunity%2Ffile%2F1494295794601744471"\>Color Palette\</a\>\</div\> \<div data-valign\="middle"\>:badge, info, large, \_, Figma:\</div\> \</div\>

The guideline covers the color palette component. For other color picker types, see the [Color Pickers Overview](../foundations/best-practices/ui-elements/color-pickers-overview.md#page-top).

<a id="usage-when-to-use"></a>

## When to Use

**Do**

Use the color palette to:

- Select one color from a predefined set.
- Define a set of 2 to 15 predefined colors.
- Select from predefined colors only.

**Don't**

Don’t use the color palette to:

- Enable full color selection. Use the [color picker](color-picker.md#page-top) instead.
- Define custom colors. Use the [color palette popover](color-palette-popover.md#page-top) instead.

toptip

- Provide a tooltip for every swatch item.
- Place the color palette in a responsive container to support different screen sizes.

<a id="usage-anatomy"></a>

## Anatomy

The color palette consists of the following element:

1. **Swatch:** Single color, part of the palette.

The color palette supports defining colors from a predefined set.

![Color palette with callout 1 pointing to the yellow swatch in the top-left corner.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/color-palette/media_17de83e7f30fbad502314802e126697f2483ee2e5.png?width=750&format=png&optimize=medium)

Color palette anatomy

<a id="usage-types"></a>

## Types

The color palette displays a predefined set of 2 to 15 colors in a container.

![Color palette with three rows of swatches: two rows of colors, including yellow, coral, green, pink, and purple, and a bottom row of grayscale swatches ranging from white to black.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/color-palette/media_1c3795254b8173942a4eaba0f7ed4697e2722715a.png?width=750&format=png&optimize=medium)

Color palette type

<a id="usage-states"></a>

## States

<a id="usage-component-states"></a>

### Component states

The color palette is available in enabled state only.

**Enabled:** Displays the color swatches in an interactive state.

![Color palette with five columns of color swatches arranged in three rows.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/color-palette/media_1d07462c75d03dfc4ca5beea1cacf10848ccaa002.png?width=750&format=png&optimize=medium)

Component state

For more information, see [Component states](../foundations/interaction/states/interaction-foundations-component-states.md#page-top).

<a id="usage-interaction-states"></a>

### Interaction states

The color palette has two interaction states: regular and hover.

**A: Regular:** Displays the default state.\
**B: Hover:** Displays the hover state when the cursor is over an enabled swatch.

![Color palette with callout A pointing to a yellow swatch in the top-left corner and callout B pointing to a purple swatch in the top-right corner.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/color-palette/media_1a1f6c31fbb1ded714386216878ad9f458eb4bb7e.png?width=750&format=png&optimize=medium)

Interaction states

For more information, see [Interaction States](../foundations/interaction/states/interaction-foundations-interaction-states.md#page-top).

<a id="usage-selection-states"></a>

### Selection states

The color palette swatches have two selection states: unselected and selected.

**A: Unselected:** Displays the default state.\
**B: Selected:** Indicates the selected swatch.

![Color palette with callout A pointing to a yellow swatch in the top-left corner and callout B pointing to a purple swatch in the top-right corner, outlined with a purple border.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/color-palette/media_14c1f95f3aab5bb031e0b316f7541c486558df4ae.png?width=750&format=png&optimize=medium)

Selection states

For more information, see [Selection States](../foundations/interaction/states/interaction-foundations-selection-states.md#page-top).

<a id="usage-focus-states"></a>

### Focus states

The focus state indicates which element is focused. Keyboard and assistive technology users rely on the focus state to follow the interaction.

**Focus:** Appears as an additional border around the swatch.

![Color palette with three rows of differently colored swatches and a purple swatch in the top-right corner outlined with a purple border.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/color-palette/media_16930a30bbd3a6ff6e3c8043c75e8f8b1fefa7a7d.png?width=750&format=png&optimize=medium)

Focus state

For more information, see [Focus States](../foundations/interaction/states/interaction-foundations-focus-states.md#page-top).

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

<a id="usage-mouse-interaction"></a>

### Mouse interaction

<a id="usage-selecting-a-color"></a>

#### Selecting a color

**A:** Displays the regular state when not hovered.\
**B:** Hovering the swatch displays the hover state.\
**C:** Clicking the swatch applies focus.\
**D:** Releasing the pointer selects the swatch and keeps focus.

![Four steps labeled A, B, C, and D: (A) a mouse pointer next to a green swatch, (B) the pointer over the swatch, (C) the pointer over the swatch with the mouse button highlighted, and (D) the swatch outlined with a blue border.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/color-palette/media_1bec203e57a7f635369d4ad8d840981517ca320ea.png?width=750&format=png&optimize=medium)

Selecting a color from a color palette

<a id="usage-selecting-a-new-color-while-there-is-already-a-selected-one"></a>

#### Selecting a new color while there is already a selected one

**A:** No interaction: Keeps the current selection.\
**B:** Hovering a new swatch displays the hover state while the previous swatch remains selected and focused.\
**C:** Pressing a new swatch applies focus while the previous swatch remains selected.\
**D:** Releasing selects the new swatch and removes selection from the previous one.

![Four color palettes with two rows of swatches, labeled A, B, C, and D: (A) a green swatch outlined with a blue border and a mouse pointer next to it, (B) the pointer over a coral swatch, (C) the pointer over the coral swatch with the mouse button highlighted, and (D) the coral swatch outlined with a blue border.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/color-palette/media_1c62c0bdbdee9a5131865245129516bf3a350981d.png?width=750&format=png&optimize=medium)

Selecting another color from a color palette

<a id="usage-touch-interaction"></a>

### Touch interaction

On touch devices, the behavior matches mouse interaction, without the hover state.

For more information, see [Gestures](../foundations/interaction/gestures.md#page-top).

<a id="usage-tooltip"></a>

### Tooltip

Hovering a swatch displays a tooltip with the color name.

![Color palette with a tooltip displaying "Color 8: Olive Drab" when hovering over a green swatch.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/color-palette/media_164a6fbcea0eb99e6cd1c9d6d428998ff8c691ef4.png?width=750&format=png&optimize=medium)

Color swatch tooltip

For more information, see [Using Tooltips](../foundations/best-practices/ui-elements/using-tooltips.md#page-top).

<a id="usage-responsiveness"></a>

## Responsiveness

The color palette supports cozy and compact content densities.

![Two color palettes labeled A and B: A shows a compact arrangement of color swatches, while B shows a larger arrangement with wider swatches.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/color-palette/media_126d7dd7b54b82b6993977aa1ca923b15a4c1ec3c.png?width=750&format=png&optimize=medium)

Compact (A) and cozy (B) content densities

The color palette does not adapt responsively. Place it in a responsive container to support different screen sizes.

For more information, see [Content Density](../foundations/visual/cozy-compact.md#page-top).

<a id="usage-accessibility"></a>

## Accessibility

SAP follows international standards, such as WCAG and WAI-ARIA, and strives to make our business solutions accessible and inclusive.\
For more information, see [Accessibility in SAP Fiori](https://www.sap.com/design-system/fiori-design-web/discover/sap-design-system/product-standards/accessibility-in-sap-fiori) and the [Accessibility Design Tools Handbook](https://www.sap.com/documents/2023/11/bc210d8b-977e-0010-bca6-c68f7e60039b.html).

<a id="usage-keyboard-navigation"></a>

### Keyboard navigation

The following key combinations are supported by the SAPUI5 color palette component.

\<div\> \<div\>Key Combination\</div\> \<div\>What it Does\</div\> \</div\> \<div\> \<div\>\<strong\>Tab\</strong\>\</div\> \<div\>Moves focus into the color palette and sets focus position to the first swatch item of the group.\<br\>Moves focus out of the color palette UI element and moves to the next UI element of the tab order.\</div\> \</div\> \<div\> \<div\>\<strong\>Shift \+ Tab\</strong\>\</div\> \<div\>Backwards navigation.\</div\> \</div\> \<div\> \<div\>\<strong\>Left Arrow\</strong\>\<br\>\<strong\>Up Arrow\</strong\>\<br\>\<strong\>Right Arrow\</strong\>\<br\>\<strong\>Down Arrow\</strong\>\</div\> \<div\>Navigate between items.\</div\> \</div\> \<div\> \<div\>\<strong\>Space\</strong\> or \<strong\>Enter/Return\</strong\>\</div\> \<div\>Select the focused color swatch.\</div\> \</div\>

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
[Color Palette Popover](color-palette-popover.md#page-top)\
[Color Picker](color-picker.md#page-top)

<a id="usage-implementation-1"></a>

#### Implementation

**SAPUI5**\
[Color Palette](https://ui5.sap.com/#/entity/sap.m.ColorPalette) (samples)\
[Color Palette](https://ui5.sap.com/#/api/sap.m.ColorPalette) (API reference)

**UI5 Web Components**\
[Color Palette](https://ui5.github.io/webcomponents/components/ColorPalette/)

<a id="usage-ui-kit-figma"></a>

#### UI Kit (Figma)

[SAP Fiori for Web UI Kit](https://www.figma.com/community/file/1494295794601744471/sap-fiori-for-web-ui-kit) / Color Palette

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/color-palette/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/color-palette": {"": "page-top", "color-palette": "page-top", "usage": "tab-usage", "intro": "usage-intro", "component-availability": "usage-component-availability", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "states": "usage-states", "component-states": "usage-component-states", "interaction-states": "usage-interaction-states", "selection-states": "usage-selection-states", "focus-states": "usage-focus-states", "behavior-and-interaction": "usage-behavior-and-interaction", "mouse-interaction": "usage-mouse-interaction", "selecting-a-color": "usage-selecting-a-color", "selecting-a-new-color-while-there-is-already-a-selected-one": "usage-selecting-a-new-color-while-there-is-already-a-selected-one", "touch-interaction": "usage-touch-interaction", "tooltip": "usage-tooltip", "responsiveness": "usage-responsiveness", "accessibility": "usage-accessibility", "keyboard-navigation": "usage-keyboard-navigation", "screen-reader-support": "usage-screen-reader-support", "framework-comparison": "usage-framework-comparison", "related-links": "usage-related-links", "guidelines-1": "usage-guidelines-1", "implementation-1": "usage-implementation-1", "ui-kit-figma": "usage-ui-kit-figma"}, "/design-system/fiori-design-web/v1-154/ui-elements/color-palette/usage": {"": "tab-usage", "intro": "usage-intro", "component-availability": "usage-component-availability", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "states": "usage-states", "component-states": "usage-component-states", "interaction-states": "usage-interaction-states", "selection-states": "usage-selection-states", "focus-states": "usage-focus-states", "behavior-and-interaction": "usage-behavior-and-interaction", "mouse-interaction": "usage-mouse-interaction", "selecting-a-color": "usage-selecting-a-color", "selecting-a-new-color-while-there-is-already-a-selected-one": "usage-selecting-a-new-color-while-there-is-already-a-selected-one", "touch-interaction": "usage-touch-interaction", "tooltip": "usage-tooltip", "responsiveness": "usage-responsiveness", "accessibility": "usage-accessibility", "keyboard-navigation": "usage-keyboard-navigation", "screen-reader-support": "usage-screen-reader-support", "framework-comparison": "usage-framework-comparison", "related-links": "usage-related-links", "guidelines-1": "usage-guidelines-1", "implementation-1": "usage-implementation-1", "ui-kit-figma": "usage-ui-kit-figma"}} -->
