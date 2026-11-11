# Worklist Floorplan

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/work-list)

This article explains worklists, which help users manage and process items, offering variants like simple lists, tabbed lists, and KPI-tagged lists for different needs.

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/work-list/usage)

information

This floorplan is available with [SAP Fiori Elements](../../discover/frameworks/sap-fiori-elements/smart-templates.md#page-top).

For information on the default settings and other options for the SAP Fiori element implementation, see [Worklist](../../discover/frameworks/sap-fiori-elements/list-report/worklist-sap-fiori-elements.md#page-top) in the *SAP Fiori Elements* section.

<a id="usage-intro"></a>

## Intro

A worklist displays a collection of items a user needs to process. Working through the list usually involves reviewing details of the items and taking action. In most cases, the user has to either complete a work item or delegate it.

The worklist is a versatile floorplan that offers three main variants: a simple worklist (plain page with a table), a worklist with tabs, and a worklist with one or more KPI tags. These variants are based on different user needs and use cases. For more details, see the options under [Components](work-list.md#usage-components).

![Simple worklist](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/work-list/media_1da586d19728bbc318a095878202d146cb1bf1aa0.png?width=750&format=png&optimize=medium)

*Simple worklist*

![Worklist with tabs](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/work-list/media_1991def7ebdf112d05a2812b0f627223986a85bc4.png?width=750&format=png&optimize=medium)

*Worklist with tabs*

![Worklist with KPI](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/work-list/media_1a3c62a24265069a039c98a3baceb9888cf943ea8.png?width=750&format=png&optimize=medium)

*Worklist with KPI*

<a id="usage-when-to-use"></a>

## When to Use

<a id="usage-use-the-worklist-floorplan-if"></a>

### Use the worklist floorplan if:

- Users have numerous work items and need to decide which ones to process first.
- You want to give users a direct entry point for taking action on work items.
- Users need to work with multiple views of the same content (for example, items that are “Open”, “In Process”, or “Completed”). You want to offer tabs for switching between views.

<a id="usage-do-not-use-the-worklist-floorplan-if"></a>

### Do not use the worklist floorplan if:

- The items you are showing are not work items.
- You want to show large item lists, or combine different data visualizations (charts or tables). In this case, use the [list report floorplan](list-report-floorplan-sap-fiori-element.md) instead.
- Users need to find and act on relevant items from within a large set of items by searching, filtering, sorting, and grouping. Use the list report floorplan instead.

<a id="usage-components"></a>

## Components

The worklist floorplan is based on the [dynamic page](../page-layouts/dynamic-page-layout.md#usage-components) layout and is divided into a header and the page content. The header has a [header title](../page-layouts/dynamic-page-layout.md#usage-header-title), but no header content. As a result, the [expand/collapse](../page-layouts/dynamic-page-layout.md) and [pin](../page-layouts/dynamic-page-layout.md#usage-pinning-the-header-content) features are not needed.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/work-list/media_1c1bef58d8a1b63bbfe0f7dfab9f01741613901af.png?width=750&format=png&optimize=medium)

The worklist consists of the following areas:

1. The **header title** containing:

   - 1a – A [variant](work-list.md#usage-variant-management) or a [title](../../ui-elements/title.md#page-top) for the whole page (mandatory)
   - 1b – One or more [key performance indicators (KPI)](work-list.md#usage-key-performance-indicator-kpi) (optional)
   - 1c – The [header toolbar](work-list.md#usage-header-toolbar-global-actions) with global actions (mandatory)
2. The **content area** displaying:

   - 2a – The [tab bar](work-list.md#usage-tab-bar) (optional)
   - 2b – A [table](work-list.md#usage-table) (mandatory)
3. A **[footer toolbar](work-list.md#usage-footer-toolbar)** (optional) including:

   - 3a – The [message popover](../../ui-elements/message-popover.md)
   - 3b – [Finalizing actions](work-list.md)

<a id="usage-header-title"></a>

### Header Title

<a id="usage-variant-management"></a>

#### Variant Management

[Variant management](../../ui-elements/variant-management.md#page-top) is optional. If used, apply it to the whole page. Use the variants to save and restore all settings, including selected [tabs](../../ui-elements/icontabbar.md#page-top), all [tables](../../foundations/best-practices/ui-elements/tables/table-overview.md#page-top), and all personalization settings.

If variant management is not needed, just show a [title](../../ui-elements/title.md#page-top) that describes the view.

<a id="usage-key-performance-indicator-kpi"></a>

#### Key performance indicator/ KPI

The [key performance indicator](../../ui-elements/generic-tag.md) (KPI) allows users to track the impact of their actions while processing the worklist. You can display one or more KPIs within the KPI container next to the page title to show the [status/criticality](../../ui-elements/generic-tag.md) of the tag.

<a id="usage-header-toolbar-global-actions"></a>

#### Header Toolbar (Global Actions)

Use the header toolbar for global actions, such as *Share*. Do not place actions that finalize the current process (“finalizing actions”) on the [header toolbar](../../ui-elements/header-toolbar.md#page-top) of the header title, even if they affect the entire page.

For more information, see [Global Actions](work-list.md).

<a id="usage-content-area"></a>

### Content Area

<a id="usage-tab-bar"></a>

#### Tab Bar

The tab bar is part of the page content container, and must be sticky.

In the worklist, the [icon tab bar](../../ui-elements/icontabbar.md#page-top) works as a filter on the content below. It enables users to call up work items in specific categories. This can help users to identify critical items more easily. Different tabs show different perspectives on the same dataset.

guideline

- Display the number of items shown in the [table](../../foundations/best-practices/ui-elements/tables/table-overview.md#page-top) on each tab (sap.m.IconTabFilter, property: count).
- Only use icons if you need to display [semantic colors](../../ui-elements/icontabbar.md) on the icon tab bar. You can offer visual orientation by applying semantic colors to the icons for the different categories (for example, red for the *Error* tab).
- Bear in mind that each tab in an [icon tab bar](../../ui-elements/icontabbar.md#page-top) contains its own [table toolbar](work-list.md#usage-table-toolbar).

<a id="usage-table-toolbar"></a>

#### Table Toolbar

Display at least a table [title](../../ui-elements/title.md#page-top) (ideally with an item count) and, if needed, icon-only [buttons](../../ui-elements/button.md#page-top) for sorting, grouping, and column settings. For filter, sort, and group, show a [view settings dialog](../../ui-elements/view-settings-dialog.md#page-top) with only the corresponding features enabled. For column settings, show the [table personalization dialog](../../ui-elements/table-personalization-dialog.md#page-top). If you need more extensive functionality (for example, grouping or sorting on several levels, tables with more than 20 columns), use the [P13n-Dialog](../../ui-elements/p13n-dialog-popup.md#page-top) with just the corresponding feature enabled.

<a id="usage-table"></a>

#### Table

In general, you can use any kind of table and list for the worklist floorplan in the content area.

If there are no items to display, use the “no data text” for the corresponding [table](../../foundations/best-practices/ui-elements/tables/table-overview.md#page-top). Explain why the table is empty, and what the user needs to do to display items. For more information and examples see: [“No data” texts](../../foundations/writing-and-wording/ux-writing/ui-text-guidelines-for-sap-fiori.md#page-no-data-texts).

The most basic version of the worklist is the simple worklist: a plain page with a table.

![Simple worklist without tabs](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/work-list/media_15e5373bf473883251944959db2bd838c844275fc.png?width=750&format=png&optimize=medium)

*Simple worklist without tabs*

<a id="usage-footer-toolbar"></a>

### Footer Toolbar

The footer toolbar is an optional component of the worklist floorplan. Only use it if finalizing actions for the whole page and/or the [message popover](../../ui-elements/message-popover.md) are required. Keep in mind that the footer toolbar is only visible in edit mode. For more information, see the guidelines for the [footer toolbar](../../ui-elements/footer-toolbar.md#page-top).

guideline

Follow the standard naming conventions for all objects, the object name, action buttons, and the title in the shell bar. For more information, see:

- [Object Handling (Create, Edit, Delete)](../../foundations/best-practices/global-patterns/object-handling/manage-objects.md#page-naming-guidelines)
- [Launchpad Shell Bar](../../ui-elements/shell-bar.md)

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

<a id="usage-initial-focus"></a>

### Initial Focus

When the worklist is loaded, set the initial focus as follows:

- If the worklist contains only a table, set the focus on the first line item of the table.
- If the worklist contains an icon tab bar, set the focus on the first tab.

<a id="usage-sticky-behavior"></a>

### Sticky Behavior

The tab bar, table toolbar, and column headers must all be “sticky”. This means that they stay fixed at the top when the user scrolls down the page.

<a id="usage-table-navigation"></a>

### Table Navigation

The worklist floorplan supports three types of navigation at item level:

- **Line item navigation**: If applicable, allow navigation to a detail view (usually an [object page](object-page.md#page-top)) at line item level. Show a navigation indicator (chevron icon) for each line item that provides a detail view. In a [list](../../ui-elements/list-overview.md#page-top), [tree](../../ui-elements/tree.md#page-top), or [responsive table](../../ui-elements/responsive-table.md#page-top), clicking the line item triggers the navigation. In a [grid table](../../ui-elements/grid-table.md#page-top), [analytical table](../../ui-elements/analytical-table-alv.md#page-top), or [tree table](../../ui-elements/tree-table.md#page-top), clicking the navigation indicator triggers the navigation. Another option is to use a [link](../../ui-elements/link.md#page-top) as the identifier for the line item. This link triggers the navigation. Use it only if the navigation indicator points to a different target.
- **Drilldown navigation**: If a line item contains aggregated data, allow navigation to a view that contains details for the aggregated amount. This is usually a list report. Use a [link](../../ui-elements/link.md#page-top) to display the aggregated amount. If the [table](../../foundations/best-practices/ui-elements/tables/table-overview.md#page-top) contains many columns with links, use the link options to provide different levels of highlighting. In [charts](../../ui-elements/chart.md#page-top), offer the drilldown navigation link in the popover for the chart element, and navigate to the corresponding list report to show the details.
- **Cross navigation**: If a line item contains a cross-reference to another entity, such as a person or business object, use a [link](../../ui-elements/link.md#page-top) to display the corresponding data point in the [table](../../foundations/best-practices/ui-elements/tables/overview-table-personalization.md#page-top). Triggering the link opens a [quick view](../../ui-elements/quickview.md#page-top).

<a id="usage-actions"></a>

### Actions

![Action placement in the worklist](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/work-list/media_1e18ccdd5b17752e5612abda97ff9295ff0b2cfed.png?width=750&format=png&optimize=medium)

*Action placement in the worklist*

The worklist offers four locations for actions:

1. Global actions in the header toolbar
2. Table actions in the table toolbar
3. Line item actions
4. Finalizing actions in the footer toolbar

guideline

- Hide actions that cannot be used. This can be the case if the user has no authorization or the line item has the wrong state.
- To save space, group similar actions using a [menu button](../../ui-elements/button.md). For example:

  - *Release* and *Release with Conditions*
  - *Add Contact* and *Replace Contact*
  - *Edit Account* and *Edit Title*
- If there is not enough space to show all actions, they are moved to an [overflow menu](../../ui-elements/toolbar-overview.md#usage-overflow-generic), depending on their priority. For more information, see [Action Placement](../../foundations/best-practices/global-patterns/action-placement.md#page-components).

<a id="usage-global-actions"></a>

#### 1\. Global Actions

Place actions that affect the entire page in the header title within the header toolbar. Examples of global actions are *Edit*, *Delete,* or *Share*.\
Actions in the header toolbar are always right-aligned. Emphasize the most important action and place it on the very left.

For more information, see [Header Toolbar](../../ui-elements/header-toolbar.md#page-top).

<a id="usage-table-actions"></a>

#### 2\. Table Actions

Place actions that affect the content of a [table](../../foundations/best-practices/ui-elements/tables/table-overview.md#page-top) in the [table toolbar](../../ui-elements/table-bar.md#page-top).

<a id="usage-when-to-enable-disable-or-hide-actions"></a>

##### When to Enable, Disable, or Hide Actions

Indicate whether an action is available. Some actions are always available, such as *Create* for new objects. Other actions are only relevant if items have been selected. For example, *Edit* at item level, *Remove*, object-specific actions, or actions that change the status of an item.

**Enable** the following actions:

- All *Add/Create* actions, unless the user needs to specify where in the table the new item should be added.
- *Edit* actions that switch the entire table to edit mode (independent of the selected items).\
  If the user triggers the *Edit* button, replace it with *Save* and *Cancel* buttons (see [Editing the Whole Table](../../ui-elements/table-bar.md)).
- Item-dependent actions that can be applied to some or all of the selected items.

**Disable** the following actions:

- Item-dependent actions (such as *Delete*) when no items or only unsuitable items have been selected .
- *Add/Create* actions where the user needs to specify the insert position in the table, but either no item has been selected, or more than one item has been selected.

For more information, see [UI Element States – Control States](../../foundations/best-practices/ui-elements/ui-element-states.md#page-control-states).

**Partial Processing**

Allow the user to apply the changes to as many of the selected items as possible.

If an action can’t be applied to all selected items, show a warning message **before** executing the action:

- Indicate the number of selected items that can’t be processed (out of the total number of selected items).
- Give a reason why the action can’t be applied to these items.
- Let the user choose whether to apply the action to the remaining items anyway or cancel the action.

[See an example here](../../ui-elements/table-bar.md).

Note: In some scenarios, you might not be able to identify whether an action can be applied to all selected items before executing it. If the system is unable to apply the action to all items, show a message after executing the action.

<a id="usage-sort-group-personalization"></a>

##### Sort, Group, Personalization

Decide if you need to provide sorting, grouping or personalization for your use case. If you offer more than one of these actions, offer them as single actions. We recommend keeping them in the following order: *[Sort, Group](../../ui-elements/table-bar.md), [Personalization](../../ui-elements/table-bar.md).*

For more information on table and chart actions, see:

- [Table Toolbar](../../ui-elements/table-bar.md#page-top)
- [Chart Toolbar](../../ui-elements/chart-toolbar.md#page-top)
- [Object Handling (Create, Edit, Delete)](../../foundations/best-practices/global-patterns/object-handling/manage-objects.md#page-top)

<a id="usage-line-item-actions"></a>

#### 3\. Line Item Actions

In rare cases, actions that affect a single item can be placed directly inside the line item. Use this option only for specific, frequently-used tasks. If the same action can also be applied to several items at once, you can also place it on the [table toolbar](../../ui-elements/table-bar.md#page-top). However, if you do so, reconsider whether you really need to offer the action at line item level. For more information, see [Actions in Table Rows](../../foundations/best-practices/global-patterns/action-placement.md#page-actions-in-table-rows).

Examples of line item actions include: *Start/Stop* (a batch job), *Approve* (an item) or *Assign* (an item).

Do not disable line item actions. If an action can’t be used, hide it.

<a id="usage-finalizing-actions"></a>

#### 4\. Finalizing Actions

Place actions that trigger the end of a process and affect the entire page in the [footer toolbar](../../ui-elements/footer-toolbar.md#page-top). Examples of finalizing actions include *Save*, *Cancel,* and *Submit*.

Bear in mind that even if you are using the [icon tab bar](../../ui-elements/icontabbar.md#page-top), there is only one footer toolbar for all tabs.

guideline

Often, users will need more information before they can take action. If this is the case, offer navigation to the work item details, and show all the relevant actions in the detail screen. Once the user has completed the task, the app should:

- Return the user to the worklist
- Remove the processed item from the list, or move it to a “completed” section
- Confirm the user’s action with a [message toast](../../ui-elements/message-toast.md#page-top)

<a id="usage-responsiveness"></a>

## Responsiveness

The [Grid table](../../ui-elements/grid-table.md#page-top), [analytical table](../../ui-elements/analytical-table-alv.md#page-top), and [tree table](../../ui-elements/tree-table.md#page-top) are supported on **desktop and tablet devices only** so you cannot use them for mobile use cases. Instead, for these cases, take an [adaptive approach](../../discover/sap-design-system/vision-and-mission/responsiveness-adaptiveness.md):

- Create a new Fiori application with reduced complexity, not an exact match of the desktop application.
- With the new application, address the most important use cases for users in a mobile context. The responsive controls ([responsive table](../../ui-elements/responsive-table.md#page-top), [list](../../ui-elements/list-overview.md#page-top) or [tree](../../ui-elements/tree.md#page-top),) or a relevant control for your use case (for example a [chart](../../ui-elements/chart.md#page-top) or the [category navigation](../../ui-elements/responsive-table/category-navigation.md#page-top) pattern) may suffice.

For more details, see the respective guideline articles.

![Worklist floorplan \- Size L/XL](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/work-list/media_103d943cb3fbd2c58a5fca8d4d960192c18ea3e3c.png?width=750&format=png&optimize=medium)

*Worklist floorplan \- Size L/XL*

![Worklist floorplan \- Size M](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/work-list/media_18b97f27c0095fb5693f6d3960eb413ccc1e6164a.png?width=750&format=png&optimize=medium)

*Worklist floorplan \- Size M*

![Worklist floorplan \- Size S](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/work-list/media_1eede8f66e2de749d445037b68a94a29d5479639d.png?width=750&format=png&optimize=medium)

*Worklist floorplan \- Size S*

<a id="usage-examples"></a>

## Examples

![Worklist floorplan \- Size L/XL](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/work-list/media_186be8600ff7083a752d5aa34fe0dce7961761f7e.png?width=750&format=png&optimize=medium)

*Worklist floorplan \- Size L/XL*

![Worklist floorplan \- Size M](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/work-list/media_1ef9265f60f9088ad0bc482c40e3df5e1c87ae563.png?width=750&format=png&optimize=medium)

*Worklist floorplan \- Size M*

![Worklist floorplan \- Size S](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/work-list/media_1f138a0afe640b0634f2eafdf8a37e6a1aa69c178.png?width=750&format=png&optimize=medium)

*Worklist floorplan \- Size S*

<a id="usage-top-tips"></a>

## Top Tips

<a id="usage-general"></a>

### General

- Decide whether the worklist or the list report is the right floorplan for your needs: The focus of the worklist floorplan is on processing items. This differs from the [list report floorplan](list-report-floorplan-sap-fiori-element.md#page-top), which focuses on finding and acting on relevant items from a large dataset.
- Choose one of the three basic worklist variants, based on your use case and the user’s needs.

<a id="usage-header"></a>

### Header

- Always display a title or offer variant management.

<a id="usage-content"></a>

### Content

- Responsive table is the only fully responsive table. Analytical table, tree table and grid table are not fully responsive. They are available only for desktops and tablets, so you will need to take an adaptive approach by offering an additional UI for smartphones.
- In the table toolbar, display at least a table [title](../../ui-elements/title.md#page-top) (ideally with an item count). If needed, offer icon-only [buttons](../../ui-elements/button.md#page-top) for sorting, grouping, and column settings.
- The tab bar, table toolbar, and column headers of all table types must all be [sticky](work-list.md#usage-sticky-behavior).

<a id="usage-footer-toolbar-1"></a>

### Footer Toolbar

- If you are using the icon tab bar, remember that there is only one [footer toolbar](../../ui-elements/footer-toolbar.md#page-top) for all tabs.
- Only use the footer toolbar if finalizing actions for the whole page and/or the [message popover](../../ui-elements/message-popover.md) are available.

<a id="usage-related-links"></a>

## Related Links

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/work-list/media_1e0edb2fd52cc331a3f53d053d39e503c6846bdbd.png?width=750&format=png&optimize=medium)

Elements and Controls

[/design-system/fiori-design-web/page-types/page-layouts/dynamic-page-layout](../page-layouts/dynamic-page-layout.md#page-top)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/work-list/media_18e0a2757fc71452ee1cdf1b4952cc62ab9d46c0a.png?width=750&format=png&optimize=medium)

Implementation

[https://help.sap.com/viewer/DRAFT/96880755e4e64fcd96c12694f430fece/Internal/en-US/d1d588f1061b4bac96a1facb80d3f3a2.html](https://help.sap.com/viewer/DRAFT/96880755e4e64fcd96c12694f430fece/Internal/en-US/d1d588f1061b4bac96a1facb80d3f3a2.html)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/work-list/media_1537412e133baca3c8240fc7ff7e16c5c5d13c86d.png?width=750&format=png&optimize=medium)

Visual Design

[https://wiki.one.int.sap/wiki/pages/viewpage.action?pageId\=2697896790](https://wiki.one.int.sap/wiki/pages/viewpage.action?pageId=2697896790)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/page-types/floorplans/work-list/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/page-types/floorplans/work-list": {"": "page-top", "worklist-floorplan": "page-top", "usage": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "use-the-worklist-floorplan-if": "usage-use-the-worklist-floorplan-if", "do-not-use-the-worklist-floorplan-if": "usage-do-not-use-the-worklist-floorplan-if", "components": "usage-components", "header-title": "usage-header-title", "variant-management": "usage-variant-management", "key-performance-indicator-kpi": "usage-key-performance-indicator-kpi", "header-toolbar-global-actions": "usage-header-toolbar-global-actions", "content-area": "usage-content-area", "tab-bar": "usage-tab-bar", "table-toolbar": "usage-table-toolbar", "table": "usage-table", "footer-toolbar": "usage-footer-toolbar", "behavior-and-interaction": "usage-behavior-and-interaction", "initial-focus": "usage-initial-focus", "sticky-behavior": "usage-sticky-behavior", "table-navigation": "usage-table-navigation", "actions": "usage-actions", "global-actions": "usage-global-actions", "table-actions": "usage-table-actions", "when-to-enable-disable-or-hide-actions": "usage-when-to-enable-disable-or-hide-actions", "sort-group-personalization": "usage-sort-group-personalization", "line-item-actions": "usage-line-item-actions", "finalizing-actions": "usage-finalizing-actions", "responsiveness": "usage-responsiveness", "examples": "usage-examples", "top-tips": "usage-top-tips", "general": "usage-general", "header": "usage-header", "content": "usage-content", "footer-toolbar-1": "usage-footer-toolbar-1", "related-links": "usage-related-links"}, "/design-system/fiori-design-web/v1-154/page-types/floorplans/work-list/usage": {"": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "use-the-worklist-floorplan-if": "usage-use-the-worklist-floorplan-if", "do-not-use-the-worklist-floorplan-if": "usage-do-not-use-the-worklist-floorplan-if", "components": "usage-components", "header-title": "usage-header-title", "variant-management": "usage-variant-management", "key-performance-indicator-kpi": "usage-key-performance-indicator-kpi", "header-toolbar-global-actions": "usage-header-toolbar-global-actions", "content-area": "usage-content-area", "tab-bar": "usage-tab-bar", "table-toolbar": "usage-table-toolbar", "table": "usage-table", "footer-toolbar": "usage-footer-toolbar", "behavior-and-interaction": "usage-behavior-and-interaction", "initial-focus": "usage-initial-focus", "sticky-behavior": "usage-sticky-behavior", "table-navigation": "usage-table-navigation", "actions": "usage-actions", "global-actions": "usage-global-actions", "table-actions": "usage-table-actions", "when-to-enable-disable-or-hide-actions": "usage-when-to-enable-disable-or-hide-actions", "sort-group-personalization": "usage-sort-group-personalization", "line-item-actions": "usage-line-item-actions", "finalizing-actions": "usage-finalizing-actions", "responsiveness": "usage-responsiveness", "examples": "usage-examples", "top-tips": "usage-top-tips", "general": "usage-general", "header": "usage-header", "content": "usage-content", "footer-toolbar-1": "usage-footer-toolbar-1", "related-links": "usage-related-links"}} -->
