# Page Header

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/page-header)

A well-designed page header enhances navigation, sets UX tone, and adapts flexibly to varied app scenarios.

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/page-header/usage)

<a id="usage-intro"></a>

## Intro

The page header is a crucial component of any application interface, serving as the first point of interaction for users. A well-designed header not only enhances navigation but also sets the tone for the entire user experience. This guideline is based on the dynamic page header, which offers a flexible structure and interaction capabilities to support a variety of application scenarios.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/page-header/media_117bf762c8db67f89939906a4ca4e209b10f3502e.png?width=750&format=png&optimize=medium)

*Page header*

<a id="usage-when-to-use"></a>

## When to Use

Do

Apply the page header guidance for the following page types:

- Object list (list report)
- Analytical list
- Object page
- Guided process (wizard)
- Create page
- Overview
- Dashboard

Don't

Don’t apply the page header guidance for the following page types:

- Home page and pages with a banner
- Pages that use a canvas or canvas-like element as the main UI, such as a spreadsheet or calendar.
- Other page types that aren't mentioned in the "Do" list.

<a id="usage-anatomy"></a>

## Anatomy

<a id="usage-page-header-areas"></a>

### Page header areas

1. **Header title**: The title area hosts the mandatory page title and the common, but optional elements – breadcrumbs, subtitle/summary, key information, and actions. When the header collapses, the title area remains visible, with the page title and actions always persistent. The contents can adapt between expanded and collapsed modes (for example, a list report can show the filter summary in the subtitle when collapsed).
2. **Header content**: A collapsible area which can hold any structured or unstructured content. The entire content is hidden when the header is collapsed.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/page-header/media_1a7484d27d70a8a1d764f95a2070beadf0581dde4.png?width=750&format=png&optimize=medium)

*Anatomy of page header areas*

<a id="usage-page-header-elements"></a>

### Page header elements

1. **Title**: A title describes the purpose and/or the contents of the page.
2. **Breadcrumbs (optional)**: A breadcrumb is a type of secondary navigation that indicates the position of a page within the application hierarchy.
3. **Key information (optional)**: Key information is a dedicated section that showcases essential indicators of the page contents, such as KPIs or object status.
4. **Global actions (optional)**: Actions relevant for the entire page appear on the right-hand side of the header title bar. For more information, see [header toolbar](../../ui-elements/header-toolbar.md#page-top).
5. **Layout actions (optional)**: Typical layout actions are the *Close*, *Full Screen*, or *Exit Full Screen* icons, which are mainly used when a page is presented in a [flexible column layout](flexible-column-layout.md#page-top).
6. **Header feature (optional)**: Controls to expand/collapse and pin/unpin the header content. These controls are hidden if the header content area isn’t used.
7. **Header content (optional)**: The content varies based on the use case and floorplan. This area is used to display contextual information about the object or filters relevant to the page content. It’s hidden when the header is collapsed.
8. **Subtitle/summary (optional)**: A subtitle is a secondary text that supports the main title. It can also be used to display summarized header content, such as applied filters, when the header is collapsed.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/page-header/media_1f1967ed7d67aa95778c5dcf24a404d9b260a48f3.png?width=750&format=png&optimize=medium)

*Elements of a page header*

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

Since the page header is part of the dynamic page layout, it follows the same interaction patterns.

For more details on page header behavior and interactions, see the [dynamic page layout](dynamic-page-layout.md#page-top).

<a id="usage-expand-and-collapse"></a>

### Expand and collapse

The page header supports expanded and collapsed modes. In the expanded mode, users can see more page-level information in the header. In the collapsed state, the header content area is hidden and the title shrinks, freeing vertical space for the page content. The page-level messages remain visible until the user dismisses them manually.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/page-header/media_1c5c905287c7577d571cb75dd56708c2733bc02e6.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/page-header/media_1087ac442d626d5d327998e38d7db59a2ac720650.png?width=750&format=png&optimize=medium)

<a id="usage-pin"></a>

### Pin

Activating the pin feature keeps the header expanded while the user scrolls through the page content. This interaction works only in combination with expandable/collapsible header content.

To save vertical space, don’t offer the pin feature for size S screens.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/page-header/media_175b20c60a8becd837e12dbb1a1fbdae7e9de2c76.png?width=750&format=png&optimize=medium)

*Dynamic page header with pin feature activated*

guideline

To save vertical space, don’t offer the pin feature for size S screens.

<a id="usage-responsive-behavior"></a>

## Responsive Behavior

The page header adapts automatically to all screen sizes based on the [responsive spacing system](spacing.md#page-top). For more details on page header responsiveness, see the [dynamic page layout](dynamic-page-layout.md#page-top).

<a id="usage-title-and-subtitle"></a>

### Title and subtitle

The title and subtitle truncate in collapsed mode to save vertical space and wrap in expanded mode to show the full text. This behavior is provided by the respective controls. We recommend a maximum of two lines in collapsed mode to avoid an oversized header, especially on mobile when no summary line is present. Those two lines can be either a title with a subtitle, or a single longer title that wraps to two lines.

The title has the highest priority for space allocation. Elements that share the same horizontal space, such as key information and actions, move to overflow before the title wraps or truncates.

For more information, see [Wrapping and Truncation](../../foundations/interaction/wrapping-and-truncation.md#page-top).

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/page-header/media_112fcadecac5d5f857579393d4387343e6fc62d96.png?width=750&format=png&optimize=medium)

*Title and subtitle wrap in expanded mode and truncate in collapsed mode*

<a id="usage-key-information"></a>

### Key information

Key information, such as a generic tag or KPI (middle area, left-aligned), remains visible as long as possible before moving into the overflow. If no key information is present, the title and global actions automatically receive more space.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/page-header/media_178c23aa965dfc84f7f985ae8362dcefa763f2e76.png?width=750&format=png&optimize=medium)

*Key Information remains visible*

guideline

Be mindful of the space available for key information. To avoid excessive truncation or wrapping of the page title and to prevent key information from being hidden in overflow, use header content if multiple indicators need to be displayed.

<a id="usage-global-actions"></a>

### Global actions

Global actions also remain visible as space allows.

The toolbar follows standard overflow behavior, moving actions into the overflow menu from right to left.

For more information, see [Toolbar](../../ui-elements/toolbar-overview.md#page-top).

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/page-header/media_132b56337200cdcd8e6419c49159f0db8d3e2101a.png?width=750&format=png&optimize=medium)

*Global action in overflow*

<a id="usage-layout-actions"></a>

### Layout actions

The placement of layout actions depends on the page width:

- **Screen size S, M**: Layout actions appear in a separate row above the global actions.
- **Screen size L, XL or more**: Layout actions appear to the right of the global actions on the same line.

This breakpoint is based on the page width, not the window width, and applies regardless of whether the page is used in the flexible column layout, on desktop, or on mobile.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/page-header/media_148e0111062a438e12f7436501302066548e5930d.png?width=750&format=png&optimize=medium)

*Size L: Layout actions next to global actions*

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/page-header/media_1cb6d2ea483e212180562eb5a66b295afa8c29e8a.png?width=750&format=png&optimize=medium)

*Size S: Layout actions above global actions*

<a id="usage-best-practices"></a>

## Best Practices

<a id="usage-title"></a>

### Title

Every application page must have a visible title in the page header that describes its topic and purpose.

Make the title concise. Remove non-essential words to improve scannability and to avoid excessive wrapping or truncation when space is limited.

If using an object name or ID as the title, ensure it’s identifiable. Add the type before the name/ID to help the user identify the object, if needed. Use the format "Object type: \<Object name/ID\>". For example, "Order: A100201".

There are two types of title in page header:

**A. Static:** A simple, static text [title](../../ui-elements/title.md#page-top) in the page header.\
**B. Dynamic:** A title that contains dynamic elements, such as variant management.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/page-header/media_1a48d5da7a0453fe26ed346874c1bdbeeac04ac1d.png?width=750&format=png&optimize=medium)

*Page title types*

<a id="usage-accessibility-requirements"></a>

#### Accessibility requirements

Every page must have a single static \<h1\> heading that describes its topic and purpose. Dynamic elements – such as variant management components or input fields – don’t qualify, because their labels change, and assistive technologies can’t rely on them to identify the page.

The \<h1\> can be visible or visually hidden, but it must always be present in the DOM. If a visible heading suits the design, add a simple text title (\<h1\>) alongside the dynamic element. If a visible heading doesn’t fit, insert an \<h1\> at the top of the page using a screen-reader-only technique. The heading won’t appear on screen but remains fully accessible to assistive technologies.

<a id="usage-page-level-avatar"></a>

### Page-level avatar

You can add a page-level avatar to the page header title area or header content area.

Use a size S avatar before the page title and subtitle in the title area. In the header content area, pick the size based on the other elements.

Use only one avatar per header in expanded and collapsed modes.

For more information, see [Avatar](../../ui-elements/avatar.md#page-top).

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/page-header/media_16873dc56da25ba22d490755d70437f0e8ed48c4f.png?width=750&format=png&optimize=medium)

*Page-level avatar in collapsed mode*

<a id="usage-global-actions-1"></a>

### Global actions

The global actions toolbar located in the page header contains actions that are valid for the entire page, except for the closing and finalizing actions that end the current process.

- Use text buttons for all business specific actions.
- Use icon buttons for all generic actions, such as *Favorite*, *Flag*, *Share*, and paging.
- Use no more than one primary button to highlight the most important action for the page.
- Since space is limited, try grouping related actions using menu buttons.
- Use an overflow toolbar if there are multiple global actions. This activates the overflow when there isn't enough space. The app team can decide which actions can move into the overflow and which actions are so important that they should never move into the overflow.

For more information, see [Toolbar](../../ui-elements/toolbar-overview.md#page-top).

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/page-header/media_182673d5899d9b364bd5e1ae95807eeffb68b464d.png?width=750&format=png&optimize=medium)

*Global actions in the page header*

<a id="usage-page-level-breadcrumbs"></a>

### Page-level breadcrumbs

Presenting the current page in breadcrumbs is optional but must be consistent across all pages within a product.

In applications with a fixed hierarchy, use static breadcrumbs. These breadcrumbs always display the current page location the same way, regardless of how the user arrives there.

Consistent presentation of breadcrumbs throughout the product helps users orient themselves and sets clear expectations. Breadcrumbs should consistently start from the same hierarchy level to improve usability.

<a id="usage-breadcrumb-patterns"></a>

#### Breadcrumb patterns

Use the breadcrumb patterns described below for each navigation level.\
Note: Underscore indicates a navigable link.

\&#x3C;p\&#x3E;\&#x3C;div\&#x3E; \&#x3C;div\&#x3E;\&#x3C;strong\&#x3E;Use Case\&#x3C;/strong\&#x3E;\&#x3C;/div\&#x3E; \&#x3C;div\&#x3E;\&#x3C;strong\&#x3E;Breadcrumb Pattern\&#x3C;/strong\&#x3E;\&#x3C;/div\&#x3E; \&#x3C;/div\&#x3E; \&#x3C;div\&#x3E; \&#x3C;div\&#x3E;On \&#x3C;strong\&#x3E;home page\&#x3C;/strong\&#x3E;\&#x3C;/div\&#x3E; \&#x3C;div\&#x3E;No breadcrumb\&#x3C;/div\&#x3E; \&#x3C;/div\&#x3E; \&#x3C;div\&#x3E; \&#x3C;div\&#x3E;\&#x3C;strong\&#x3E;Multiple tab pages on the home page\&#x3C;/strong\&#x3E;\&#x3C;/div\&#x3E; \&#x3C;div\&#x3E;Don\&#x27;t show a breadcrumb on the \&#x3C;strong\&#x3E;selected tab page\&#x3C;/strong\&#x3E;.\&#x3C;/div\&#x3E; \&#x3C;/div\&#x3E; \&#x3C;div\&#x3E; \&#x3C;div\&#x3E;\&#x3C;strong\&#x3E;Navigation item (L1)\&#x3C;/strong\&#x3E; in the side navigation menu is \&#x3C;strong\&#x3E;navigational\&#x3C;/strong\&#x3E;\&#x3C;/div\&#x3E; \&#x3C;div\&#x3E; \&#x3C;p\&#x3E;On \&#x3C;strong\&#x3E;L1 landing page:\&#x3C;/strong\&#x3E;\&#x3C;br\&#x3E;\&#x3C;u\&#x3E;Home\&#x3C;/u\&#x3E; / Current page (L1 item)\&#x3C;/p\&#x3E; \&#x3C;p\&#x3E;On a \&#x3C;strong\&#x3E;navigation subitem (L2) landing page:\&#x3C;/strong\&#x3E;\&#x3C;br\&#x3E;\&#x3C;u\&#x3E;Home\&#x3C;/u\&#x3E; / \&#x3C;u\&#x3E;L1 item\&#x3C;/u\&#x3E; / Current page (L2 item)\&#x3C;/p\&#x3E; \&#x3C;p\&#x3E;Drilling down to the \&#x3C;strong\&#x3E;subsequent child page:\&#x3C;/strong\&#x3E;\&#x3C;br\&#x3E;\&#x3C;u\&#x3E;Home\&#x3C;/u\&#x3E; / \&#x3C;u\&#x3E;L1 item\&#x3C;/u\&#x3E; / \&#x3C;u\&#x3E;L2 item\&#x3C;/u\&#x3E; / Current page\&#x3C;/p\&#x3E; \&#x3C;p\&#x3E; \&#x3C;picture\&#x3E; \&#x3C;source type\=\&#x22;image/webp\&#x22; srcset\=\&#x22;/content/dam/sapcom/design-system/fiori-design-web/v1-145/page-types/page-layouts/page-header/media1\_1c7ad8227c6d4cf76922d836b1a41e68ad8a2328d.png?width\=2000\&#x26;format\=webply\&#x26;optimize\=medium\&#x22; media\=\&#x22;(min-width: 600px)\&#x22;\&#x3E; \&#x3C;source type\=\&#x22;image/webp\&#x22; srcset\=\&#x22;./media\_1c7ad8227c6d4cf76922d836b1a41e68ad8a2328d.png?width\=750\&#x26;format\=webply\&#x26;optimize\=medium\&#x22;\&#x3E; \&#x3C;source type\=\&#x22;image/png\&#x22; srcset\=\&#x22;./media\_1c7ad8227c6d4cf76922d836b1a41e68ad8a2328d.png?width\=2000\&#x26;format\=png\&#x26;optimize\=medium\&#x22; media\=\&#x22;(min-width: 600px)\&#x22;\&#x3E; \&#x3C;img loading\=\&#x22;lazy\&#x22; alt\=\&#x22;\&#x22; src\=\&#x22;\&#x3C;a href\=\&#x22;https://www.sap.com/design-system/fiori-design-web/v1-145/page-types/page-layouts/page-header/media%5C\_1c7ad8227c6d4cf76922d836b1a41e68ad8a2328d.png?width\=750%5C\&#x26;format\=png%5C\&#x26;optimize\=medium\&#x22;\&#x3E;https://www.sap.com/design-system/fiori-design-web/v1-145/page-types/page-layouts/page-header/media\_1c7ad8227c6d4cf76922d836b1a41e68ad8a2328d.png?width\=750\&#x26;format\=png\&#x26;optimize\=medium\&#x3C;/a\&#x3E;\&#x22; width\=\&#x22;1779\&#x22; height\=\&#x22;866\&#x22;\&#x3E; \&#x3C;/picture\&#x3E; \&#x3C;/p\&#x3E; \&#x3C;p\&#x3E;\&#x3C;em\&#x3E;Breadcrumb examples when L1 is navigational\&#x3C;/em\&#x3E;\&#x3C;/p\&#x3E; \&#x3C;/div\&#x3E; \&#x3C;/div\&#x3E; \&#x3C;div\&#x3E; \&#x3C;div\&#x3E;\&#x3C;strong\&#x3E;Navigation item (L1)\&#x3C;/strong\&#x3E; in the side navigation menu is \&#x3C;strong\&#x3E;not navigational\&#x3C;/strong\&#x3E;\&#x3C;/div\&#x3E; \&#x3C;div\&#x3E; \&#x3C;p\&#x3E;On a \&#x3C;strong\&#x3E;navigation subitem (L2) landing page:\&#x3C;/strong\&#x3E;\&#x3C;br\&#x3E;\&#x3C;u\&#x3E;Home\&#x3C;/u\&#x3E; / L1 item: Current page (L2 item)\&#x3C;/p\&#x3E; \&#x3C;p\&#x3E;Drilling down \&#x3C;strong\&#x3E;from L2 landing page to an object:\&#x3C;/strong\&#x3E;\&#x3C;br\&#x3E;\&#x3C;u\&#x3E;Home\&#x3C;/u\&#x3E; / \&#x3C;u\&#x3E;L1 item: L2 item\&#x3C;/u\&#x3E; / Current page (object)\&#x3C;/p\&#x3E; \&#x3C;p\&#x3E; \&#x3C;picture\&#x3E; \&#x3C;source type\=\&#x22;image/webp\&#x22; srcset\=\&#x22;/content/dam/sapcom/design-system/fiori-design-web/v1-145/page-types/page-layouts/page-header/media1\_1cd7e1817c291ba3efccc718adab80dfb3b8bd6de.png?width\=2000\&#x26;format\=webply\&#x26;optimize\=medium\&#x22; media\=\&#x22;(min-width: 600px)\&#x22;\&#x3E; \&#x3C;source type\=\&#x22;image/webp\&#x22; srcset\=\&#x22;./media\_1cd7e1817c291ba3efccc718adab80dfb3b8bd6de.png?width\=750\&#x26;format\=webply\&#x26;optimize\=medium\&#x22;\&#x3E; \&#x3C;source type\=\&#x22;image/png\&#x22; srcset\=\&#x22;./media\_1cd7e1817c291ba3efccc718adab80dfb3b8bd6de.png?width\=2000\&#x26;format\=png\&#x26;optimize\=medium\&#x22; media\=\&#x22;(min-width: 600px)\&#x22;\&#x3E; \&#x3C;img loading\=\&#x22;lazy\&#x22; alt\=\&#x22;\&#x22; src\=\&#x22;\&#x3C;a href\=\&#x22;https://www.sap.com/design-system/fiori-design-web/v1-145/page-types/page-layouts/page-header/media%5C\_1cd7e1817c291ba3efccc718adab80dfb3b8bd6de.png?width\=750%5C\&#x26;format\=png%5C\&#x26;optimize\=medium\&#x22;\&#x3E;https://www.sap.com/design-system/fiori-design-web/v1-145/page-types/page-layouts/page-header/media\_1cd7e1817c291ba3efccc718adab80dfb3b8bd6de.png?width\=750\&#x26;format\=png\&#x26;optimize\=medium\&#x3C;/a\&#x3E;\&#x22; width\=\&#x22;1779\&#x22; height\=\&#x22;666\&#x22;\&#x3E; \&#x3C;/picture\&#x3E; \&#x3C;/p\&#x3E; \&#x3C;p\&#x3E;\&#x3C;em\&#x3E;Breadcrumb examples when L1 is not navigational\&#x3C;/em\&#x3E;\&#x3C;/p\&#x3E; \&#x3C;/div\&#x3E; \&#x3C;/div\&#x3E;\&#x3C;/p\&#x3E;



<a id="usage-back-to-link"></a>

#### "Back to" link

You can include an additional link before the breadcrumbs for quick access to a previously visited page that isn’t part of the current hierarchy.

Use a descriptive label like *Back to Project XYZ* to specify the destination.

If you need a persistent back button that functions like the browser back button but can’t depend on the browser’s back button, use the back button in the shell bar.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/page-header/media_197fc7fce68502fda1d2c543bea211c53677c8627.png?width=750&format=png&optimize=medium)

*Breadcrumb example with an extra “Back to” link*

<a id="usage-header-content"></a>

### Header content

Depending on the use case, the header can include various elements such as filters, charts, or forms. See [Use Cases and Page Types](page-header.md#usage-use-cases-and-page-types).

If no extra header content is required, use a single, static header without expand/collapse functionality.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/page-header/media_1c7db5dda42101d89e370504d332f0ff870d5ecce.png?width=750&format=png&optimize=medium)

*No header content, without expand/collapse feature*

<a id="usage-use-cases-and-page-types"></a>

## Use Cases and Page Types

The page header can display different elements based on the use cases or page types. The following are some of the common use cases.

<a id="usage-list-report-object-list"></a>

### List report (object list)

A list report page enables users to view and manage a large collection of items. Users can locate and interact with relevant items using the search and filter options in the page header. It often serves as an entry point for navigating to item details, which are typically displayed on an object page.

<a id="usage-recommended-page-title-syntax"></a>

#### Recommended page title syntax

Use the object type in plural form as the page title (for example, *Purchase Orders*). If variant management is used, provide a meaningful, descriptive label for the default view, such as *Active Orders*.

**Mandatory elements**

- Title (text, variant Management, or both)
- Subtitle (show filter summary when the header is collapsed)

**Optional elements**

- Breadcrumbs
- Key information (KPIs, generic tags)
- Global actions
- Header content (search, filter or smart filter bar)
- Header features (pin, expand/collapse)

For more information, see [List Report Floorplan](../floorplans/list-report-floorplan-sap-fiori-element.md#page-top).

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/page-header/media_1924ed37f122b57031d4f18d994632c87528014f8.png?width=750&format=png&optimize=medium)

*Example of a list report page header with a filter bar*

<a id="usage-analytical-list-page"></a>

### Analytical list page

An analytical list page enables users to analyze large datasets, identify root causes, and take action on transactional content. It helps users find interesting areas within datasets or significant individual instances through data visualization and business intelligence. A [visual filter bar](../../ui-elements/visual-filter-bar.md#page-top), consisting of a set of interactive charts, offers a unique way to filter large datasets via visualization and is included in the page header.

<a id="usage-recommended-page-title-syntax-1"></a>

#### Recommended page title syntax

Use the object type in plural form as the page title (for example, *Suppliers*). If variant management is used as the page title, provide a meaningful, descriptive label for the default view, such as *Active Suppliers*.

**Mandatory Elements**

- Title (text, variant management, or both)
- Subtitle (show filter summary when the header is collapsed)

**Optional Elements**

- Breadcrumbs
- Key information (KPIs, generic tags)
- Global actions
- Header contents (visual filter bar, filter bar)
- Header feature (pin, expand/collapse)

For more information, see [Analytical List Page Floorplan](../floorplans/analytical-list-page.md#page-top).

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/page-header/media_165ca2eb2c7a427f11ded63156b476bc6a6c9aa81.png?width=750&format=png&optimize=medium)

*Example of an analytical list page header with a visual filter bar and filter toggle*

<a id="usage-object-page"></a>

### Object page

The object page displays and organizes all relevant information about an object. It can be in display or edit mode. The page header provides context to help the user identify the object shown and the actions they can take.

<a id="usage-recommended-page-title-syntax-2"></a>

#### Recommended page title syntax

Use the object name or object ID directly as the page title. If the object name or ID is unclear, append the object type in front to provide the context (for example, *Order Item: 019204X*), or use the subtitle for context.

**Mandatory Elements**

- Title (text)

**Optional Elements**

- Breadcrumbs
- Subtitle
- Key information
- Global actions
- Header content (form, text, avatar, key value, micro chart, progress indicator, rating indicator)

For more information, see [Object Page Floorplan](../floorplans/object-page.md#page-top).

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/page-header/media_1bbe43999b46805f21be5391a6ff0abf0b2722a03.png?width=750&format=png&optimize=medium)

*Example of an object page header with context information*

<a id="usage-wizard-page"></a>

### Wizard page

A wizard page assists users in completing lengthy or complex tasks by dividing them into sections and guiding them step-by-step. It includes two types of screens: walkthrough screens and a summary screen. A progress bar, which can be either in anchor or tab mode, is located just below the page header to help users follow their progress. When an anchor bar is used, the summary page appears as a separate screen. With a tab bar, the summary is usually the final step. Typically, use a wizard page for tasks with 3 to 8 steps.

<a id="usage-recommended-page-title-syntax-3"></a>

#### Recommended page title syntax

If the wizard page is used to create new object, use the format, New \<Object Type\>, as the page title. For example, New Customer. If the wizard page is used to walk users through a complex process, use the process name as the page title. For example, Check Out.

If the wizard page is used to create a new object, use the format "*New \<Object Type\>*" as the page title (for example, *New Customer*). If the wizard page is used to walk users through a complex process, use the process name as the page title (for example, *Check Out*).

**Mandatory Elements**

- Title (text)
- Progress bar

**Optional Elements**

- Breadcrumbs
- Subtitle
- Global actions

For more information, see [Wizard Floorplan](../../ui-elements/wizard.md#page-top).

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/page-header/media_1884aef3ec559c2e3db903db2f6cdbeecf269d9fb.png?width=750&format=png&optimize=medium)

*Example of a wizard page header with a progress bar*

<a id="usage-create-page"></a>

### Create Page

A "create" page is an object page in create mode.

<a id="usage-recommended-page-title-syntax-4"></a>

#### Recommended page title syntax

Use the format “*New \<Object Type\>*” as the page title (for example, *New Customer*). This page title can be replaced with the actual object name or object ID as soon as it is entered or generated.

**Mandatory Elements**

- Title (text)

**Optional Elements**

- Breadcrumbs
- Subtitle
- Key information (draft/version switcher)
- Global actions

For more information, see [Object Page Floorplan](../floorplans/object-page.md#page-top).

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/page-header/media_1e47227db1520110e36fbc862fd00876291ea5480.png?width=750&format=png&optimize=medium)

*Example of a page header for a "create" object page*

<a id="usage-related-links"></a>

## Related Links

<a id="usage-guidelines-1"></a>

#### Guidelines

- [Analytical List Page](../floorplans/analytical-list-page.md#page-top)
- [Breadcrumbs](../../ui-elements/breadcrumb.md#page-top)
- [Dynamic Page](dynamic-page-layout.md#page-top)
- [Object Page](../floorplans/object-page.md#page-top)
- [Tag](../../ui-elements/generic-tag.md#page-top)
- [Title](../../ui-elements/title.md#page-top)
- [Toolbar](../../ui-elements/toolbar-overview.md#page-top)
- [Views (Variant Management)](../../ui-elements/variant-management.md#page-top)

<a id="usage-implementation-1"></a>

#### Implementation

**SAPUI5**

- [Dynamic Page](https://ui5.sap.com/#/entity/sap.f.DynamicPage) (sample)
- [Breadcrumb](https://ui5.sap.com/#/api/sap.m.Breadcrumbs) (API reference)

**SAP Web Components**

- [Dynamic Page](https://ui5.github.io/webcomponents/components/fiori/DynamicPage/)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/page-types/page-layouts/page-header/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/page-types/page-layouts/page-header": {"": "page-top", "page-header": "page-top", "usage": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "page-header-areas": "usage-page-header-areas", "page-header-elements": "usage-page-header-elements", "behavior-and-interaction": "usage-behavior-and-interaction", "expand-and-collapse": "usage-expand-and-collapse", "pin": "usage-pin", "responsive-behavior": "usage-responsive-behavior", "title-and-subtitle": "usage-title-and-subtitle", "key-information": "usage-key-information", "global-actions": "usage-global-actions", "layout-actions": "usage-layout-actions", "best-practices": "usage-best-practices", "title": "usage-title", "accessibility-requirements": "usage-accessibility-requirements", "page-level-avatar": "usage-page-level-avatar", "global-actions-1": "usage-global-actions-1", "page-level-breadcrumbs": "usage-page-level-breadcrumbs", "breadcrumb-patterns": "usage-breadcrumb-patterns", "back-to-link": "usage-back-to-link", "header-content": "usage-header-content", "use-cases-and-page-types": "usage-use-cases-and-page-types", "list-report-object-list": "usage-list-report-object-list", "recommended-page-title-syntax": "usage-recommended-page-title-syntax", "analytical-list-page": "usage-analytical-list-page", "recommended-page-title-syntax-1": "usage-recommended-page-title-syntax-1", "object-page": "usage-object-page", "recommended-page-title-syntax-2": "usage-recommended-page-title-syntax-2", "wizard-page": "usage-wizard-page", "recommended-page-title-syntax-3": "usage-recommended-page-title-syntax-3", "create-page": "usage-create-page", "recommended-page-title-syntax-4": "usage-recommended-page-title-syntax-4", "related-links": "usage-related-links", "guidelines-1": "usage-guidelines-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/page-types/page-layouts/page-header/usage": {"": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "page-header-areas": "usage-page-header-areas", "page-header-elements": "usage-page-header-elements", "behavior-and-interaction": "usage-behavior-and-interaction", "expand-and-collapse": "usage-expand-and-collapse", "pin": "usage-pin", "responsive-behavior": "usage-responsive-behavior", "title-and-subtitle": "usage-title-and-subtitle", "key-information": "usage-key-information", "global-actions": "usage-global-actions", "layout-actions": "usage-layout-actions", "best-practices": "usage-best-practices", "title": "usage-title", "accessibility-requirements": "usage-accessibility-requirements", "page-level-avatar": "usage-page-level-avatar", "global-actions-1": "usage-global-actions-1", "page-level-breadcrumbs": "usage-page-level-breadcrumbs", "breadcrumb-patterns": "usage-breadcrumb-patterns", "back-to-link": "usage-back-to-link", "header-content": "usage-header-content", "use-cases-and-page-types": "usage-use-cases-and-page-types", "list-report-object-list": "usage-list-report-object-list", "recommended-page-title-syntax": "usage-recommended-page-title-syntax", "analytical-list-page": "usage-analytical-list-page", "recommended-page-title-syntax-1": "usage-recommended-page-title-syntax-1", "object-page": "usage-object-page", "recommended-page-title-syntax-2": "usage-recommended-page-title-syntax-2", "wizard-page": "usage-wizard-page", "recommended-page-title-syntax-3": "usage-recommended-page-title-syntax-3", "create-page": "usage-create-page", "recommended-page-title-syntax-4": "usage-recommended-page-title-syntax-4", "related-links": "usage-related-links", "guidelines-1": "usage-guidelines-1", "implementation-1": "usage-implementation-1"}} -->
