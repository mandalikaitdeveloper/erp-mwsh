# Dynamic Page Layout

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/dynamic-page-web-component)

A layout component, consisting of a title, header with dynamic behavior, a content area, and an optional floating footer.

<a id="page-ui5-dynamic-page"></a>

#### ui5-dynamic-page

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/dynamic-page-web-component/usage)

<a id="usage-intro"></a>

## Intro

The dynamic page is a generic layout control designed to support various floorplans and use cases.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/dynamic-page-web-component/media_1286bdfe0ab57adc42b3e48331bc4f453c508343f.png?width=750&format=png&optimize=medium)

Dynamic page

<a id="usage-when-to-use"></a>

## When to Use

Do

Use the dynamic page if:

- You want to build a freestyle application that uses dynamic page layout components for SAP Fiori pages, such as the [dynamic page header](dynamic-page-web-component.md#usage-dynamic-page-header) and the footer [toolbar](../../ui-elements/toolbar-web-component.md#page-top).
- You want to build a simple [object page](../floorplans/object-page.md#page-top) with only one section.
- You want to use a full screen layout.
- You want to use dynamic pages in a [flexible column layout](flexible-column-layout-web-component.md#page-top).

Don't

Don’t use the dynamic page if:

- You want to implement an initial page or an object page floorplan with complex content and several sections. These floorplans only use the dynamic page header.
- You only need to display a small amount of information. In this case, use a [dialog](../../ui-elements/dialog-web-component.md#page-top) instead.

- Always use a header title – either as a text or link, or by including variant management.
- Use the header title and header content to provide the most relevant information and actions for your use case.
- Don’t remove or disable the actions within the global action toolbar when the header content is collapsed.
- Make sure that the layout actions in the [flexible column layout](flexible-column-layout-web-component.md#page-top) are displayed correctly and never get hidden in the overflow.
- Start your application in [expanded mode](https://www.sap.com/design-system/fiori-design-web/page-types/page-layouts/dynamic-page-layout-web-component/%22%20%5Cl%20%22starting-in-expanded-or-collapsed-mode) if users need further content or adjustment options to get started.
- Offer the [pin feature](https://www.sap.com/design-system/fiori-design-web/page-types/page-layouts/dynamic-page-layout-web-component/%22%20%5Cl%20%22pinning-the-header-content) whenever users may need to fix the header content while scrolling through the page content.
- Don’t offer the pin feature for size S screens. This saves vertical space.
- Activate the [summary line](https://www.sap.com/design-system/fiori-design-web/page-types/page-layouts/dynamic-page-layout-web-component/%22%20%5Cl%20%22summary-line) on size S screens to help users focus on the page content.

<a id="usage-anatomy"></a>

## Anatomy

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/dynamic-page-web-component/media_1e8600a7939c210183a1cd5cf405439145a364b2e.png?width=750&format=png&optimize=medium)

*Anatomy of the dynamic page*

The dynamic page consists of a title, a header with dynamic behavior, a content area, and an optional floating footer.

1. **Dynamic page header**: Comprises the header title (a) and expandable/collapsible header content (b).\
   a. **Header title**: The title area contains a mandatory title element, along with optional elements such as breadcrumbs, subtitle/summary, content, KPIs, and actions.\
   b. **Expandable/collapsible header content**: An area that can hold any components, depending on the use case. This content is hidden when the dynamic header collapses.
2. ***Expand Header*** **and** ***Pin Header*****buttons:** Buttons used to expand or collapse the header, and to pin or unpin the expanded header.
3. **Content area:** The content of the dynamic page.
4. \*\*Optional:\*\***Footer area:** A footer toolbar is used for finalizing page actions.

<a id="usage-types"></a>

## Types

<a id="usage-freestyle-dynamic-page"></a>

### Freestyle Dynamic Page

In the freestyle dynamic page, any component can be placed in the title and header content areas.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/dynamic-page-web-component/media_13e7c9c8d9d299e0a8c3025054d231473f6614ea4.png?width=750&format=png&optimize=medium)

*Example of a freestyle dynamic page*

<a id="usage-combining-the-dynamic-page-with-the-flexible-column-layout"></a>

### Combining the Dynamic Page with the Flexible Column Layout

The dynamic page can be combined with the [flexible column layout](flexible-column-layout-web-component.md#page-top).

For example, each column can contain its own dynamic page with a different floorplan, depending on the use case.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/dynamic-page-web-component/media_114b3dd6bf8a68a6e5db4d0a1f5928d3aad437b91.png?width=750&format=png&optimize=medium)

*Example: Dynamic pages within a flexible column layout*

guideline

In the flexible column layout, ensure that the icons for the *Close* or *Full Screen* / *Exit Full Screen* actions always stay on the very right. Their position then remains stable, even if other actions are added (such as the paging buttons :icon-slim-arrow-up and :icon-slim-arrow-down). The *Close* and *Full Screen* / *Exit Full Screen* actions must never move into the overflow.

<a id="usage-dynamic-page-for-floorplans"></a>

### Dynamic Page for Floorplans

Many SAP Fiori floorplans use the dynamic page, or are visually aligned to look the same (for example, overview page, list report, worklist, object page, wizard).

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/dynamic-page-web-component/media_19feab6c2a76fdda9c8cf10a009590429ff145764.png?width=750&format=png&optimize=medium)

*Example of a dynamic page used for a list report*

<a id="usage-behavior--interaction"></a>

## Behavior \& Interaction

<a id="usage-dynamic-page-header"></a>

### Dynamic Page Header

The dynamic [page header](page-header.md#page-top) supports three optional interaction patterns that can be combined. With [snap on scroll](https://www.sap.com/design-system/fiori-design-web/page-types/page-layouts/dynamic-page-layout-web-component#snap-on-scroll) or [snap on click](https://www.sap.com/design-system/fiori-design-web/page-types/page-layouts/dynamic-page-layout-web-component#snap-on-click), the header content can be collapsed or expanded. In addition, the header content can be fixed with the [pin feature](https://www.sap.com/design-system/fiori-design-web/page-types/page-layouts/dynamic-page-layout-web-component#pinning-the-header-content).

By default, all three interaction patterns are combined and activated.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/dynamic-page-web-component/media_18d3b1c0e1d9c0e0caea07416354add6ff554680c.png?width=750&format=png&optimize=medium)

*Dynamic page header can be snapped on scroll*

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/dynamic-page-web-component/media_1a0025678f4ea714b73612188e06ac6323f7d45c2.png?width=750&format=png&optimize=medium)

*Dynamic page header can be snapped on click*

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/dynamic-page-web-component/media_1be2a298dd19528a3e7dad0af3b1b3d46ccaddd2b.png?width=750&format=png&optimize=medium)

*The header content can be pinned*

<a id="usage-starting-in-expanded-or-collapsed-mode"></a>

### Starting in Expanded or Collapsed Mode

The dynamic header has both expanded and collapsed modes. By default, the header content is initially expanded.

You can opt to display the header in collapsed mode when the app is opened, deviating from the default. However, the idea is to always expand the header content when the application starts without a query.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/dynamic-page-web-component/media_1a09037fb71075795a197fef4a19cb4991de22c79.png?width=750&format=png&optimize=medium)

*Dynamic page – expanded mode*

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/dynamic-page-web-component/media_19814d7d9cdc69396a2f2f0e791d2931fa6ed8a74.png?width=750&format=png&optimize=medium)

*Dynamic page – collapsed mode*

<a id="usage-snap-on-scroll"></a>

### Snap on Scroll

When the user scrolls down the page, the header content scrolls away. The header title switches to collapsed mode and stays fixed. When the user scrolls up the page, the header content expands again.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/dynamic-page-web-component/media_1fc36a0cb34aac259190ac1a5f7db94358ecc4898.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/dynamic-page-web-component/media_1c43eff9d36f3d64db02294bb6099c1b5d26d43a4.png?width=750&format=png&optimize=medium)

<a id="usage-snap-on-click"></a>

### Snap on Click

The snap on click pattern is another way of expanding and collapsing the header content. The user can collapse the header without scrolling, and expand it again even when it has been collapsed by scrolling down. This interaction only works in combination with expandable/collapsible header content.

There are two click options. Users can:

- Click the header title area
- Click the *Expand Header* icon button

This interaction pattern can be combined with [snap on scroll](https://www.sap.com/design-system/fiori-design-web/page-types/page-layouts/dynamic-page-layout-web-component#snap-on-scroll).

<a id="usage-clicking-the-header-title-area"></a>

#### Clicking the Header Title Area

The user can expand and collapse the header content by clicking anywhere on the header title area that has no active elements (like links or active buttons).

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/dynamic-page-web-component/media_10fdd9507f082805052b9da51ebcb2992bdf16a19.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/dynamic-page-web-component/media_1eb3426f63a155830a825a1ae18480e49ba6f08aa.png?width=750&format=png&optimize=medium)

<a id="usage-clicking-the-expand-header-button"></a>

#### Clicking the Expand Header Button

The *Expand Header* icon button directly below the header can also be used to expand or collapse the header content.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/dynamic-page-web-component/media_10332c5b71f2dd2405fea847212670d69e5e24dd4.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/dynamic-page-web-component/media_1ccc843bf41273c6fd92d0f80e50ea78f599e6f6b.png?width=750&format=png&optimize=medium)

<a id="usage-pinning-the-header-content"></a>

### Pinning the Header Content

Activating the pin feature keeps the header expanded while the user scrolls through the page content. This interaction works only in combination with expandable/collapsible header content.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/dynamic-page-web-component/media_115595a5987d4413a661a3258b3b794bdcdbe2c00.png?width=750&format=png&optimize=medium)

Dynamic page header with pin feature activated

<a id="usage-responsive-behavior"></a>

## Responsive Behavior

<a id="usage-responsiveness"></a>

### Responsiveness

The dynamic page is designed to adapt automatically to small, medium, and large screen sizes.

<a id="usage-dynamic-page-in-sizes-s-m-l-and-xl"></a>

##### Dynamic Page in Sizes S, M, L, and XL

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/dynamic-page-web-component/media_1b89803fe130a79829300422da2ee30f4bac91cc5.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/dynamic-page-web-component/media_1571faccb12baae24fac39454d3f21f5ab97f59bf.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/dynamic-page-web-component/media_17ba3705972bc57bb31ea4561ff03fe57bc87f1c2.png?width=750&format=png&optimize=medium)

guideline

On small screens, the *Pin Header* action is not provided, as the pinned header would take up too much screen real estate.

<a id="usage-summary-line"></a>

### Summary Line

To save vertical space on small screens, the dynamic page header offers a smaller summary line instead of the collapsed header.\
\
The header content scrolls away as soon as the user scrolls up the page.

The header converts to a summary line, which shows only the title and an arrow icon button on the right of the screen.\
\
Tapping the summary line also expands and collapses the whole header. The rest of the page stays in the same position.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/dynamic-page-web-component/media_1f8520096bacbfd83c1c37917812153a2c0d8b25c.png?width=750&format=png&optimize=medium)

*Size S screen with summary line*

<a id="usage-wrapping-and-truncation"></a>

## Wrapping and Truncation

The dynamic page offers considerable freedom and flexibility.

<a id="usage-global-actions"></a>

### Global Actions

- Global actions stay as long as possible.
- If there is no key information, the title and the global actions automatically get more space. The toolbar follows the standard toolbar overflow guidelines.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/dynamic-page-web-component/media_141d4794c795a99418a1f047ec7a7b38c9d04ee2a.png?width=750&format=png&optimize=medium)

*Wrapping and truncation of global actions*

<a id="usage-title-and-subtitle"></a>

### Title and Subtitle

- The title and subtitle wrap in expanded mode to offer the full text. This behavior needs to come from the respective controls for the title and subtitle.
- The title and subtitle truncate in collapsed mode to save vertical space.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/dynamic-page-web-component/media_1bd6897c980399c741623a3bf855f72729adb105e.png?width=750&format=png&optimize=medium)

Wrapping and truncation of the title and subtitle

<a id="usage-layout-actions"></a>

### Layout Actions

The placement of navigation actions depends on the screen size:

- Less than 1280 px: Navigation actions are placed in a separate row above the global actions.
- 1280 px or more: Navigation actions are placed to the right of the global actions on the same line.

<a id="usage-example-positioning-of-layout-actions"></a>

##### Example: Positioning of Layout Actions

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/dynamic-page-web-component/media_1882294b3f92a94a554154c3947bfa97e34e56a6d.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/dynamic-page-web-component/media_169c17370aeed1b9de7711c442a4053515a487e9c.png?width=750&format=png&optimize=medium)

<a id="usage-related-links"></a>

## Related Links

<a id="usage-components-1"></a>

#### Components

- [Page Header](page-header.md#page-top)
- [Bar](../../ui-elements/bar-web-component.md#page-top)
- [Flexible Column Layout](flexible-column-layout-web-component.md#page-top)
- [Title](../../ui-elements/title-web-component.md#page-top)
- [Toolbar](../../ui-elements/toolbar-web-component.md#page-top)

<a id="usage-implementation-1"></a>

#### Implementation

- [DynamicPage](https://sap.github.io/ui5-webcomponents/nightly/components/fiori/DynamicPage/) (UI5 Web Components)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/page-types/page-layouts/dynamic-page-web-component/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/page-types/page-layouts/dynamic-page-web-component": {"": "page-top", "dynamic-page-layout": "page-top", "ui5-dynamic-page": "page-ui5-dynamic-page", "usage": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "freestyle-dynamic-page": "usage-freestyle-dynamic-page", "combining-the-dynamic-page-with-the-flexible-column-layout": "usage-combining-the-dynamic-page-with-the-flexible-column-layout", "dynamic-page-for-floorplans": "usage-dynamic-page-for-floorplans", "behavior--interaction": "usage-behavior--interaction", "dynamic-page-header": "usage-dynamic-page-header", "starting-in-expanded-or-collapsed-mode": "usage-starting-in-expanded-or-collapsed-mode", "snap-on-scroll": "usage-snap-on-scroll", "snap-on-click": "usage-snap-on-click", "clicking-the-header-title-area": "usage-clicking-the-header-title-area", "clicking-the-expand-header-button": "usage-clicking-the-expand-header-button", "pinning-the-header-content": "usage-pinning-the-header-content", "responsive-behavior": "usage-responsive-behavior", "responsiveness": "usage-responsiveness", "dynamic-page-in-sizes-s-m-l-and-xl": "usage-dynamic-page-in-sizes-s-m-l-and-xl", "summary-line": "usage-summary-line", "wrapping-and-truncation": "usage-wrapping-and-truncation", "global-actions": "usage-global-actions", "title-and-subtitle": "usage-title-and-subtitle", "layout-actions": "usage-layout-actions", "example-positioning-of-layout-actions": "usage-example-positioning-of-layout-actions", "related-links": "usage-related-links", "components-1": "usage-components-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/page-types/page-layouts/dynamic-page-web-component/usage": {"": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "freestyle-dynamic-page": "usage-freestyle-dynamic-page", "combining-the-dynamic-page-with-the-flexible-column-layout": "usage-combining-the-dynamic-page-with-the-flexible-column-layout", "dynamic-page-for-floorplans": "usage-dynamic-page-for-floorplans", "behavior--interaction": "usage-behavior--interaction", "dynamic-page-header": "usage-dynamic-page-header", "starting-in-expanded-or-collapsed-mode": "usage-starting-in-expanded-or-collapsed-mode", "snap-on-scroll": "usage-snap-on-scroll", "snap-on-click": "usage-snap-on-click", "clicking-the-header-title-area": "usage-clicking-the-header-title-area", "clicking-the-expand-header-button": "usage-clicking-the-expand-header-button", "pinning-the-header-content": "usage-pinning-the-header-content", "responsive-behavior": "usage-responsive-behavior", "responsiveness": "usage-responsiveness", "dynamic-page-in-sizes-s-m-l-and-xl": "usage-dynamic-page-in-sizes-s-m-l-and-xl", "summary-line": "usage-summary-line", "wrapping-and-truncation": "usage-wrapping-and-truncation", "global-actions": "usage-global-actions", "title-and-subtitle": "usage-title-and-subtitle", "layout-actions": "usage-layout-actions", "example-positioning-of-layout-actions": "usage-example-positioning-of-layout-actions", "related-links": "usage-related-links", "components-1": "usage-components-1", "implementation-1": "usage-implementation-1"}} -->
