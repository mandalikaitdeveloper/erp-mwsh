# Panel

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/panel)

The panel is a container for grouping and displaying information.

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/panel/usage)

This guideline now covers both SAPUI5 and SAP Web Components. [Learn more](../discover/get-started/ui-elements-sap-design-system.md#page-transition-to-unified-component-guidelines).

Information

Icon

false

<a id="usage-intro"></a>

## Intro

The panel is a responsive container for grouping and displaying information. It can be collapsed to save space on the screen.

![Panel titled Product Categories containing a list of inventory categories, each preceded by a checkbox. Active Stock Items is selected, while Low Stock, Pending Orders, Returns \& Damages, and Seasonal Inventory are unselected.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/panel/media_14d0abc880e8bab2dbd9684622eceba01511abdb0.png?width=750&format=png&optimize=medium)

Panel with nested components

<a id="usage-component-availability"></a>

### Component availability

This component is available in the following libraries:

| Library | Technical Name | Identifier |
| --- | --- | --- |
| SAPUI5 Demo Kit | [sap.m.Panel](https://ui5.sap.com/#/entity/sap.m.Panel "sap.m.Panel") | :badge, info, large, \_, SAPUI5: |
| SAP Web Components | [ui5-panel](https://ui5.github.io/webcomponents/components/Panel/) | :badge, info, large, \_, SAP Web Components: |
| SAP Web UI Kit (Figma) | [Panel](https://www.figma.com/design/SILcWzK5uFghKun9jx6D7c/SAP-Web-UI-Kit?node-id=1216-2955) | :badge, info, large, \_, Figma: |

| Library | Technical Name | Identifier |
| --- | --- | --- |
| SAPUI5 Demo Kit | [sap.m.Panel](https://ui5.sap.com/#/entity/sap.m.Panel "sap.m.Panel") | :badge, info, large, \_, SAPUI5: |
| SAP Web Components | [ui5-panel](https://ui5.github.io/webcomponents/components/Panel/) | :badge, info, large, \_, SAP Web Components: |
| SAP Fiori for Web UI Kit (Figma) | [Panel](https://www.figma.com/community/file/1494295794601744471/sap-fiori-for-web-ui-kit?fuid=1560258741969316030) | :badge, info, large, \_, Figma: |

<a id="usage-when-to-use"></a>

## When to Use

**Do**

Use the panel to:

- Group information.
- Give users the option of hiding this information.
- Show additional information on demand (for example, a panel could show optional [input fields](input-field.md#page-top) for an advanced search).

**Don't**

Don't use the panel to:

- Nest panels.
- Stack too many panels on one page.

toptip

- Use a non-collapsible panel when the content must remain visible at all times.
- Always include a title in the panel header that clearly conveys the panel’s purpose.
- To enable actions in the panel, use a panel with a custom toolbar.
- The panel provides a sticky header for cases where it should stay visible at all times.
- In fixed-height panels, avoid content that causes horizontal scrolling to prevent simultaneous vertical and horizontal scrolling.

<a id="usage-anatomy"></a>

## Anatomy

1. **Header:** Always visible, containing an optional icon, a title, and an optional toolbar.
2. **Icon or icon button (optional):** To collapse or expand the content area.
3. **Title:** Title text of the panel.
4. **Toolbar (optional):** Contains a title, buttons, and other actions. It replaces the default title.
5. **Scrollbar (optional):** Appears when content exceeds the visible area.
6. **Content area:** Visible while the panel is expanded, containing components.

![Panel with numbered callouts identifying the header, expand and collapse icon, title, toolbar area, and content area.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/panel/media_1ecf1372458199f4a3313c4980576ce8167079636.png?width=750&format=png&optimize=medium)

Panel anatomy

<a id="usage-types"></a>

## Types

<a id="usage-collapsible"></a>

### Collapsible

A collapsible panel means that the user can expand and collapse it by clicking anywhere on the header or on the arrow button next to the header title. For example, clicking anywhere on the header of the collapsed panel (A) expands it to (B). In addition, the arrow icon indicates whether the content area is collapsed or expanded.

![Two panels showing collapsed (A) and expanded (B) states with a right-pointing arrow icon in the collapsed header and a downward-pointing arrow icon in the expanded header.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/panel/media_1599504f36a24261a816d8bd9487a8c7ab78ac47a.png?width=750&format=png&optimize=medium)

Panel – collapsible, expanded

<a id="usage-non-collapsible"></a>

### Non-collapsible

The panel can be configured as non-collapsible. In this case, the header displays no icon and is not interactive. The content area is always expanded.

![Panel with a header and visible content area, shown without an expand or collapse icon.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/panel/media_1d72ab919ec54ed48a8b53672d3af38a7bab164b9.png?width=750&format=png&optimize=medium)

Panel – non-collapsible

<a id="usage-header-toolbar"></a>

### Header toolbar

The default title of the header area can be replaced with a toolbar. This enables applications to place actions inside the header area. The header toolbar can be combined with either the collapsible or non-collapsible type.

When a toolbar is used, the header area of a collapsible panel is no longer interactive. Instead, the arrow icon button is used to collapse/expand the content area.

:badge, info, medium, \_, SAPUI5 only:

Similar to the collapsible type, the header toolbar can be made clickable. In that case, both the header and the arrow icon button can be used to expand/collapse the content area.

![Two panels with a toolbar containing a title and action buttons in the header, shown in collapsed (A) and expanded (B) states.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/panel/media_188014bfdca1f7d47d378c3b30a28dcb28e5bfab9.png?width=750&format=png&optimize=medium)

Panel with header toolbar and actions

<a id="usage-states"></a>

## States

<a id="usage-component-states"></a>

### Component states

The panel supports the enabled component state only.

In the enabled state, users can interact with the panel and its controls. This applies to collapsible panels and panels that contain at least one interactive element.

![Expanded panel in enabled state with an interactive arrow icon button in the panel header](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/panel/media_13d33835bae490751bb9138b85f15685220a5ac98.png?width=750&format=png&optimize=medium)

Panel in the enabled state

For more information, see [Component States](../foundations/interaction/states/interaction-foundations-component-states.md#page-top).

<a id="usage-interaction-states"></a>

### Interaction states

By default, the panel supports only one interaction state – the regular state, which is responsible for expanding/collapsing.

![Panel header in its default interaction state with no hover or focus styling.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/panel/media_1a72929a720d2b42c564c35c7c28db103a130904c.png?width=750&format=png&optimize=medium)

Panel header in the regular interaction state

When a header toolbar is used, the arrow icon turns into an arrow icon button with three interaction states.\
\
**A. Regular state:** Displayed by default.\
**B. Hover state:** Displayed when the cursor moves over the arrow icon button.\
**C. Down state**: Displayed while the arrow icon button is being pressed.

![Three panel headers showing the arrow icon button in regular, hover, and pressed states.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/panel/media_1aca2c066562492bddbd56ae62758cfb35d67d8ac.png?width=750&format=png&optimize=medium)

Panel with header toolbar interaction states

For more information, see [Interaction States](../foundations/interaction/states/interaction-foundations-interaction-states.md#page-top).

<a id="usage-focus-states"></a>

### Focus states

The focus state indicates which element is currently focused and ready for use.

**Unfocused state:** Applies to all elements that are not focused.\
**Focus state:** Indicated by an additional border around the panel header, arrow icon button, or the clickable header toolbar.

<a id="usage-unfocused"></a>

#### Unfocused

A panel in the unfocused state – collapsed (A) and expanded (B) states.

![Two panels in collapsed and expanded states with no focus indicator.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/panel/media_167d73aa15b456fe10818b2faa141fd762acb30b3.png?width=750&format=png&optimize=medium)

Panel, unfocused state

<a id="usage-focused-header"></a>

#### Focused header

The focus state is indicated by an additional border around the panel header – collapsed (A) and expanded (B) states.

![Two panels in collapsed and expanded states with a focus outline around the panel header.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/panel/media_116befbdfea31daf8279088b5c175f585d47bb061.png?width=750&format=png&optimize=medium)

Panel header, focused state

<a id="usage-focused-icon-button"></a>

#### Focused icon button

The focus state is indicated by an additional border around the arrow icon button – collapsed (A) and expanded (B) states.

![Two panels with a focus outline around the arrow icon button in collapsed and expanded states.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/panel/media_10e781f7813a806dc2e414ebbad09f0bef2c3b4e5.png?width=750&format=png&optimize=medium)

Panel with header toolbar, focused state

<a id="usage-focused-header-toolbar-badge-info-medium-_-sapui5-only"></a>

#### Focused header toolbar :badge, info, medium, \_, SAPUI5 only:

The focus state is indicated by an additional border around the entire clickable header toolbar – collapsed (A) and expanded (B) states.

![Two panels with a focus outline around the entire header toolbar in collapsed and expanded states.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/panel/media_132be25784fe841ca902f5e1c327204bc5a14ad88.png?width=750&format=png&optimize=medium)

Panel header toolbar, focused state

For more information, see [Focus States](../foundations/interaction/states/interaction-foundations-focus-states.md#page-top).

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

<a id="usage-mouse-interaction"></a>

### Mouse interaction

<a id="usage-expanding-and-collapsing-a-collapsible-panel"></a>

##### Expanding and collapsing a collapsible panel

Clicking the header area expands the panel. Releasing the click outside the header area does not trigger any action.\
\
**A.** The panel is collapsed. Moving the cursor over the header area, the cursor is displayed as a pointer, indicating that the header area is clickable.\
**B.** Clicking the header area applies the focus state to it.\
**C.** Releasing the click over the header area expands the panel and rotates the arrow icon.\
**D.** Releasing the click outside the header area keeps the panel collapsed.\
\
**Note:** The same interactions apply to an expanded, collapsible panel.

![Four-step sequence showing a collapsed panel, header focus after click, expanded panel with rotated arrow icon, and collapsed panel when the click is released outside the header.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/panel/media_1b13001a6762ba594787b24fb2a4eba4d7f03b2e3.png?width=750&format=png&optimize=medium)

Panel with collapsible header – expanding

<a id="usage-expanding-and-collapsing-a-panel-with-header-toolbar"></a>

##### Expanding and collapsing a panel with header toolbar

Clicking the arrow icon button expands or collapses the panel. Moving the cursor over the header toolbar does not change the cursor, as the toolbar itself is not clickable. If the click is released outside the arrow icon button, no action takes place.\
\
**A.** The panel is collapsed. Moving the cursor over the arrow icon button applies the hover state.\
**B.** Clicking the arrow icon button applies the down and focus states to it.\
**C.** Releasing the click over the arrow icon button expands the panel and rotates the arrow icon.\
**D.** Releasing the click outside the arrow icon button keeps the panel collapsed. The arrow icon button retains focus.\
\
**Note:** The same interactions apply to an expanded, collapsible panel with header toolbar.

![Four-step sequence showing hover, pressed, focus, and expanded states of the arrow icon button used to toggle a panel with a header toolbar.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/panel/media_18c65b404abe8a1131614e2f85a5cffe5603b3ab2.png?width=750&format=png&optimize=medium)

Panel with collapsible header toolbar – expanding

<a id="usage-expanding-and-collapsing-a-panel-with-clickable-header-toolbar-badge-info-large-_-sapui5-only"></a>

##### Expanding and collapsing a panel with clickable header toolbar :badge, info, large, \_, SAPUI5 only:

Clicking the header toolbar expands the panel. Releasing the click over the header toolbar also applies the focus state to it. If the click is released outside the header toolbar, no action takes place.\
\
**A.** The panel is collapsed. Moving the cursor over the header toolbar, the cursor is displayed as a pointer, indicating that the header toolbar is clickable.\
**B.** Clicking the header toolbar.\
**C.** Releasing the click over the header toolbar applies the focus state to the toolbar, expands the panel, and rotates the arrow icon.\
**D.** Releasing the click outside the header toolbar keeps the panel collapsed.\
\
**Note:** The same interactions apply to an expanded, collapsible panel with clickable header toolbar.

![Four-step sequence showing a clickable header toolbar used to expand a panel, including pointer cursor, click, focus, and expanded states.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/panel/media_171163395e2c4ddf155d49725ee2c36a425a67ef7.png?width=750&format=png&optimize=medium)

Expanding a collapsible panel with clickable header toolbar

<a id="usage-tooltip"></a>

### Tooltip

When the cursor moves over the arrow icon or arrow icon button, a tooltip appears indicating whether the panel can be expanded or collapsed.

**A.** Tooltip on the arrow icon\
**B.** Tooltip on the arrow icon button

![Two panel headers showing an Expand/Collapse tooltip above an arrow icon button in the second panel.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/panel/media_118004ceb7ba76c679a8714eb890fdc81eb473d0f.png?width=750&format=png&optimize=medium)

Panel icon tooltip

![Two panel headers showing an Expand/Collapse tooltip above an arrow icon button in the second panel.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/panel/media_141dee00c448ae56dfe6d5052b7b78376ee5b91a1.png?width=750&format=png&optimize=medium)

Panel icon button tooltip

<a id="usage-gestures-and-mapping"></a>

### Gestures and mapping

On touch devices the behavior is similar to the mouse, without the hover effect. This interaction is performed using a single-finger [tap gesture](../foundations/interaction/gestures.md#page-tap-press-and-release).

<a id="usage-responsiveness"></a>

## Responsiveness

The panel height adapts to its content by default. When a fixed height is set and the content exceeds it, a vertical scrollbar appears automatically.

![Panel displaying a vertical scrollbar along the right side of the content area.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/panel/media_1717eac546e948ec6f5c24388e9f15bc065b0c7a6.png?width=750&format=png&optimize=medium)

Panel with fixed height and vertical scrollbar

The panel width is set to 100% by default, but a fixed width can also be configured. The panel height adapts to its content based on the available width. When the content exceeds the available space within a fixed-size panel, the panel displays a vertical scrollbar.

![Panel with a vertical scrollbar displayed along the right edge of the content area.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/panel/media_1f097890fb1b8481ea9ca769336dad5772fd639ec.png?width=750&format=png&optimize=medium)

Panel with fixed height and width scrollbar

For more information, see [Content Density](../foundations/visual/cozy-compact.md#page-top)

<a id="usage-accessibility"></a>

## Accessibility

SAP follows international standards, such as WCAG and WAI-ARIA, and strives to make our business solutions accessible and inclusive.

For more information, see [Accessibility in SAP Fiori](https://www.sap.com/design-system/fiori-design-web/discover/sap-design-system/product-standards/accessibility-in-sap-fiori) and the [Accessibility Design Tools Handbook](https://www.sap.com/documents/2023/11/bc210d8b-977e-0010-bca6-c68f7e60039b.html).

<a id="usage-keyboard-navigation"></a>

### Keyboard navigation

The following keyboard combinations are supported by the SAPUI5 panel component.

| Key combination | What it does |
| --- | --- |
| **Tab** | Navigates through the items of the panel. |
| **F6** | If the focus is not on the panel, moves focus to the panel header area or its buttons. If the focus is on the panel, moves focus to the next interactive UI group. |
| **Space** or **Enter** | Toggles the expand/collapse state of the focused panel header. |
| :badge, info, medium, \_, SAPUI5 only: |  |
| **Up** | If focus is on the content area, scrolls the content upward. If the start of the content area is reached, regular scrolling outside the content area continues. |
| **Down** | If focus is on the content area, scrolls the content downward. If the end of the content area is reached, regular scrolling outside the content area continues. |
| **Page Up \+ Ctrl \+ Up** | If focus is on the content area, scrolls the content upward by one page. If the start of the content area is reached, regular scrolling outside the content area continues. |
| **Page Up \+ Ctrl \+ Down** | If focus is on the content area, scrolls the content downward by one page. If the end of the content area is reached, regular scrolling outside the content area continues. |
| **Home** | If focus is on the content area, scrolls up to the start of the content area. |
| **End** | If focus is on the content area, scrolls down to the end of the content area. |

<a id="usage-screen-reader-support"></a>

### Screen reader support

For details on screen reader support and Accessible Rich Internet Applications (ARIA), see the [UI5 Screen Reader Support](https://ui5.sap.com/#/topic/33fae3482358438e93daea5232527093) and [WAI-ARIA Authoring](https://www.w3.org/TR/wai-aria-1.2/).

<a id="usage-content"></a>

## Content

<a id="usage-localization"></a>

### Localization

The panel component supports both left-to-right (LTR) and right-to-left (RTL) reading directions.

![Collapsed and expanded panel headers showing the title text in left-to-right reading direction.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/panel/media_1af5dfe6e6134e4ba9f0ac6f159674ba526f83cff.png?width=750&format=png&optimize=medium)

Panel in left-to-right mode

![Collapsed and expanded panel headers showing the title text in right-to-left reading direction.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/panel/media_13028ced72e3a529f5e71bb42df85df56aacc70e7.png?width=750&format=png&optimize=medium)

Panel in right-to-left mode

<a id="usage-features"></a>

## Features

<a id="usage-sticky-header"></a>

### Sticky header

The panel header can be set as sticky, so it remains visible throughout the content area scroll.

![Panel with a header that remains visible at the top while the content area scrolls underneath it.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/panel/media_19f537352e72913d3850824dd591b4d217f2f7544.png?width=750&format=png&optimize=medium)

Panel sticky header

<a id="usage-background-design"></a>

### Background design

By default, the content area background is translucent. The panel supports four background options: translucent (A), solid (A), transparent (B), and contrast (C). In Morning and Evening Horizon, the visual representation of the transparent and solid options is identical.

![Two panels showing solid (A) and transparent (B) content area backgrounds.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/panel/media_11d60d9169bff27e986a96e4801cff270df077aa1.png?width=750&format=png&optimize=medium)

Panel – translucent/solid (A) and transparent backgrounds (B)

![Panel showing contrast content area backgrounds.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/panel/media_1c10558e26d1e38d09f8492376db93354654ea5d1.png?width=750&format=png&optimize=medium)

Panel – contrast background (C)

<a id="usage-framework-comparison"></a>

## Framework Comparison

Some behaviors differ between frameworks due to implementation specifics. The table below summarizes the differences between SAPUI5 and SAP Web Components and lists the framework-specific patterns.

| Feature | SAPUI5 | SAP Web Components |
| --- | --- | --- |
| The header toolbar can collapse and expand the content area when it is clickable. For more information, see the [Header toolbar](panel.md#usage-header-toolbar) section. | Available | Not available |
| Expanding or collapsing a panel by clicking on the header toolbar applies the focus state to the toolbar. This is visualized by an additional border on the clickable header toolbar, in both collapsed and expanded states. For more information, see the [Focused header toolbar](panel.md) section. | Available | Not available |

<a id="usage-related-links"></a>

## Related Links

<a id="usage-guidelines"></a>

####

<a id="usage-implementation"></a>

####

<a id="usage-specifications"></a>

#### 

<a id="usage-sap-web-ui-kit"></a>

####

<a id="usage-guidelines-1"></a>

#### Guidelines

**Components**

[Toolbar](toolbar-overview.md#page-top)\
[Button](button.md#page-top)

<a id="usage-implementation-1"></a>

#### Implementation

**SAPUI5**\
[Panel](https://ui5.sap.com/#/entity/sap.m.Panel/) (samples)\
[Panel](https://ui5.sap.com/#/api/sap.m.Panel) (API reference)\
\
**UI5 Web Components**\
[Panel](https://ui5.github.io/webcomponents/components/Panel/)

<a id="usage-ui-kit-figma"></a>

#### UI Kit (Figma)

[SAP Fiori for Web UI Kit](https://www.figma.com/community/file/1494295794601744471) / Panel

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/panel/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/panel": {"": "page-top", "panel": "page-top", "usage": "tab-usage", "intro": "usage-intro", "component-availability": "usage-component-availability", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "collapsible": "usage-collapsible", "non-collapsible": "usage-non-collapsible", "header-toolbar": "usage-header-toolbar", "states": "usage-states", "component-states": "usage-component-states", "interaction-states": "usage-interaction-states", "focus-states": "usage-focus-states", "unfocused": "usage-unfocused", "focused-header": "usage-focused-header", "focused-icon-button": "usage-focused-icon-button", "focused-header-toolbar-badge-info-medium-_-sapui5-only": "usage-focused-header-toolbar-badge-info-medium-_-sapui5-only", "behavior-and-interaction": "usage-behavior-and-interaction", "mouse-interaction": "usage-mouse-interaction", "expanding-and-collapsing-a-collapsible-panel": "usage-expanding-and-collapsing-a-collapsible-panel", "expanding-and-collapsing-a-panel-with-header-toolbar": "usage-expanding-and-collapsing-a-panel-with-header-toolbar", "expanding-and-collapsing-a-panel-with-clickable-header-toolbar-badge-info-large-_-sapui5-only": "usage-expanding-and-collapsing-a-panel-with-clickable-header-toolbar-badge-info-large-_-sapui5-only", "tooltip": "usage-tooltip", "gestures-and-mapping": "usage-gestures-and-mapping", "responsiveness": "usage-responsiveness", "accessibility": "usage-accessibility", "keyboard-navigation": "usage-keyboard-navigation", "screen-reader-support": "usage-screen-reader-support", "content": "usage-content", "localization": "usage-localization", "features": "usage-features", "sticky-header": "usage-sticky-header", "background-design": "usage-background-design", "framework-comparison": "usage-framework-comparison", "related-links": "usage-related-links", "guidelines": "usage-guidelines", "implementation": "usage-implementation", "specifications": "usage-specifications", "sap-web-ui-kit": "usage-sap-web-ui-kit", "guidelines-1": "usage-guidelines-1", "implementation-1": "usage-implementation-1", "ui-kit-figma": "usage-ui-kit-figma"}, "/design-system/fiori-design-web/v1-154/ui-elements/panel/usage": {"": "tab-usage", "intro": "usage-intro", "component-availability": "usage-component-availability", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "collapsible": "usage-collapsible", "non-collapsible": "usage-non-collapsible", "header-toolbar": "usage-header-toolbar", "states": "usage-states", "component-states": "usage-component-states", "interaction-states": "usage-interaction-states", "focus-states": "usage-focus-states", "unfocused": "usage-unfocused", "focused-header": "usage-focused-header", "focused-icon-button": "usage-focused-icon-button", "focused-header-toolbar-badge-info-medium-_-sapui5-only": "usage-focused-header-toolbar-badge-info-medium-_-sapui5-only", "behavior-and-interaction": "usage-behavior-and-interaction", "mouse-interaction": "usage-mouse-interaction", "expanding-and-collapsing-a-collapsible-panel": "usage-expanding-and-collapsing-a-collapsible-panel", "expanding-and-collapsing-a-panel-with-header-toolbar": "usage-expanding-and-collapsing-a-panel-with-header-toolbar", "expanding-and-collapsing-a-panel-with-clickable-header-toolbar-badge-info-large-_-sapui5-only": "usage-expanding-and-collapsing-a-panel-with-clickable-header-toolbar-badge-info-large-_-sapui5-only", "tooltip": "usage-tooltip", "gestures-and-mapping": "usage-gestures-and-mapping", "responsiveness": "usage-responsiveness", "accessibility": "usage-accessibility", "keyboard-navigation": "usage-keyboard-navigation", "screen-reader-support": "usage-screen-reader-support", "content": "usage-content", "localization": "usage-localization", "features": "usage-features", "sticky-header": "usage-sticky-header", "background-design": "usage-background-design", "framework-comparison": "usage-framework-comparison", "related-links": "usage-related-links", "guidelines": "usage-guidelines", "implementation": "usage-implementation", "specifications": "usage-specifications", "sap-web-ui-kit": "usage-sap-web-ui-kit", "guidelines-1": "usage-guidelines-1", "implementation-1": "usage-implementation-1", "ui-kit-figma": "usage-ui-kit-figma"}} -->
