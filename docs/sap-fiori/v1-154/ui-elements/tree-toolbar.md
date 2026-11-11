# Tree Toolbar

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/tree-toolbar)

The tree toolbar always appears above a tree or tree table.

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/tree-toolbar/usage)

<a id="usage-intro"></a>

## Intro

The tree toolbar always appears above a [tree](tree.md#page-top) or [tree table](tree-table.md#page-top). The control is used for key [actions](../foundations/best-practices/global-patterns/action-placement.md#page-top) that impact the entire tree.

<a id="usage-usage"></a>

## Usage

<a id="usage-use-the-tree-toolbar-if"></a>

### Use the tree toolbar if:

- There are multiple objects on your [page](../page-types/page-layouts/dynamic-page-layout.md#page-top) and you need to edit only a single tree.
- You want to show [actions](../foundations/best-practices/global-patterns/action-placement.md#page-top) as close to their corresponding controls as possible.
- You need a [title](title.md#page-top) for your tree.

<a id="usage-dont-use-the-tree-toolbar-if"></a>

### Don’t use the tree toolbar if:

- You are using single selection and only one or two actions. In this case, place the actions on each line.

<a id="usage-responsiveness"></a>

## Responsiveness

To enable responsiveness, use the [overflow toolbar](toolbar-overview.md#page-top) control. For more information, see [Toolbar Overview – Responsiveness](toolbar-overview.md#usage-responsiveness).

<a id="usage-components"></a>

## Components

The tree toolbar can contain several components, including a [title](title.md#page-top) and several types of [button](button.md#page-top). Actions are grouped by the following [action types](../foundations/best-practices/global-patterns/action-placement.md#page-top):

- Finalizing actions, such as *Save* or *Cancel*. Finalizing actions are app-specific, and are used only if the tree is editable.
- Business actions, such as *Edit* or *Create*. Business actions can be app-specific or general object management actions. They also include actions for organizing the tree.
- Actions for managing the content, such as *Sort* or *Filter*. These settings are also known as “view settings”.
- Actions for managing the layout, such as *Maximize* or *Minimize*.
- Generic actions, such as *Export to Spreadsheet*.

Between the groups, add a separator line.

The following content can be part of the tree toolbar. Use only the content your users really need. For the remaining content, keep the order shown below:

- [Title](title.md#page-top)
- [Variant management](variant-management.md#page-top) or content switch (for example, as used to [switch between multiple views in a list report](../page-types/floorplans/list-report-floorplan-sap-fiori-element.md#usage-general-layout))
- *[Search](search.md#page-top)*
- Finalizing actions:

  - *Save*
  - *Cancel*
- Business actions: Use this action type for app-specific actions. The order of the business actions is not “fixed”. Place the most important action first, followed by the second most important action, and so on. Try to keep *Create/Add*, *Edit*, and *Delete/Remove* together, but only if this is meaningful in your app. This group contains:

  - App-specific business actions
  - Actions for object management

    - *Create* (for new items) or *Add* (for existing items)
    - *Edit*
    - *Delete* (if the object itself is deleted) or *Remove* (if the reference to an item is removed)
- Actions for organizing the tree:

  - *Cut*
  - *Copy*
  - *Paste* and / or *Paste from Spreadsheet*
  - *Move Up / Move Down*
- Actions for content management (view settings):

  - *Collapse All* / *Expand All*
  - *Sort*
  - *Filter*
  - *Group*
  - *Column Settings*
- Generic actions:

  - *[Export to Spreadsheet](export-to-spreadsheet.md#page-top)*
  - *Print*
- Actions for managing the layout:

  - *Maximize* / *Minimize*
- View switch (for example, to [switch between tree and chart view](chart-toolbar.md#usage-view-switch-generic))
- *Overflow*

*All mentioned components in the correct order*

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/tree-toolbar/media_12073c022978cfe0a3087cb53b94eefa5791f0283.png?width=750&format=png&optimize=medium)

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

<a id="usage-title"></a>

### Title

A [title](title.md#page-top) provides a short, meaningful summary of the content, mostly in a single word. To display a title, use the title control.

In addition, the title can be followed by an item counter (the number of items in parentheses).

Use a title if you need the table toolbar, and if the title of the [table](../foundations/best-practices/ui-elements/tables/table-overview.md#page-top) is not indicated in the surrounding area. To avoid repeating text, you can use a generic text for the table title, such as *Items*. Note that the title is truncated if there is not enough space.

![Title with item counter in the tree toolbar](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/tree-toolbar/media_1c66b2a3d24f5548a457f4006e81cbb26ba82b762.png?width=750&format=png&optimize=medium)

*Title with item counter in the tree toolbar*

<a id="usage-variant-management"></a>

### Variant Management

In trees, a variant stores all the settings that define the table view, such as the column layout, column visibility, sorting, filter settings, and grouping. The [variant management control](variant-management.md#page-top) enables users to load, save, and change variants. In most cases, variant management replaces the title.

![Variant management in the tree toolbar](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/tree-toolbar/media_1bfd7fb1e768f42a6fdc9fbdedc2d2322dc5075c6.png?width=750&format=png&optimize=medium)

*Variant management in the tree toolbar*

<a id="usage-title-and-variant-management"></a>

### Title and Variant Management

If you need both a [title](title.md#page-top) and [variant management](variant-management.md#page-top), place the variant management control directly after the title. Use a separator between the title and variant management.

However, since displaying both the title and variant often results in truncated texts, this pattern is not recommended.

![Title with variant management](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/tree-toolbar/media_12c67afe1782fd026ccedc1495b4171b0923f3da6.png?width=750&format=png&optimize=medium)

*Title with variant management*

<a id="usage-content-switch"></a>

### Content Switch

To switch between different predefined views, use a [select](select.md#page-top) control or a [segmented button](button.md). The content switch replaces the [title](title.md#page-top) and the [variant management](variant-management.md#page-top) control. In the rare case that the content switch is shown together with a title, the content switch follows the title.

A predefined view contains settings for sorting, filtering, grouping, column layout, and column visibility. However, in most cases, the content switch is just used for different filter settings like *All*, *Mine*, and *Others*. In this case, make sure that the content switch doesn’t interfere with other filter settings. For example, remove the corresponding filter from the [filter bar](filter-bar.md#page-top). If possible, include an item counter per view.

Another common pattern for content switches are views like *By X*, and *By Y,* which are usually defined using group settings.

Use the segmented button and the select control as follows:

- For a limited set of views (2-3), use the segmented button for desktop and tablet devices. Replace it with a select control if there is not enough screen space.
- If the number of views can change or is larger than 3, use the select control.

For more information, see [multiple views](../page-types/floorplans/list-report-floorplan-sap-fiori-element.md#usage-content-area) for list reports.

![Segmented button with a counter](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/tree-toolbar/media_10609fe10bca554f9c6c824ab1621c3d92d913c73.png?width=750&format=png&optimize=medium)

*Segmented button with a counter*

![Segmented text button to switch content](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/tree-toolbar/media_1701f5b0ebd5b9fdb89f0407535162cf218cab331.png?width=750&format=png&optimize=medium)

*Segmented text button to switch content*

![Select control to switch content](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/tree-toolbar/media_1f240c5500f78a9836ecd59e64a63634f0c8a1954.png?width=750&format=png&optimize=medium)

*Select control to switch content*

<a id="usage-search"></a>

### Search

For trees with a large number of items, consider adding a [search field](search.md#page-top). Use a search field only if there is no other way to search within the tree (for example, if there is no additional [filter bar](filter-bar.md#page-top)).

Place the search field on the right side of the toolbar. Since the search field cannot be moved into the overflow menu, always provide a minimum width.

Ideally, search for results in all columns. As a minimum, search in all currently visible columns.

For more information, see [Search](search.md#page-top).

![Search in the tree toolbar](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/tree-toolbar/media_1d8af364b5e4e938c69ca7ba4cb90c62b8932896b.png?width=750&format=png&optimize=medium)

*Search in the tree toolbar*

<a id="usage-app-specific-business-actions"></a>

### App-Specific Business Actions

If needed, you can define your own actions for the app. In this case, use text-only [buttons](button.md#page-top) with a short, unambiguous text for the action that the button performs. A [button text](../foundations/writing-and-wording/ux-writing/ui-text-guidelines-for-sap-fiori.md#page-top) is usually a single-word verb (for example, *Share)*. Note that text strings can be longer in other languages.

*Tree toolbar with app-specific buttons*

![Tree toolbar with app-specific buttons](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/tree-toolbar/media_117b085b3d72dee60862504ed33608a084e9f0189.png?width=750&format=png&optimize=medium)

<a id="usage-create--add"></a>

### Create / Add

Use a text [button](button.md#page-top) for *Create* or *Add* actions. If the *Create* or *Add* action is a main function, never move it into the overflow.

Insert the new item at the following position:

- If a single node is selected, insert it as a child item to this node
- If a single leaf is selected, insert it as a sibling to this leaf (within the same node)
- If no item is selected, insert it into the visible “root” node

If multiple items are selected, disable the *Create* / *Add* button.

More information: [Object Handling (Create, Edit, Delete)](../foundations/best-practices/global-patterns/object-handling/manage-objects.md#page-top)

*Tree toolbar with 'Create' button*

![Tree toolbar with 'Create' button](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/tree-toolbar/media_1dd1ad29fe5b55cff3d65d8b5b83309e9dbf3faa8.png?width=750&format=png&optimize=medium)

![Tree toolbar with 'Add' button](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/tree-toolbar/media_1db69d98c075cb2c633eb6835772511026cb239bf.png?width=750&format=png&optimize=medium)

*Tree toolbar with 'Add' button*

<a id="usage-edit"></a>

### Edit

There are several options for editing a tree:

<a id="usage-edit-a-single-item"></a>

#### Edit a Single Item

To allow the user to edit a single item, show an icon-only *Edit* button at the end of the item (depending on the tree control, use sap.m.TreeItemBase, property: type, value: sap.m.ListType.Detail or sap.m.ListType.DetailAndActive; or row actions). The user can click the button to trigger the edit event. Use this event to make the item editable.

![Editing a single item](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/tree-toolbar/media_1008a82a8866729ef6634a0d9131a0695b2f148e2.png?width=750&format=png&optimize=medium)

*Editing a single item*

<a id="usage-mass-editing"></a>

#### Mass Editing

See: [Object Handling \- Mass Edit](../foundations/best-practices/global-patterns/object-handling/mass-editing.md#page-top)

<a id="usage-edit-the-whole-tree"></a>

#### Edit the Whole Tree

To let the user edit a whole tree, use a text-only *Edit* button. When the user triggers the edit action, switch the table to edit mode. In edit mode, don’t show the *Edit* button and add the finalizing actions *Save* and *Cancel* instead. Remove any actions that are meaningless in edit mode. Keep the view settings available.

More information: [Object Handling (Create, Edit, Delete)](search.md#page-top)

![Tree toolbar in display mode with 'Edit' as the most important action](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/tree-toolbar/media_1f6dd14c2cf6f15ef44c001d69e32a21dd385d5b6.png?width=750&format=png&optimize=medium)

*Tree toolbar in display mode with 'Edit' as the most important action*

![Tree toolbar in edit mode](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/tree-toolbar/media_16e3fbb292379afda2be2d366bf7686e33b686edb.png?width=750&format=png&optimize=medium)

*Tree toolbar in edit mode*

<a id="usage-delete--remove"></a>

### Delete / Remove

Use a text button for *Delete* or *Remove* actions. In most cases, *Delete* is used together with *Create*, while *Remove* is used together with *Add.*

If the *Delete* or *Remove* action is a main function, never move it into the overflow.

More information: [Object Handling (Create, Edit, Delete)](search.md#page-top)

![Tree toolbar with 'Delete' button](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/tree-toolbar/media_12d40db704da94528ea5ba293358df361393c5f4d.png?width=750&format=png&optimize=medium)

*Tree toolbar with 'Delete' button*

![Tree toolbar with 'Remove' button](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/tree-toolbar/media_10d378eef30ae97117d2ffc80896f565432d05e2d.png?width=750&format=png&optimize=medium)

*Tree toolbar with 'Remove' button*

<a id="usage-cut-copy-paste"></a>

### Cut, Copy, Paste

Use icon-only buttons for *Cut* and for *Copy*. Offer these actions if the tree structure is editable. Always pair them with drag and drop.

For *Paste*, use either an icon-only button or an icon-only [menu button](button.md). In the menu, offer:

- *Paste*: to paste cut/copied rows
- *Paste from Spreadsheet*: to create new rows with data from the clipboard. Since the clipboard can’t be accessed directly, use this button to show a hint on how to paste via shortcut (**Ctrl\+V**) or browser context menu.

When pasting, insert the item(s) in the following position:

- If a single node is selected, insert it as a child item to this node
- If a single leaf is selected, insert it as a sibling to this leaf (within the same node)
- If no item is selected, insert it into the visible “root” node

![Tree toolbar with 'Cut' button, 'Copy' button, and 'Paste' menu button](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/tree-toolbar/media_1c4e71ce1a174f4bf96fa50fb2cda51fa9bb9393e.png?width=750&format=png&optimize=medium)

*Tree toolbar with 'Cut' button, 'Copy' button, and 'Paste' menu button*

<a id="usage-move-up-move-down"></a>

### Move Up, Move Down

These actions are enabled after the user has selected the item or items to move, and when the actions make sense for the item or items. For example, when the selected item is the first in the table, only the *Move Down* action is enabled. When table items precede and follow the selected one, both *Move Up* and *Move Down* are enabled.

<a id="usage-collapse-all-expand-all"></a>

### Collapse All, Expand All

Use icon-only [buttons](button.md#page-top) for *Collapse All* and *Expand All.*

When none of the table items are selected:

- *Collapse All* closes all nodes up to the visible root level: only items on the first visible level are shown.
- *Expand All* opens all nodes down to the lowest level: all items are visible.

*Tree toolbar with 'Collapse All' and 'Expand All' buttons*

![Tree toolbar with 'Collapse All' and 'Expand All' buttons](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/tree-toolbar/media_19c7256f7299bece9694a632bcc1efb519ca16551.png?width=750&format=png&optimize=medium)

hint

To implement the *Expand All* option *,* use the expandToLevel method and define a very high number of expendable levels. Bear in mind that expanding every single level takes time, which can have an adverse effect on performance if you are working with deep trees. Weigh this up very carefully before offering *Expand All* for deep trees.

<a id="usage-sort-filter-group"></a>

### Sort, Filter, Group

When the user chooses one of these actions, open the [view settings dialog](view-settings-dialog.md#page-top) or the [P13n Dialog](p13n-dialog-popup.md#page-top) with only the corresponding settings.

- If sorting, filtering, and/or grouping is a common use case in your app, offer one, two, or all three of the corresponding features. Don’t provide these features if the tree is expected to have only a small number of entries (up to 20 in most cases).
- If filtering is a main use case, don’t offer filtering on the tree toolbar; use the [filter bar](filter-bar.md#page-top) instead.

Only use the view settings you really need. For example, don’t offer grouping if it doesn’t support your use case.

Ensure a consistent user experience. When a user reopens the app and [variant management](variant-management.md#page-top) is not used, show the tree with the same view settings last defined by this user.

For more information, see [Table Personalization](../foundations/best-practices/ui-elements/tables/overview-table-personalization.md#page-top).

![Triggers for the different view settings (sort, filter, and group)](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/tree-toolbar/media_1a5c227794ea1d3b85fd4b12abf8341f099248712.png?width=750&format=png&optimize=medium)

*Triggers for the different view settings (sort, filter, and group)*

<a id="usage-column-settings"></a>

### Column Settings

Use the [table personalization dialog](table-personalization-dialog.md#page-top) or the [P13n Dialog](p13n-dialog-popup.md#page-top) for adding, removing, and rearranging columns.

Offer column settings if you need more columns than those that fit on a tablet screen (which is usually five) to fulfill 80% of your main use cases.

Ensure a consistent user experience. When a user reopens the app and if [variant management](variant-management.md#page-top) is not used, show the tree with the same column settings last defined by this user.

For more information, see [Table Personalization](../foundations/best-practices/ui-elements/tables/overview-table-personalization.md#page-top).

![Tree toolbar with 'Column Settings' button](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/tree-toolbar/media_1ba2fd84af21e7c43819aa0d5c7da95728304a355.png?width=750&format=png&optimize=medium)

*Tree toolbar with 'Column Settings' button*

<a id="usage-export-to-spreadsheet"></a>

### Export to Spreadsheet

The [Export to Spreadsheet](export-to-spreadsheet.md#page-top) action allows the user to export table rows. It is represented by an icon-only [menu button](button.md).

*Tree toolbar with the 'Export to Spreadsheet' menu button*

![Tree toolbar with the 'Export to Spreadsheet' menu button](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/tree-toolbar/media_11377dcc4385a69a959cbdcf82d2e2131446448cb.png?width=750&format=png&optimize=medium)

<a id="usage-print"></a>

### Print

The action for printing tree items is represented by an icon-only [button](button.md#page-top).

*Tree toolbar with 'Print' button*

![Tree toolbar with 'Print' button](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/tree-toolbar/media_1b0085e12d4e47402402e995cb98896baf084cf44.png?width=750&format=png&optimize=medium)

<a id="usage-maximize--minimize"></a>

### Maximize / Minimize

Use an icon-only [button](button.md#page-top) for *Maximize* or *Minimize*. Offer the *Maximize* button to open the same tree sized to fit the full screen. When maximized, offer the *Minimize* button to go back to the standard view.

<a id="usage-view-switch"></a>

### View Switch

View switches are right-aligned in the toolbar and allow the user to switch between different [chart](chart.md#page-top) types and different controls for displaying items (for example [list](list-overview.md#page-top), [grid list](grid-list.md#page-top), [tree](tree.md#page-top), [tree table](tree-table.md#page-top)). Provide the view switch if a chart relies on subtle color differences or gradients of color. In these cases, users with visual impairments can switch to the tree view.

Switches are optional: they don’t have to be provided if there is no need to switch between different charts or trees.

Define the number of chart types and switches with care. Offer only chart types that help to visualize the respective data and that best assist the user. Ideally, offer no more than three types of visualization.

The sequence of chart type switches is not fixed. Sort them in order of importance.

The chart type currently in use is highlighted. To show this, use a [segmented button](button.md) with icons.

For more information about the icons and the chart types they represent, see [Chart Toolbar](chart-toolbar.md#page-top).

<a id="usage-overflow"></a>

### Overflow

More information: [Toolbar Overview – Overflow](toolbar-overview.md#usage-overflow-generic).

<a id="usage-styles"></a>

## Styles

On the tree toolbar, use the following button styles:

- If the single primary action for the whole page is on the tree toolbar, use the emphasized button style.
- if the single primary action for the whole page is not on the tree toolbar, you can still highlight the most important button by using the ghost button style.
- For secondary actions and negative path actions, use the transparent button style.
- For split buttons and menu buttons, use the transparent button style.
- Don’t use semantic button styles on the tree toolbar.

For more information, see [Button](button.md#page-top) and [Action Placement](../foundations/best-practices/global-patterns/action-placement.md#page-top).

<a id="usage-guidelines"></a>

## Guidelines

To indicate if an action can be applied to the current selection:

- Enable the action if it always works, regardless of whether or not items are selected.
- Enable the action if it can be applied to all selected items.
- Enable the action if it can be applied to some of the selected items. If the action is triggered, show a [message](message-box.md#page-top) that informs the user how many items are affected. Let the user choose whether to apply the action anyway or cancel it.
- Only disable the action if it can be applied to none of the selected items.

For more information, see [UI Element States](../foundations/best-practices/ui-elements/ui-element-states.md#page-top).

![Message for an action that applies to a part of a selection](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/tree-toolbar/media_1c33527e992afce112616f16420b10fabb0a99ef7.png?width=750&format=png&optimize=medium)

*Message for an action that applies to a part of a selection*

If the items are still available after the action was applied, keep them selected.

For further guidelines, see [Toolbar Overview – Guidelines](toolbar-overview.md#usage-guidelines).

<a id="usage-resources"></a>

## Resources

<a id="usage-elements-and-controls-1"></a>

#### Elements and Controls

- [Action Placement](../foundations/best-practices/global-patterns/action-placement.md#page-top) (guidelines)
- [Action Sheet](action-sheet.md#page-top) (guidelines)
- [Button](button.md#page-top) (guidelines)

<a id="usage-implementation-1"></a>

#### Implementation

- [Overflow Toolbar](https://ui5.sap.com/#/entity/sap.m.Toolbar/sample/sap.m.sample.ToolbarVsBar) (SAPUI5 samples)
- [Action Sheet](https://ui5.sap.com/#/entity/sap.m.ActionSheet) (SAPUI5 samples)
- [Toolbar](https://ui5.sap.com/#/entity/sap.m.Toolbar) (SAPUI5 samples)
- [Overflow Toolbar](https://ui5.sap.com/#/api/sap.m.OverflowToolbar) (SAPUI5 API reference)
- [Action Sheet](https://ui5.sap.com/#/api/sap.m.ActionSheet) (SAPUI5 API reference)
- [Footer Toolbar](https://ui5.sap.com/#/api/sap.m.Toolbar) (SAPUI5 API reference)
- [Table Personalization Dialog](https://ui5.sap.com/#api/sap.m.p13n.Popup) (SAPUI5 API reference)
- [Toolbar Separator](https://ui5.sap.com/#/api/sap.m.ToolbarSeparator) (SAPUI5 API reference)
- [Toolbar Spacer](https://ui5.sap.com/#/api/sap.m.ToolbarSpacer) (SAPUI5 API reference)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/tree-toolbar/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/tree-toolbar": {"": "page-top", "tree-toolbar": "page-top", "usage": "tab-usage", "intro": "usage-intro", "use-the-tree-toolbar-if": "usage-use-the-tree-toolbar-if", "dont-use-the-tree-toolbar-if": "usage-dont-use-the-tree-toolbar-if", "responsiveness": "usage-responsiveness", "components": "usage-components", "behavior-and-interaction": "usage-behavior-and-interaction", "title": "usage-title", "variant-management": "usage-variant-management", "title-and-variant-management": "usage-title-and-variant-management", "content-switch": "usage-content-switch", "search": "usage-search", "app-specific-business-actions": "usage-app-specific-business-actions", "create--add": "usage-create--add", "edit": "usage-edit", "edit-a-single-item": "usage-edit-a-single-item", "mass-editing": "usage-mass-editing", "edit-the-whole-tree": "usage-edit-the-whole-tree", "delete--remove": "usage-delete--remove", "cut-copy-paste": "usage-cut-copy-paste", "move-up-move-down": "usage-move-up-move-down", "collapse-all-expand-all": "usage-collapse-all-expand-all", "sort-filter-group": "usage-sort-filter-group", "column-settings": "usage-column-settings", "export-to-spreadsheet": "usage-export-to-spreadsheet", "print": "usage-print", "maximize--minimize": "usage-maximize--minimize", "view-switch": "usage-view-switch", "overflow": "usage-overflow", "styles": "usage-styles", "guidelines": "usage-guidelines", "resources": "usage-resources", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/tree-toolbar/usage": {"": "tab-usage", "intro": "usage-intro", "usage": "usage-usage", "use-the-tree-toolbar-if": "usage-use-the-tree-toolbar-if", "dont-use-the-tree-toolbar-if": "usage-dont-use-the-tree-toolbar-if", "responsiveness": "usage-responsiveness", "components": "usage-components", "behavior-and-interaction": "usage-behavior-and-interaction", "title": "usage-title", "variant-management": "usage-variant-management", "title-and-variant-management": "usage-title-and-variant-management", "content-switch": "usage-content-switch", "search": "usage-search", "app-specific-business-actions": "usage-app-specific-business-actions", "create--add": "usage-create--add", "edit": "usage-edit", "edit-a-single-item": "usage-edit-a-single-item", "mass-editing": "usage-mass-editing", "edit-the-whole-tree": "usage-edit-the-whole-tree", "delete--remove": "usage-delete--remove", "cut-copy-paste": "usage-cut-copy-paste", "move-up-move-down": "usage-move-up-move-down", "collapse-all-expand-all": "usage-collapse-all-expand-all", "sort-filter-group": "usage-sort-filter-group", "column-settings": "usage-column-settings", "export-to-spreadsheet": "usage-export-to-spreadsheet", "print": "usage-print", "maximize--minimize": "usage-maximize--minimize", "view-switch": "usage-view-switch", "overflow": "usage-overflow", "styles": "usage-styles", "guidelines": "usage-guidelines", "resources": "usage-resources", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}} -->
