# Table Toolbar

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/table-bar)

The table toolbar always appears above the table. The control is used for key actions that impact the entire table.

<a id="page-sapmoverflowtoolbar"></a>

#### sap.m.OverflowToolbar

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/table-bar/usage)

<a id="usage-intro"></a>

## Intro

The table toolbar always appears above the table. Use it for key actions that affect the entire table and for actions that apply to selected items.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/table-bar/media_18aa5b32c6e742756e67977ceab9317d1f3774ebe.png?width=750&format=png&optimize=medium)

*Table toolbar*

<a id="usage-when-to-use"></a>

## When to Use

**Do**

Use the table when you need to:

- Show a table title.
- Control table settings or views and adjust how much information is shown.
- Apply the same action to selected items.
- Switch between different tables.

**Don't**

Don’t use the table toolbar if:

- The table is used for selection only.
- You want to show all actions within each row.

toptip

- Include only the actions and content your users really need.
- Keep the predefined order for action groups.
- Don’t move main actions into the overflow.

<a id="usage-anatomy"></a>

## Anatomy

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/table-bar/media_1b72124daca5b3fa3bcbc825ea686e5c102e4e7b9.png?width=750&format=png&optimize=medium)

*Anatomy of the table toolbar*

1. **Title**: The table title.
2. **Search**: A search field or an action that opens the search field.
3. **Actions**: Actions that apply to the table or to selected rows. Related actions appear in one group.
4. **Separators:** Separators divide action groups. Each visible group begins with a separator, even if the group contains a single action. Only the first group after the search field must not show a separator.

<a id="usage-responsiveness"></a>

## Responsiveness

To enable responsiveness, use the [overflow toolbar](toolbar-overview.md#page-top) control. For more information, see [Toolbar Overview – Responsiveness](toolbar-overview.md#usage-responsiveness).

<a id="usage-features"></a>

## Features

<a id="usage-title-and-additions"></a>

### Title and additions

<a id="usage-title"></a>

#### Title

A title gives a short, meaningful summary of the content, often in one word. Use the [title](title.md#page-top) component to display it.

Use a toolbar title if you need the table toolbar, and the title of the [table](../foundations/best-practices/ui-elements/tables/table-overview.md#page-top) is not displayed nearby. To prevent redundancy when another title already provides context, use a generic label for the table title, such as *Items*.

<a id="usage-iteminternal_only-and-selection-counterinternal_only"></a>

#### Item

You can add an item counter after the title. The counter shows the number of items displayed in the table in parentheses, for example, *(37)*. Remove the counter when no items are shown.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/table-bar/media_117345576cc3e7e61e0184403deeaf36c2cb36bf9.png?width=750&format=png&optimize=medium)

*Title with item counter in the table toolbar*



<a id="usage-variant-management"></a>

### Variant management

In tables, a variant stores all the settings that define the table view, such as the column layout, column visibility, sorting, filter settings, and grouping. The [variant management](variant-management.md#page-top) component enables users to load, save, and change variants. In most cases, variant management replaces the title.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/table-bar/media_18824b540cd74f214f784d4df75e334d61111502c.png?width=750&format=png&optimize=medium)

*Variant management in the table toolbar*

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/table-bar/media_12cdbf14e520bc019d5f5601dcb61766a349866db.png?width=750&format=png&optimize=medium)

*Title with variant management*

guideline

If you need both a title and variant management, place the variant management component directly after the title. Insert a separator between the title and variant management.

Using both often leads to truncation issues, so this pattern isn’t recommended.

<a id="usage-content-switch"></a>

### Content switch

To switch between different predefined views, use a [select](select.md#page-top) or a segmented button. The content switch replaces the title and the variant management component. In the rare case that the content switch is shown together with a title, the content switch follows the title.

A predefined view contains settings for sorting, filtering, grouping, column layout, and column visibility. Nevertheless, in most cases, the content switch is just used for different filter settings like *All*, *Mine*, and *Others*. In this case, make sure that the content switch doesn’t interfere with other filter settings. For example, remove the corresponding filter from the [filter bar](filter-bar.md#page-top). If possible, include an item counter per view.

Another common pattern for content switches are views like *By X*, and *By Y,* which are usually defined using group settings.

Use the segmented button and the select control as follows:

- For a limited set of views (2-3), use the segmented button for desktop and tablet devices. Replace it with a select if there is not enough screen space.
- If the number of views can change or is larger than 3, use the select control.

For more information, see [multiple views](../page-types/floorplans/list-report-floorplan-sap-fiori-element.md#usage-content-area) for list reports.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/table-bar/media_12b1297c7b6427b88ab3e45b462e769c7ad55c47d.png?width=750&format=png&optimize=medium)

*Segmented button with an item counter*

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/table-bar/media_1f85c77fcd9a2ee07bb1ccd28a9ba89cb19d54d34.png?width=750&format=png&optimize=medium)

*Segmented text button to switch content*

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/table-bar/media_10c03a5ce8101fdbba2b387072112f6263a7ce8d2.png?width=750&format=png&optimize=medium)

*Select control to switch content*

<a id="usage-search"></a>

### Search

The search field can be especially useful for tables with a large number of items. Avoid using the search if you have a filter bar or text filters per column. The search field can't be moved into the overflow menu.

For more information, see [Search](search.md#page-top).

guideline

Use a search field only if there is no other way to search within the table (for example, if there is no additional filter bar).

hint

Although the search field isn’t a group, you can offer it as a group technically to add specific search components.

<a id="usage-action-groups-and-custom-actions"></a>

### Action groups and custom actions

To maintain continuity and consistency across table types, organize related actions into generic action groups so similar operations appear together. Surface only the actions users need. Follow the predefined group order.

When you create a table toolbar, identify the actions your table needs to offer and place them in the defined groups. Use the recommended slots to add application-specific actions within a group without disrupting overall stability and consistency. In metadata-driven components, the toolbar is predefined, and the slots act as insertion points where developers can add custom actions.

You won’t need every action shown in the examples. Use the subset that applies and order and group them accordingly.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/table-bar/media_106036f1f1a5933f658ee2c6c6baa96b72cac16bb.png?width=750&format=png&optimize=medium)

Overview of table toolbar groups

**1\. Finalizing actions**\
**2\. Business actions**\
**3\. Modification actions**\
**4\. Personalization**\
**5\. Share**\
**6\. Export**\
**7\. View actions**\
**8\. End slot**

guideline

- Only disable an action if it can’t be applied to any of the selected items, or if the number of selected items doesn’t match the action. For example, disable *Compare* if only one item is selected.
- If the items are still available after an action is applied, keep them selected.

Only use **finalizing actions**, such as *Save* or *Cancel*, when the table is editable. Place them in the first position in the table toolbar. Semantic actions behave like finalizing actions, though you can also treat them as business actions. Add custom actions between the primary action and the negative action. The primary action doesn’t have to be *Save*, as shown in this example.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/table-bar/media_1a0ab568f43e8e7a4cbcfc4a67bd0e3ed116d2bc8.png?width=750&format=png&optimize=medium)

Finalizing actions group

guideline

If there’s no other primary action on the page, you can use an emphasized button for the finalizing action. Otherwise, highlight the most important button in the table toolbar with the ghost button style.

See also:

- [Button](button.md#page-top)
- [Action Placement](../foundations/best-practices/global-patterns/action-placement.md#page-top)

**Business actions**, such as *Edit* or *Delete*, are transactional actions that operate on the underlying business object, not just the table. These actions are business-specific or modify items in the table. Add custom actions at the beginning or end of the group.

In most cases, pair *Delete* with *Create* and *Remove* with *Add*.

*Create*, *Delete*, *Add*, and *Remove* must never move into the overflow.

See also: [Object Handling (Create, Edit, Delete)](../foundations/best-practices/global-patterns/object-handling/manage-objects.md#page-top).

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/table-bar/media_1971ab02d0786a8896dfd8cff4855bd07052474a9.png?width=750&format=png&optimize=medium)

Business actions group

There are several options for **editing a table**:

- Edit a single row:\
  Place an icon-only *Edit* button at the end of the row. When users click it, trigger the edit event and switch the row to edit mode.
- Mass editing:\
  Allows users to simultaneously change multiple objects that share the same editable properties.\
  More information: [Mass Editing](../foundations/best-practices/global-patterns/object-handling/mass-editing.md#page-top)
- Edit the whole table:\
  To let users edit a whole table, use a text-only *Edit* button. When the user triggers the edit action, switch the table to edit mode. In edit mode, don't show the *Edit* button and add the finalizing actions *Save* and *Cancel* instead. Remove any actions that are meaningless in edit mode. Keep the view settings available.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/table-bar/media_105de7006e7fdfd3be8698d7060321a833ed1a83c.png?width=750&format=png&optimize=medium)

Editing a single item

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/table-bar/media_189e6437baab3e31ea917b1799929ee84636130e6.png?width=750&format=png&optimize=medium)

*Table in display mode with 'Edit' as the most important action*

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/table-bar/media_1b41bb71d16b2ac7e38f167c3a347f1c3f4d34d0d.png?width=750&format=png&optimize=medium)

*Table in edit mode*

**Modification actions**, such as *Copy* or *Paste*, are clipboard actions or actions that change the order or content in the table. The up and down arrows are for moving items, not for pagination, and are only available on trees. Add custom actions at the beginning or the end of the group.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/table-bar/media_10ce76fa1e62c7195905a482b0fc450bdef850c77.png?width=750&format=png&optimize=medium)

Modification actions group

**Personalization** actions**,** such as *Sort* or *Filter*, change the arrangement and personalization of the table at the row level. The first set covers collapsing and expanding groups or rows. The rest are typical personalization actions, often shown as a single settings icon.

Add custom actions before the expand and collapse actions and before the settings actions.

Use the [table personalization dialog](table-personalization-dialog.md#page-top) or the [P13n Dialog](p13n-dialog-popup.md#page-top) for personalization actions.

For more information, see [Table Personalization](../foundations/best-practices/ui-elements/tables/overview-table-personalization.md#page-top).

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/table-bar/media_115d3aaee7b526b29d589d9e760525031472c2ec0.png?width=750&format=png&optimize=medium)

Personalization group

Depending on the responsive behavior, some data can appear in the pop-in area. Users can switch between a reduced data set and the full data set using the *Show Less per Row / Show More per Row* [segmented button](segmented-button.md#page-top).

For more information, see [Smart Table](smart-table.md).

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/table-bar/media_17fe6832a7262116c590051db440b21d0d8ef8b4d.png?width=750&format=png&optimize=medium)

*'Show More per Row' function to show all data in the pop-in area*

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/table-bar/media_14ccf70f9262db901290140f2e9e2dc963675681e.png?width=750&format=png&optimize=medium)

*'Show Less per Row' function to reduce data in the pop-in area*

guideline

- Offer column settings when you need more columns than fit on a tablet screen (usually five) to cover about 80% of your main use cases. Before you add column settings, try reducing the number of columns, for example by using multiple lines per column or the pop‑in feature.
- Don't provide sorting, filtering, and grouping actions if you expect the table to have only a small number of entries (up to 20 in most cases).
- If filtering in a list report is a main use case, don't offer filtering on the table toolbar. Use the [filter bar](filter-bar.md#page-top) instead.
- When users reopen the app and [variant management](variant-management.md#page-top) isn't being used, show the table with the same column settings they last defined.

**Share** sends content to others. This can include sending content to another application or adding a tile to the home page.

Place the general *Share* action at the end of the group. Add custom actions only before it.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/table-bar/media_18cd1f6b061752451dce61b067228f0ef58d2e8ef.png?width=750&format=png&optimize=medium)

Share group

**Export** converts table contents into an external format, such as Microsoft Excel.

The common *Export* action must be placed at the end of the group. Add custom actions only before it.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/table-bar/media_1766c64357ec9af8ceadbef192e1a37df56035813.png?width=750&format=png&optimize=medium)

Export group

**View actions**, such as the full screen action and the view switch, change the presentation of the entire table. Place the full screen action and the view switch at the end of the group. Add custom actions only before them.

To let users show the table in full screen, display the *Maximize* button. Let users exit full screen with the *Minimize* button.

View switches allow the user to switch between different [chart](chart.md#page-top) types and different controls for displaying items (for example [list](list-overview.md#page-top), [responsive table](responsive-table.md#page-top), [grid list](grid-list.md#page-top)).

Use a [segmented button](segmented-button.md#page-top) with icons and sort the options in order of importance. The currently used view is highlighted.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/table-bar/media_1c63a225f0ded116c414a8f91e62c7cf62a53b616.png?width=750&format=png&optimize=medium)

View actions group

guideline

Full Screen

- Use the *Maximize* and *Minimize* buttons only when truly needed.
- We recommend offering them in [object pages](../page-types/floorplans/object-page.md#page-top) that contain multiple grid tables in one tab.
- Don't use the *Maximize* and *Minimize* buttons:

  - In [list reports](../page-types/floorplans/list-report-floorplan-sap-fiori-element.md#page-top), [worklists](../page-types/floorplans/work-list.md#page-top), [analytical list pages,](../page-types/floorplans/analytical-list-page.md#page-top) and [initial pages](../page-types/floorplans/initial-page-floorplan.md#page-top).
  - For [responsive tables with a *More* button](responsive-table.md#usage-load-items).
  - If the table is in a [dialog](dialog.md#page-top) or [popover](popover.md#page-top).

View Switch

- Provide the view switch when a [chart](chart.md#page-top) relies on subtle color differences or gradients. That lets users with visual impairments switch to the [table](../foundations/best-practices/ui-elements/tables/table-overview.md#page-top) view.
- Define the number of chart types and switches with care. Offer only chart types that meaningfully visualize the data and help users. Ideally, provide no more than three visualization types.

The **End** slot offers space to add additional custom actions, such as pagination.

<a id="usage-related-links"></a>

## Related Links

<a id="usage-guidelines-1"></a>

#### Guidelines

**Components**\
[Action Sheet](action-sheet.md#page-top)\
[Button](button.md#page-top)

**Foundations**\
[Action Placement](../foundations/best-practices/global-patterns/action-placement.md#page-top)

<a id="usage-implementation-1"></a>

#### Implementation

**SAPUI5**\
[Action Sheet](https://ui5.sap.com/#/entity/sap.m.ActionSheet) (samples)\
[Action Sheet](https://ui5.sap.com/#/api/sap.m.ActionSheet) (API reference)

[Overflow Toolbar](https://ui5.sap.com/#/entity/sap.m.OverflowToolbar) (samples)\
[Overflow Toolbar](https://ui5.sap.com/#/api/sap.m.OverflowToolbar) API reference)

[Table Personalization Dialog](https://ui5.sap.com/#/api/sap.m.TablePersoDialog) (API reference)

[Toolbar](https://ui5.sap.com/#/entity/sap.m.Toolbar) (samples)\
[Footer Toolbar](https://ui5.sap.com/#/api/sap.m.Toolbar) (API reference)\
[Toolbar Separator](https://ui5.sap.com/#/api/sap.m.ToolbarSeparator) (API reference)\
[Toolbar Spacer](https://ui5.sap.com/#/api/sap.m.ToolbarSpacer) (API reference)

<a id="usage-ui-kit-figma"></a>

#### UI Kit (Figma)

[SAP Fiori for Web UI Kit](https://www.figma.com/community/file/1494295794601744471) / Table

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/table-bar/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/table-bar": {"": "page-top", "table-toolbar": "page-top", "sapmoverflowtoolbar": "page-sapmoverflowtoolbar", "usage": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "responsiveness": "usage-responsiveness", "features": "usage-features", "title-and-additions": "usage-title-and-additions", "title": "usage-title", "iteminternal_only-and-selection-counterinternal_only": "usage-iteminternal_only-and-selection-counterinternal_only", "variant-management": "usage-variant-management", "content-switch": "usage-content-switch", "search": "usage-search", "action-groups-and-custom-actions": "usage-action-groups-and-custom-actions", "related-links": "usage-related-links", "guidelines-1": "usage-guidelines-1", "implementation-1": "usage-implementation-1", "ui-kit-figma": "usage-ui-kit-figma"}, "/design-system/fiori-design-web/v1-154/ui-elements/table-bar/usage": {"": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "responsiveness": "usage-responsiveness", "features": "usage-features", "title-and-additions": "usage-title-and-additions", "title": "usage-title", "iteminternal_only-and-selection-counterinternal_only": "usage-iteminternal_only-and-selection-counterinternal_only", "variant-management": "usage-variant-management", "content-switch": "usage-content-switch", "search": "usage-search", "action-groups-and-custom-actions": "usage-action-groups-and-custom-actions", "related-links": "usage-related-links", "guidelines-1": "usage-guidelines-1", "implementation-1": "usage-implementation-1", "ui-kit-figma": "usage-ui-kit-figma"}} -->
