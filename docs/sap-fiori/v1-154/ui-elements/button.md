# Button

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/button)

Buttons enable users to trigger actions.

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/button/usage)

This guideline now covers both SAPUI5 and SAP Web Components. [Learn more](../discover/get-started/ui-elements-sap-design-system.md#page-transition-to-unified-component-guidelines).

Information

Icon

false

<a id="usage-intro"></a>

## Intro

The button is a UI component used to trigger actions. Different styles indicate the intent and importance of each action.

![Four buttons showing emphasized and standard text buttons followed by emphasized and standard icon-only buttons.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/button/media_170e53765c642f8fd6a15e94d10e2f3863e6528e0.png?width=750&format=png&optimize=medium)

Button

<a id="usage-component-availability"></a>

### Component availability

The button component is available in the following libraries:

\<div\> \<div data-valign\="middle"\>Library\</div\> \<div data-valign\="middle"\>Technical Name\</div\> \<div data-valign\="middle"\>Identifier\</div\> \</div\> \<div\> \<div data-valign\="middle"\>SAPUI5 Demo Kit\</div\> \<div\>\<a href\="https%3A%2F%2Fui5.sap.com%2F%23%2Fentity%2Fsap.m.Button"\>sap.m.Button\</a\>\</div\> \<div data-valign\="middle"\>:badge, info, large, \_, SAPUI5:\</div\> \</div\> \<div\> \<div data-valign\="middle"\>SAP Web Components\</div\> \<div data-valign\="middle"\>\<a href\="https://ui5.github.io/webcomponents/components/Button/"\>ui5-button\</a\>\</div\> \<div data-valign\="middle"\>:badge, info, large, \_, SAP Web Components:\</div\> \</div\> \<div\> \<div data-valign\="middle"\>SAP Fiori for Web UI Kit (Figma)\</div\> \<div data-valign\="middle"\>\<a href\="https%3A%2F%2Fwww.figma.com%2Fcommunity%2Ffile%2F1494295794601744471"\>Button\</a\>\</div\> \<div data-valign\="middle"\>:badge, info, large, \_, Figma:\</div\> \</div\>

The guideline covers the button component. For other button types, see the [Buttons Overview](../foundations/best-practices/ui-elements/buttons-overview.md#page-top).

<a id="usage-when-to-use"></a>

## When to Use

**Do**

Use the button to:

- Offer a single action, such as: *Create*, *Edit*, *Save*, *Delete*, *Approve*, *Reject*, *Add*, *Remove*, *Cancel*.

**Don't**

Don’t use the button to:

- Switch between different states. Opt for a [toggle button](toggle-button.md#page-top) or [switch](switch.md#page-top) instead.
- Display a group of options. Choose a [split button](menu-button.md#usage-split) or [segmented button](segmented-button.md#page-top) instead.

toptip

- Use the button to offer a single action, such as *Create*, *Edit*, *Save*.
- Use emphasized buttons for primary actions, standard buttons for secondary actions, and transparent buttons for tertiary actions.
- Apply [button text](button.md#usage-button-text) and [icon buttons](button.md#usage-icon-buttons) guidelines to ensure actions are clear.
- Always provide a tooltip for icon-only buttons to clarify the action.
- Always provide a tooltip when button text is truncated to display the full label.
- Use only one badge per button. Do not combine counter and attention badges.
- Place the counter badge inside the button in compact mode and in the top right corner in cozy mode.

<a id="usage-anatomy"></a>

## Anatomy

The button component consists of two elements:

1. **Background:** Different background colors indicate the button state.
2. **Text, icon, or both:** Describe the triggered action.

![Button anatomy with two labeled elements: background (1) and text (2).](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/button/media_1b78fa0e10b80996aa46c91f7cab19fbe6368f94e.png?width=750&format=png&optimize=medium)

Button anatomy

<a id="usage-types"></a>

## Types

<a id="usage-display-types"></a>

### Display types

The button supports three display types:

**A:** Text only\
**B:** Icon only\
**C:** Text and icon

![Three button display types: A – text only, B – icon only, C – text and icon combined.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/button/media_1141263c1495e7c075dddeea3ae367dad664f1832.png?width=750&format=png&optimize=medium)

Display types

guideline

- Always use text buttons for primary, secondary, semantic, and negative path actions.
- Within SAP S/4HANA, a button can contain either **an icon or a text**.
- The SAP Fiori Elements framework supports only **text** buttons, except for in tables, where inline action buttons can be either icon or text, **not both**.

<a id="usage-hierarchy-types"></a>

### Hierarchy types

<a id="usage-emphasized"></a>

#### Emphasized

The emphasized button appears with a blue background and white text and icons. Use for primary actions.

![Three emphasized buttons with blue background in text-only, icon-only, and text-and-icon variants.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/button/media_1320dc88f5190c91678eedbd4ac213d44a1c8292b.png?width=750&format=png&optimize=medium)

Emphasized type

<a id="usage-standard"></a>

#### Standard

The standard button appears with a white background and subtle gray border. Use for secondary actions.

![Three standard buttons with white background and gray border in text-only, icon-only, and text-and-icon variants.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/button/media_114fafa7bfce02706f00ca710cef5ff219c5d43dd.png?width=750&format=png&optimize=medium)

Standard type

<a id="usage-transparent"></a>

#### Transparent

The transparent button appears with a transparent background and no border. Use for tertiary actions.

![Three transparent buttons with no background or border in text-only, icon-only, and text-and-icon variants.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/button/media_1ba6a2c2150daca4a3ac02bf06cff9d94ee304a10.png?width=750&format=png&optimize=medium)

Transparent type

For more information on different action types, see the [Action Placement](../foundations/best-practices/global-patterns/action-placement.md#page-top "action placement") guideline.

<a id="usage-states"></a>

## States

<a id="usage-component-states"></a>

### Component states

The button has two component states: enabled and disabled.

**A: Enabled:** The button is interactive, enabling the user to select it and trigger its associated action.\
**B: Disabled:** The button is not interactive and cannot be selected or triggered by the user.

![Two button component states: A – enabled (active and interactive) and B – disabled (non-interactive), shown across emphasized, standard, and transparent buttons.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/button/media_1b7a9b39e5f36fe55adc1473538e8f4fbf992eafd.png?width=750&format=png&optimize=medium)

Component states

For more information, see [Component states](../foundations/interaction/states/interaction-foundations-component-states.md#page-top).

<a id="usage-interaction-states"></a>

### Interaction states

The button has three interaction states: regular, hover, and down.

**Regular:** Displays the default state for the button.

![Regular (default) state shown for emphasized, standard, and transparent button types.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/button/media_1bb91f6c4f086cddd553c1f922d1444c8664cbc1c.png?width=750&format=png&optimize=medium)

Regular state

**Hover:** Displays the hover state when the cursor is over an enabled button.

![Hover state shown for emphasized, standard, and transparent button types when the cursor is positioned over an enabled button.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/button/media_16ed5579145c43eb9f2d42c11cd3e66354ca9e1f3.png?width=750&format=png&optimize=medium)

Hover state

**Down:** Displays the state when currently pressing a button.

![Down state shown for emphasized, standard, and transparent button types while the button is being pressed.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/button/media_16759fac2ee52e8a90542bd44b16caaa40d6cd9f4.png?width=750&format=png&optimize=medium)

Down state

For more information, see [Interaction States](../foundations/interaction/states/interaction-foundations-interaction-states.md#page-top).

<a id="usage-focus-state"></a>

### Focus state

The focus state indicates which element is currently active, helping keyboard and assistive technology users follow the interaction.

**Focus** state is visualized by an additional border inside the button.

![Focus state shown for emphasized, standard, and transparent buttons, indicated by an additional border inside the button.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/button/media_1d3cca13489ec5649e380b212b52c1675cf0b5bd4.png?width=750&format=png&optimize=medium)

Focus state

For more information, see [Focus States](../foundations/interaction/states/interaction-foundations-focus-states.md#page-top).

<a id="usage-value-states"></a>

### Value states

The button supports value states that indicate status. Each state uses a distinct color.

**Negative:** Indicates an error or issue that requires resolution.

![Negative value state shown on text-only and text-with-icon buttons labeled "Reject", indicating an error requiring attention.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/button/media_1977d94790fa64a1382c90bc1cbe2d2035f939646.png?width=750&format=png&optimize=medium)

Negative state

**Critical:** Signals a warning or something that needs caution or a follow-up action.

![Critical value state shown on text-only and text-with-icon buttons labeled "Attention", signaling a warning or caution.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/button/media_1775ced011569d05e22a358b5787bb98448cb5f89.png?width=750&format=png&optimize=medium)

Critical state

**Positive:** Shows success or confirmation that an action has been completed.

![Positive value state shown on text-only and text-with-icon buttons labeled "Attention", confirming a successful action.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/button/media_18a37cc34fa806892ba49541fd717a17af7b34ce0.png?width=750&format=png&optimize=medium)

Positive state

For more information, see [Value States](../foundations/interaction/states/interaction-foundations-value-states.md#page-top).

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

<a id="usage-mouse-interaction"></a>

### Mouse interaction

**A:** Displays the default state of the button.\
**B:** Hovering applies the hover state.\
**C:** Pressing the button applies the down and focus states.\
**D:** Releasing the button triggers the action. The button returns to hover while focus remains.\
**E:** Moving the cursor away returns the button to the default state while focus remains.

![Standard button mouse interaction sequence: A – default, B – hover, C – pressed with focus, D – released returning to hover, E – cursor moved away.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/button/media_10f8b337e47e90561b5d8f06c4979323d5376b3af.png?width=750&format=png&optimize=medium)

Standard button interaction

![Emphasized button mouse interaction sequence: A – default, B – hover, C – pressed with focus, D – released returning to hover, E – cursor moved away.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/button/media_13312ba5279adc29f6be06c64dab6f5aeb83b4354.png?width=750&format=png&optimize=medium)

Emphasized button interaction

<a id="usage-touch-interaction"></a>

### Touch interaction

On touch devices, interaction is similar but without hover. Focus behavior remains the same.

For more information, see [Gestures](../foundations/interaction/gestures.md#page-top).

<a id="usage-tooltip"></a>

### Tooltip

Always provide a tooltip for icon-only buttons to clarify the action.

![Icon-only button displaying a "Settings" tooltip on hover.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/button/media_186599757fececce9813ddde08c1e608cb7a9c5dd.png?width=750&format=png&optimize=medium)

Icon-only button with tooltip

Provide a tooltip when button text is truncated to display the full label.

![Text button with truncated label showing a tooltip with the full button text on hover.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/button/media_16804cba1bb11e3c84e9fdd223e158a3cb9ebb50d.png?width=750&format=png&optimize=medium)

Text button with tooltip for truncated text

For more information, see [Using Tooltips](../foundations/best-practices/ui-elements/using-tooltips.md#page-top).

<a id="usage-responsiveness"></a>

## Responsiveness

By default, the button expands and shrinks with the width of the text or icon.

![Three buttons of varying widths: icon-only, short text, and longer text with icon, showing how buttons expand to fit content.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/button/media_12369fcd6780925db0b894096cca27f73d1d08e02.png?width=750&format=png&optimize=medium)

Button with different lengths

If the button has a fixed width, its text can truncate if it’s too long to fit.

![Three buttons at a fixed width: short text fits fully, medium text fits fully, and longer text is truncated with an ellipsis.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/button/media_1a2aed5cad7b1e3f42fe823d95077d56b6170925d.png?width=750&format=png&optimize=medium)

Button with fixed width and different text lengths

The button supports compact and cozy content densities.

![Two button content densities: A – compact (smaller button with tighter padding) and B – cozy (larger button with more padding).](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/button/media_1b517e1e5dcd6d330407acfd4b663c41ed48cd5a1.png?width=750&format=png&optimize=medium)

Compact (A) and cozy (B) content densities

For more information, see [Content Density](../foundations/visual/cozy-compact.md#page-top).

<a id="usage-accessibility"></a>

## Accessibility

SAP follows international standards, such as WCAG and WAI-ARIA, and strives to make our business solutions accessible and inclusive.

For more information, see [Accessibility in SAP Fiori](https://www.sap.com/design-system/fiori-design-web/discover/sap-design-system/product-standards/accessibility-in-sap-fiori) and the [Accessibility Design Tools Handbook](https://www.sap.com/documents/2023/11/bc210d8b-977e-0010-bca6-c68f7e60039b.html).

<a id="usage-keyboard-navigation"></a>

### Keyboard navigation

The following key combinations are supported by the SAPUI5 button component.

\<div\> \<div\>Key Combination\</div\> \<div\>What it Does\</div\> \</div\> \<div\> \<div\>\<strong\>Tab\</strong\>\</div\> \<div\>Moves the focus to the button. If the focus is already there, the focus is moved to the next UI element.\</div\> \</div\> \<div\> \<div\>\<strong\>Shift \+ Tab\</strong\>\</div\> \<div\>Backward navigation.\</div\> \</div\> \<div\> \<div\>\<strong\>Enter/Return\</strong\> or \<strong\>Spacebar\</strong\>\</div\> \<div\>Triggers the action of the focused button.\</div\> \</div\> \<div\> \<div\>\<strong\>Shift\</strong\> or \<strong\>Escape\</strong\>\</div\> \<div\>If the **Spacebar** is pressed, the button is released without triggering its action.\</div\> \</div\>

<a id="usage-screen-reader-support"></a>

### Screen reader support

For additional details on screen reader support and Accessible Rich Internet Applications (ARIA), see [UI5 Screen Reader Support](https://ui5.sap.com/#/topic/33fae3482358438e93daea5232527093) and [WAI-ARIA Authoring](https://www.w3.org/TR/wai-aria-1.2/).

<a id="usage-content"></a>

## Content

<a id="usage-button-text"></a>

### Button Text

- Choose a button text that is short and meaningful. Check out the [UI text guidelines](../foundations/writing-and-wording/ux-writing/ui-text-guidelines-for-sap-fiori.md#page-top) for more information.
- Always use text-only buttons for business actions.
- Use a verb in the imperative for all actions (for example: *Save*, *Cancel*, *Edit*).\
  Note: The grammatical form for actions can differ for other languages. For example, German action labels use the infinitive (*Sichern*, *Abbrechen*, *Bearbeiten*).
- Keep in mind that the text can be up to 300% longer in other languages.
- If you need to show the number of items that will be affected by the action of the button, you can add the number in parentheses. For example, *Edit (3)*.

<a id="usage-icon-buttons"></a>

### Icon Buttons

- Use icon buttons only if the icon metaphor is easily recognizable. Ideally, it should have the same meaning worldwide.
- Make sure the default accessibility text for the icon is correct for your use case. If the text is not ideal, define an app-specific accessibility text.
- Offer a [tooltip](../foundations/best-practices/ui-elements/using-tooltips.md#page-top) to show the label for icon buttons.
- Don’t use the icon control for buttons. Use the icon property for the button instead.

<a id="usage-localization"></a>

### Localization

The button supports left-to-right (LTR) and right-to-left (RTL) reading directions.

![Button in left-to-right layout with an icon on the left followed by English text.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/button/media_14c126d05601d24ba87acd69cce3c60969f452090.png?width=750&format=png&optimize=medium)

*Button – left-to-right*

![Button in right-to-left layout with Arabic text on the left followed by an icon.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/button/media_1f816d1568c08b36e7ffbf95f2019f2c19f73edba.png?width=750&format=png&optimize=medium)

*Button – right-to-left*

<a id="usage-features"></a>

## Features

<a id="usage-badge"></a>

### Badge

The button supports badges to highlight information. There are two badge types: counter badge and attention badge.

**Counter badge:** Displays a number. For example, it displays the number of items in a shopping cart.

![Counter badges on emphasized, standard, and transparent button types, shown in both text and icon-only variants displaying a shopping cart icon and the number 72\.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/button/media_14ba1f812fec39c85fdec108284466d91326aeae3.png?width=750&format=png&optimize=medium)

Emphasized, standard, and transparent buttons with counter badge

**Attention badge:** Highlights the button to draw user's attention. For example, it indicates that a new comment is available.

![Attention badges on emphasized, standard, and transparent button types, shown in both text and icon-only variants.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/button/media_131fea04d5d7c2fb2da392964105410eeba8ae59c.png?width=750&format=png&optimize=medium)

Emphasized, standard, and transparent buttons with attention badge

A button can have only one badge at a time. Avoid combining counter and attention badges.

Depending on whether the button is in compact or cozy form factor, the counter badge is placed differently. If the button is in compact form factor, the counter badge is placed inside the button. If the button is in cozy form factor, the counter badge is placed in the top right corner.

![Counter badge placement: inside the button in compact form factor (above), and in the top-right corner in cozy form factor (below).](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/button/media_1979befac94e2456a8d49ce262a7f5c6193ada350.png?width=750&format=png&optimize=medium)

Counter badge in button with compact (above) and cozy (below) form factor

Buttons with value states can also have counter or attention badges.

![Counter badges (top row) and attention badges (bottom row) shown on buttons in negative, critical, and positive value states.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/button/media_1f3695870e1bae74129c61696c94688ae15e51bea.png?width=750&format=png&optimize=medium)

Counter and attention badges in buttons with different value states

The **focus** of the button appears differently depending on the type of badge.

For counter badges, the focus border appears around the badge, while for attention badges, it appears beneath the badge.

![Focus behavior for badges: focus border appears around the counter badge and beneath the attention badge, shown across emphasized, standard, and transparent types.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/button/media_1dc08e238132d26d4f770e7f3249f8da85207340f.png?width=750&format=png&optimize=medium)

Counter and attention badges in buttons with focus

<a id="usage-framework-comparison"></a>

## Framework Comparison

There are no differences between SAPUI5 and SAP Web Components regarding thе component's behaviors and framework-specific patterns.

<a id="usage-related-links"></a>

## Related Links

<a id="usage-guidelines-1"></a>

#### Guidelines

**Components**\
[Action Placement](../foundations/best-practices/global-patterns/action-placement.md#page-top)\
[Menu Button](menu-button.md#page-top)\
[Toggle Button](toggle-button.md#page-top)\
[Segmented Button](segmented-button.md#page-top)

<a id="usage-implementation-1"></a>

#### Implementation

**SAPUI5**\
[Button](https://ui5.sap.com/#/entity/sap.m.Button) (samples)\
[Button](https://ui5.sap.com/#/api/sap.m.Button) (API reference)

**UI5 Web Components**\
[Button](https://ui5.github.io/webcomponents/components/Button/)

<a id="usage-ui-kit-figma"></a>

#### UI Kit (Figma)

[SAP Fiori for Web UI Kit](https://www.figma.com/community/file/1494295794601744471/sap-fiori-for-web-ui-kit) / Button

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/button/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/button": {"": "page-top", "button": "page-top", "usage": "tab-usage", "intro": "usage-intro", "component-availability": "usage-component-availability", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "display-types": "usage-display-types", "hierarchy-types": "usage-hierarchy-types", "emphasized": "usage-emphasized", "standard": "usage-standard", "transparent": "usage-transparent", "states": "usage-states", "component-states": "usage-component-states", "interaction-states": "usage-interaction-states", "focus-state": "usage-focus-state", "value-states": "usage-value-states", "behavior-and-interaction": "usage-behavior-and-interaction", "mouse-interaction": "usage-mouse-interaction", "touch-interaction": "usage-touch-interaction", "tooltip": "usage-tooltip", "responsiveness": "usage-responsiveness", "accessibility": "usage-accessibility", "keyboard-navigation": "usage-keyboard-navigation", "screen-reader-support": "usage-screen-reader-support", "content": "usage-content", "button-text": "usage-button-text", "icon-buttons": "usage-icon-buttons", "localization": "usage-localization", "features": "usage-features", "badge": "usage-badge", "framework-comparison": "usage-framework-comparison", "related-links": "usage-related-links", "guidelines-1": "usage-guidelines-1", "implementation-1": "usage-implementation-1", "ui-kit-figma": "usage-ui-kit-figma"}, "/design-system/fiori-design-web/v1-154/ui-elements/button/usage": {"": "tab-usage", "intro": "usage-intro", "component-availability": "usage-component-availability", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "display-types": "usage-display-types", "hierarchy-types": "usage-hierarchy-types", "emphasized": "usage-emphasized", "standard": "usage-standard", "transparent": "usage-transparent", "states": "usage-states", "component-states": "usage-component-states", "interaction-states": "usage-interaction-states", "focus-state": "usage-focus-state", "value-states": "usage-value-states", "behavior-and-interaction": "usage-behavior-and-interaction", "mouse-interaction": "usage-mouse-interaction", "touch-interaction": "usage-touch-interaction", "tooltip": "usage-tooltip", "responsiveness": "usage-responsiveness", "accessibility": "usage-accessibility", "keyboard-navigation": "usage-keyboard-navigation", "screen-reader-support": "usage-screen-reader-support", "content": "usage-content", "button-text": "usage-button-text", "icon-buttons": "usage-icon-buttons", "localization": "usage-localization", "features": "usage-features", "badge": "usage-badge", "framework-comparison": "usage-framework-comparison", "related-links": "usage-related-links", "guidelines-1": "usage-guidelines-1", "implementation-1": "usage-implementation-1", "ui-kit-figma": "usage-ui-kit-figma"}} -->
