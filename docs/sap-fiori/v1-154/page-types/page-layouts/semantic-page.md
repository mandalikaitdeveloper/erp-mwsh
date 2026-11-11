# Semantic Page Layout

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/semantic-page)

The semantic page is a predefined layout for freestyle apps, enhancing the dynamic page with predefined header and footer elements, aligning with SAP Fiori Design Guidelines.

<a id="page-sapfsemanticpage"></a>

#### sap.f.SemanticPage

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/semantic-page/usage)

<a id="usage-intro"></a>

## Intro

The semantic page is recommended as the basic layout for freestyle applications. It builds on the basic functionality of the [dynamic page](dynamic-page-layout.md#page-top) and adds predefined content elements to the header toolbar (1) and footer toolbar (2), such as a title, global actions, and finalizing actions.

Using the semantic page significantly reduces the development effort for app teams, and ensures that the placement of the header and footer content conforms with the SAP Fiori Design Guidelines.

![Semantic page](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/semantic-page/media_128a69021abefd20cd335eeb71738fafed96eaae1.png?width=750&format=png&optimize=medium)

*Semantic page*

<a id="usage-when-to-use"></a>

## When to Use

<a id="usage-use-the-semantic-page-if"></a>

### Use the semantic page if:

- You are building a freestyle application.
- You want to use a predefined layout to reduce development time.

<a id="usage-do-not-use-the-semantic-page-if"></a>

### Do not use the semantic page if:

- You are planning to use [SAP Fiori elements](../../discover/frameworks/sap-fiori-elements/smart-templates.md#page-top), such as the [list report](../floorplans/list-report-floorplan-sap-fiori-element.md#page-top), [analytical list page](../floorplans/analytical-list-page.md#page-top), [overview page](../floorplans/overview-page.md#page-top), or [object page](../floorplans/object-page.md#page-top).
- You want to implement an [initial page](../floorplans/initial-page-floorplan.md#page-top) or [object page](../floorplans/object-page.md#page-top) floorplan.
- You only need to display a small amount of information. In this case, use a [dialog.](../../ui-elements/dialog-web-component.md#page-top) If you must use the dynamic page, use [letterboxing](letter-boxing.md#page-top) to mitigate the issue.

<a id="usage-components"></a>

## Components

The semantic page is based on the structure of the [dynamic page](dynamic-page-layout.md#usage-components). In short, the semantic page has the following elements:

1. [Header title](semantic-page.md#usage-header-title)
2. [Header content](semantic-page.md#usage-header-content)
3. [Page content](semantic-page.md#usage-page-content), dependent on the use case
4. [Footer toolbar](semantic-page.md#usage-footer-toolbar) with finalizing actions

The control’s semantics determine whether content specified in the control appears in the [header toolbar](../../ui-elements/header-toolbar.md#page-top) or [footer toolbar](../../ui-elements/footer-toolbar.md#page-top).

![Semantic page structure](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/semantic-page/media_1dfa3c50881c6f2162f99c4f29c2795427d863db1.png?width=750&format=png&optimize=medium)

*Semantic page structure*

<a id="usage-header-title"></a>

### Header Title

![Semantic page \- Header title example](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/semantic-page/media_1eadd1f50eba24223982e3c256850bfb96c84d0f0.png?width=750&format=png&optimize=medium)

*Semantic page \- Header title example* *Mandatory Elements*

- **Title** (1): The title is located on the left-hand side of the header title bar and is always visible.

*Optional Elements*

- **Subtitle** (2): The subtitle is always below the title and is often used to summarize the most important information.
- **Breadcrumb** (3): Depending on the use case, you can add a [breadcrumb](../../ui-elements/breadcrumb.md#page-top) navigation.
- **Key information** (4): Key information is located in the middle area, and is left aligned. This can be text, mini facets, or KPI tags, for example.
- **Global actions toolbar** (5): The global actions toolbar for the entire floorplan is located on the right-hand side. Always use [buttons](../../ui-elements/button.md#page-top) for global actions, visualized either as text or icons. For more information, see [header toolbar](../../ui-elements/header-toolbar.md#usage-business-actions).\
  Overflow menu: Actions move into the overflow from right to left. Icons are shown in the overflow menu with a corresponding text.
- **Layout actions** (6): These are actions like the *Close* or *Full Screen* / *Exit Full Screen* icons, which are mainly offered by the [flexible column layout](flexible-column-layout.md#page-top). Depending on the screen size, layout actions are placed either to the right of the global actions toolbar, separated by a divider line, or above the global actions.

For more information about the expandable and collapsible header and its features, see [dynamic page](dynamic-page-layout.md#page-top).

guideline

- Layout actions never move into the overflow and are always last in the [header toolbar](../../ui-elements/header-toolbar.md#page-top).
- Do not remove or disable actions within the header title when it is collapsed.

<a id="usage-header-content"></a>

### Header Content

The *optional* header content is not defined in the semantic page and can be populated according to the use case.

<a id="usage-page-content"></a>

### Page Content

Like the header content, the page content is also not specified by the semantic page. It is proportionally the largest area of the layout and can be populated according to the use case.

<a id="usage-footer-toolbar"></a>

### Footer Toolbar

![Semantic page \- Footer toolbar](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/semantic-page/media_1a0f60e96c7bcbe054f5d5ac5bcf03c374f1338f1.png?width=750&format=png&optimize=medium)

*Semantic page \- Footer toolbar*

The [footer toolbar](../../ui-elements/footer-toolbar.md#page-top) is *optional* and contains the following components:

1. Message button (containing the [message popover](../../ui-elements/message-popover.md#page-top)) on the left-hand side
2. [Draft indicator](../../foundations/best-practices/global-patterns/object-handling/draft-handling.md#page-top) on the right-hand side, just before the finalizing actions
3. [Finalizing actions](../../foundations/best-practices/global-patterns/action-placement.md#page-top) on the right-hand side

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

The interaction and guidelines for the [dynamic page](dynamic-page-layout.md#usage-behavior-and-interaction) also apply for the semantic page. The actions in the semantic page and their order are predefined and follow the rules of the [action placement](../../foundations/best-practices/global-patterns/action-placement.md#page-top) concept. For more information about toolbars in general, see [toolbar overview](../../ui-elements/toolbar-overview.md#page-top).

<a id="usage-initial-focus"></a>

### Initial Focus

When the semantic page is loaded, set the initial focus as follows:

- If the page is in display mode, set the focus on the first section.
- If the page is in edit mode, set the focus on the first empty mandatory field.
- If there are no mandatory fields in edit mode, set the focus on the first editable element or first action.

<a id="usage-responsiveness"></a>

## Responsiveness

The semantic page offers considerable freedom and flexibility. It is designed to adapt automatically to small, medium, and large screen sizes. Next to that the responsive behavior depends on the behavior of the content being displayed.

The **title** (sap.m.Title) and **subtitle** (sap.m.Text) on the left truncate in collapsed mode to save vertical space and wrap in expanded mode to offer the full text. This behavior needs to come from the respective controls for the [title](../../ui-elements/title.md#page-top) and [subtitle](../../ui-elements/text.md#page-top). Overall, it is recommend not to show more than 2 lines of text in collapsed mode to avoid a disproportionate header height, especially on mobile devices, when no [summary line](dynamic-page-layout.md#usage-summary-line) is used. This can either be a combined title and subtitle or a longer wrapping title. For more information, see [Wrapping and Truncation](../../foundations/interaction/wrapping-and-truncation.md#page-top).

**Key information** (middle area, left aligned) stays as long as possible before it moves into the overflow.

Global actions also stay as long as possible, but have a predefined width depending on the available space. If no key information is available, the title and global actions automatically get more space. The toolbar follows the standard [toolbar overflow](../../ui-elements/toolbar-overview.md#page-top) guidelines, and adds buttons to the [overflow menu](https://ui5.sap.com//#/entity/sap.m.OverflowToolbar) from right to left.

The combination of a semantic page within in a [flexible column layout](flexible-column-layout.md#page-top) and accompanying [layout actions](dynamic-page-layout.md#usage-responsiveness) works as described for the [dynamic page](dynamic-page-layout.md#usage-combining-the-dynamic-page-with-the-flexible-column-layout). The same applies for the [summary line](dynamic-page-layout.md#usage-summary-line) and [letterboxing](letter-boxing.md#page-top).

<a id="usage-size-l"></a>

#### Size L

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/semantic-page/media_18a75d9969b65d64f4a298261739302c99859008b.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/semantic-page/media_17e1224f2d535b9702b71d31b8c19591b73adc154.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/semantic-page/media_15c4c41ba15bbf97ad5c0ff5c3ad1cf7617b60f46.png?width=750&format=png&optimize=medium)

<a id="usage-size-m"></a>

#### Size M

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/semantic-page/media_144e11573765261623c774159e2493974dd3b909d.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/semantic-page/media_17a1f690001e5f9482342ce94d945319f9665e418.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/semantic-page/media_16036c2c910eb4dfca44bd79eda9391de393553e2.png?width=750&format=png&optimize=medium)

<a id="usage-size-s"></a>

#### Size S

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/semantic-page/media_1f96c3964f49d62643f7595dd2ffd7da4776bf74a.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/semantic-page/media_159a9e0155770c294bcb9d20075df8d05c01538c1.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/semantic-page/media_172d6aadaaae71a1062f038811b87f67b0c2cecc5.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/semantic-page/media_1e9ec84247e47a4bd57ca71501a520168adcfbb87.png?width=750&format=png&optimize=medium)

<a id="usage-top-tips"></a>

## Top Tips

- Use always a [header title](semantic-page.md#usage-header-title).
- Use the [header title](semantic-page.md#usage-header-title) and [header content](semantic-page.md#usage-header-content) to provide the most relevant information and actions for your use case.
- Do not remove or disable actions within the [header title](semantic-page.md#usage-header-title) when it is collapsed.
- Make sure that the [layout actions](semantic-page.md#usage-header-title) in the flexible column layout are displayed correctly and never get hidden in the overflow.
- Start your application in [expanded mode](dynamic-page-layout.md#usage-starting-in-expanded-or-collapsed-mode) if users need further content or adjustment options to get started.
- Offer the [pinning feature](dynamic-page-layout.md#usage-pinning-the-header-content) whenever users may need to fix the header content while scrolling through the page content.
- Activate the [summary line](dynamic-page-layout.md#usage-summary-line) on smartphones to help users focus on the actual content of the page.

<a id="usage-related-links"></a>

## Related Links

<a id="usage-guidelines"></a>

#### Guidelines

**Components**

- [Header Toolbar](../../ui-elements/header-toolbar.md#page-top)
- [Footer Toolbar](../../ui-elements/footer-toolbar.md#page-top)

**Layouts and Floorplans**

- [Dynamic Page](dynamic-page-layout.md#page-top)
- [Flexible Column Layout](flexible-column-layout.md#page-top)
- [Floorplan Overview](../floorplan-overview.md#page-top)

**SAP Fiori Elements**

- [SAP Fiori Elements](../../discover/frameworks/sap-fiori-elements/smart-templates.md#page-top)
- [Integration of Classic SAP UIs (SAP Fiori Elements List Report)](https://www.sap.com/design-system/fiori-design-web/discover/sap-products/sap-s/4hana-only/integration-of-classic-sap-uis-sap-fiori-elements-list-report)

<a id="usage-implementation"></a>

#### Implementation

**SAPUI5**

- [Semantic Page](https://sapui5nightly.int.sap.eu2.hana.ondemand.com/#/sample/sap.f.sample.SemanticPageFreeStyle) (samples)
- [Semantic Page](https://ui5.sap.com//#/api/sap.f.semantic.SemanticPage) (API reference)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/page-types/page-layouts/semantic-page/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/page-types/page-layouts/semantic-page": {"": "page-top", "semantic-page-layout": "page-top", "sapfsemanticpage": "page-sapfsemanticpage", "usage": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "use-the-semantic-page-if": "usage-use-the-semantic-page-if", "do-not-use-the-semantic-page-if": "usage-do-not-use-the-semantic-page-if", "components": "usage-components", "header-title": "usage-header-title", "header-content": "usage-header-content", "page-content": "usage-page-content", "footer-toolbar": "usage-footer-toolbar", "behavior-and-interaction": "usage-behavior-and-interaction", "initial-focus": "usage-initial-focus", "responsiveness": "usage-responsiveness", "size-l": "usage-size-l", "size-m": "usage-size-m", "size-s": "usage-size-s", "top-tips": "usage-top-tips", "related-links": "usage-related-links", "guidelines": "usage-guidelines", "implementation": "usage-implementation"}, "/design-system/fiori-design-web/v1-154/page-types/page-layouts/semantic-page/usage": {"": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "use-the-semantic-page-if": "usage-use-the-semantic-page-if", "do-not-use-the-semantic-page-if": "usage-do-not-use-the-semantic-page-if", "components": "usage-components", "header-title": "usage-header-title", "header-content": "usage-header-content", "page-content": "usage-page-content", "footer-toolbar": "usage-footer-toolbar", "behavior-and-interaction": "usage-behavior-and-interaction", "initial-focus": "usage-initial-focus", "responsiveness": "usage-responsiveness", "size-l": "usage-size-l", "size-m": "usage-size-m", "size-s": "usage-size-s", "top-tips": "usage-top-tips", "related-links": "usage-related-links", "guidelines": "usage-guidelines", "implementation": "usage-implementation"}} -->
