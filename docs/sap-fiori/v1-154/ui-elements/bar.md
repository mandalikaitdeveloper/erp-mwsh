# Bar

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/bar)

The bar is a container used to hold titles, subtitles, buttons, and input elements. It typically appears at the top of a screen or section to provide access to navigation, actions, and key content.

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/bar/usage)

This guideline now covers both SAPUI5 and SAP Web Components. [Learn more](../discover/get-started/ui-elements-sap-design-system.md#page-transition-to-unified-component-guidelines).

Information

Icon

false

<a id="usage-intro"></a>

## Intro

The bar is a container used to hold titles, subtitles, buttons, and input elements. It typically appears at the top of a screen or section to provide access to navigation, actions, and key content.

![Bar with “Billing Details” text, a back arrow on the left, and a filter icon on the right.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/bar/media_1391c94fc6130e15777cb0ba7eb21cd1752b9bd50.png?width=750&format=png&optimize=medium)

Bar component with back navigation on the left and a filter action icon on the right

<a id="usage-component-availability"></a>

### Component availability

This component is available in the following libraries:

\<div\> \<div data-valign\="middle"\>Library\</div\> \<div data-valign\="middle"\>Technical Name\</div\> \<div data-valign\="middle"\>Identifier\</div\> \</div\> \<div\> \<div data-valign\="middle"\>SAPUI5 Demo Kit\</div\> \<div\>\<a href\="https%3A%2F%2Fui5.sap.com%2F%23%2Fentity%2Fsap.m.Bar"\>sap.m.Bar\</a\>\</div\> \<div data-valign\="middle"\>\<u\>:badge, info, large, \_, SAPUI5:\</u\>\</div\> \</div\> \<div\> \<div data-valign\="middle"\>SAP Web Components\</div\> \<div data-valign\="middle"\>\<a href\="https%3A%2F%2Fui5.github.io%2Fwebcomponents%2Fcomponents%2Fmain%2FBar%2F"\>sap.m.Bar\</a\>\</div\> \<div data-valign\="middle"\>\<u\>:badge, info, large, \_, SAP Web Components:\</u\>\</div\> \</div\> \<div\> \<div data-valign\="middle"\>SAP Fiori for Web UI Kit (Figma)\</div\> \<div data-valign\="middle"\>\<a href\="https%3A%2F%2Fwww.figma.com%2Fcommunity%2Ffile%2F1494295794601744471"\>Bar\</a\>\</div\> \<div data-valign\="middle"\>\<u\>:badge, info, large, \_, Figma:\</u\>\</div\> \</div\>

<a id="usage-when-to-use"></a>

## When to Use

**Do**

Use the bar to:

- Display page headers, subheaders, footers, and floating footers used on a page, dialog, or popover.
- Include only a small number of components.

**Don't**

Don't use the bar to:

- Include many components that require an overflow menu. Use the [toolbar](toolbar-overview.md#page-top) instead.

toptip

- Limit the number of actions within the bar.
- Use the full width of the screen for the bar.
- Place the bar at the top of a container, such as a page, popover, and so on, to provide contextual actions and information.
- Place the footer bar at the bottom of the page or container to provide final actions.

<a id="usage-anatomy"></a>

## Anatomy

The bar defines left and right areas for navigation and actions.

1. **Start content:** Left-aligned content area for navigation elements like back buttons, titles, menus, or logos.
2. **End content:** Right-aligned content area for actions like buttons, icons, or user profiles.
3. **Bar container:** Provides the structural layout.

![Bar with three labeled areas: start content on the left (1), end content on the right (2), and the bar container (3).](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/bar/media_1580aa09c5a79be88c046c74a6f37585af29ffd92.png?width=750&format=png&optimize=medium)

Bar anatomy

information

Centered content is supported but not recommended. Align content to the start of the bar instead.

<a id="usage-types"></a>

## Types

<a id="usage-header-bar"></a>

### Header bar

The bar is used as a header for a container. It can appear without a navigation button (A) or with a navigation button (B), such as *Back* or *Home*.

![Header bar showing left aligned “Title” text (A) and Back arrow followed by “Title” text (B).](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/bar/media_10babb4d728749fe75aa7fa8b4800236259b93294.png?width=750&format=png&optimize=medium)

Header bar with title only (A), and with title and “Back” button (B)

<a id="usage-bar-with-subheader"></a>

### Bar with subheader

When the bar is used as a header of a container, it can include an additional subheader for elements such as subtitle, search, or other components. The content of the bar can vary depending on the use case.

**A.** Standard bar with subheader.\
**B.** Header bar with back navigation arrow, title, action elements, and subheader.\
**C**. Header bar containing a subheader with search bar.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/bar/media_1737661534580e1a14b2c2f045447c2cf28ea7915.png?width=750&format=png&optimize=medium)

Bar with subheader

<a id="usage-footer-bar"></a>

### Footer bar

The bar stays fixed at the bottom of the container and provides final actions.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/bar/media_14c51225467ff6e578b651a6197a34f2199b639e5.png?width=750&format=png&optimize=medium)

Footer bar type

<a id="usage-floating-footer-bar"></a>

### Floating footer bar

The bar stays above the page content and moves with scrolling, always visible at the bottom of the screen. Padding from the screen edge improves visibility and usability.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/bar/media_1ed3b4b17ec7fe38bdc1074c9944246c1c55f9dc1.png?width=750&format=png&optimize=medium)

Floating footer bar type

<a id="usage-states"></a>

## States

<a id="usage-busy-state"></a>

### Busy State

After interaction, the system may take time to respond. In this case, the bar can enter a busy state to indicate that processing is in progress.

information

Use a busy indicator to show loading states within the bar component. Available sizes are small, medium, and large, with medium as the default for bars.

Elements inside the bar have states, but the bar itself is only a container and supports no states except the busy state.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/bar/media_12ac58aaab0b32671f7de069166c5d70290ad143c.png?width=750&format=png&optimize=medium)

Bar with busy state

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

Use the bar for simple scenarios with up to two interactive elements, such as buttons or input fields. The bar component does not support overflow behavior. If you need more than two interactive elements or require responsive overflow handling, use the [toolbar](toolbar-overview.md#page-top) component instead.

<a id="usage-responsiveness"></a>

## Responsiveness

The bar component is not fully responsive. When space is limited to display all elements in a header bar, use the bar with subheader variant to distribute the content. For example, use a bar with subheader on mobile, and a header bar on desktop.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/bar/media_1be3bc594a3d118afabbea5f2dd308ca044a5f3e0.png?width=750&format=png&optimize=medium)

Bar with subheader used to display content when space is limited.

For more information, see [Content Density.](../foundations/visual/cozy-compact.md#page-top)

<a id="usage-accessibility"></a>

## Accessibility

SAP follows international standards, such as WCAG and WAI-ARIA, and strives to make our business solutions accessible and inclusive.

For more information, see [Accessibility in SAP Fiori](https://www.sap.com/design-system/fiori-design-web/discover/sap-design-system/product-standards/accessibility-in-sap-fiori) and the [Accessibility Design Tools Handbook](https://www.sap.com/documents/2023/11/bc210d8b-977e-0010-bca6-c68f7e60039b.html).

<a id="usage-keyboard-navigation"></a>

### Keyboard navigation

The following keyboard combinations are supported by the SAPUI5 Bar component.

\<div\> \<div\>Key Combination\</div\> \<div\>What It Does\</div\> \</div\> \<div\> \<div\>\<strong\>Tab\</strong\>\</div\> \<div\>Navigates through the items.\</div\> \</div\> \<div\> \<div\>\<strong\>Shift \+ Tab\</strong\>\</div\> \<div\>Backward navigation.\</div\> \</div\> \<div\> \<div\>\<strong\>F6\</strong\>\</div\> \<div\>Moves the focus to the next UI group.\</div\> \</div\> \<div\> \<div\>\<strong\>Shift \+ F6\</strong\>\</div\> \<div\>Backward navigation.\</div\> \</div\>

<a id="usage-screen-reader-support"></a>

### Screen reader support

For additional details on screen reader support and Accessible Rich Internet Applications (ARIA), see the [UI5 Screen Reader Support](https://ui5.sap.com/#/topic/33fae3482358438e93daea5232527093) and [WAI-ARIA Authoring](https://www.w3.org/TR/wai-aria-1.2/).

<a id="usage-content"></a>

## Content

<a id="usage-localization"></a>

### Localization

The bar component supports both left-to-right (LTR) and right-to-left (RTL) reading directions. Action buttons (for example, *Confirm* and *Cancel*) are end-aligned, appearing on the right in LTR layouts and on the left in RTL layouts.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/bar/media_1b7cc20ef13afdd70a1d384e1a53064763503cba4.png?width=750&format=png&optimize=medium)

Bar in left-to-right mode

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/bar/media_12f36610379f2a895e61ed87ccf95a5cec600f9df.png?width=750&format=png&optimize=medium)

Bar in right-to-left mode

<a id="usage-framework-comparison"></a>

## Framework Comparison

There are no differences between SAPUI5 and SAP Web Components regarding thе component's behaviors and framework-specific patterns.

<a id="usage-related-links"></a>

## Related Links

<a id="usage-guidelines-1"></a>

#### Guidelines

**Components**\
[Button](button.md#page-top)\
[Title](title.md#page-top)\
[Toolbar](toolbar-overview.md#page-top)

<a id="usage-implementation-1"></a>

#### Implementation

**SAPUI5**\
[Bar](https://ui5.sap.com/#/entity/sap.m.Bar) (samples)\
[Bar](https://ui5.sap.com/#/api/sap.m.Bar) (API reference)

**SAP Web Components**\
[Bar](https://ui5.github.io/webcomponents/components/main/Bar/)

<a id="usage-ui-kit-figma"></a>

#### UI Kit (Figma)

[SAP Fiori for Web UI Kit/](https://www.figma.com/community/file/1494295794601744471)Bar

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/bar/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/bar": {"": "page-top", "bar": "page-top", "usage": "tab-usage", "intro": "usage-intro", "component-availability": "usage-component-availability", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "header-bar": "usage-header-bar", "bar-with-subheader": "usage-bar-with-subheader", "footer-bar": "usage-footer-bar", "floating-footer-bar": "usage-floating-footer-bar", "states": "usage-states", "busy-state": "usage-busy-state", "behavior-and-interaction": "usage-behavior-and-interaction", "responsiveness": "usage-responsiveness", "accessibility": "usage-accessibility", "keyboard-navigation": "usage-keyboard-navigation", "screen-reader-support": "usage-screen-reader-support", "content": "usage-content", "localization": "usage-localization", "framework-comparison": "usage-framework-comparison", "related-links": "usage-related-links", "guidelines-1": "usage-guidelines-1", "implementation-1": "usage-implementation-1", "ui-kit-figma": "usage-ui-kit-figma"}, "/design-system/fiori-design-web/v1-154/ui-elements/bar/usage": {"": "tab-usage", "intro": "usage-intro", "component-availability": "usage-component-availability", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "header-bar": "usage-header-bar", "bar-with-subheader": "usage-bar-with-subheader", "footer-bar": "usage-footer-bar", "floating-footer-bar": "usage-floating-footer-bar", "states": "usage-states", "busy-state": "usage-busy-state", "behavior-and-interaction": "usage-behavior-and-interaction", "responsiveness": "usage-responsiveness", "accessibility": "usage-accessibility", "keyboard-navigation": "usage-keyboard-navigation", "screen-reader-support": "usage-screen-reader-support", "content": "usage-content", "localization": "usage-localization", "framework-comparison": "usage-framework-comparison", "related-links": "usage-related-links", "guidelines-1": "usage-guidelines-1", "implementation-1": "usage-implementation-1", "ui-kit-figma": "usage-ui-kit-figma"}} -->
