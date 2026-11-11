# Grid List

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-list)

The grid list displays a set of items. Whereas the list and the responsive table display the items in rows, the grid list displays the items as rectangular boxes on a grid.

<a id="page-sapfgridlist"></a>

#### sap.f.GridList

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-list/usage)

<a id="usage-intro"></a>

## Intro

The grid list displays a set of items. Whereas the [list](list-overview.md#page-top) and the [responsive table](responsive-table.md#page-top) display the items in rows, the grid list displays the items as rectangular boxes on a grid. This makes it ideal for displaying visual content, such as [images](image.md#page-top), [charts](chart.md#page-top), or [object cards](cards.md#usage-object-card).

![Grid list](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-list/media_1b454ce5b965ffd3cacbcca0cf7f7a9a4e50a737d.png?width=750&format=png&optimize=medium)

*Grid list*

<a id="usage-when-to-use"></a>

## When to Use

<a id="usage-use-the-grid-list-if"></a>

### Use the grid list if:

- You want to display a set of homogeneous items.
- The rectangular format of the items is better suited to your content than [tables](../foundations/best-practices/ui-elements/tables/table-overview.md#page-top) or [lists](list-overview.md#page-top).
- The focus is on complete items, not cells.
- Your items mimic the format of existing objects (such as business cards).
- Users need to sort, group, or filter the items.

<a id="usage-dont-use-the-grid-list-if"></a>

### Don’t use the grid list if:

- Your content isn’t suitable for a card-like format. If you need to display a lot of detail or if your content is very text-heavy, use a [table](../foundations/best-practices/ui-elements/tables/table-overview.md#page-top) instead.
- You expect to show more than 1.000 items. For better performance, use the [grid table](grid-table.md#page-top) or [analytical table](analytical-table-alv.md#page-top) instead.
- You need an overview of a large amount of data. In this case, consider using a [chart](chart.md#page-top).
- You only need the grid-style layout. In this case, use a layout container, such as the [flexible grid](../page-types/page-layouts/flexible-grid.md#page-top).

<a id="usage-components"></a>

## Components

![Grid list components](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-list/media_1dd9e3d5804a3d6a6ca384671cea2e83dd9b18a9f.png?width=750&format=png&optimize=medium)

*Grid list components*

1. [Title bar](grid-list.md) or toolbar
2. [Filter infobar](grid-list.md) (optional)
3. [Items](grid-list.md)
4. [*More* button](grid-list.md#usage-more-button-optional) (optional)
5. [Footer](grid-list.md#usage-footer-optional) (optional)

<a id="usage-title-bar"></a>

### 1\. Title Bar

The title bar contains the [title](title.md#page-top) of the grid list and an item counter.

Instead of a a title bar, you can use a [toolbar](table-bar.md#page-top). The toolbar can have the following elements:

- [Title](title.md#page-top) and an [item counter](table-bar.md#usage-title) or [a selection and item counter](table-bar.md#usage-title)
- [Variant management](variant-management.md#page-top)
- [Actions](../foundations/best-practices/global-patterns/action-placement.md#page-top), such as *Add* or *Edit*.
- A [segmented button](button.md) for switching views
- A button to open a [view settings dialog](view-settings-dialog.md#page-top)

![Title bar](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-list/media_1d1cad6aa4f4d33db8c9ca8a6b12690b58abe9ca5.png?width=750&format=png&optimize=medium)
*Title bar*

![Toolbar instead of title bar](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-list/media_1b6ed1b1633e4eedfc654cc0a1d00ba4a580aa8f2.png?width=750&format=png&optimize=medium)
*Toolbar instead of title bar*

guideline

- Use a [title](title.md#page-top) if you need a counter, [toolbar](table-bar.md#page-top) actions, or [variant management](variant-management.md#page-top). To avoid repeating text, you can also use a generic title text, such as *Items*.
- Don’t show the title bar at all if all these elements are already available nearby ([title](title.md#page-top), counter, [variant management](variant-management.md#page-top), [toolbar](table-bar.md#page-top)).\
  Example: An [object page](../page-types/floorplans/object-page.md#page-top) section contains only one grid list. In this case, add the item count and the [toolbar](table-bar.md#page-top) to the section header.
- For the item count, apply the following:

  - Use the format: \[Title\] (\[count\])\
    Example: *Items (234)*
  - Include all the items that a user can reach by scrolling, except group headers.
  - Remove the item count if no items are displayed.
- For the selection and item count, apply the following:

  - Use the format: \[Title\] (S*elected: \[count of selected items\] of \[item count\]*)\
    Example: *Items (Selected: 22 of 234\)*
  - Include all the items that a user can reach by scrolling, except group headers.
  - Remove the selection and item count if no items are selected.
- If you are using a *More* button, don’t show a count on the title bar. Show the count below the *More* button instead.
- Keep the title bar sticky (sap.f.GridList, property: sticky).

hint

Assistive technologies (such as screen readers) use the title to create a hierarchical site map for faster navigation. In addition, screen readers use the title as the label for the table.

If you don’t use a title (for example, to avoid repetition), make sure that the table is connected to another meaningful on-screen text that can be used as a label for assistive technologies. You can do this using the method addAriaLabelledBy.

<a id="usage-filter-infobar-optional"></a>

### 2\. Filter Infobar (Optional)

The filter [infobar](infobar.md#page-top) shows information on the filter settings.

![Filter infobar](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-list/media_1daee69300b27fc62cc90b7f93c3e2b1658671485.png?width=750&format=png&optimize=medium)

*Filter infobar*

guideline

Display the filter infobar when the grid list is filtered.

<a id="usage-items"></a>

### 3\. Items

A grid list item can contain any content. This can include single controls or a combination of controls (for example, using layout containers).

A grid list can contain different item types. For example:

- Sales orders and purchase orders
- Items in display mode and single items in edit mode

You can [highlight items](grid-list.md#usage-highlighting-items) and show an [item state](grid-list.md#usage-item-states) (such as “unread” or “locked”).

![Example of a grid list item](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-list/media_14a85915a9245f691fc891885bd9fb1508acd5dc4.png?width=750&format=png&optimize=medium)

*Example of a grid list item*

guideline

- Ensure that items can be identified. For example, add a title and subtitle.
- If the item has an ID and a description, use the title for the description and the subtitle for the ID.
- Avoid truncation. Use wrapping instead.
- Since no specific item templates are available, we recommend following the guidelines for [object cards](cards.md#usage-object-card).

![Another example of a grid list item](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-list/media_1796420c49c3731a5565fdd3056c92d8946515cfb.png?width=750&format=png&optimize=medium)

*Another example of a grid list item*

<a id="usage-highlighting-items"></a>

#### Highlighting Items

To show that an item needs attention, you can display a highlight indicator to the left of the item.\
(sap.m.ListItemBase, property: highlight)

![Highlighted item](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-list/media_14b63a05157c76eb6f67a6a3e255923e1e19a96e1.png?width=750&format=png&optimize=medium)

*Highlighted item*

guideline

- Use highlighting to indicate:

  - A value state, such as red for an error or orange for a warning. In this case, use [semantic colors](../foundations/visual/colors/colors.md#page-semantic-colors).
  - Additional information, such as blue to highlight newly added items. In this case, use [semantic colors](../foundations/visual/colors/colors.md#page-semantic-colors).
  - Industry- / process-specific states, such as “Out of Stock” or “Excess of Inventory”. In this case, use [indication colors](../foundations/visual/colors/colors.md#page-indication-colors).
- Provide information within the item to explain why it is highlighted, ideally in the same color. The highlight is just a visual cue. It doesn’t tell users *why* the item has been highlighted.
- For more details on the usage of highlight colors, see [How To Use Semantic Colors / Industry-Specific Colors](https://www.sap.com/design-system/fiori-design-web/foundations/visual/how-to-use-semantic-colors).

<a id="usage-item-states"></a>

#### Item States

Show the different item states as follows:

**State**

Unread

**How to Display**

Shows most content in bold.

sap.f.GridList property: showUnread

```
sap.f.GridListItem
```

property: unread

![Unread item next to a read item](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-list/media_170253010d9bd5e04d4bbe50052a2f2817b390158.png?width=750&format=png&optimize=medium)

*Unread item next to a read item*

guideline

- Show only one state at a time.
- For detailed guidelines on the different states, see the [item state guidelines for the responsive table](responsive-table.md#usage-item-states).

[Modified](../foundations/best-practices/global-patterns/object-handling/manage-objects-with-the-global-flow.md#page-top)

Add the string *(Modified)* near the item identifier.

![A modified item](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-list/media_116982585217db719cba7582d299683441b5e1452.png?width=750&format=png&optimize=medium)

*A modified item*

Error

Add the string *(Contains errors)* near the item identifier.

```
sap.m.ObjectStatus
```

Property: state\
Value: sap.ui.core.ValueState.Error

Highlight the item accordingly

```
sap.f.GridListItem
```

property: highlight

![An item with an error](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-list/media_130be47f4d23449d8f8b96a40b9ff67551c24505c.png?width=750&format=png&optimize=medium)

*An item with an error*

Locked

Add a transparent [button](button.md#page-top) with the corresponding icon and the text *Locked by \[Name\]* near the item identifier.

Clicking the [button](button.md#page-top) opens a [quick view](quickview.md#page-top) of the person.

![A locked item](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-list/media_1b101756a7c3c584a60757538e4f6f649de4e860c.png?width=750&format=png&optimize=medium)

*A locked item*

[Draft](../foundations/best-practices/global-patterns/object-handling/draft-handling.md#page-top)

Add a transparent [button](button.md#page-top) with the text *Draft* near the item identifier.

Clicking the [button](button.md#page-top) opens a [popover](popover.md#page-top) showing the timestamp of the last change.

![An item in a draft state](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-list/media_11d4ebc7e844120a17a4c3f54f90e9ad8b6fdd0b1.png?width=750&format=png&optimize=medium)

*An item in a draft state*

<a id="usage-more-button-optional"></a>

### “More” Button (Optional)

The [*More* button](grid-list.md#usage-more-button) loads more items. The count below the button indicates the items displayed and the total number of items.

!['More' button](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-list/media_1be47322b4e03f646e4a0dda86d23db0613778df9.png?width=750&format=png&optimize=medium)

*'More' button*

<a id="usage-footer-optional"></a>

### Footer (Optional)

You can use the footer to display additional static information relating to the content.

![Grid list footer](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-list/media_1f1a85fa0cce30ddc780a0d8309047c9955bf5581.png?width=750&format=png&optimize=medium)

*Grid list footer*

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

This section covers the following topics:

In addition, see the following guidelines for the [responsive table](responsive-table.md#page-top):

*Grid List:*

- [Loading Items](grid-list.md#usage-loading-items)
- [Drag and Drop](grid-list.md#usage-drag-and-drop)
- [Keyboard Navigation](grid-list.md#usage-keyboard-navigation)

*Grid List Items:*

- [Selecting Items](grid-list.md#usage-selecting-items)
- [Clickable Items](grid-list.md#usage-clickable-items)
- [Actions](grid-list.md#usage-actions)
- [Errors and Warnings](grid-list.md#usage-errors-and-warnings)

- [Add Items](responsive-table.md#usage-add-items)
- [Busy State](responsive-table.md#usage-loading-data)
- [Context Menu](responsive-table.md#usage-context-menu)
- [Empty Grid Lists](responsive-table.md#usage-empty-tables)
- [Enabling/Disabling Actions](../foundations/best-practices/global-patterns/messaging/processing-multiple-items.md#page-enablingdisabling-actions)
- [Export to Spreadsheet](responsive-table.md#usage-export-to-spreadsheet)
- [Grid List in Object Pages](responsive-table.md#usage-tables-in-object-pages)
- [Paste](responsive-table.md#usage-paste)
- [View Settings](responsive-table.md)

<a id="usage-loading-items"></a>

### Loading Items

You can load the grid list in “growing” mode.

In “growing” mode, only a limited number of items are loaded when the grid list is initially displayed. Additional items are only loaded (and rendered) on request. This request can be triggered either by [scrolling](grid-list.md#usage-scroll) (preferred) or by clicking the [*More* button](grid-list.md#usage-more-button).

guideline

- To optimize performance, we recommend showing no more than 200 items at once in the grid list.
- For larger datasets (200 to 1,000 items), use the “growing” mechanism to limit the number of displayed items (property: growing), and make sure that users can filter the data.
- Ideally, use [scrolling](grid-list.md#usage-scroll) to load more items instead of the *More* button (property: growingScrollToLoad).
- Use the [*More* button](grid-list.md#usage-more-button) only if content is shown below the grid list.

warning

The 200 and 1,000 item limits given here are only recommendations. For a specific app context, the number of manageable items might be far higher or lower.

The actual limits depend on your concrete scenario, including:

- The number of items in the grid list
- The number of displayed data points inside the items
- The complexity of the data points (for example, simple text vs. complex charts)
- Other elements on the page (for example, multiple pages in a flexible column layout, or several tables/elements with more complex rendering on one page)
- The browser being used

<a id="usage-scroll"></a>

#### Scroll

The height of the grid list is defined by the number of items it contains.

The grid list is scrolled together with the page and doesn’t have its own scroll container. When the user scrolls through the page, the title bar and filter infobar can stick to the top of the surrounding layout container\
(sap.f.GridList, property:sticky).

![Sticky toolbar](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-list/media_1415fd448c2888929e3b72459bd6f97edb4e38ab5.png?width=750&format=png&optimize=medium)

*Sticky toolbar*

information

The “sticky” feature comes with some limitations:

- It isn’t available on all browsers.
- Certain layout containers suppress the sticky behavior, such as the grid layout. The same happens if the grid list is placed within the object page.

<a id="usage-more-button"></a>

#### “More” Button

The *More* button is the default implementation when growing is switched on (property: growing \= true).

!['More' button with loaded/total items](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-list/media_1be47322b4e03f646e4a0dda86d23db0613778df9.png?width=750&format=png&optimize=medium)

*'More' button with loaded/total items*

guideline

- Only use the *More* button if your page contains content below the grid list.
- Below the *More* text, show the number of items already loaded and (if possible) the total number items.
- Don’t show an item count on the title bar. Use the count on the *More* button instead.

<a id="usage-drag-and-drop"></a>

### Drag and Drop

The grid list offers the same drag and drop features as the [responsive table](responsive-table.md).

However, because the items in the grid list are rearranged after an item is dropped, it isn’t always clear where the item will finally be placed.

guideline

When dropping items from outside the grid list, adapt the size of the drop indicator to match the target layout of the item.

```
sap.f.dnd.GridDropInfo
```

Property: dropIndicatorSize

In addition, see the corresponding guidelines for the [responsive table](responsive-table.md).

<a id="usage-keyboard-navigation"></a>

### Keyboard Navigation

The grid list supports the following keyboard navigation options:

- **Arrow keys**: Navigate between items in all directions
- **Page Up** / **Page Down**: Skip several rows
- **Home**: Move the focus to the first item
- **End**: Move the focus to the last item

<a id="usage-selecting-items"></a>

### Selecting Items

A grid list offers the same [selection modes as the responsive table](responsive-table.md#usage-select)\
(sap.f.GridList / sap.m.ListBase, property: mode).

Exception: A *Select All* checkbox isn’t provided. Users can only select/deselect all items with the keyboard shortcut (**CTRL\+A**).

![An unselected and a selected item in](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-list/media_188dc480801e89c9f0790f98105155caf93a2434a.png?width=750&format=png&optimize=medium)

*An unselected and a selected item in "multi-selection" mode*

![A selected item in](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-list/media_19a1b23ce6833675ba104f6520512c79e22b39d43.png?width=750&format=png&optimize=medium)

*A selected item in "single select master" mode*

guideline

- For all single selection modes, make sure that one item is initially selected. Otherwise, the user can’t return to the initial state. A selected item can only be deselected by selecting another item.
- For single-selection list-detail scenarios within the [flexible column layout](../page-types/page-layouts/flexible-column-layout.md#page-top), use the mode “single select master”. Don’t show an additional “navigated” indicator.
- Avoid the mode “single select left”. It removes the option to click somewhere on the item to select it. Use “single select left” only if you really need two different click areas; a small selection area, and the rest of the item for something else.
- Never disable the selection checkbox (multiple selection) or radio button (single selection). If an action can’t be performed on a specific item, inform the user after the corresponding action has been triggered. For more information, see [Enabling/Disabling Actions](../foundations/best-practices/global-patterns/messaging/processing-multiple-items.md#page-enablingdisabling-actions).
- If selecting/deselecting all items is important for your app, add a *Select All* [button](button.md#page-top) to the [toolbar](table-bar.md#page-top). Change the [button](button.md#page-top) text to *Deselect All* if all items are selected.

<a id="usage-clickable-items"></a>

### Clickable Items

The whole item can be clickable. You can define the action triggered by the click, such as opening a [dialog](dialog.md#page-top) (sap.f.GridListItem, property: type, value: sap.m.ListType.Active or sap.m.ListType.DetailAndActive).

Active elements don’t have a visual indicator and therefore can’t be differentiated from non-active elements.

Clicks on interactive controls within the item are handled by the interactive control and don’t trigger the event for the item as a whole.

guideline

- Don’t use the “Active” list item type for navigation, to switch the item to an edit state, or to delete the item.
- You can combine clickable items with [edit](grid-list.md) and [delete](grid-list.md) actions, but not with [navigation](grid-list.md).
- Don’t combine clickable items with single selection. “Active” uses the whole item as a clickable area and therefore can’t be used together with a grid list in “single select master” mode.

<a id="usage-actions"></a>

### Actions

You can offer actions for the entire grid list, [single items](grid-list.md#usage-actions-on-single-items), and [multiple items](grid-list.md#usage-actions-on-multiple-items).

guideline

If an action is independent of the selection, show it on the [toolbar](table-bar.md#page-top) of the grid list. Examples of such actions are *Add* or *Edit* (in the sense of changing all items to edit mode), *Sort*, *Filter*, and *Group*.

To indicate if an action is available, follow the guidelines for [enabling/disabling actions](../foundations/best-practices/global-patterns/messaging/processing-multiple-items.md#page-enablingdisabling-actions).

<a id="usage-actions-on-single-items"></a>

#### Actions on Single Items

You can offer actions for single items either on the toolbar or within the item.

[Delete](grid-list.md), [navigation](grid-list.md), and [edit](grid-list.md) actions for single items are supported by the grid list control (see below).

guideline

- Offer only one or two actions within the item. In this case, show the action trigger near the content to which it belongs.
- Use a button, unless the action trigger belongs to a link. Hide the action if it doesn’t apply to an item.
- If you offer [delete](grid-list.md), [navigation](grid-list.md), or [edit](grid-list.md) actions for single items, always offer them at item level.

<a id="usage-delete"></a>

##### *Delete:*

Use the “Delete” mode of the grid list (sap.m.ListBase, property: mode, value: sap.m.ListMode.Delete).

This places a *Delete* button ( :icon-decline) in the top right area of the item.

!['Delete' button](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-list/media_1a4858d21b6e07f80cbb436fbea411418c709a648.png?width=750&format=png&optimize=medium)

*'Delete' button*

guideline

- Don’t use the “Delete” mode if users typically need to delete multiple items.
- The “Delete” mode can’t be used with the “single select” or “multi select” selection modes.

<a id="usage-navigation"></a>

##### *Navigation:*

Use the “Navigation” item type (sap.m.ListItemBase, property: type, value: sap.m.ListType.Navigation).

This places a navigation indicator ( :icon-slim-arrow-right) in the top right area of the item, and the entire item becomes clickable.

By contrast, clicking an interactive control within an item doesn’t trigger the navigation event. Instead, the corresponding control handles the click event.

![Navigation indicator](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-list/media_178edc130fc6142e364a25066201e568057b334eb.png?width=750&format=png&optimize=medium)

*Navigation indicator*

guideline

- Use the navigation action to navigate to a new page containing item details. In rare cases, you can also use the navigation action for the [category navigation](responsive-table/category-navigation.md#page-top) pattern without navigating to another page.
- You can’t use the navigation action together with “[edit](grid-list.md)” or in combination with [click events for the entire item](grid-list.md#usage-clickable-items) (“Active”).

<a id="usage-edit"></a>

##### *Edit*:

Use the “Detail” list item type (sap.f.GridListItem, property: type, value: sap.m.ListType.Detail).

This places an *Edit* icon ( :icon-edit) in the top right area of the item. Clicking the button triggers the edit event. Use this event to switch the corresponding item to edit mode.

![Edit button](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-list/media_1c0c203f0b4ffb8725972d6c5c8645c6990bda0b3.png?width=750&format=png&optimize=medium)

*Edit button*

guideline

If an edit mode is needed, change your text controls ([labels](label.md#page-top), [text](text.md#page-top), and [links](link.md#page-top)) to [input fields](input-field.md#page-top) or other appropriate editable controls as soon as you switch to edit mode, but not before. You can do this by changing the control or, in more complex cases, by exchanging the whole item.

You can’t use the “Edit” list item type together with the “[navigation](grid-list.md)” list item type or in combination with [click events for the entire item](https://www.sap.com/internal/fiori-design-web/?post_type=subpost&p=244761&vc_editable=true&vc_post_id=244761&_vcnonce=ec0931aff5#clickable-items) (“Active”).

<a id="usage-actions-on-multiple-items"></a>

#### Actions on Multiple Items

To trigger actions for multiple items:

- Use a multi-selection grid list.\
  (sap.f.GridList, property: mode, value: sap.m.ListMode.MultiSelect)
- Offer the corresponding actions on the [toolbar](table-bar.md#page-top) of the grid list.
- Keep the [toolbar](table-bar.md#page-top) sticky.\
  (sap.f.GridList, property: sticky)

guideline

- Don’t offer actions for multiple items if you expect the grid list to usually have fewer than 10 items.
- For mass editing scenarios, provide an *Edit* button. When the user clicks this button, open a dialog for editing the corresponding fields for all selected items. For more information, see [Mass Edit](../foundations/best-practices/global-patterns/object-handling/mass-editing.md#page-top).
- In rare cases, you can also offer the corresponding actions in the [footer toolbar](footer-toolbar.md#page-top). Do this only for [finalizing actions](../foundations/best-practices/global-patterns/action-placement.md) and if the grid list is the only area on the screen to which actions can be applied.

<a id="usage-errors-and-warnings"></a>

### Errors and Warnings

Error handling must be implemented by the app team.

For details on displaying errors, warnings, and other messages, see [Message Handling](../foundations/best-practices/global-patterns/messaging/messaging.md#page-top).

![Grid list with errors](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-list/media_1b59caf294131b5c9f7a903275214740322b3da58.png?width=750&format=png&optimize=medium)

*Grid list with errors*

guideline

If the **grid list** contains items with errors or warnings, show a corresponding [message strip](message-strip.md#page-top) above the grid list:

- On the message strip, provide information about errors or warnings.
- When issues are solved or when new issues appear, update the message strip accordingly.

Use [item states](grid-list.md#usage-item-states) to indicate errors and warnings for **single items**.

hint

sap.m.plugins.DataStateIndicator displays a message strip above the table, which shows binding-related messages.

<a id="usage-responsiveness"></a>

## Responsiveness

The responsiveness of the grid list results from the underlying grid, which is defined by rows and columns. Columns can have a minimum and maximum size or a fixed size. Whenever an additional column fits on the screen, it is added. If a column no longer fits on the screen, it is removed. Items are re-layouted accordingly.

You can also define different configurations for the underlying grid using breakpoints (for example, based on the device types).

<a id="usage-predefined-layouts"></a>

### Predefined Layouts

To define the grid layout and behavior, you can use one of the predefined layouts:

- **Grid box layout**: Adds a variable number of columns, depending on the available screen width. Columns have either a fixed width or can “breathe” slightly. All rows have the same height and all items are the same size.
- **Responsive column layout**: The number of columns depends on breakpoints (4 columns for size S, 8 for size M, 12 for size ML and L, 16 for size XL, 20 for size XXL and XXXL). The width of the columns grows or shrinks with the available screen space until the next breakpoint is reached. The row height of the grid is determined by the height of the highest item in the row. The number of rows and columns taken up by an item can differ.

<a id="usage-custom-grid"></a>

### Custom Grid

Alternatively, you can define your own grid. This gives you much greater flexibility to influence both the layout and the (responsive) behavior of the grid.

The underlying grid defines the available space per item. The width can differ according to the width of the screen (“breathing”) or be fixed. The height can differ according to the content of the item or be fixed.

Items can use one ore more grid cells. Items can also be different sizes (for example, to allow for varying text lengths/wrapping in different items).

guideline

When defining a custom grid:

- We recommend letting items “breathe” to make better use of the available screen space.
- Make sure that the item adapts to the resulting width/height. For example:

  - Re-layout the item content.
  - Hide less important information.
  - Re-size content, such as [images](image.md#page-top) or [charts](chart.md#page-top).

When designing an item,

- Use the grid list item as starting point and make sure that the content adapts responsively to a changing item width / height.
- Don’t use other list items. They aren’t responsive enough.
- Use responsive content. For example, use controls that wrap text and configure them accordingly.

<a id="usage-examples"></a>

## Examples

![Size S](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-list/media_1c6f4996ced4493fcb21eea14c8c8febd4853186c.png?width=750&format=png&optimize=medium)

*Size S*

![Size M](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-list/media_1da9102f6c2c8dcb3aeb8d538a6f12e3a60929157.png?width=750&format=png&optimize=medium)

*Size M*

![Size L](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/grid-list/media_18cdc690bfff6f0372a2e86778beccc117756042a.png?width=750&format=png&optimize=medium)

*Size L*

<a id="usage-properties"></a>

## Properties

<a id="usage-sapfgridlist"></a>

### sap.f.GridList

The following additional properties are available for the grid list:

- inset adds a margin on all sides of the grid list.
- headerText is a simple way to set the title for the grid list. However, this excludes the following:

  - A separate toolbar
  - Variant management
- headerDesign affects the appearance of the header if the theme supports it. Leave the default value as it is.
- footerText adds a small additional row below the table footer or last item. This row can contain text only. Don’t use this property.
- width defines the width of the whole grid list.
- includeItemInSelection uses a click on the whole item to select the corresponding item if the grid list is in a selection mode. This competes with other settings like “Navigation” or “Active” and therefore shouldn’t be used in combination with these two settings.
- enableBusyIndicator automatically shows a busy indicator while data is loaded. (In contrast to the busy property, where the application can control when the grid list is set to busy state)
- modeAnimationOn has no effect. Don’t use it.
- showSeparators has no effect. Don’t use it..
- swipeDirection has no effect. Don’t use it..
- rememberSelections should be set to “false” so that selections are reset or “forgotten” when the user applies, for example, a filter or sort to the table. Only change this behavior by setting the flag to “true” for exceptional cases.
- busy sets the grid list to a busy state. While in the busy state, the entire grid list can’t be used and items can’t be read due to an overlay.
- busyIndicatorDelay defines how long a busy state is shown after the grid list has been set to this state. Use the default value.
- visible shows the grid list (true) or hides it (false).
- tooltip provides a tooltip for the whole grid list. Don’t use it.

<a id="usage-sapfgridlistitem"></a>

### sap.f.GridListItem

The following additional properties are available for sap.m.ColumnListItem:

- selected allows an item to be selected programmatically.
- counter shows a number on the right side of an item. This is used to show the number of subitems, for example.
- Don’t use the busy property.
- Don’t the busyIndicatorDelay property.
- visible shows or hides the item.
- tooltip adds a tooltip to a whole item. The tooltip is only shown on mouse interaction. It won’t work on tablets or smartphones. Don’t use it.

<a id="usage-top-tips"></a>

## Top Tips

- Use the grid list only if the content is suitable for a rectangular format.
- Ensure that items can be identified.
- Keep your grid and your items responsive. Consider allowing cards of different sizes to avoid content truncation.
- In your card design, either mimic existing objects like business cards or follow the guidelines for [object cards](cards.md#usage-object-card).

<a id="usage-related-links"></a>

## Related Links

<a id="usage-elements-and-controls"></a>

#### Elements and Controls

- [List](list-overview.md#page-top) (guidelines)
- [Responsive Table](responsive-table.md#page-top) (guidelines)
- [Table Toolbar](table-bar.md#page-top) (guidelines)
- [View Settings Dialog](view-settings-dialog.md#page-top) (guidelines)
- [Variant Management](variant-management.md#page-top) (guidelines)
- [Footer Toolbar](footer-toolbar.md#page-top) (guidelines)

<a id="usage-implementation"></a>

#### Implementation

- [Grid List](https://ui5.sap.com/#/entity/sap.f.GridList) (SAPUI5 samples)
- [Grid List](https://ui5.sap.com/#/api/sap.f.GridList) (SAPUI5 API reference)
- [Grid List Item](https://ui5.sap.com/#/api/sap.f.GridListItem) (SAPUI5 API reference)

<a id="usage-visual-design"></a>

#### Visual Design

- [Grid List](https://wiki.one.int.sap/wiki/pages/viewpage.action?pageId=2698913704) (visual design specification)

<a id="usage-elements-and-controls-1"></a>

#### Elements and Controls

- [List](list-overview.md#page-top) (guidelines)
- [Responsive Table](responsive-table.md#page-top) (guidelines)
- [Table Toolbar](table-bar.md#page-top) (guidelines)
- [View Settings Dialog](view-settings-dialog.md#page-top) (guidelines)
- [Variant Management](variant-management.md#page-top) (guidelines)
- [Footer Toolbar](footer-toolbar.md#page-top) (guidelines)

<a id="usage-implementation-1"></a>

#### Implementation

- [Grid List](https://ui5.sap.com/#/entity/sap.f.GridList) (SAPUI5 samples)
- [Grid List](https://ui5.sap.com/#/api/sap.f.GridList) (SAPUI5 API reference)
- [Grid List Item](https://ui5.sap.com/#/api/sap.f.GridListItem) (SAPUI5 API reference)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/grid-list/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/grid-list": {"": "page-top", "grid-list": "page-top", "sapfgridlist": "page-sapfgridlist", "usage": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "use-the-grid-list-if": "usage-use-the-grid-list-if", "dont-use-the-grid-list-if": "usage-dont-use-the-grid-list-if", "components": "usage-components", "title-bar": "usage-title-bar", "filter-infobar-optional": "usage-filter-infobar-optional", "items": "usage-items", "highlighting-items": "usage-highlighting-items", "item-states": "usage-item-states", "more-button-optional": "usage-more-button-optional", "footer-optional": "usage-footer-optional", "behavior-and-interaction": "usage-behavior-and-interaction", "loading-items": "usage-loading-items", "scroll": "usage-scroll", "more-button": "usage-more-button", "drag-and-drop": "usage-drag-and-drop", "keyboard-navigation": "usage-keyboard-navigation", "selecting-items": "usage-selecting-items", "clickable-items": "usage-clickable-items", "actions": "usage-actions", "actions-on-single-items": "usage-actions-on-single-items", "delete": "usage-delete", "navigation": "usage-navigation", "edit": "usage-edit", "actions-on-multiple-items": "usage-actions-on-multiple-items", "errors-and-warnings": "usage-errors-and-warnings", "responsiveness": "usage-responsiveness", "predefined-layouts": "usage-predefined-layouts", "custom-grid": "usage-custom-grid", "examples": "usage-examples", "properties": "usage-properties", "sapfgridlistitem": "usage-sapfgridlistitem", "top-tips": "usage-top-tips", "related-links": "usage-related-links", "elements-and-controls": "usage-elements-and-controls", "implementation": "usage-implementation", "visual-design": "usage-visual-design", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/grid-list/usage": {"": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "use-the-grid-list-if": "usage-use-the-grid-list-if", "dont-use-the-grid-list-if": "usage-dont-use-the-grid-list-if", "components": "usage-components", "title-bar": "usage-title-bar", "filter-infobar-optional": "usage-filter-infobar-optional", "items": "usage-items", "highlighting-items": "usage-highlighting-items", "item-states": "usage-item-states", "more-button-optional": "usage-more-button-optional", "footer-optional": "usage-footer-optional", "behavior-and-interaction": "usage-behavior-and-interaction", "loading-items": "usage-loading-items", "scroll": "usage-scroll", "more-button": "usage-more-button", "drag-and-drop": "usage-drag-and-drop", "keyboard-navigation": "usage-keyboard-navigation", "selecting-items": "usage-selecting-items", "clickable-items": "usage-clickable-items", "actions": "usage-actions", "actions-on-single-items": "usage-actions-on-single-items", "delete": "usage-delete", "navigation": "usage-navigation", "edit": "usage-edit", "actions-on-multiple-items": "usage-actions-on-multiple-items", "errors-and-warnings": "usage-errors-and-warnings", "responsiveness": "usage-responsiveness", "predefined-layouts": "usage-predefined-layouts", "custom-grid": "usage-custom-grid", "examples": "usage-examples", "properties": "usage-properties", "sapfgridlist": "usage-sapfgridlist", "sapfgridlistitem": "usage-sapfgridlistitem", "top-tips": "usage-top-tips", "related-links": "usage-related-links", "elements-and-controls": "usage-elements-and-controls", "implementation": "usage-implementation", "visual-design": "usage-visual-design", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}} -->
