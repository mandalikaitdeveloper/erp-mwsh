# Menu Button

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/menu-button)

The menu button offers a set of options for an action, displayed in a menu.

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/menu-button/usage)

This guideline now covers both SAPUI5 and SAP Web Components. [Learn more](../discover/get-started/ui-elements-sap-design-system.md#page-transition-to-unified-component-guidelines).

Information

Icon

false

<a id="usage-intro"></a>

## Intro

The menu button is a UI component that opens a menu containing a list of related actions for the user to select from. In split mode, the menu button also supports a default action that can be triggered directly without opening the menu.

![Two menu buttons with dropdown arrows: a regular menu button on the left and a split menu button on the right.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/menu-button/media_1cb9e42efba685645091ae791907791cd94037f85.png?width=750&format=png&optimize=medium)

Regular menu button and split menu button

<a id="usage-component-availability"></a>

### Component availability

The menu button component is available in the following libraries:

\<div\> \<div data-valign\="middle"\>Library\</div\> \<div data-valign\="middle"\>Technical Name\</div\> \<div data-valign\="middle"\>Identifier\</div\> \</div\> \<div\> \<div data-valign\="middle"\>SAPUI5 Demo Kit\</div\> \<div\>\<a href\="https%3A%2F%2Fui5.sap.com%2F%23%2Fentity%2Fsap.m.MenuButton"\>sap.m.MenuButton\</a\>\</div\> \<div data-valign\="middle"\>:badge, info, large, \_, SAPUI5:\</div\> \</div\> \<div\> \<div data-valign\="middle"\>SAP Web Components\</div\> \<div data-valign\="middle"\>\<a href\="https%3A%2F%2Fui5.github.io%2Fwebcomponents%2Fcomponents%2Fmain%2FButton%2F"\>ui5-button\</a\>\<div\>\<a href\="https%3A%2F%2Fui5.github.io%2Fwebcomponents%2Fcomponents%2FSplitButton%2F"\>ui5-split-button\</a\>\</div\>\</div\> \<div data-valign\="middle"\>:badge, info, large, \_, SAP Web Components:\</div\> \</div\> \<div\> \<div data-valign\="middle"\>SAP Fiori for Web UI Kit (Figma)\</div\>\<div data-valign\="middle"\>\<a href\="https%3A%2F%2Fwww.figma.com%2Fcommunity%2Ffile%2F1494295794601744471"\>Menu Button\</a\>\<div\>\<a href\="https%3A%2F%2Fwww.figma.com%2Fcommunity%2Ffile%2F1494295794601744471"\>Split Button\</a\>\</div\>\</div\> \<div data-valign\="middle"\>:badge, info, large, \_, Figma:\</div\> \</div\> \</div\>

The guideline covers the menu button component. For other button types, see the [Buttons Overview](../foundations/best-practices/ui-elements/buttons-overview.md#page-top).

<a id="usage-when-to-use"></a>

## When to Use

**Do**

Use the regular menu button to:

- Group related actions when there is no clear default action.

Use the split menu button to:

- Group related actions when one action is used more often than the others.

**Don't**

Don’t use the menu or split menu button to:

- Switch between different states. Use the [toggle button](toggle-button.md#page-top) or the [switch](switch.md#page-top) instead.
- Perform individual actions that are not intended to be grouped. Use the simple [button](button.md#page-top) instead.

toptip

- Use regular and split menu buttons to group actions in a single menu, including items and submenus.
- Use the regular menu button to group related, equivalent actions under a single trigger.
- Use the split menu button when one action is used more often than the others.
- In split mode, describe the default action in the button text. If the default action appears as an icon only, use icons for all menu items.
- Apply [button text](button.md#usage-button-text) and [icon buttons](button.md#usage-icon-buttons) guidelines to menu buttons to ensure actions are clear.
- Use the emphasized menu button for primary actions.
- Use the standard menu button for secondary actions.
- Use the transparent menu button for tertiary actions.
- Always pair icon-only menu buttons with a tooltip that labels the action.

<a id="usage-anatomy"></a>

## Anatomy

The menu button component consists of the following elements:

1. **Background:** Indicates the button state using different colors.
2. **Text:** Describes actions triggered by the menu button or the default action of the split button type.
3. **Arrow:** Indicates that the button opens a menu with multiple items.
4. **Separator:** Indicates that the two areas in the split menu button trigger different actions.

![Regular and split menu button anatomy with numbered labels pointing to the background (1), text (2), dropdown arrow (3), and separator (3) in the split menu button.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/menu-button/media_1bbfc32ab45fc8371caa47a6fb962f9cd0b474444.png?width=750&format=png&optimize=medium)

Regular and split menu button anatomy

<a id="usage-types"></a>

## Types

There are two types of menu buttons. Both open a menu with items. These items trigger actions or open further submenus.

![Two open menu buttons labeled A and B: A shows a regular menu with four items, and B shows a split menu button with a submenu opened from the first menu item.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/menu-button/media_12473772220aca640ed1ee98943f9ab8882a51c48.png?width=750&format=png&optimize=medium)

Menu button with opened menu (A) and split menu button with opened menu and submenu (B)

<a id="usage-regular"></a>

### Regular

The regular menu button groups related actions under a single trigger.

![Regular menu button labeled Paste followed by another one with a dropdown menu showing the options Paste, Paste Special, Paste as Plain Text, and Paste as Hyperlink.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/menu-button/media_1b1c521787673ba0fe12d62fe66195c665be0bd8f.png?width=750&format=png&optimize=medium)

Regular type

<a id="usage-split"></a>

### Split

The split menu button is separated into two interactive areas by a divider – the text area, which triggers the default action, and the arrow icon, which opens the menu. The split menu button combines multiple actions and highlights a primary action.

In split mode, the text describes the default action. If the default action is displayed as an icon only, all the menu items must contain icons.

![Two split menu buttons labeled Paste: the left button is closed, and the right button shows an open dropdown menu with the options Paste, Paste Special, Paste as Plain Text, and Paste as Hyperlink.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/menu-button/media_10c65ddc1d270f4c3d8ebe4f8c3cff2c68edb05ab.png?width=750&format=png&optimize=medium)

Split type

<a id="usage-display-types"></a>

### Display types

The menu button supports three display types.

**A:** Text only\
**B:** Icon only\
**C:** Text and icon

![Three display types for menu and split buttons: A) Text only ("Menu Button", "Split Button"), B) Icon only (with dropdown arrows), and C) Text and icon combined.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/menu-button/media_1079d7bb7d2dd64d2da60668bb2d275ded24a1d24.png?width=750&format=png&optimize=medium)

Display types

<a id="usage-hierarchy-types"></a>

### Hierarchy types

<a id="usage-emphasized"></a>

#### Emphasized

The emphasized menu button appears with a blue background and white text and icons. Use it for primary actions.

![Six primary menu buttons arranged in two columns, showing regular and split menu button variants with text labels, icon-only buttons, and combined icon-and-text buttons.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/menu-button/media_1ffa0da00194c5c37776906d1da3a6c80620a2495.png?width=750&format=png&optimize=medium)

Emphasized type

<a id="usage-standard"></a>

#### Standard

The standard menu button appears with a white background and subtle gray border. Use it for secondary actions.

![Six secondary menu buttons with white backgrounds arranged in two columns, showing regular and split menu button variants with text labels, icon-only buttons, and combined icon-and-text buttons.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/menu-button/media_1281f9d8fbfc6384a47ba2af696231f87d0d1df1c.png?width=750&format=png&optimize=medium)

Standard type

<a id="usage-transparent"></a>

#### Transparent

The transparent menu button appears with a transparent background and no border. Use it for tertiary actions.

![Six tertiary menu buttons with transparent backgrounds arranged in two columns, showing regular and split menu button variants with text labels, icon-only buttons, and combined icon-and-text buttons.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/menu-button/media_109412a932df12501e66fd510cabd8244ebd40a7f.png?width=750&format=png&optimize=medium)

Transparent type

<a id="usage-states"></a>

## States

<a id="usage-component-states"></a>

### Component states

The menu button has two component states: enabled and disabled.

**A: Enabled:** Displays an interactive state and supports selection.\
**B: Disabled:** Displays a non-interactive state.

![Two rows of regular and split menu buttons in enabled (interactive) and disabled (non-interactive) states.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/menu-button/media_1c2c131626c4724914aaf5205c9f8dea0c6994de1.jpg?width=750&format=jpg&optimize=medium)

Enabled (A) and disabled (B) states

For more information, see [Component States](../foundations/interaction/states/interaction-foundations-component-states.md#page-top).

<a id="usage-interaction-states"></a>

### Interaction states

The menu button has three interaction states: regular, hover, and down.

**A. Regular:** Displays the default interaction state.\
**B. Hover:** Displays the hover state when the cursor is over an enabled menu button.\
**C. Down:** Displays the pressed state during interaction.

![Three columns of regular and split menu buttons displaying regular, hover, and down states.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/menu-button/media_15e9bcaa91d0dbc9693f93b47005425d7b13162f2.png?width=750&format=png&optimize=medium)

Regular (A), hover (B), and down (C) states

For more information, see [Interaction States](../foundations/interaction/states/interaction-foundations-interaction-states.md#page-top).

<a id="usage-focus-states"></a>

### Focus states

The focus state indicates which component is currently focused and provides visual feedback for users who rely on assistive technology or don’t use a mouse.

**Focus** state appears as an additional visible border that the menu button receives.

When interacting using a keyboard, the focus state appears on the entire split menu button. When interacting using a mouse, it appears only on the specific area the user clicks.

![Four menu buttons displaying focus outlines around different areas, including the full button, text area, and dropdown arrow area.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/menu-button/media_1555606cf48abfb18e56eb3f442df1f58c236c58b.png?width=750&format=png&optimize=medium)

Focus states

For more information, see [Focus States](../foundations/interaction/states/interaction-foundations-focus-states.md#page-top).

<a id="usage-value-states"></a>

### Value states

Menu buttons support value states to indicate status using distinct colors.

**A. Negative:** Indicates an error or issue that requires resolution.\
**B. Critical:** Signals a warning or something that needs caution or a follow-up action.\
**C. Positive:** Shows success or confirmation that an action has been completed.

![Regular and split menu buttons in negative (red), critical (yellow), and positive (green) states.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/menu-button/media_1feb7bba763f60ac1c2d47ed5774305f6d6e13cd4.png?width=750&format=png&optimize=medium)

Negative (A), critical (B), and positive (C) states

For more information, see [Value States](../foundations/interaction/states/interaction-foundations-value-states.md#page-top).

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

<a id="usage-mouse-interaction"></a>

### Mouse interaction

<a id="usage-regular-menu-button"></a>

#### Regular menu button

The regular menu button has a single interactive area. Selecting it opens a [menu](menu.md#page-top) that contains multiple available actions.

**A:** When clicking on the menu button without releasing the click, the down and focus states are applied.\
**B:** After releasing the click, the menu opens, and the focus state is applied on the first item.

![Pressed regular menu button (A) and a regular menu button (B) with open menu showing four options Add New Pin, Shared Images, Share Location, and Export Map.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/menu-button/media_19d6c2c060bc4deaccd9a9f5f40459169a558fe55.png?width=750&format=png&optimize=medium)

Regular menu button interaction

<a id="usage-split-menu-button"></a>

#### Split menu button

The split menu button consists of two interactive areas: the default action and the arrow icon. Selecting the default action triggers the default action directly, while selecting the arrow icon opens a dropdown menu with additional actions. A separator between the two interactive areas indicates that they trigger different behaviors. When a menu item is chosen, its action is triggered and the menu closes.

**A:** When clicking on the right interactive area without releasing the click, the down and focus states are applied. The left interactive area stays in regular state.\
**B:** After releasing the click, the menu opens, and focus state applies on the first option.

![Pressed Split Menu Button (A) and a Split Menu button (B) with open menu showing four options Add New Pin, Shared Images, Share Location, and Export Map.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/menu-button/media_1829effc3a358fa50df9a4065145e0f0fc7de19bc.png?width=750&format=png&optimize=medium)

Split menu button interaction

<a id="usage-touch-interaction"></a>

### Touch interaction

On touch devices, the behavior is similar to the mouse interaction, without the hover and focus states.

For more information, see [Gestures](../foundations/interaction/gestures.md#page-top).

<a id="usage-tooltip"></a>

### Tooltip

Always provide a tooltip when the menu button appears as icon-only.

![Icon-only menu button and split button with tooltips displayed on hover, labeled Actions and Default Action.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/menu-button/media_14025310ec2542a7ca63def0fae73a016693bd9d7.png?width=750&format=png&optimize=medium)

Icon-only menu and split buttons with tooltip

Display an “Open Menu” tooltip on the arrow icon in split menu buttons.

![Split Menu button with Open Menu tooltip displayed below a cursor that is hovering over the dropdown arrow.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/menu-button/media_1bc841585e44903ab80af143835ddba11d4e0b99d.png?width=750&format=png&optimize=medium)

A split button with a tooltip displayed on the arrow icon

For more information, see [Using Tooltips](../foundations/best-practices/ui-elements/using-tooltips.md#page-top).

<a id="usage-menu-position"></a>

### Menu position

By default, the menu is horizontally left-aligned to the menu button. Alternatively, it can also be center-aligned or right-aligned.

By default, when sufficient space is available, the menu appears below the menu button.

![Three split menu buttons with open menus aligned left, center, and right below the buttons.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/menu-button/media_1a17a8e923ce1efe499effc51865cbc47e3221d9d.png?width=750&format=png&optimize=medium)

Menu position: below the menu button

If space is limited, the menu opens above the menu button to ensure full visibility and to avoid overlapping or extending beyond the viewport.

![Three split menu buttons with open menus aligned above the buttons to the left, center, and right.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/menu-button/media_1e42ce36425f3e40e75fd5501ae2fab024f29e906.png?width=750&format=png&optimize=medium)

Menu position: above the menu button

<a id="usage-default-action-badge-info-large-_-sapui5-only"></a>

### Default action :badge, info, large, \_, SAPUI5 Only:

In a split menu button, the left interactive area’s default action can be either static or dynamic.

<a id="usage-static"></a>

#### Static

After triggering the default action or an action from the menu, the default action of the left interactive area stays unchanged.

![Split menu button labeled Create with an open menu showing two actions, followed by the same button after selection with the default action unchanged.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/menu-button/media_1270cf0760e89d72d2ec449c19f02ec7f26fe402d.png?width=750&format=png&optimize=medium)

Static default action

<a id="usage-dynamic"></a>

#### Dynamic

After triggering an action from the menu, the triggered action becomes the new default action of the left interactive area.

![Split menu button labeled Create with an open menu showing two actions, followed by the same button after selection with the chosen action becoming the new default action.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/menu-button/media_1093edf8f6890eff80954b568f28f79a17b003c04.png?width=750&format=png&optimize=medium)

Dynamic default action

<a id="usage-responsiveness"></a>

## Responsiveness

By default, the menu button fits the width of the text.

![Two groups of menu and split menu buttons in short, medium, and long widths that adjust to the content length.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/menu-button/media_1fe542466c59fd31bbeaba1d266cd3f55348f65c7.png?width=750&format=png&optimize=medium)

Menu and split buttons with different lengths

If the menu button has a fixed width, its text can truncate if it’s too long to fit.

![Two groups of menu and split menu buttons with fixed widths showing truncated text in the bottom row for longer labels.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/menu-button/media_1e487ca45169fd1f6884bc3542d41db42eface17d.png?width=750&format=png&optimize=medium)

Menu and split buttons with a fixed width and different text length

The menu button supports cozy and compact content densities.

![Regular and split menu buttons shown in cozy (top row) and compact (bottom row) layouts.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/menu-button/media_18b9b94bd253fc7695b6fb95e175619cd7165ebfa.png?width=750&format=png&optimize=medium)

Cozy content density (top) and compact content density (bottom)

For more information, see [Content Density](../foundations/visual/cozy-compact.md#page-top).

<a id="usage-accessibility"></a>

## Accessibility

SAP follows international standards, such as WCAG and WAI-ARIA, and strives to make our business solutions accessible and inclusive.

For more information, see [Accessibility in SAP Fiori](https://www.sap.com/design-system/fiori-design-web/discover/sap-design-system/product-standards/accessibility-in-sap-fiori) and the [Accessibility Design Tools Handbook](https://www.sap.com/documents/2023/11/bc210d8b-977e-0010-bca6-c68f7e60039b.html).

<a id="usage-keyboard-navigation"></a>

### Keyboard navigation

The following keyboard combinations are supported by the SAPUI5 menu button component.

\<div\> \<div\>Key combination\</div\> \<div\>What it does\</div\> \</div\> \<div\> \<div\>\<strong\>Tab\</strong\>\</div\> \<div\>Moves the focus to the button. If the focus is already there, the focus is moved to the next UI element.\</div\> \</div\> \<div\> \<div\>\<strong\>Shift \+ Tab\</strong\>\</div\> \<div\>Backward navigation.\</div\> \</div\> \<div\> \<div\>\<strong\>Enter/ Return\</strong\> or \<strong\>Spacebar\</strong\>\</div\> \<div\>In regular mode, opens the menu and sets the focus to the first item.\<br\>In split button mode, if the entire menu button or the left interactive area is focused, triggers the default action. If the right interactive area is focused, opens the menu and sets the focus to the first item.\</div\> \</div\> \<div\> \<div\>\<strong\>Shift\</strong\> or \<strong\>Esc\</strong\>\</div\> \<div\>On pressed **Space/Enter**, additionally pressing **Shift/Esc** releases the menu button without triggering the associated action.\</div\> \</div\> \<div\> \<div\>\<strong\>Alt \+ Up Arrow\</strong\> or\<br\>\<strong\>Alt \+ Down Arrow\</strong\> or \<strong\>F4\</strong\>\</div\> \<div\>If the menu is closed, opens the menu and sets focus to the first item.\<br\>If the menu is opened, closes the menu and sets focus back to the button.\</div\> \</div\> \<div\> \<div\>\<strong\>Up Arrow\</strong\>\<br\>\<strong\>Down Arrow\</strong\>\</div\> \<div\>If the menu is closed, the menu opens and the focus is set to the first item.\<br\>If the menu is open, the key navigates through the items.\</div\> \</div\>

<a id="usage-screen-reader-support"></a>

### Screen reader support

For additional details on screen reader support and Accessible Rich Internet Applications (ARIA), see [UI5 Screen Reader Support](https://ui5.sap.com/#/topic/33fae3482358438e93daea5232527093) and [WAI-ARIA Authoring](https://www.w3.org/TR/wai-aria-1.2/).

<a id="usage-content"></a>

## Content

<a id="usage-text"></a>

### Text

- Choose a button text that is short and meaningful. Check out the [UI text guidelines](../foundations/writing-and-wording/ux-writing/ui-text-guidelines-for-sap-fiori.md#page-top) for more information.
- Keep in mind that the text can be up to 300% longer in other languages.

<a id="usage-truncation"></a>

### Truncation

- Keep button labels within the button width to avoid truncation. If truncation is unavoidable due to design constraints, ensure the truncated text still conveys the intended action clearly.
- Adjust button or text size responsively to reduce truncation across screen sizes.

For more information, see [Wrapping and Truncation](../foundations/interaction/wrapping-and-truncation.md#page-top).

<a id="usage-localization"></a>

### Localization

The menu button supports left-to-right (LTR) and right-to-left (RTL) reading directions. All features work in both directions.

![Regular and split menu buttons in a left-to-right layout, shown as text-only, icon-only, and combined icon-and-text variants with dropdown arrows aligned to the right.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/menu-button/media_166cd48a6b13fe8d7e44ab5bc8cd9f33c111e5203.png?width=750&format=png&optimize=medium)

*Menu button – left-to-right*

![Regular and split menu buttons in a right-to-left layout, shown as text-only, icon-only, and combined icon-and-text variants with dropdown arrows aligned to the left.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/menu-button/media_1b2bc7acbec9c28ab87179a62950e7ca50d1f16d1.png?width=750&format=png&optimize=medium)

*Menu button – right-to-left*

<a id="usage-framework-comparison"></a>

## Framework Comparison

Some behaviors differ between frameworks due to implementation specifics. In SAP Web Components, the menu button is not a standalone component but a pattern built from a regular button (ui5-button) with a down-arrow icon, which indicates that it opens a menu (ui5-menu). The split button is available as a dedicated component (ui5-split-button) in SAP Web Components, while in SAPUI5, the split button behavior is provided as a type of the dedicated menu button component.

The table below summarizes the differences between SAPUI5 and SAP Web Components.

\<div\> \<div\>Feature\</div\> \<div\>SAPUI5\</div\> \<div\>SAP Web Components\</div\> \</div\> \<div\> \<div\>In a split menu button, the left interactive area’s default action can be either static or dynamic. For more information, see the \<a href\="https://www.sap.com/design-system/fiori-design-web/ui-elements/menu-button#default-action"\>Default action\</a\> section.\</div\> \<div\>Available\</div\> \<div\>Not available\</div\> \</div\> \</div\>

<a id="usage-related-links"></a>

## Related Links

<a id="usage-guidelines-1"></a>

#### Guidelines

**Components**\
[Button](button.md#page-top)\
[Toggle Button](toggle-button.md#page-top)\
[Segmented Button](segmented-button.md#page-top)\
[Menu](menu.md#page-top)

<a id="usage-implementation-1"></a>

#### Implementation

**SAPUI5**\
[Menu Button](https://ui5.sap.com/#/entity/sap.m.MenuButton) (samples)\
[Menu Button](https://ui5.sap.com/#/api/sap.m.MenuButton) (API reference)

**SAP Web Components**\
[Menu Button](https://ui5.github.io/webcomponents/components/Button/#menu-button)\
[Split Button](https://ui5.github.io/webcomponents/components/SplitButton/)

<a id="usage-ui-kit-figma"></a>

#### UI Kit (Figma)

[SAP Fiori for Web UI Kit](https://www.figma.com/community/file/1494295794601744471/sap-fiori-for-web-ui-kit) / Menu Button

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/menu-button/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/menu-button": {"": "page-top", "menu-button": "page-top", "usage": "tab-usage", "intro": "usage-intro", "component-availability": "usage-component-availability", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "regular": "usage-regular", "split": "usage-split", "display-types": "usage-display-types", "hierarchy-types": "usage-hierarchy-types", "emphasized": "usage-emphasized", "standard": "usage-standard", "transparent": "usage-transparent", "states": "usage-states", "component-states": "usage-component-states", "interaction-states": "usage-interaction-states", "focus-states": "usage-focus-states", "value-states": "usage-value-states", "behavior-and-interaction": "usage-behavior-and-interaction", "mouse-interaction": "usage-mouse-interaction", "regular-menu-button": "usage-regular-menu-button", "split-menu-button": "usage-split-menu-button", "touch-interaction": "usage-touch-interaction", "tooltip": "usage-tooltip", "menu-position": "usage-menu-position", "default-action-badge-info-large-_-sapui5-only": "usage-default-action-badge-info-large-_-sapui5-only", "static": "usage-static", "dynamic": "usage-dynamic", "responsiveness": "usage-responsiveness", "accessibility": "usage-accessibility", "keyboard-navigation": "usage-keyboard-navigation", "screen-reader-support": "usage-screen-reader-support", "content": "usage-content", "text": "usage-text", "truncation": "usage-truncation", "localization": "usage-localization", "framework-comparison": "usage-framework-comparison", "related-links": "usage-related-links", "guidelines-1": "usage-guidelines-1", "implementation-1": "usage-implementation-1", "ui-kit-figma": "usage-ui-kit-figma"}, "/design-system/fiori-design-web/v1-154/ui-elements/menu-button/usage": {"": "tab-usage", "intro": "usage-intro", "component-availability": "usage-component-availability", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "regular": "usage-regular", "split": "usage-split", "display-types": "usage-display-types", "hierarchy-types": "usage-hierarchy-types", "emphasized": "usage-emphasized", "standard": "usage-standard", "transparent": "usage-transparent", "states": "usage-states", "component-states": "usage-component-states", "interaction-states": "usage-interaction-states", "focus-states": "usage-focus-states", "value-states": "usage-value-states", "behavior-and-interaction": "usage-behavior-and-interaction", "mouse-interaction": "usage-mouse-interaction", "regular-menu-button": "usage-regular-menu-button", "split-menu-button": "usage-split-menu-button", "touch-interaction": "usage-touch-interaction", "tooltip": "usage-tooltip", "menu-position": "usage-menu-position", "default-action-badge-info-large-_-sapui5-only": "usage-default-action-badge-info-large-_-sapui5-only", "static": "usage-static", "dynamic": "usage-dynamic", "responsiveness": "usage-responsiveness", "accessibility": "usage-accessibility", "keyboard-navigation": "usage-keyboard-navigation", "screen-reader-support": "usage-screen-reader-support", "content": "usage-content", "text": "usage-text", "truncation": "usage-truncation", "localization": "usage-localization", "framework-comparison": "usage-framework-comparison", "related-links": "usage-related-links", "guidelines-1": "usage-guidelines-1", "implementation-1": "usage-implementation-1", "ui-kit-figma": "usage-ui-kit-figma"}} -->
