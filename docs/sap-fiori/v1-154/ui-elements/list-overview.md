# List

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/list-overview)

In SAP Fiori, we distinguish between tables and lists. Both usually contain homogeneous data, but lists generally have rather basic data, whereas the data in tables tends to be more complex.

<a id="page-sapmlist"></a>

#### sap.m.List

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/list-overview/usage)

<a id="usage-intro"></a>

## Intro

In SAP Fiori, we distinguish between [tables](responsive-table.md#page-top) and lists. Both usually contain homogeneous data, but lists generally have rather basic data, whereas the data in tables tends to be more complex. Lists are mostly used in list-detail scenarios using the [flexible column layout](../page-types/page-layouts/flexible-column-layout.md#page-top), as well as in [popovers](popover.md#page-top) or [dialogs](dialog.md#page-top). For certain use cases, lists can also be used in the [dynamic page layout](../page-types/page-layouts/dynamic-page-layout.md#page-top).

<a id="usage-usage"></a>

## Usage

<a id="usage-use-the-list-if"></a>

### Use the list if:

- You want to display a homogeneous set of basic data.
- You need to sort, group, or filter simple datasets.
- You need to display a single-level hierarchy rather than using a complex [tree table](tree-table.md#page-top) to support this simple use case.

<a id="usage-do-not-use-the-list-if"></a>

### Do not use the list if:

- You want to manage complex datasets that need to be extensively sorted, grouped, filtered, or edited. In this case, use a [table](responsive-table.md#page-top).
- You work with complex hierarchies. In this case, use a [tree](tree.md#page-top).

<a id="usage-responsiveness"></a>

## Responsiveness

The list is like a layout container. You can change its width, but you must also ensure that the items contained in the list adapt whenever the list is resized.

All list item variants available in SAP Fiori already adapt to the respective screen size.

<a id="usage-list-item-variants"></a>

## List Item Variants

The list contains various list items. These items can be of various types depending on the use case and on the content they have. SAPUI5 already provides the most common list items in SAP Fiori in the form of controls, although custom list items can also be created if necessary.

All the available list item types behave responsively and adapt to changing screen sizes out of the box. Most of them use truncation if size becomes too limited, since they are usually used to navigate to the item details. For custom list items, you can also wrap the texts, if required.

<a id="usage-object-list-item"></a>

### Object List Item

The object list item is the list item variant used most frequently in SAP Fiori applications. Consisting of a title, key figure, attributes, and a status, it contains the most important information about an object.

The space available for the attributes and status is limited as it should only show crucial information that allows the user to decide which items should be dealt with first.

All essential information about an object is usually provided when the user navigates to the item details.

For more information, see [object list item](object-list-item.md#page-top).

![Object list items](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/list-overview/media_1ef80ad5c401cc1a9a3087b9603655d51637101fd.png?width=750&format=png&optimize=medium)

*Object list items*

<a id="usage-standard-list-item"></a>

### Standard List Item

The standard list item is used for less complex entries, such as when the user selects an item in a [dialog](dialog.md#page-top). This list item contains an optional image, a title, description, and a single info text (which can contain semantic information).

For more information, see [standard list item](standard-list-item.md#page-top).

![Standard list items](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/list-overview/media_15c731c428fea2d37a1878fdf2347fdc1d4f031ec.png?width=750&format=png&optimize=medium)

*Standard list items*

<a id="usage-display-list-item"></a>

### Display List Item

The display list item is the simplest form of a list item and is only capable of showing a label and values. It is seldom used.

For more information, see [display list item](display-list-item.md#page-top).

![Display list items](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/list-overview/media_13eac656fee5736d9b6ca9bbff0dc2884baed6911.png?width=750&format=png&optimize=medium)

*Display list items*

<a id="usage-action-list-item"></a>

### Action List Item

The action list item allows various actions to be triggered in a dialog. The action list item is not used in the content area.

For more information, see [action list item](action-list-item.md#page-top).

![Action list item](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/list-overview/media_19d581815f008d74402319d33e165f64c5dce414b.png?width=750&format=png&optimize=medium)

*Action list item*

<a id="usage-feed-list-item"></a>

### Feed List Item

The feed list item is mainly used in feeds and notes.

For more information, see [feed list item](feedinput.md#page-top).

![Feed with feed list items](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/list-overview/media_11d144a9d95c4f1a8de1e132dd917b3c45b526457.png?width=750&format=png&optimize=medium)

*Feed with feed list items*

<a id="usage-input-list-item"></a>

### Input List Item

The input list item allows the user to enter data in a list item. It is seldom used in SAP Fiori apps as [forms](form.md#page-top) are usually the preferable method for entering data.

For more information, see [input list item](input-list-item.md#page-top).

![Input list item](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/list-overview/media_1a6f12ad5b3bf41b93a7fd499748994c88f78fca9.png?width=750&format=png&optimize=medium)

*Input list item*

<a id="usage-components"></a>

## Components

The list control comes with the following main properties:

<a id="usage-header"></a>

#### Header

The header text contains the title of the list. It is usually only used when the list is in the content area.

<a id="usage-footer"></a>

#### Footer

The footer text is the last entry in the list, and as such, it scrolls away with the content. Therefore, this property is also seldom used.

<a id="usage-lazy-loading"></a>

#### Lazy Loading

Like the table, the list also allows lazy loading. The “growing” list property is used for this purpose.

![List with header and footer](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/list-overview/media_103ea77be76d734476c4c68930f41a3365a82139c.png?width=750&format=png&optimize=medium)

*List with header and footer*

<a id="usage-empty-list"></a>

#### Empty List

Avoid empty lists. If necessary, provide instructions on how to fill the list with data (sap.m.List/ sap.m.ListBase, properties: noDataText, showNoData).

Examples:

- If a list is initially empty, provide at least a basic text:\
  *No items available.*\
  Overwrite this whenever a hint can be provided on how to fill the list with data.
- If a list is used together with a [filter bar](filter-bar.md#page-top) (as in the [list report](../page-types/floorplans/list-report-floorplan-sap-fiori-element.md#page-top)), and is initially empty, use the following text:\
  *No filters set. To start, enter your search and filter settings and run the search.*
- If a list is used together with a filter bar and the filter does not return results, use the following text:\
  *No items found. Check the search and filter settings.*

Adapt the texts above if:

- The standard text is not precise enough for your use case (for example, no search is offered, only the search is offered).
- You are using the live search (no *Go* button in the [filter bar](filter-bar.md#page-top)). In this case, leave out “run the search”.
- The standard text is misleading (for example, if the data is filled based on a list-detail pattern instead of search and filter settings).

![Empty list](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/list-overview/media_19530133354d612aff32638c37ce972b6dd0f49fd.png?width=750&format=png&optimize=medium)

*Empty list*

<a id="usage-count"></a>

#### Count

List items can have a count, which is located on the far right of a row. You can use the count in simple lists, such as those that contain standard list items, to indicate how many subitems the user can expect when navigating to the item.

![Standard list items with counter](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/list-overview/media_188694097a1814b927a6a7ebb0186fbb3052cc4e1.png?width=750&format=png&optimize=medium)

*Standard list items with counter*

<a id="usage-readunread"></a>

#### Read/Unread

You can set an indicator to highlight **unread items**, making it easier for the user to discover them (property: showUnread \= true). If you set this indicator, all texts for the unread items are shown in bold font.

By default, this indicator is switched off, and all list items are displayed in normal font.

![Display list item with read and unread items](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/list-overview/media_104519807680e090834d2d38624b59f8e49e7ef35.png?width=750&format=png&optimize=medium)

*Display list item with read and unread items*

<a id="usage-highlight-items"></a>

#### Highlight Items

To show that an item needs attention, a highlight indicator can be shown in front of the item. The highlight indicator can be used to indicate:

- A semantic state, such as red or orange for an error or warning. In this case, use [semantic colors](../foundations/visual/colors/colors.md#page-semantic-colors).
- Additional information, such as blue to highlight newly added items. In this case, use [semantic colors](../foundations/visual/colors/colors.md#page-semantic-colors).
- Industry-specific or process-specific states, such as “out of stock” or “excess of inventory”. In this case, use [indication colors](../foundations/visual/colors/colors.md#page-indication-colors).

Be aware that the highlight is just an indication. It does not tell users exactly what is wrong. Make sure that you provide this information within the list item, ideally in the same color.

For details on the use of highlight colors, see [How To Use Semantic Colors / Industry-Specific Colors](https://www.sap.com/design-system/fiori-design-web/foundations/visual/how-to-use-semantic-colors).

(sap.m.ListItemBase, property: highlight)

![Highlighted items using status colors](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/list-overview/media_1dc4d8f81d4c9ae4cc5769a270c521ce9d54d197b.png?width=750&format=png&optimize=medium)

*Highlighted items using status colors*

![Highlighted items using indication colors](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/list-overview/media_149789f06c0536cf3dc72050ff64dc8da92706086.png?width=750&format=png&optimize=medium)

*Highlighted items using indication colors*

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

There are several ways to interact with the list and its list items:

<a id="usage-list-level"></a>

### List Level

<a id="usage-scroll"></a>

#### Scroll

The height of the list is defined by the number of items it contains. It does not have its own scroll container, but is scrolled together with the app.

If the list works in a “growing” mode, it only loads a few items at first. Additional items are only loaded (and rendered) on request. The “request” can either be triggered by scrolling (preferred), or by clicking the *More* button.

When the user scrolls, the title and the filter infobar can stick to the top of the surrounding layout container (sap.m.List, property: sticky).

information

The “sticky” feature comes with some limitations:

- It is not available on all browsers. In non-supporting browsers, the corresponding areas are not fixed on top of the surrounding layout container while scrolling.
- Certain layout containers suppress the sticky behavior, such as the [grid layout](https://www.sap.com/internal/fiori-design-web/grid-layout/). The same happens if the list is placed within the [object page](../page-types/floorplans/object-page.md#page-top).
- If the focus is set to a sticky area, the list is automatically scrolled to top.

![Sticky title](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/list-overview/media_1da4bc563566ae416e89157a33ebc54d6cf7efb9a.png?width=750&format=png&optimize=medium)

*Sticky title*

<a id="usage-mode"></a>

#### Mode

The list can have several modes. The respective property (*Mode*) allows the following selection methods:

- None
- SingleSelectMaster (used to pick one item with no additional indicator, as in the list-detail scenario with the [flexible column layout](../page-types/page-layouts/flexible-column-layout.md#page-top))
- SingleSelectLeft (used to pick one item using a radio button on the far left)
- MultiSelect (used to pick several items from the list using checkboxes on the far left). The **Shift** key can be used to select a range.
- Users can (de)select all items using **CTRL\+A**. *Select All* (de)selects all items that the user can reach by scrolling.
- Delete (used to delete items from the list using a delete indicator on the far right)

guideline

- Never disable the selection checkbox. If an action can’t be performed on a specific item, inform the user after the corresponding action has been triggered. For more information, see [Enabling/Disabling Actions](../foundations/best-practices/global-patterns/messaging/processing-multiple-items.md#page-enablingdisabling-actions).
- For single-selection list-detail scenarios within the [flexible column layout](../page-types/page-layouts/flexible-column-layout.md#page-top), use the mode “single select master”. Do not show an additional “navigated” indicator.
- Avoid the mode “single select left”. It removes the option to click somewhere on the item to select it. Use this mode only if you really need two different click areas; a small one for a selection, and the rest of the item for something else.
- For all single selection modes, make sure that one item is initially selected. Otherwise, the user cannot return to the initial state. A selected item can only be deselected by selecting another item.
- If selecting / deselecting all items is important for your app, add a [button](button.md#page-top) with the text *Select All* to the [toolbar](table-bar.md#page-top). Change the [button](button.md#page-top) text to *Deselect All* if all items are selected.

hint

In multiple selection mode, users can (de)select all items using the shortcut **Ctrl\+A**. This only affects items that have already been loaded to the front-end server. All other items are **not** (de)selected before they are loaded (for example, items added via lazy loading with growingScrollToLoad). This conflicts with the guideline that all items the user can reach by scrolling must be (de)selected.

To process all items, listen to the selectionChange event and to its flag selectAll. This indicates whether **Ctrl\+A** was triggered. As soon as an action is triggered, process the items accordingly. Depending on the number of items, consider processing them in the back end.

![List with explicit single selection](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/list-overview/media_1ecfc4fe0b992b38570229caa23241a9b8d19531e.png?width=750&format=png&optimize=medium)

*List with explicit single selection*

![List with multiple selection](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/list-overview/media_1e95b5297443225f2466868df8312fda913ca8af8.png?width=750&format=png&optimize=medium)

*List with multiple selection*

![List with delete mode](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/list-overview/media_12689f89dddcef7d746272ba79480ed6a8f1404e9.png?width=750&format=png&optimize=medium)

*List with delete mode*

<a id="usage-grouping"></a>

#### Grouping

List items can be grouped. The group header is a visually separate line at the top of the items it groups. It does not currently provide an interaction of its own.

![Grouped list](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/list-overview/media_1dd337172f47d0494b38f951ef725deedc53bb487.png?width=750&format=png&optimize=medium)

*Grouped list*

<a id="usage-line-item-level"></a>

### Line Item Level

<a id="usage-type"></a>

#### Type

The list item type defines the interaction of the list item, which is accompanied by a visual cue.

The items can be one of the following:

- Active (click event; cursor changes to indicate that)
- Inactive (no click event; cursor does not change)
- Navigation (a small arrow appears on the far right, indicating that clicking would navigate)
- Detail (a pencil appears on the far right, indicating that something can be changed. The user can only click the pencil.)
- Detail and active (same as “detail”, but the item itself is also clickable)

The example shows how all these types are visualized.

![All list item types: inactive, detail, navigation, active, detail and active](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/list-overview/media_1b79e1280ddac50ed0225ac6198e80d01353aff35.png?width=750&format=png&optimize=medium)

*All list item types: inactive, detail, navigation, active, detail and active*

<a id="usage-indicate-navigated-item"></a>

#### Indicate Navigated Item

When multi-selection is used in a list-detail scenario, it is not clear which item was last opened (for example, which item is currently shown in the second column of a [flexible column layout](../page-types/page-layouts/flexible-column-layout.md#page-top)). In this case only (multi-selection list with navigable items), you can display a **“navigated” indicator** to mark the item that is currently open (sap.m.ListItemBase, property: navigated).

![Navigated item](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/list-overview/media_11b259cbc1a73a697fad584f8a4e4c574b4eae43e.png?width=750&format=png&optimize=medium)

*Navigated item*

<a id="usage-swipe"></a>

#### Swipe

You can provide a swipe feature (sap.m.List, properties: swipeDirection, swipeContent) for approving or deleting items quickly without having to look at the details. Swiping is possible in both directions (left to right / right to left). You can provide different actions for each direction. Because swiping is only available on touch devices, only offer it as an additional feature. Swiping should never be the only way to perform the action.

![List with swipe action](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/list-overview/media_106c889e17f8a7ee6d81e780d84918000fa04f3f0.png?width=750&format=png&optimize=medium)

*List with swipe action*

<a id="usage-context-menu"></a>

#### Context Menu

The context menu can be triggered for the list or per item.

It gives users an alternative way of modifying the focused elements by giving access to context-specific functions.

Context menus are opened by right-clicking (desktop), long press (mobile), the **CONTEXT MENU KEY**, or **Shift\+F10**.

Be aware that using the context menu overrides the browser context menu, which can no longer be opened.

![List \- context menu](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/list-overview/media_1b9631d0c27dc2182046310095e2a3a0c9ca01cdd.png?width=750&format=png&optimize=medium)

*List \- context menu*

<a id="usage-drag-and-drop"></a>

#### Drag and Drop

One or several items can be repositioned within a list or moved to other UI elements using drag and drop operations (sap.m.ListBase, aggregation: dragDropConfig). While being dragged, the items are shown as ghost elements on the mouse cursor.

Drop targets can be on items, between items, or both (sap.ui.core.dnd.DropPosition). On a drop target, the mouse cursor changes to either a “copy”, “link”, “move”, or “none” cursor. “None” indicates that the dragged item cannot be dropped in the current position (sap.ui.core.dnd.DropEffect).

Drag and drop is only available on supporting browsers.

![Drag and drop](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/list-overview/media_12407b469c7e2252b6602b907b2d439baa75e5089.png?width=750&format=png&optimize=medium)

*Drag and drop*

![Whole item as drop target](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/list-overview/media_1ea378b4b1497b3a7431b6c9bc653cce7b9ef016f.png?width=750&format=png&optimize=medium)

*Whole item as drop target*

<a id="usage-styles"></a>

## Styles

The list items can have a header when they are used in a content area. It is also technically possible to change the background of the header and of the list itself. Depending on the use case, the lines between the list items and around the list can be shown or hidden.

The property *Show Separators* (All, Inner, None) allows only the outer lines (Inner) or all the lines (None) to be hidden when the list is used as a more structural element within a content area.

![List without separators](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/list-overview/media_1661479f8ca283fa51e0bd48ebc588f2a74301f63.png?width=750&format=png&optimize=medium)

*List without separators*

<a id="usage-guidelines"></a>

## Guidelines

<a id="usage-text-length"></a>

### Text Length

When you use the list in the first column of the flexible column layout, keep the texts as short as possible and only as long as necessary. If you expect large numbers, use formatting instead.

<a id="usage-design-for-performance"></a>

### Design for Performance

To optimize performance, we recommend showing no more than 200 items at once in the list. For larger datasets (up to 1,000 items), use the “growing” mechanism to limit the number of displayed items, and make sure that users can filter the data.

warning

The limits above are only recommendations. For a specific app context, the number of manageable items might be far higher or lower.

The actual limits depend on your concrete scenario, including:

- The number of rows in the table
- The number of displayed columns
- The complexity of the cell content (for example, simple text vs. complex charts)
- Other elements on the page (for example, multiple pages in a flexible column layout, or several tables/elements with more complex rendering on one page)
- The browser being used

<a id="usage-custom-list-items"></a>

### Custom List Items

If none of the list items provided suits the requirements of your app, you can also create a custom list. If you choose this option, ensure that your custom list item is responsive when resized.

When creating custom list items, take the following guidelines into account, as needed:

- [Action Placement](../foundations/best-practices/global-patterns/action-placement.md#page-top)
- [Flag and Favorite](flag-and-favorite.md#page-top)
- [Formatting](../foundations/best-practices/ui-elements/formatting/formatting-data-overview.md#page-top)
- [UI Element States](../foundations/best-practices/ui-elements/ui-element-states.md#page-top)

<a id="usage-radio-button"></a>

### Radio Button

Only use radio buttons if they are absolutely necessary. One example would be if you want to distinguish single selection from navigation. This is a rare case in which visible radio buttons for single selection are allowed.

<a id="usage-errors-and-warnings"></a>

### Errors and Warnings

To indicate that the list contains items with errors or warnings, show a [message strip](message-strip.md#page-top) above the list. On the [message strip](message-strip.md#page-top), provide information about errors or warnings. When issues are solved or when new issues appear, update the [message strip](message-strip.md#page-top) accordingly.

For details on displaying errors, warnings, and other messages, see [Message Handling](../foundations/best-practices/global-patterns/messaging/messaging.md#page-top).

hint

The sap.m.plugins.DataStateIndicator displays a message strip above the table, which shows binding-related messages.

![List containing errors](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/list-overview/media_150a1f583d117a77aeddbb019365dbddf31354ebe.png?width=750&format=png&optimize=medium)

*List containing errors*

<a id="usage-actions"></a>

### Actions

To trigger actions on single items, show the actions on a toolbar above the list. Do not offer actions on multiple items if the list is expected to have fewer than 10 items in most cases.

The following actions on single items must always be inline:

- **Delete**: Use “Delete” mode (sap.m.Tree / sap.m.ListBase, property: mode, value: sap.m.ListMode.Delete). This places a *Delete* :icon-sys-cancel button at the end of each item.
- **Navigation**: Use the “Navigation” item type (sap.m.StandardTreeItem / sap.m.ListItemBase, property: type, value: sap.m.ListType.Navigation). This places a navigation indicator at the end of the corresponding items. Use this to navigate to a new page containing item details.
- **Edit**: Use the “Detail” item type (sap.m.TreeItem / sap.m.ListItemBase, property: type, value: sap.m.ListType.Detail). This places an *Edit* :icon-edit icon at the end of the corresponding items.

You can combine delete and edit actions, or delete and navigation actions. However, edit and navigation actions cannot be combined.

To trigger actions that are independent of the selection, show the actions on a [toolbar](table-bar.md#page-top) above the list. For example: *Add*, *Collapse All*, *Expand All, … .*

To trigger a default action on the entire item, use the “Active” or “DetailAndActive” item type (sap.m.TreeItem / sap.m.ListItemBase, property: type, value: sap.m.ListType.Active). When clicked, active items trigger an event that can be handled by the app (for example, to open a [dialog](dialog.md#page-top)). Selection of items and expanding/collapsing a node do not trigger the event, and are handled by the tree. Do not use the active item type for navigation, to switch the line item to an edit state, or to delete the item.

Active can be combined with edit and delete, but not with navigation. Do not combine active with the single selection master.

<a id="usage-add-items"></a>

#### Add Items

For adding items, place an *Add* or *Create* text [button](button.md#page-top) on the [toolbar](table-bar.md#page-top).

- Use *Create* if the [button](button.md#page-top) adds a brand new item that doesn’t yet exist on the database.
- Use *Add* if the item already exists and is merely added or assigned to the current object.

Show new items as the first item of the list, with a visual highlight at the beginning of the row.

Enable the shortcut **Ctrl\+Enter** (and ideally **Enter** in addition) to trigger the *Add* or *Create* button.

There are three options for adding an item. In order of priority, these are:

- **Add the item inline**. Create an empty, editable item as the first item of the list. Show the *Save* [button](button.md#page-top) on the [toolbar](table-bar.md#page-top) of the list. This option is recommended for simple scenarios where just a few [input fields](input-field.md#page-top) have to be filled.
- **Open a [dialog](dialog.md#page-top)** for items with up to 8 [input fields](input-field.md#page-top). Save the new item at [dialog](dialog.md#page-top) level.
- **Navigate to a new page**. Only use this behavior for very complex scenarios that cannot be handled by a [dialog](dialog.md#page-top) (for example, creating complex objects). When the user presses *Save* in the [footer toolbar](footer-toolbar.md#page-top) of the [create page](https://www.sap.com/internal/fiori-design-web/create-page/), navigate back to the list.

Depending on the flow, an item can be in one of three different states:

- **New**: The item was just created inline and is in edit mode (for example, after pressing the *Create* [button](button.md#page-top)). It is highlighted with a visual indicator (information state).
- **Recent**: The item was just created and is in read-only mode (for example, if *Create* leads to a [dialog](dialog.md#page-top), and *Save* was triggered within the [dialog](dialog.md#page-top)). In this case, keep the item highlighted and display it as the first item of the list. Ignore current sort, filter and grouping criteria to keep the item visible.
- **Added**: The item has been fully added. It follows the sort, filter, and grouping settings and also loses the visual highlight. This state is used after:

  - Inline creation: After *Save* was triggered on the [toolbar](table-bar.md#page-top) or at page level
  - Create with [dialog](dialog.md#page-top): A list showing one or several items with the state “Recent” gets updated (for example, after sorting, filtering, or grouping, or when the browser is refreshed).

In the context of [draft handling](../foundations/best-practices/global-patterns/object-handling/draft-handling.md#page-top) new items are not saved on list level, but rather with the entire draft.

<a id="usage-context-menu-1"></a>

### Context Menu

Use the context menu only to give users a quick way of accessing functions that are already available elsewhere (for example, as buttons in the toolbar).

Don’t just offer actions in the context menu itself, as users might not realize that these actions are available at all.

<a id="usage-drag-and-drop-1"></a>

### Drag and Drop

warning

To comply with the [WCAG 2.2](https://www.w3.org/TR/WCAG22/) accessibility standard, the control must offer an alternative to the drag and drop feature. Use the :icon-slim-arrow-up*Move Up* and :icon-slim-arrow-down*Move Down* [buttons](button.md#page-top) on the [toolbar](table-bar.md#page-top).

Drag and drop is “invisible” on the UI: users can’t see where dragging is available and where it isn’t. In addition there is no generic keyboard interaction. Drag and drop is also not available on all browsers. For these reasons, provide it only in addition to existing (and visible) UI elements that fulfill the same purpose, provide the corresponding keyboard support, and are available for all browsers.

![Use drag and drop only in addition to existing visible UI elements](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/list-overview/media_110d509d93f68951bd827539987d6a280b2cd9ab6.png?width=750&format=png&optimize=medium)

*Use drag and drop only in addition to existing visible UI elements*

If you offer drag and drop for rearranging items within the list, use drop targets that are between items (sap.ui.core.dnd.DropPosition.Between). This provides better feedback on where the item will be inserted. Show the “move” mouse cursor (sap.ui.core.dnd.DropEffect.Move).

![Drop targets in between items](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/list-overview/media_12407b469c7e2252b6602b907b2d439baa75e5089.png?width=750&format=png&optimize=medium)

*Drop targets in between items*

Do not combine rearranging items and sorting. If you really need to do so, make sure that there is a dedicated sort criterion for the user-defined sort order, and only offer options for rearranging items if this sort order is set.

When combining rearranging items with grouping, be aware that moving items to another group also means that a value of the dropped item changes: because grouping is based on values, the dropped item needs to take on the corresponding value of the target group. If this is not wanted, do not allow users to rearrange items in grouped lists.

Example:

A list is grouped by availability. An item is moved from the group “Not Available” to the group “In Stock”. In this case, the moved item needs to change its availability to “In Stock” to match the target group. If changing the value doesn’t make sense, only allow users to rearrange the items within the same group, or don’t allow rearranging at all.

Don't

![Do not combine rearranging items with grouping, unless you know exactly what you're doing](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/list-overview/media_197a957b63204c357a1558241ce7d225e062ffec9.png?width=750&format=png&optimize=medium)

*Do not combine rearranging items with grouping, unless you know exactly what you're doing*

<a id="usage-view-settings"></a>

### View Settings

- Provide individual [buttons](button.md#page-top) for each of the following settings on the [toolbar](table-bar.md#page-top) of the list: sort, filter, group.
- Clicking one of these buttons opens the [view settings dialog](view-settings-dialog.md#page-top) or [P13nDialog](p13n-dialog-popup.md#page-top) dialog with just the relevant page inside.
- When closed, apply the settings to the list accordingly.

Keep the following in mind:

- Do not offer any of these features if the list is expected to have only a small number of entries (up to 20 in most cases).
- If filtering is a main use case, do not offer filtering on the [toolbar](table-bar.md#page-top) of the list. Use the [filter bar](filter-bar.md#page-top) instead.
- Only use the view settings which are really needed. For example, do not offer grouping if it does not support your use case well.
- Keep the view settings consistent. When a user reopens the app, show the list with the same sort, filter, and group settings as last defined by this user.

<a id="usage-sort"></a>

#### Sort

- For the default sort setting, sort by the item title, which is usually the identifier of an item.
- If you offer sorting, offer it for each data point available in the item. Allow sorting in both directions, ascending and descending. The descending sort order must always be the exact reverse of the ascending sort order.
- For each data point, provide a meaningful sort order. For example:

  - Sort text alphabetically
  - Sort numbers by their value
  - Sort status information by the severity of the status:

    - Ascending: Sort status information from positive to negative, with neutral last.
    - Descending: Sort status information from negative to positive, with neutral first.
    - Ascending with different values per severity level: Sort status information from positive to negative, with neutral last. Sort different values within a severity level (semantic color) alphabetically.
    - Descending with different values per severity level: Sort status information from negative to positive, with neutral first. Sort different values within a severity level (semantic color) alphabetically.

<a id="usage-filter"></a>

#### Filter

- To display the current filter state, use the infobar below the title. Clicking the infobar opens the filter page of the corresponding dialog.
- Show the infobar only if the filter settings are not shown somewhere else. For example, do not show the infobar for settings located in the [filter bar](filter-bar.md#page-top) or in a [select control](select.md#page-top) placed in the [toolbar](table-bar.md#page-top) of the list.
- If the infobar is shown, provide an option to reset all corresponding filters on the infobar.
- Keep the infobar sticky (sap.m.List, property: sticky).

<a id="usage-export-to-spreadsheet"></a>

### Export to Spreadsheet

Apps can provide a [menu button](button.md) for exporting list data to a spreadsheet (for example, on the relevant [toolbar](toolbar-overview.md#page-top)). For the export, use the [export to spreadsheet](export-to-spreadsheet.md#page-top) function.

!['Export to Spreadsheet' menu button](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/list-overview/media_10a7c807bbf8213d07bbc6768b87a0acdabf9ece1.png?width=750&format=png&optimize=medium)

*'Export to Spreadsheet' menu button*

<a id="usage-resources"></a>

## Resources

<a id="usage-elements-and-controls-1"></a>

#### Elements and Controls

- [Action List Item](action-list-item.md#page-top) (guidelines)
- [Action Placement](../foundations/best-practices/global-patterns/action-placement.md#page-top) (guidelines)
- [Display List Item](display-list-item.md#page-top) (guidelines)
- [Feed List Item](feedinput.md#page-top) (guidelines)
- [Flag and Favorite](flag-and-favorite.md#page-top) (guidelines)
- [Formatting](../foundations/best-practices/ui-elements/formatting/formatting-data-overview.md#page-top) (guidelines)
- [Input List Item](input-list-item.md#page-top) (guidelines)
- [Object List Item](object-list-item.md#page-top) (guidelines)
- [Standard List Item](standard-list-item.md#page-top) (guidelines)
- [UI Element States](../foundations/best-practices/ui-elements/ui-element-states.md#page-top) (guidelines)

<a id="usage-implementation-1"></a>

#### Implementation

- [List](https://ui5.sap.com/#/entity/sap.m.List) (SAPUI5 samples)
- [Object List Item](https://ui5.sap.com/#/entity/sap.m.ObjectListItem) (SAPUI5 samples)
- [Standard List Item](https://ui5.sap.com/#/entity/sap.m.StandardListItem) (SAPUI5 samples)
- [Display List Item](https://ui5.sap.com/#/entity/sap.m.DisplayListItem) (SAPUI5 samples)
- [Action List Item](https://ui5.sap.com/#/entity/sap.m.ActionListItem) (SAPUI5 samples)
- [Feed List Item](https://ui5.sap.com/#/entity/sap.m.FeedListItem) (SAPUI5 samples)
- [Input List Item](https://ui5.sap.com/#/entity/sap.m.InputListItem) (SAPUI5 samples)
- [List](https://ui5.sap.com/#/api/sap.m.List) (SAPUI5 API reference)
- [Object List Item](https://ui5.sap.com/#/api/sap.m.ObjectListItem) (SAPUI5 API reference)
- [Standard List Item](https://ui5.sap.com/#/api/sap.m.StandardListItem) (SAPUI5 API reference)
- [Display List Item](https://ui5.sap.com/#/api/sap.m.DisplayListItem) (SAPUI5 API reference)
- [Action List Item](https://ui5.sap.com/#/api/sap.m.ActionListItem) (SAPUI5 API reference)
- [Feed List Item](https://ui5.sap.com/#/api/sap.m.FeedListItem) (SAPUI5 API reference)
- [Input List Item](https://ui5.sap.com/#/api/sap.m.InputListItem) (SAPUI5 API reference)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/list-overview/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/list-overview": {"": "page-top", "list": "page-top", "sapmlist": "page-sapmlist", "usage": "tab-usage", "intro": "usage-intro", "use-the-list-if": "usage-use-the-list-if", "do-not-use-the-list-if": "usage-do-not-use-the-list-if", "responsiveness": "usage-responsiveness", "list-item-variants": "usage-list-item-variants", "object-list-item": "usage-object-list-item", "standard-list-item": "usage-standard-list-item", "display-list-item": "usage-display-list-item", "action-list-item": "usage-action-list-item", "feed-list-item": "usage-feed-list-item", "input-list-item": "usage-input-list-item", "components": "usage-components", "header": "usage-header", "footer": "usage-footer", "lazy-loading": "usage-lazy-loading", "empty-list": "usage-empty-list", "count": "usage-count", "readunread": "usage-readunread", "highlight-items": "usage-highlight-items", "behavior-and-interaction": "usage-behavior-and-interaction", "list-level": "usage-list-level", "scroll": "usage-scroll", "mode": "usage-mode", "grouping": "usage-grouping", "line-item-level": "usage-line-item-level", "type": "usage-type", "indicate-navigated-item": "usage-indicate-navigated-item", "swipe": "usage-swipe", "context-menu": "usage-context-menu", "drag-and-drop": "usage-drag-and-drop", "styles": "usage-styles", "guidelines": "usage-guidelines", "text-length": "usage-text-length", "design-for-performance": "usage-design-for-performance", "custom-list-items": "usage-custom-list-items", "radio-button": "usage-radio-button", "errors-and-warnings": "usage-errors-and-warnings", "actions": "usage-actions", "add-items": "usage-add-items", "context-menu-1": "usage-context-menu-1", "drag-and-drop-1": "usage-drag-and-drop-1", "view-settings": "usage-view-settings", "sort": "usage-sort", "filter": "usage-filter", "export-to-spreadsheet": "usage-export-to-spreadsheet", "resources": "usage-resources", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/list-overview/usage": {"": "tab-usage", "intro": "usage-intro", "usage": "usage-usage", "use-the-list-if": "usage-use-the-list-if", "do-not-use-the-list-if": "usage-do-not-use-the-list-if", "responsiveness": "usage-responsiveness", "list-item-variants": "usage-list-item-variants", "object-list-item": "usage-object-list-item", "standard-list-item": "usage-standard-list-item", "display-list-item": "usage-display-list-item", "action-list-item": "usage-action-list-item", "feed-list-item": "usage-feed-list-item", "input-list-item": "usage-input-list-item", "components": "usage-components", "header": "usage-header", "footer": "usage-footer", "lazy-loading": "usage-lazy-loading", "empty-list": "usage-empty-list", "count": "usage-count", "readunread": "usage-readunread", "highlight-items": "usage-highlight-items", "behavior-and-interaction": "usage-behavior-and-interaction", "list-level": "usage-list-level", "scroll": "usage-scroll", "mode": "usage-mode", "grouping": "usage-grouping", "line-item-level": "usage-line-item-level", "type": "usage-type", "indicate-navigated-item": "usage-indicate-navigated-item", "swipe": "usage-swipe", "context-menu": "usage-context-menu", "drag-and-drop": "usage-drag-and-drop", "styles": "usage-styles", "guidelines": "usage-guidelines", "text-length": "usage-text-length", "design-for-performance": "usage-design-for-performance", "custom-list-items": "usage-custom-list-items", "radio-button": "usage-radio-button", "errors-and-warnings": "usage-errors-and-warnings", "actions": "usage-actions", "add-items": "usage-add-items", "context-menu-1": "usage-context-menu-1", "drag-and-drop-1": "usage-drag-and-drop-1", "view-settings": "usage-view-settings", "sort": "usage-sort", "filter": "usage-filter", "export-to-spreadsheet": "usage-export-to-spreadsheet", "resources": "usage-resources", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}} -->
