# Menu

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/menu)

A menu offers the user a list of alternative actions.

<a id="page-technical-name-of-the-component"></a>

#### \<technical name of the component\>

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/menu/usage)

This guideline now covers both SAPUI5 and SAP Web Components. [Learn more](../discover/get-started/ui-elements-sap-design-system.md#page-transition-to-unified-component-guidelines).

Information

Icon

false

<a id="usage-intro"></a>

## Intro

The menu is a UI component used to display a list of actions. Actions can be grouped in submenus.

![A standard menu showing different items – New File, New Folder (grayed out), Open, and Close.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/menu/media_14865847a0c04eeaf8b798ca7c2297903451442c6.png?width=750&format=png&optimize=medium)

Menu

<a id="usage-component-availability"></a>

### Component availability

The menu component is available in the following libraries:

\<div\> \<div data-valign\="middle"\>Library\</div\> \<div data-valign\="middle"\>Technical Name\</div\> \<div data-valign\="middle"\>Identifier\</div\> \</div\> \<div\> \<div data-valign\="middle"\>SAPUI5 Demo Kit\</div\> \<div\>\<a href\="https%3A%2F%2Fui5.sap.com%2F%23%2Fentity%2Fsap.m.Menu"\>sap.m.Menu\</a\>\</div\> \<div data-valign\="middle"\>:badge, info, large, \_, SAPUI5:\</div\> \</div\> \<div\> \<div data-valign\="middle"\>SAP Web Components\</div\> \<div data-valign\="middle"\>\<a href\="https%3A%2F%2Fui5.github.io%2Fwebcomponents%2Fcomponents%2FMenu%2F"\>ui5-menu\</a\>\</div\> \<div data-valign\="middle"\>:badge, info, large, \_, SAP Web Components:\</div\> \</div\> \<div\> \<div data-valign\="middle"\>SAP Fiori for Web UI Kit (Figma)\</div\> \<div data-valign\="middle"\>\<a href\="https%3A%2F%2Fwww.figma.com%2Fcommunity%2Ffile%2F1494295794601744471"\>Menu\</a\>\</div\> \<div data-valign\="middle"\>:badge, info, large, \_, Figma:\</div\> \</div\>

<a id="usage-when-to-use"></a>

## When to Use

**Do**

Use the menu to:

- Display more than one action.
- Keep the user in the current context.
- Display only a small number of actions.

**Don't**

Don’t use the menu to:

- Provide only one option. Use a [button](button.md#page-top) instead.
- Provide a primary default action with additional secondary actions – use a [split button](button.md) instead.

toptip

- Use a limited number of menu items to maintain clarity and support quick scanning.
- Use single-level navigation or add submenus for nested levels. Keep nesting minimal to avoid complexity.
- Use single- or multiple-selection patterns based on the interaction requirement.
- When incorporating icons in menu list items, maintain consistent spacing across all to ensure proper alignment and improve readability.
- Use separators to group-related actions. Avoid excessive use to maintain scannability.
- Display tooltips for menu items when text is truncated or when additional clarification is required.

<a id="usage-anatomy"></a>

## Anatomy

<a id="usage-menu"></a>

### Menu

1. **Menu:** Container shown as an overlay.
2. **Menu Item:** List item that represents an action.
3. **Separator (optional):** Horizontal line that groups the menu items.

![Menu anatomy with numbered pointers: 1\. Container, 2\. Menu item, 3\. Separator.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/menu/media_1ebb95b6c46a4ae1af579555e1ff12d034e54c4a8.png?width=750&format=png&optimize=medium)

Menu anatomy

<a id="usage-menu-item"></a>

### Menu Item

1. **Icon (optional):** Indicates the action triggered by the menu item.
2. **Text:** Describes the action that is triggered by the menu item. The text is mandatory.
3. **Additional text, icon, or both (optional):** Displayed at the end of the menu item to indicate a keyboard shortcut or a checkmark for selection.
4. **Navigation indicator:** Indicates that a submenu is available for the menu item.

The menu item adapts automatically based on the included elements.

![Menu item anatomy showing icon (1), text (2), additional text (3), and navigation indicator (4).](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/menu/media_1714fdf254118d879078f957a06532591622fe58c.png?width=750&format=png&optimize=medium)

Menu item anatomy

<a id="usage-types"></a>

## Types

<a id="usage-standard-menu"></a>

### Standard menu

The standard menu supports a single level of navigation. Use it for a simple list of actions without additional hierarchy.

![A simple standard menu with text-only items: Add Pin, Share Images, Share Location, Export Map.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/menu/media_1d538c3a8c21c9a321892cd930da6cc33e15cf758.png?width=750&format=png&optimize=medium)

Standard menu without icons, navigation elements, or shortcuts

<a id="usage-menu-with-submenus"></a>

### Menu with submenus

A menu with submenus supports nested navigation, allowing related actions to be grouped without overcrowding a single level. Submenus help organize the menu items logically, but the number of levels should be limited to keep navigation clear and easy to use.

![Menu with nested submenus with multiple levels of navigation.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/menu/media_137653f27a9be5256e9f34adb86498c1ee3abc7f2.png?width=750&format=png&optimize=medium)

Menu with submenus

<a id="usage-menu-with-icons"></a>

### Menu with icons

A menu that uses icons alongside text labels enhances visual recognition and usability. When icons are included, ensure consistent spacing is maintained across all menu items to preserve alignment and improve readability.

![Menu with icons displayed next to text labels Sort, Settings, Show Chart.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/menu/media_1f3f8b2a432f4610676c69514f1ec927f3f526cd5.png?width=750&format=png&optimize=medium)

Menu with icons

<a id="usage-menu-with-shortcuts"></a>

### Menu with shortcuts

A menu with shortcuts supports access to items using key combinations.

![Menu with icons displayed to the left of the text labels Sort, Settings, Show Chart and keyboard shortcuts displayed to the right of the first two (Sort and Settings) \- Ctrl\+3 and Ctrl\+.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/menu/media_1b3f0291998c789579bb53fa36884331503cf877c.png?width=750&format=png&optimize=medium)

Menu with shortcuts

<a id="usage-menu-with-single--and-multi-select-items"></a>

### Menu with single- and multi-select items

When there is need to show which option or options are active within a group of related menu items, a menu with single- or multi-selection can be used.

**A. Menus with single-select items** allow users to select only one item at a time. Selecting a new item automatically deselects the previously selected one.\
**B. Menus with multi-select items** allow users to select or deselect several items at a time.

![Side-by-side examples of single-selection menu and multi-selection menu showing check marks on the first and third items.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/menu/media_1c229bca07d264ec06adb3816d7454dc5486bd289.png?width=750&format=png&optimize=medium)

Menu with single- (A) and multi-select (B) items

<a id="usage-context-menu"></a>

### Context menu

The menu component can be used as a context menu, providing similar behavior to a standard menu. Right-clicking opens the context menu with actions relevant to the selected item or focused area.

![Context menu opened on a UI element showing available actions: Add Pin, Share Images, Share Location, Export Map.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/menu/media_173079572526c79a46194d2191a8c15c1ff294169.png?width=750&format=png&optimize=medium)

Context menu

<a id="usage-menu-item-options"></a>

### Menu item options

A menu item can include an icon, text, a shortcut, or a selection indicator.

The menu item supports displaying both a shortcut and a checkmark. If a navigation arrow is present, the shortcut and checkmark are not displayed.

**A:** Text only\
**B:** Text and navigation indicator\
**C:** Text and shortcut\
**D:** Text and checkmark\
**E:** Text, shortcut, and checkmark

All menu items options can be displayed with or without an icon.

![Grid showing all menu item variants: text only, with navigation indicator, keyboard shortcut, checkmark, and combination of text, shortcut and checkmark, alongside another column of the same variants starting with an icon.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/menu/media_1af7f02abd92d602fc9e7a7acdc1982d220ae7d73.png?width=750&format=png&optimize=medium)

Menu item options

<a id="usage-states"></a>

## States

<a id="usage-component-states"></a>

### Component states

The menu item supports two component states: enabled and disabled.

**A. Enabled:** Displays the interactive state.\
**B. Disabled:** Displays a non-interactive state.

![Menu items in enabled (regular) and disabled (grayed out) states.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/menu/media_12bc65f50e06b52d1386044e77bc973f395481de2.png?width=750&format=png&optimize=medium)

Component states

For more information, see [Component States](../foundations/interaction/states/interaction-foundations-component-states.md#page-top).

<a id="usage-interaction-states"></a>

### Interaction states

The menu item has three interaction states: regular, hover, and down.

**A. Enabled:** Displays the default state.\
**B. Hover:** Displays the hover state when the cursor is over an enabled menu item.\
**C. Down:** Displays the down state while the menu item is pressed.

![Menu items showing regular, hover, and down (pressed) interaction states.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/menu/media_1f688b4b017ed8430473dabc2500a54997f7b057d.png?width=750&format=png&optimize=medium)

Interaction states

For more information, see [Interaction States](../foundations/interaction/states/interaction-foundations-interaction-states.md#page-top).

<a id="usage-focus-state"></a>

### Focus state

The focus state indicates which element is focused. Keyboard and assistive technology users rely on the focus state to follow the interaction.

**Focus** state appears as an additional border around the menu item. Disabled menu items (B) can also receive focus.

![Focused menu items in enabled and disabled states with visible focus border.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/menu/media_161131665c24b21417414e04b1b3f389529bd38bb.png?width=750&format=png&optimize=medium)

Focused menu item in enabled (A) and disabled (B) state

For more information, see [Focus States](../foundations/interaction/states/interaction-foundations-focus-states.md#page-top).

<a id="usage-selection-states"></a>

### Selection states

The menu has two types of selection states, depending on the menu item used: a navigation item or an item with a checkmark.

<a id="usage-selection-states-of-navigation-menu-item"></a>

#### Selection states of navigation menu item

**A. Unselected** is the default state of the navigation menu item.\
**B. Selected** indicates the menu item that triggered the submenu.\
**C. Selected hover** displays the hover state for a selected item.

![Selection states for navigation items (unselected, selected, selected hover).](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/menu/media_182fc56f2a571a2a78c2b171204369bf790aec59c.png?width=750&format=png&optimize=medium)

Selection states of menu navigation item

<a id="usage-selection-states-of-checkmark-menu-item"></a>

#### Selection states of checkmark menu item

**A. Unselected** is the default state of selectable menu item.\
**B. Selected** indicates that the menu item with checkmark was selected.

![Menu items showing unselected and selected (checkmark) states.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/menu/media_16a12b38d138e2b7c4b17868e21101468e5b733e1.png?width=750&format=png&optimize=medium)

Selection states of menu item without and with a checkmark

For more information, see [Selection States](../foundations/interaction/states/interaction-foundations-selection-states.md#page-top).

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

<a id="usage-level-navigation"></a>

### Level navigation

**A:** Hovering applies hover and focus states.\
**B:** Hovering over an item with a navigation indicator applies selected hover and focus states, and opens the submenu.

![Two step sequence showing hover (A) and submenu (B) opening behavior.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/menu/media_14b4d074910cd2c9194edeed5706c4d8919695dca.png?width=750&format=png&optimize=medium)

Level navigation

**C:** Hovering over an item with a navigation indicator from the submenu applies selected hover and focus states, and opens the second submenu.

![Nested navigation menus showing a second submenu opened when the user hovers over Menu Item 3.2, applying selected, hover, and focus states.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/menu/media_1ee70b661814b856242955e9b809e4dcc2bc79cac.png?width=750&format=png&optimize=medium)

Navigation with second submenu

<a id="usage-mouse-interaction"></a>

### Mouse interaction

<a id="usage-opening-a-menu"></a>

#### Opening a menu

Users can open a menu by selecting a calling element (for example, a menu button) or by triggering a context menu. In both cases, the menu item automatically receives focus when the menu opens.

![Two-step sequence showing a menu button being clicked and a menu button with an open menu below with items Paste, Paste Special, Paste as Plain Text and Paste as Hyperlink.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/menu/media_1ac02897800d4828f1e1e1347180110d4f7cd39b2.png?width=750&format=png&optimize=medium)

Opening a menu

![Two-step sequence showing a context menu opening after the user clicks inside a content area, displaying the options Paste, Paste Special, Paste as Plain Text, and Paste as Hyperlink.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/menu/media_1b3160708eca33d9073a959f62c0b3f5cee910e1c.png?width=750&format=png&optimize=medium)

Opening a context menu

<a id="usage-closing-a-menu"></a>

#### Closing a menu

The menu closes after selecting an item, clicking outside the menu, or interacting with the calling element. This behavior also applies to the context menu.

![Menu item being selected, triggering action and closing the menu.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/menu/media_1cad2bd268ef9ebabb7d5c46cbd4860452d555cbe.png?width=750&format=png&optimize=medium)

Closing a menu with triggering an action

![Two-step sequence showing a menu button with an open menu below it and a mouse clicking outside the menu to close it without selecting an item.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/menu/media_1a72015bcb3663d87e06bcf86ce71abb630acd003.png?width=750&format=png&optimize=medium)

Closing a menu without triggering an action

<a id="usage-touch-interaction"></a>

### Touch interaction

On touch devices, the behavior matches mouse interaction without the hover state. Users can interact via tap and long tap gestures.

<a id="usage-opening-a-menu-1"></a>

#### Opening a menu

When tapping the calling element, the menu opens and focus state automatically sets to the first menu item.

![Two-step sequence showing a Paste menu button being tapped followed by a paste menu button with an open menu below it.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/menu/media_168a5a91f16b1f37075b8bdbcec4a3be985644f89.png?width=750&format=png&optimize=medium)

Opening a menu

<a id="usage-opening-a-context-menu"></a>

#### Opening a context menu

Long tapping the calling element opens the context menu. Focus moves to the first menu item.

![Long-tap gesture opening a context menu.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/menu/media_11bb15f90ebf3d1a8c38394ab906003d4df1fb2e0.png?width=750&format=png&optimize=medium)

Opening a context menu

For more information, see [Gestures](../foundations/interaction/gestures.md#page-top).

<a id="usage-tooltips"></a>

### Tooltips

Provide a tooltip when the menu item text is truncated or requires clarification.

![Menu item with truncated text showing a tooltip on hover.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/menu/media_1a0cc795242be6b3e246f76b55af90d53ddeb3afe.png?width=750&format=png&optimize=medium)

Truncated menu item with a tooltip

For more information, see [Using Tooltips](../foundations/best-practices/ui-elements/using-tooltips.md#page-top).

<a id="usage-responsiveness"></a>

## Responsiveness

The menu width adjusts to its content.

![Menus adjusting width based on content length.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/menu/media_1977add09eb1b3739284a6eaa14c360dfac8214d7.png?width=750&format=png&optimize=medium)

Menu with different widths depending on the menu items’ length

The menu supports cozy and compact content densities.

**A: Compact** content density minimizes control dimensions to display additional information within the interface, optimizing usability for mouse and keyboard interactions.\
**B: Cozy** content density offers expanded control dimensions designed for intuitive fingertip interaction, ensuring optimal usability on touch-enabled devices.

![Side-by-side four item menus shown in compact and cozy menu densities.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/menu/media_1c3c9f66d992d93d1692bd016798540ac8a5ed48d.png?width=750&format=png&optimize=medium)

Menu with compact (A) and cozy (B) content densities

For more information, see [Content Density](../foundations/visual/cozy-compact.md#page-top).

On mobile devices, the menu opens in full-screen mode to enhance usability. This layout allows the application to display a menu title, giving users clean context. To close the menu, users can tap the *Cancel* button in the footer.

![Full-screen mobile menu with title and Cancel button in the footer.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/menu/media_143d6ff284d3529710ed8cc14694168a65430020c.png?width=750&format=png&optimize=medium)

Menu on mobile device

<a id="usage-accessibility"></a>

## Accessibility

SAP follows international standards, such as WCAG and WAI-ARIA, and strives to make our business solutions accessible and inclusive.

For more information, see [Accessibility in SAP Fiori](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/sap-design-system/product-standards/accessibility-in-sap-fiori) and the [Accessibility Design Tools Handbook](https://www.sap.com/documents/2023/11/bc210d8b-977e-0010-bca6-c68f7e60039b.html).

<a id="usage-keyboard-navigation"></a>

### Keyboard navigation

The following keyboard combinations are supported by the menu component.

\<div\> \<div\>Key Combination\</div\> \<div\>What it Does\</div\> \</div\> \<div\> \<div\>\<strong\>Space\</strong\> or \<strong\>Enter\</strong\>\</div\> \<div\>If the consuming control has the focus, opens the menu. Focus is then set to the first menu item in the list.\<br\>If focus is on an item with no sub menu, triggers the corresponding action. If the focus is on an item with submenu, toggles the expand state of the current menu item. Does not trigger any action, keeps focus on the current menu item.\</div\> \</div\> \<div\> \<div\>\<strong\>F10\</strong\>\</div\> \<div\>Accesses application-based main menus.\</div\> \</div\> \<div\> \<div\>\<strong\>Shift \+ F10\</strong\>\</div\> \<div\>Accesses context menus.\</div\> \</div\> \<div\> \<div\>\<strong\>Alt \+ Down Arrow\</strong\> or\<br\>\<strong\>Alt \+ Up Arrow\</strong\> or \<strong\>F4\</strong\>\</div\> \<div\>Opens the menu if the consuming control has the focus.\</div\> \</div\> \<div\> \<div\>\<strong\>Left Arrow\</strong\>\</div\> \<div\>If the menu has only one level, moves focus one item up.\<br\>If the menu has more than one level, moves focus to the last focused item of the previous menu level.\</div\> \</div\> \<div\> \<div\>\<strong\>Right Arrow\</strong\>\</div\> \<div\>If the menu has only one level, move focus one item down.\<br\>If the current focused item has a sub menu, opens the sub menu and moves focus to the first item of this sub menu.\</div\> \</div\> \<div\> \<div\>\<strong\>Home\</strong\>\</div\> \<div\>Move focus to the first enabled item within the same menu level.\</div\> \</div\> \<div\> \<div\>\<strong\>End\</strong\>\</div\> \<div\>Move focus to the last enabled item within the same menu level.\</div\> \</div\> \<div\> \<div\>\<strong\>Shift \+ Enter\</strong\> or\<br\>\<strong\>Shift \+ Space\</strong\>\</div\> \<div\>Triggers the action, but the menu remains open.\</div\> \</div\> \<div\> \<div\>\<strong\>Shift\</strong\>\</div\> \<div\>On pressed Space/Enter, additionally pressing Shift/Esc releases the menu without triggering the associated action.\</div\> \</div\> \<div\> \<div\>\<strong\>Esc\</strong\>\</div\> \<div\>If focus is on the first-level menu, the menu closes without triggering a menu item. If the focus is on any other level, the corresponding level is closed and the focus is moved one level up.\</div\> \</div\>

<a id="usage-screen-reader-support"></a>

### Screen reader support

For additional details on screen reader support and Accessible Rich Internet Applications (ARIA), see [UI5 Screen Reader Support](https://ui5.sap.com/#/topic/33fae3482358438e93daea5232527093) and [WAI-ARIA-Authoring](https://www.w3.org/TR/wai-aria-1.2/).

<a id="usage-content"></a>

## Content

<a id="usage-wrapping-and-truncation"></a>

### Wrapping and truncation

Display the full menu item text when possible. To accommodate this, the menu width can expand up to a predefined maximum. If space is limited, the text may be truncated. Menu items do not support text wrapping.

![Menu with three items, including a long truncated label in the second menu item.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/menu/media_107ba8cebd3187575ae2336bb1180ea19f64fd41d.png?width=750&format=png&optimize=medium)

Menu with different widths depending on the menu items’ length

For more information, see [Wrapping and Truncation](../foundations/interaction/wrapping-and-truncation.md#page-top).

<a id="usage-localization"></a>

### Localization

The menu and menu item support left-to-right (LTR) and right-to-left (RTL) reading directions.

![Menu in a left-to-right layout showing menu items with left-aligned icons and a submenu arrow aligned to the right.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/menu/media_17e99bbfb25047ad96f41e65037d2102f2d50adfb.png?width=750&format=png&optimize=medium)

*Menu – left-to-right*

![Menu in a right-to-left layout showing menu items with right-aligned icons and a submenu arrow aligned to the left.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/menu/media_107a6d7def5ed4404bacd1217963ff0e0cac71f93.png?width=750&format=png&optimize=medium)

*Menu – right-to-left*

<a id="usage-framework-comparison"></a>

## Framework Comparison

There are no differences between SAPUI5 and SAP Web Components regarding the component’s behaviors and framework-specific patterns.

<a id="usage-related-links"></a>

## Related Links

<a id="usage-guidelines-1"></a>

#### Guidelines

**Components**\
[Button](button.md#page-top)\
[Menu Button](button.md)\
[Split Button](button.md)\
[Segmented Button](segmented-button.md#page-top)

<a id="usage-implementation-1"></a>

#### Implementation

**SAPUI5**\
[Menu](https://ui5.sap.com/#/entity/sap.m.Menu) (samples)\
[Menu](https://ui5.sap.com/#/api/sap.m.Menu) (API reference)

**UI5 Web Components**\
[Menu](https://ui5.github.io/webcomponents/components/Menu/)

<a id="usage-ui-kit-figma"></a>

#### UI Kit (Figma)

[SAP Fiori for Web UI Kit](https://www.figma.com/community/file/1494295794601744471/sap-fiori-for-web-ui-kit) / Menu

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/menu/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/menu": {"": "page-top", "menu": "page-top", "technical-name-of-the-component": "page-technical-name-of-the-component", "usage": "tab-usage", "intro": "usage-intro", "component-availability": "usage-component-availability", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "menu-item": "usage-menu-item", "types": "usage-types", "standard-menu": "usage-standard-menu", "menu-with-submenus": "usage-menu-with-submenus", "menu-with-icons": "usage-menu-with-icons", "menu-with-shortcuts": "usage-menu-with-shortcuts", "menu-with-single--and-multi-select-items": "usage-menu-with-single--and-multi-select-items", "context-menu": "usage-context-menu", "menu-item-options": "usage-menu-item-options", "states": "usage-states", "component-states": "usage-component-states", "interaction-states": "usage-interaction-states", "focus-state": "usage-focus-state", "selection-states": "usage-selection-states", "selection-states-of-navigation-menu-item": "usage-selection-states-of-navigation-menu-item", "selection-states-of-checkmark-menu-item": "usage-selection-states-of-checkmark-menu-item", "behavior-and-interaction": "usage-behavior-and-interaction", "level-navigation": "usage-level-navigation", "mouse-interaction": "usage-mouse-interaction", "opening-a-menu": "usage-opening-a-menu", "closing-a-menu": "usage-closing-a-menu", "touch-interaction": "usage-touch-interaction", "opening-a-menu-1": "usage-opening-a-menu-1", "opening-a-context-menu": "usage-opening-a-context-menu", "tooltips": "usage-tooltips", "responsiveness": "usage-responsiveness", "accessibility": "usage-accessibility", "keyboard-navigation": "usage-keyboard-navigation", "screen-reader-support": "usage-screen-reader-support", "content": "usage-content", "wrapping-and-truncation": "usage-wrapping-and-truncation", "localization": "usage-localization", "framework-comparison": "usage-framework-comparison", "related-links": "usage-related-links", "guidelines-1": "usage-guidelines-1", "implementation-1": "usage-implementation-1", "ui-kit-figma": "usage-ui-kit-figma"}, "/design-system/fiori-design-web/v1-154/ui-elements/menu/usage": {"": "tab-usage", "intro": "usage-intro", "component-availability": "usage-component-availability", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "menu": "usage-menu", "menu-item": "usage-menu-item", "types": "usage-types", "standard-menu": "usage-standard-menu", "menu-with-submenus": "usage-menu-with-submenus", "menu-with-icons": "usage-menu-with-icons", "menu-with-shortcuts": "usage-menu-with-shortcuts", "menu-with-single--and-multi-select-items": "usage-menu-with-single--and-multi-select-items", "context-menu": "usage-context-menu", "menu-item-options": "usage-menu-item-options", "states": "usage-states", "component-states": "usage-component-states", "interaction-states": "usage-interaction-states", "focus-state": "usage-focus-state", "selection-states": "usage-selection-states", "selection-states-of-navigation-menu-item": "usage-selection-states-of-navigation-menu-item", "selection-states-of-checkmark-menu-item": "usage-selection-states-of-checkmark-menu-item", "behavior-and-interaction": "usage-behavior-and-interaction", "level-navigation": "usage-level-navigation", "mouse-interaction": "usage-mouse-interaction", "opening-a-menu": "usage-opening-a-menu", "closing-a-menu": "usage-closing-a-menu", "touch-interaction": "usage-touch-interaction", "opening-a-menu-1": "usage-opening-a-menu-1", "opening-a-context-menu": "usage-opening-a-context-menu", "tooltips": "usage-tooltips", "responsiveness": "usage-responsiveness", "accessibility": "usage-accessibility", "keyboard-navigation": "usage-keyboard-navigation", "screen-reader-support": "usage-screen-reader-support", "content": "usage-content", "wrapping-and-truncation": "usage-wrapping-and-truncation", "localization": "usage-localization", "framework-comparison": "usage-framework-comparison", "related-links": "usage-related-links", "guidelines-1": "usage-guidelines-1", "implementation-1": "usage-implementation-1", "ui-kit-figma": "usage-ui-kit-figma"}} -->
