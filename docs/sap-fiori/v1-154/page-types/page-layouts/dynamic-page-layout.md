# Dynamic Page Layout

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/dynamic-page-layout)

The dynamic page in SAP Fiori offers a flexible layout with a collapsible header and optional footer toolbar, supporting various floor plans and use cases.

<a id="page-sapfdynamicpage"></a>

#### sap.f.DynamicPage

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/dynamic-page-layout/usage)

<a id="usage-intro"></a>

## Intro

The dynamic page is the foundation for all pages in SAP Fiori. It is a generic layout control designed to support various floorplans and use cases. As a result, the content of both the header and the page can vary. Depending on your use case, you can either use one of the [predefined floorplans](../floorplans/when-to-use-which-floorplan.md#page-top) or create your own layout.

One part of the dynamic page header (1) is collapsible, which helps users to focus on the actual page content (2), while ensuring that important header information and actions are readily available. The dynamic page also includes an optional footer toolbar (3) for closing or finalizing actions that impact the whole page.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/dynamic-page-layout/media_1940b506ed5a37e52805a5201e4bc39923e392cda.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/dynamic-page-layout/media_164e4e94701447ca172aa81e1705e8b05a66bb379.png?width=750&format=png&optimize=medium)

All SAP Fiori floorplans use the dynamic page, or are visually aligned to look the same. For detailed guidance, see the corresponding floorplan articles.

The following floorplans use the dynamic page:

- [Analytical list page](../floorplans/analytical-list-page.md#usage-basic-layout)
- [List report](../floorplans/list-report-floorplan-sap-fiori-element.md#usage-components)
- [Overview page](../floorplans/overview-page.md#usage-dynamic-page)
- [Wizard](../../ui-elements/wizard.md#page-top)
- [Worklist](../floorplans/work-list.md#usage-components)

The following floorplans are using the dynamic page header:

- [Initial page](../floorplans/initial-page-floorplan.md#usage-components)
- [Object page](../floorplans/object-page.md#usage-components)

<a id="usage-when-to-use"></a>

## When to Use

<a id="usage-use-the-dynamic-page-if"></a>

### Use the dynamic page if:

- You want to build a freestyle application that uses the foundation layout components for SAP Fiori pages, such as the [dynamic page header](dynamic-page-layout.md#usage-dynamic-page-header) and the [footer toolbar](dynamic-page-layout.md#usage-footer-toolbar). Also see the related [semantic page](semantic-page.md#page-top).
- You want to build a simple [object page](../floorplans/object-page.md) with only one section.
- You want to represent your application in full screen. Also the combination within the [flexible column layout](dynamic-page-layout.md) is possible.

<a id="usage-do-not-use-the-dynamic-page-if"></a>

### Do not use the dynamic page if:

- You are planning to use [SAP Fiori elements](../../discover/frameworks/sap-fiori-elements/smart-templates.md#page-top), such as the [list report](../floorplans/list-report-floorplan-sap-fiori-element.md#page-top), [analytical list page](../floorplans/analytical-list-page.md#page-top), [overview page](../floorplans/overview-page.md#page-top), or [object page](../floorplans/object-page.md#page-top). These floorplans already incorporate the dynamic page.
- You want to implement an [initial page](../floorplans/initial-page-floorplan.md#page-top) or an [object page](../floorplans/object-page.md) floorplan with complex content and several sections. These floorplans only use the dynamic page header.
- You only need to display a small amount of information. In this case, use a [dialog](../../ui-elements/dialog.md#page-top) instead. If you can’t avoid using the dynamic page, use [letterboxing](letter-boxing.md#page-top) to mitigate the issue.

<a id="usage-dynamic-page-vs-semantic-page"></a>

### Dynamic Page vs. Semantic Page

The dynamic page is a skeleton structure that comes with empty content containers (page header, page content) and built-in responsive behavior.

This basic structure can be “filled” with content elements in three ways:

- **Automatically**: If you are using an [SAP Fiori element floorplan](../../discover/frameworks/sap-fiori-elements/smart-templates.md#page-top), the content of the dynamic page is provided out of the box.
- **Via the semantic page (recommended for freestyle apps)**: If you are creating a floorplan from scratch, you can use the [semantic page](semantic-page.md#page-top) (sap.f.semanticPage) to create a freestyle page. The semantic page is a separate control that comes with built-in logic for adding predefined content elements to the page, such as a title, global actions, and a footer toolbar. Using the semantic page significantly reduces the development effort for app teams, and ensures that the header and footer content is structured consistently.\
  Note that in this case, the app developer uses only the semantic page control (which already embeds the dynamic page), and not the dynamic page control itself.
- **Manually**: Technically, it’s possible to build the dynamic page from scratch. However, implementing the dynamic page manually is a significant development effort! Only consider this option in exceptional cases (for example, if you have special requirements for a freestyle app that cannot be implemented using the preconfigured semantic page control).

<a id="usage-components"></a>

## Components

Like all layouts, the dynamic page is below the [shell bar](../../ui-elements/shell-bar.md#page-top) of the SAP Fiori launchpad, which is always at the very top. The dynamic page consists of the following areas:

1. [Dynamic page header](dynamic-page-layout.md#usage-dynamic-page-header), comprising the header title (1a) and the expandable/collapsible header content (1b)
2. Title
3. Subtitle/summary
4. Key information / KPI
5. Global actions
6. [Header features](dynamic-page-layout.md#usage-header-features) to expand/collapse (6a) and pin/unpin (6b) the header
7. Page content (differs depending on the use case and floorplan)
8. [Footer toolbar](dynamic-page-layout.md#usage-footer-toolbar) with finalizing actions

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/dynamic-page-layout/media_188e2b2191e128dab15fb5ff5421e1845848de154.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/dynamic-page-layout/media_1994b22ee5497ff54c0401683498c761859641145.png?width=750&format=png&optimize=medium)

<a id="usage-dynamic-page-header"></a>

### Dynamic Page Header

The dynamic [page header](page-header.md#page-top) contains the [header title](dynamic-page-layout.md#usage-header-title) (mandatory) and the [header content](dynamic-page-layout.md#usage-header-content) (optional).

<a id="usage-header-title"></a>

#### Header Title

![Dynamic page \- Header title example](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/dynamic-page-layout/media_161d27f6a26bcc86592b0919a159cf3ab0e8edb66.png?width=750&format=png&optimize=medium)

*Dynamic page \- Header title example*

The header title bar (sap.f.DynamicPageTitle) always contains one of the following elements:

<a id="usage-mandatory-elements"></a>

##### Mandatory Elements

- **Title** (1): The title is located on the left of the header title bar, and is always visible. The title can contain one of the following components:

  - [Title](../../ui-elements/title.md#page-top) (text)
  - [Link](../../ui-elements/link.md#page-top)
  - [Variant management](../../ui-elements/variant-management.md#page-top)
  - [Input field](../../foundations/best-practices/ui-elements/which-selection-control-to-use.md#page-top) (for the [initial page)](../floorplans/initial-page-floorplan.md#page-top)

<a id="usage-optional-elements"></a>

##### Optional Elements

- **Subtitle/summary** (2)\
  Placement: Always below the title. The subtitle is often used to summarize the most important information in the collapsed header content. For example, if the header area contains a filter (as in a [list report](../floorplans/list-report-floorplan-sap-fiori-element.md#page-top), [analytical list page](../floorplans/analytical-list-page.md#page-top), or [overview page](../floorplans/overview-page.md#page-top)), the subtitle can be used to display the “Filtered By” information.
- **Breadcrumb** (3)\
  Placement: Above the title. Depending on the floorplan and use case, you can add [breadcrumb](../../ui-elements/breadcrumb.md#page-top) navigation. The breadcrumb is located above the header title, and is primarily used to display the hierarchy of subpages within an object page.\
  Note that in the [flexible column layout](flexible-column-layout.md#page-top), the breadcrumb is only available in full screen mode, and only if just one column is visible.
- **Key information** (4)\
  Placement: In the middle area, but left-aligned. Floorplans can also contain key information, such as text, mini facets, and KPI tags.\
  Note that currently, KPI tags are only used within the [analytical list page](../floorplans/analytical-list-page.md#page-top) and [worklist](../floorplans/work-list.md#page-top) floorplans.
- **Global actions** (5)\
  Placement: Global actions for the entire floorplan appear on the right-hand side of the header title bar. Always offer the actions as [buttons](../../ui-elements/button.md#page-top), visualized either as text or icons. For more information, see [Header Toolbar](../../ui-elements/header-toolbar.md#usage-business-actions). In the collapsed mode, the header title offers the same actions as in the expanded mode and keeps them actionable.
- **Layout actions** (6)\
  Placement: Typical layout actions are the *Close*, *Full Screen*, or *Exit Full Screen* icons, which are mainly offered by the [flexible column layout](flexible-column-layout.md#page-top). Depending on the screen size, the layout actions are placed either on the very right of the global actions toolbar, separated by a divider line, or above the global actions (see more in the [Responsiveness](dynamic-page-layout.md#usage-responsiveness) section). Note that the dynamic page only provides the area for the layout actions. The **navigation actions themselves are defined separately** (for example, using the [semantic page](semantic-page.md#page-top)).

guideline

- Do not remove or disable the actions within the global action toolbar when the header content is collapsed.
- In the [flexible column layout](flexible-column-layout.md#page-top), ensure that the icons for the *Close* or *Full Screen* / *Exit Full Screen* actions always stay on the very right. Their position then remains stable, even if other actions are added (such as the [paging buttons](../../ui-elements/header-toolbar.md#usage-paging-layout) :icon-slim-arrow-up and :icon-slim-arrow-down). The *Close* and *Full Screen* / *Exit Full Screen* actions must never move into the overflow.

<a id="usage-header-content"></a>

#### Header Content

![Dynamic page \- Header content example](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/dynamic-page-layout/media_1181e4402804d23e467ff451766e907e8cc89483f.png?width=750&format=png&optimize=medium)

*Dynamic page \- Header content example*

The optional header content (sap.f.DynamicPageHeader) is located below the header title. You can place any components in the header content area (1) as long as they follow the guidelines for the respective floorplan.

When the dynamic page header collapses, the header content area is hidden. If there is no header content, the header content area is hidden automatically. In the latter case, the header title is not interactive ([snap on scroll](dynamic-page-layout.md#usage-snap-on-scroll) or [snap on click](dynamic-page-layout.md#usage-snap-on-click)) and there is no [expand/collapse header](dynamic-page-layout.md#usage-clicking-the-expandcollapse-header-button) feature.

<a id="usage-header-features"></a>

### Header Features

![Dynamic page \- Header features](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/dynamic-page-layout/media_18f100d88e963ba5646959bcfcd76125d8aeb60df.png?width=750&format=png&optimize=medium)

*Dynamic page \- Header features*

The header features (3) allow users to control the visibility of [header content](dynamic-page-layout.md#usage-header-content) using two icon buttons at bottom of the header content area:

1. [Expand/collapse header](dynamic-page-layout.md#usage-clicking-the-expandcollapse-header-button): :icon-slim-arrow-down or:icon-slim-arrow-up
2. [Pin/unpin header content](dynamic-page-layout.md#usage-pinning-the-header-content)::icon-pushpin-off

<a id="usage-footer-toolbar"></a>

### Footer Toolbar

![Dynamic page \- Footer toolbar](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/dynamic-page-layout/media_159afc026ca121717058d0fd81fce35f3eb0454c1.png?width=750&format=png&optimize=medium)

*Dynamic page \- Footer toolbar*

The [footer toolbar](../../ui-elements/footer-toolbar.md#page-top) (sap.m.Toolbar) is an optional part of the dynamic page. You can use it to offer closing or finalizing actions.

<a id="usage-combining-the-dynamic-page-with-the-flexible-column-layout"></a>

### Combining the Dynamic Page with the Flexible Column Layout

The layout of the dynamic page is responsive and optimized for use within a [flexible column layout](flexible-column-layout.md#page-top). Each column (1, 2, 3\) can contain its own dynamic page with a different floorplan, depending on the use case.

![Dynamic page inside the flexible column layout](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/dynamic-page-layout/media_169f3cc9a6d0487f8595cd7d6eaada3c45a19b41d.png?width=750&format=png&optimize=medium)

*Dynamic page inside the flexible column layout*

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

<a id="usage-initial-focus"></a>

### Initial Focus

The dynamic page itself doesn’t set an initial focus. The initial focus depends on the floorplan that is using the dynamic page and the specific app use case.

<a id="usage-dynamic-page-header-1"></a>

### Dynamic Page Header

The dynamic page header supports three optional interaction patterns that can be combined. To show more of the actual page content, the header content can collapse or expand using defined triggers ([snap on scroll](dynamic-page-layout.md#usage-snap-on-scroll) and [snap on click](dynamic-page-layout.md#usage-snap-on-click)). In addition, users can fix the header content while scrolling through the page content with the [pin feature](dynamic-page-layout.md#usage-pinning-the-header-content). The combined usage of all three patterns is recommended and activated by default.

![Dynamic page \- Snap on scroll](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/dynamic-page-layout/media_1ef6588f8d991734f72a84385a7b88dd78c9134e1.png?width=750&format=png&optimize=medium)

*Dynamic page \- Snap on scroll*

![Dynamic page \- Snap on click](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/dynamic-page-layout/media_1fa08f90d2f291708da0c5c2464814cde4b62fdde.png?width=750&format=png&optimize=medium)

*Dynamic page \- Snap on click*

![Dynamic page \- Pin/unpin](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/dynamic-page-layout/media_16c16800c37b26a0c3fa59ae5407c2296d8b1f80f.png?width=750&format=png&optimize=medium)

*Dynamic page \- Pin/unpin*

<a id="usage-starting-in-expanded-or-collapsed-mode"></a>

#### Starting in Expanded or Collapsed Mode

By default, the header content is initially expanded. In certain cases, it can also make sense to deviate from the default and allow the header to appear in collapsed mode when initiating the app. However, the idea is to always expand the header content when the application starts without a query (and the content area is therefore empty).

<a id="usage-snap-on-scroll"></a>

#### Snap on Scroll

Scrolling is the typical trigger for collapsing the header content. When the user scrolls down the page, the header content scrolls away. The header title switches to collapsed mode and stays fixed. When the user scrolls up the page, the header content expands again.

Note that this interaction pattern works only in combination with an expandable/collapsible header content. It can be combined with [snap on click](dynamic-page-layout.md#usage-snap-on-click), but does not have to be.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/dynamic-page-layout/media_1141df37f6c6befba35041ff5aeee4771ed4c694e.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/dynamic-page-layout/media_164f2b6a636cd1081808587d3ec48b0686dac3338.png?width=750&format=png&optimize=medium)

<a id="usage-snap-on-click"></a>

#### Snap on Click

The snap on click pattern is another way of expanding and collapsing the [header content](dynamic-page-layout.md#usage-header-content). The user can collapse the header without scrolling, and expand it again even when it has been collapsed by scrolling down. Two interaction variants are offered, which always appear in combination: clicking the header title and clicking the *Expand Header / Collapse Header* icon button in the header features area.

Again, the interaction pattern works only in combination with expandable/collapsible header content. It can be combined with [snap on scroll](dynamic-page-layout.md#usage-snap-on-scroll), but does not have to be.

<a id="usage-clicking-the-header-title"></a>

##### Clicking the Header Title

The user can expand and collapse the header content by clicking anywhere on the header title bar that has no active elements (such as links or active buttons). When using a mouse, the cursor changes from an arrow to a hand to support the user’s interaction. In addition, a hover effect is visible on the header title and on the *Expand Header / Collapse Header* icon button in the header area. If the header is expanded and the user clicks the title bar, the header content collapses, and vice versa.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/dynamic-page-layout/media_1bfdea2df40df25c59e8755dd0c302b5b02c14d0a.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/dynamic-page-layout/media_1cd050c753cd935c7d4ba14abedfaddcdc89f188c.png?width=750&format=png&optimize=medium)

<a id="usage-clicking-the-expandcollapse-header-button"></a>

##### Clicking the Expand/Collapse Header Button

The expand/collapse header feature is a small icon button directly below the header, which is also used to expand or collapse the header content. When the pin is active, the expand/collapse header button is still available and overrules the pin. The icon buttons for expanding and collapsing the header are an alternative to [clicking on the header title bar](dynamic-page-layout.md#usage-clicking-the-header-title), which might not have much clickable space. They also support [keyboard actions](dynamic-page-layout.md#usage-keyboard-interaction).

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/dynamic-page-layout/media_19fdd00ed36fb843ebaad1310dccc3c4dd878019b.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/dynamic-page-layout/media_11c06f84426665b38e105f4b95bcc73fc1198f7ad.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/dynamic-page-layout/media_1638e9bd4f3a1edfc5617ecdf71cddead667a9367.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/dynamic-page-layout/media_1390cf6c56e7f8db995ffc9e2ab816cff47cb6554.png?width=750&format=png&optimize=medium)

<a id="usage-pinning-the-header-content"></a>

#### Pinning the Header Content

Activating the pin feature keeps the header expanded while the user scrolls through the page content. This mode remains fixed until the user clicks the pin icon again or triggers [snap on click](dynamic-page-layout.md#usage-snap-on-click). This feature is optional and can be switched off if it is not useful for your application.

The expand/collapse header button remains visible when the pin is activated. Clicking the *Collapse Header* icon overrules the pin, collapses the header, and switches the pin button off. Do not offer the pin feature for floorplans without scrollbars (see [special case](dynamic-page-layout.md#usage-special-case-no-page-scrolling-possible) below), or if there is no header content.

In the smartphone version, the pin action is not provided, as the pinned header would take up too much screen real estate. The same applies whenever the dynamic page header would occupy more than 60% of the screen, regardless of the device type. Overruling the pin feature keeps the focus on the content.

Note that this interaction works only in combination with expandable/collapsible header content. The pin button is available as soon as [snap on scroll](dynamic-page-layout.md#usage-snap-on-scroll) (or [snap on click](dynamic-page-layout.md#usage-snap-on-click)) is activated.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/dynamic-page-layout/media_15dca52b5b06e3567de6807c347f425a765f5909f.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/dynamic-page-layout/media_14021d0500a8a8859156b2cbba594217145bd0b99.png?width=750&format=png&optimize=medium)

<a id="usage-special-case-no-page-scrolling-possible"></a>

#### Special Case: No Page Scrolling Possible

The following special case applies for pages containing desktop-centric tables, such as the [analytical table](../../ui-elements/analytical-table-alv.md#page-top), [grid table](../../ui-elements/grid-table.md#page-top), or [tree table](../../ui-elements/tree-table.md#page-top).

Because these tables use up all of the available screen space, there should not be a vertical scroll function, and hence no [snap on scroll](dynamic-page-layout.md#usage-snap-on-scroll). In this special case, an explicit interaction via the expand/collapse header button is required to expand or collapse the content area. The [pin feature](dynamic-page-layout.md#usage-pinning-the-header-content) is obsolete and is not provided.

This exceptional case also applies to [chart containers](https://sapui5nightly.int.sap.eu2.hana.ondemand.com/#/sample/sap.suite.ui.commons.sample.ChartContainerCustomIconsOneChart/preview) that use up all the available screen space in a similar way to desktop-centric tables.

<a id="usage-keyboard-interaction"></a>

#### Keyboard Interaction

The dynamic page header expands automatically as soon as keyboard actions like tabbing or group jumps (F6) bring the content of the dynamic page header into focus.

The dynamic page header collapses as soon as the keyboard focus leaves the dynamic page header content area.

\<div\> \<div\>Key(s)\</div\> \<div\>Behavior\</div\> \</div\> \<div\> \<div\>\<strong\>Tab\</strong\>\</div\> \<div\> \<p\>Move the focus to the dynamic page header / header title bar. The dynamic page header expands automatically. If the focus is inside the header content area, move the focus to the next UI element within the header.\</p\> \<p\>If the focus is on the last UI element within the header content area (expand/collapse header feature), leave the header. Collapse the header content.\</p\> \</div\> \</div\> \<div\> \<div\>\<strong\>Shift\+Tab\</strong\>\</div\> \<div\>See \<strong\>Tab\</strong\>, in reverse order.\</div\> \</div\> \<div\> \<div\>\<strong\>F6\</strong\>\</div\> \<div\>If the focus is before the header title bar, set the focus to the header title bar. Expand the header content. If the focus is within the header content, move the focus out of the header and collapse the header content.\</div\> \</div\> \<div\> \<div\>\<strong\>Shift\+F6\</strong\>\</div\> \<div\>See \<strong\>F6\</strong\>, in reverse order.\</div\> \</div\>

<a id="usage-responsiveness"></a>

## Responsiveness

The dynamic page offers considerable freedom and flexibility. In addition, the dynamic page header and the footer toolbar are designed to adapt automatically to small, medium, and large screen sizes.

The **title** (sap.m.Title) and **subtitle** (sap.m.Text) on the left truncate in collapsed mode to save vertical space, and wrap in expanded mode to offer the full text. This behavior needs to come from the respective controls for the [title](../../ui-elements/title.md#page-top) and [subtitle](../../ui-elements/text.md#page-top). Overall, we recommend showing a maximum of 2 lines of text in collapsed mode. This prevents a disproportionate header height, especially on mobile devices if no [summary line](dynamic-page-layout.md#usage-summary-line) is used. The 2 lines can either be a combined title and subtitle, or a longer wrapping title. For more information, see [wrapping and truncating text](../../foundations/writing-and-wording/ux-writing/wrapping-and-truncating-text.md#page-top).

**Key information,** such as a **KPI** (middle area, left aligned), stays as long as possible before it moves into the overflow.

**Global actions** stay as long as possible. If there is no key information, the title and the global actions automatically get more space. The toolbar follows the standard [toolbar overflow](../../ui-elements/toolbar-overview.md#page-top) guidelines, and adds the available buttons to the [overflow menu](https://sapui5nightly.int.sap.eu2.hana.ondemand.com/#/entity/sap.m.OverflowToolbar/samples) from right to left.

**Layout actions:** The dynamic page offers a specific area for layout actions, which reacts to the predefined breakpoint of 1280 px:

- Less than 1280 px: Navigation actions are placed in a separate row above the global actions.
- 1280 px or more: Navigation actions are placed to the right of the global actions on the same line.

This breakpoint corresponds to the page width and not to the window width. Therefore it doesn’t matter whether the page is used in the [flexible column layout](flexible-column-layout.md#page-top), on a desktop device, or on a mobile device.

[Letterboxing](letter-boxing.md#page-top) limits the width of the content area to 1280 px. This prevents the app content from becoming too “stretched” on wide screens, and optimizes readability. Letterboxing can be used together with the dynamic page if the use case requires it. However, most business apps offer so much content that the page is typically shown across the entire screen, without letterboxing.

<a id="usage-size-l"></a>

#### Size L

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/dynamic-page-layout/media_1229f78f40df2c6fa7b2c1f670b2ce29e4b2c740e.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/dynamic-page-layout/media_17e1224f2d535b9702b71d31b8c19591b73adc154.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/dynamic-page-layout/media_155dd423b651534bd706dfa6d2323fd19f1c1fa61.png?width=750&format=png&optimize=medium)

<a id="usage-size-m"></a>

#### Size M

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/dynamic-page-layout/media_146c22a2cf2f8377b11f99d123834da6435856e4a.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/dynamic-page-layout/media_17a1f690001e5f9482342ce94d945319f9665e418.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/dynamic-page-layout/media_19abba74b48fe8c62f5fd1a2d47995bb1467e9e3c.png?width=750&format=png&optimize=medium)

<a id="usage-size-s"></a>

#### Size S

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/dynamic-page-layout/media_10ef054c61235e47550ca9263687f2a9ce597ed07.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/dynamic-page-layout/media_159a9e0155770c294bcb9d20075df8d05c01538c1.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/dynamic-page-layout/media_172d6aadaaae71a1062f038811b87f67b0c2cecc5.png?width=750&format=png&optimize=medium)

<a id="usage-summary-line"></a>

#### Summary Line

To save vertical space on smartphones, you can opt to display a smaller summary line instead of the collapsed header. The header content scrolls away as soon as the user scrolls up the page. The header converts to a summary line, which shows only the [title](dynamic-page-layout.md#usage-header-title) and an arrow icon button on the very right of the screen. Tapping the summary line also expands and collapses the whole header. The rest of the page stays in the same position.

guideline

Use the summary line to help users to focus on the page content.

![Size S with summary line](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/dynamic-page-layout/media_106ea8d0fa394c0480c012d7f17ff22484d489539.png?width=750&format=png&optimize=medium)

*Size S with summary line*

<a id="usage-examples"></a>

## Examples

The dynamic page is a generic control. The content of both the header and the page differs from floorplan to floorplan. Here are some examples showing the most frequently-used variants for each type of floorplan. For detailed guidance, see the corresponding floorplan guidelines ([analytical list page](../floorplans/analytical-list-page.md#page-top), [overview page](../floorplans/overview-page.md#page-top), [list report](../floorplans/list-report-floorplan-sap-fiori-element.md#page-top), [worklist](../floorplans/work-list.md), [initial page](../floorplans/initial-page-floorplan.md#page-top), [object page](../floorplans/object-page.md#page-top), [wizard](../../ui-elements/wizard.md#page-top)).

<a id="usage-floorplan-examples"></a>

#### Floorplan Examples

![Analytical List Page](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/dynamic-page-layout/media_100242be137cd2209e94d9ad3109134494d30fc61.png?width=750&format=png&optimize=medium)

![Overview Page \- Fixed Card Layout](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/dynamic-page-layout/media_173f728a2e69fa938ed97f2485e481d8797b5d91a.png?width=750&format=png&optimize=medium)

![List Report \- Collapsed Filter Bar](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/dynamic-page-layout/media_173bb1ea449965ba698931a78c73ab276b000cc5b.png?width=750&format=png&optimize=medium)

![Worklist Floorplan \- Size XL](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/dynamic-page-layout/media_1913d671ec4c6a05b42ec85b4fe01724f8738f612.png?width=750&format=png&optimize=medium)

![Initial Page Floorplan](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/dynamic-page-layout/media_11935648ba001341677ad0d030d7abf74e4a87fdc.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/dynamic-page-layout/media_1fc1ce98ef1e7663d8186b97dd6a3a3c683d86789.png?width=750&format=png&optimize=medium)

![Wizard Floorplan](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/dynamic-page-layout/media_12fa74cf44582c7a09bd23cafe1868b9fca4fe730.png?width=750&format=png&optimize=medium)

<a id="usage-top-tips"></a>

## Top Tips

- Always use a [header title](dynamic-page-layout.md#usage-header-title) – either as a text or link, or by including variant management. For the [initial page floorplan](../floorplans/initial-page-floorplan.md#page-top), use an input field.
- Use the [header title](dynamic-page-layout.md#usage-header-title) and [header content](dynamic-page-layout.md#usage-header-content) to provide the most relevant information and actions for your use case.
- Only use KPI tags within the [analytical list page](../floorplans/analytical-list-page.md#page-top) and [worklist](../floorplans/work-list.md#page-top) floorplans.
- Do not remove or disable the [actions](dynamic-page-layout.md#usage-header-title) within the global action toolbar when the header content is collapsed.
- Make sure that the [layout actions](dynamic-page-layout.md#usage-header-title) in the flexible column layout are displayed correctly and never get hidden in the overflow.
- Start your application in [expanded mode](dynamic-page-layout.md#usage-starting-in-expanded-or-collapsed-mode) if users need further content or adjustment options to get started.
- Offer the [pin feature](dynamic-page-layout.md#usage-pinning-the-header-content) whenever users may need to fix the header content while scrolling through the page content.
- Activate the [summary line](dynamic-page-layout.md#usage-summary-line) on smartphones to help users focus on the page content.

<a id="usage-related-links"></a>

## Related Links

<a id="usage-guidelines-1"></a>

#### Guidelines

**Components**

- [Footer Toolbar](../../ui-elements/footer-toolbar.md#page-top)

**Layouts and Floorplans**

- [Page Header](page-header.md#page-top)
- [Floorplan Overview](../floorplan-overview.md#page-top)
- [Semantic Page](semantic-page.md#page-top)
- [Flexible Column Layout](flexible-column-layout.md#page-top)

**SAP Fiori Elements**

- [SAP Fiori Elements](../../discover/frameworks/sap-fiori-elements/smart-templates.md#page-top)
- [Integration of Classic SAP UIs (SAP Fiori Elements List Report)](https://www.sap.com/design-system/fiori-design-web/discover/sap-products/sap-s/4hana-only/integration-of-classic-sap-uis-sap-fiori-elements-list-report)

<a id="usage-implementation-1"></a>

#### Implementation

**SAPUI5**

- [Dynamic Page – Freestyle and Analytical Table](https://sapui5nightly.int.sap.eu2.hana.ondemand.com/#/entity/sap.f.DynamicPage) (samples)
- [Dynamic Page – List Report](https://sapui5nightly.int.sap.eu2.hana.ondemand.com/#/sample/sap.ui.comp.sample.filterbar.DynamicPageListReport) (samples)
- [Dynamic Page](https://sapui5nightly.int.sap.eu2.hana.ondemand.com/#/entity/sap.f.DynamicPage) (samples)
- [Dynamic Page](https://sapui5nightly.int.sap.eu2.hana.ondemand.com/#/api/sap.f.DynamicPage) (API reference)
- [Overflow Toolbar](https://sapui5nightly.int.sap.eu2.hana.ondemand.com/#/api/sap.m.OverflowToolbar.html) (API reference)
- [Flexible Column Layout](https://sapui5nightly.int.sap.eu2.hana.ondemand.com/#/entity/sap.f.FlexibleColumnLayout) (samples)
- [Semantic Page](https://sapui5nightly.int.sap.eu2.hana.ondemand.com/#/sample/sap.f.sample.SemanticPageFreeStyle) (samples)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/page-types/page-layouts/dynamic-page-layout/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/page-types/page-layouts/dynamic-page-layout": {"": "page-top", "dynamic-page-layout": "page-top", "sapfdynamicpage": "page-sapfdynamicpage", "usage": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "use-the-dynamic-page-if": "usage-use-the-dynamic-page-if", "do-not-use-the-dynamic-page-if": "usage-do-not-use-the-dynamic-page-if", "dynamic-page-vs-semantic-page": "usage-dynamic-page-vs-semantic-page", "components": "usage-components", "dynamic-page-header": "usage-dynamic-page-header", "header-title": "usage-header-title", "mandatory-elements": "usage-mandatory-elements", "optional-elements": "usage-optional-elements", "header-content": "usage-header-content", "header-features": "usage-header-features", "footer-toolbar": "usage-footer-toolbar", "combining-the-dynamic-page-with-the-flexible-column-layout": "usage-combining-the-dynamic-page-with-the-flexible-column-layout", "behavior-and-interaction": "usage-behavior-and-interaction", "initial-focus": "usage-initial-focus", "dynamic-page-header-1": "usage-dynamic-page-header-1", "starting-in-expanded-or-collapsed-mode": "usage-starting-in-expanded-or-collapsed-mode", "snap-on-scroll": "usage-snap-on-scroll", "snap-on-click": "usage-snap-on-click", "clicking-the-header-title": "usage-clicking-the-header-title", "clicking-the-expandcollapse-header-button": "usage-clicking-the-expandcollapse-header-button", "pinning-the-header-content": "usage-pinning-the-header-content", "special-case-no-page-scrolling-possible": "usage-special-case-no-page-scrolling-possible", "keyboard-interaction": "usage-keyboard-interaction", "responsiveness": "usage-responsiveness", "size-l": "usage-size-l", "size-m": "usage-size-m", "size-s": "usage-size-s", "summary-line": "usage-summary-line", "examples": "usage-examples", "floorplan-examples": "usage-floorplan-examples", "top-tips": "usage-top-tips", "related-links": "usage-related-links", "guidelines-1": "usage-guidelines-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/page-types/page-layouts/dynamic-page-layout/usage": {"": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "use-the-dynamic-page-if": "usage-use-the-dynamic-page-if", "do-not-use-the-dynamic-page-if": "usage-do-not-use-the-dynamic-page-if", "dynamic-page-vs-semantic-page": "usage-dynamic-page-vs-semantic-page", "components": "usage-components", "dynamic-page-header": "usage-dynamic-page-header", "header-title": "usage-header-title", "mandatory-elements": "usage-mandatory-elements", "optional-elements": "usage-optional-elements", "header-content": "usage-header-content", "header-features": "usage-header-features", "footer-toolbar": "usage-footer-toolbar", "combining-the-dynamic-page-with-the-flexible-column-layout": "usage-combining-the-dynamic-page-with-the-flexible-column-layout", "behavior-and-interaction": "usage-behavior-and-interaction", "initial-focus": "usage-initial-focus", "dynamic-page-header-1": "usage-dynamic-page-header-1", "starting-in-expanded-or-collapsed-mode": "usage-starting-in-expanded-or-collapsed-mode", "snap-on-scroll": "usage-snap-on-scroll", "snap-on-click": "usage-snap-on-click", "clicking-the-header-title": "usage-clicking-the-header-title", "clicking-the-expandcollapse-header-button": "usage-clicking-the-expandcollapse-header-button", "pinning-the-header-content": "usage-pinning-the-header-content", "special-case-no-page-scrolling-possible": "usage-special-case-no-page-scrolling-possible", "keyboard-interaction": "usage-keyboard-interaction", "responsiveness": "usage-responsiveness", "size-l": "usage-size-l", "size-m": "usage-size-m", "size-s": "usage-size-s", "summary-line": "usage-summary-line", "examples": "usage-examples", "floorplan-examples": "usage-floorplan-examples", "top-tips": "usage-top-tips", "related-links": "usage-related-links", "guidelines-1": "usage-guidelines-1", "implementation-1": "usage-implementation-1"}} -->
