# Flexible Column Layout

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/flexible-column-layout-web-component)

The flexible column layout displays multiple responsive floorplans on a single page, adaptable to various screen sizes.

<a id="page-ui5-flexible-column-layout--v10"></a>

#### ui5-flexible-column-layout \| v1.0

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/flexible-column-layout-web-component/usage)

<a id="usage-intro"></a>

## Intro

The flexible column layout is a pattern for displaying multiple floorplans on a single page. The flexible column layout is not restricted to a specific floorplan, as long as it is responsive down to phone size.

[https://www.sap.com/design-system/live-examples/Flexible\_Column\_Layout/FlexibleColumnLayout\_LE\_Intro.html](https://www.sap.com/design-system/live-examples/Flexible_Column_Layout/FlexibleColumnLayout_LE_Intro.html)

*Flexible column layout – live example*

<a id="usage-when-to-use"></a>

## When to Use

Do

Use the flexible column layout:

- To create a list-detail or list-detail-detail layout, in which the user can drill down or navigate.

Don't

Don’t use the flexible column layout:

- To display additional content to enrich the main content. Use the [dynamic side content](../../ui-elements/dynamic-side-content-web-component.md#page-top) instead.
- To create a dashboard with context-independent pages.
- To open multiple instances of the same object type.
- To split a single object into multiple columns.
- To display only a small amount of information.

<a id="usage-anatomy"></a>

## Anatomy

1. **Columns:** Depending on the current layout and display size, the flexible column layout consists of one, two, or three horizontally-aligned columns. Each column contains content that is not provided by the flexible column layout itself.
2. **Layout Arrow:** The layout arrows allow users to expand the width of a given column and change the current layout.
3. **Actions (*Enter/Exit Full Screen, Close*):** The layout actions are always displayed as the last actions in the respective layout action section, in the last column (rightmost for left-to-right orientation). They never overflow and are always in the same order. The actions are not available for phone sizes, which display only a single column.

![Anatomy of the flexible column layout](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/flexible-column-layout-web-component/media_17e10ffe3c01247fac68fb9814973c016c1c26c7a.png?width=750&format=png&optimize=medium)

*Anatomy of the flexible column layout*

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

<a id="usage-expanding-the-column"></a>

### Expanding the Column

With the layout arrows, users can expand the width of a given column and change the current layout.\
The layout arrow points in the direction in which a column can be expanded.

<a id="usage-full-screen-mode"></a>

### Full Screen Mode

The :icon-full-screen*Enter Full Screen* button switches the rightmost column to full screen mode.\
The :icon-exitfullscreen Exit Full Screen button switches back to the multi-column view. This action is only available in full screen mode.

After switching a column to full screen mode, selecting the *Back* button also exits the full screen mode.

If the screen is in full screen mode, and the user navigates forward, the next column shows in full screen mode. If the user navigates backward, all screens show in full screen mode until the point where the user initially switched to full screen. If the user then clicks *Back* again, they return to the multi-column mode.

<a id="usage-closing-the-last-column"></a>

### Closing the Last Column

The :icon-decline*Close* button closes the last column. Back navigation doesn’t restore a column that was previously closed with the *Close* button .

If the last column was in full screen mode when it was closed, the second column is displayed full screen mode.

<a id="usage-vertical-size--scrolling"></a>

### Vertical Size / Scrolling

The height of each floorplan is defined by the screen size.

Each column inside the flexible column layout contains an independent floorplan with its own scrolling behavior. There is no scrollbar to scroll all columns simultaneously.

<a id="usage-minimized-third-column"></a>

### Minimized Third Column

When the user expands the first column in a 3-column layout, the third column is minimized. :icon-decline*Close*, :icon-full-screen*Enter Full Screen*, and layout arrow actions also appear on the right-hand border of the second column to allow the user to return to the original 3-column layout.

When the user clicks :icon-full-screen*Enter Full Screen*, the second column switches to full screen mode. The third column remains open (but not visible), and closes as soon as the user selects another item in the second column, or uses the :icon-decline*Close* action in the second column. If the user selects the same item in the second column, it opens in the same state as before it was minimized.

<a id="usage-selecting-a-different-item"></a>

### Selecting a Different Item

If the user selects a different item in the list-detail or list-detail-detail layout, the content of the details column changes to reflect the data of the newly selected item. If the item is selected in the first column, and the last column was open before the new item was selected, selecting the item closes the last column.

<a id="usage-deleting-an-item"></a>

### Deleting an Item

When an item is deleted, there are two options for handling the content of the details columns:

**Option 1:** Selecting the next item and changing the content in the details column. If the user deletes the last item, the previous item is selected.

**Option 2:** Not selecting an item and closing the other columns.

<a id="usage-behavior-on-filtering"></a>

### Behavior on Filtering

Filtering in one of the columns doesn’t affect the content in the other columns.

When a filter is applied, the results are shown in the same column. The content in the remaining columns doesn’t change, unless another item is selected.

<a id="usage-tabanchor-navigation"></a>

### Tab/Anchor Navigation

Tabs and anchors are used for navigation within an object or as a filter (for example, in object pages). They affect only the respective column and don’t close or change the content in the other columns.

<a id="usage-dialogs"></a>

### Dialogs

Dialogs triggered in one of the columns are centered over the entire screen.

<a id="usage-footer-toolbar"></a>

### Footer Toolbar

Each column of the flexible column layout can have its own footer toolbar. There is no overall footer toolbar that spans several columns.

[https://www.sap.com/design-system/live-examples/Flexible\_Column\_Layout/FlexibleColumnLayout\_LE\_Intro.html](https://www.sap.com/design-system/live-examples/Flexible_Column_Layout/FlexibleColumnLayout_LE_Intro.html)

<a id="usage-responsive-behavior"></a>

## Responsive Behavior

The flexible column layout is responsive. It changes its behavior in real time when the user resizes the screen. For any size, the default layout appears automatically.

<a id="usage-size-l-and-xl-screen-width--1024-px"></a>

#### Size L and XL (screen width \> 1024 px)

There are five different layouts: a full screen layout, a 2-column layout, and a 3-column layout.

<a id="usage-size-m-screen-width-between-600-px-and-1023-px"></a>

#### Size M (screen width between 600 px and 1023 px)

There are two different layouts: a full screen layout and a two 2-column layout.

For example, if the flexible column layout was initially loaded in size S and the user then navigates to the second column and changes the browser window to size M, the default 2-column layout for size M will show.

**Three columns in size M**

To offer a desktop-like experience in size M, the flexible column layout displays either the first and second or the second and third column. The user can switch between these views by using the layout arrow on the left or right side of the flexible column layout. This behavior is only intended for size M.

<a id="usage-size-s-screen-width--599-px"></a>

#### Size S (screen width \< 599 px)

Because of the limited width, there is no multi-column layout for small screens. Instead, the rightmost column is shown in full screen mode.

<a id="usage-related-links"></a>

## Related Links

<a id="usage-components-1"></a>

#### Components

- [List](../../ui-elements/list-web-component.md#page-top)
- [Dialog](../../ui-elements/dialog-web-component.md#page-top)
- [Toolbar](../../ui-elements/toolbar-web-component.md#page-top)

<a id="usage-implementation-1"></a>

#### Implementation

- [Flexible Column Layout](https://sap.github.io/ui5-webcomponents/components/fiori/FlexibleColumnLayout/)\
  (UI5 Web Components documentation)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/page-types/page-layouts/flexible-column-layout-web-component/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/page-types/page-layouts/flexible-column-layout-web-component": {"": "page-top", "flexible-column-layout": "page-top", "ui5-flexible-column-layout--v10": "page-ui5-flexible-column-layout--v10", "usage": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "behavior-and-interaction": "usage-behavior-and-interaction", "expanding-the-column": "usage-expanding-the-column", "full-screen-mode": "usage-full-screen-mode", "closing-the-last-column": "usage-closing-the-last-column", "vertical-size--scrolling": "usage-vertical-size--scrolling", "minimized-third-column": "usage-minimized-third-column", "selecting-a-different-item": "usage-selecting-a-different-item", "deleting-an-item": "usage-deleting-an-item", "behavior-on-filtering": "usage-behavior-on-filtering", "tabanchor-navigation": "usage-tabanchor-navigation", "dialogs": "usage-dialogs", "footer-toolbar": "usage-footer-toolbar", "responsive-behavior": "usage-responsive-behavior", "size-l-and-xl-screen-width--1024-px": "usage-size-l-and-xl-screen-width--1024-px", "size-m-screen-width-between-600-px-and-1023-px": "usage-size-m-screen-width-between-600-px-and-1023-px", "size-s-screen-width--599-px": "usage-size-s-screen-width--599-px", "related-links": "usage-related-links", "components-1": "usage-components-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/page-types/page-layouts/flexible-column-layout-web-component/usage": {"": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "behavior-and-interaction": "usage-behavior-and-interaction", "expanding-the-column": "usage-expanding-the-column", "full-screen-mode": "usage-full-screen-mode", "closing-the-last-column": "usage-closing-the-last-column", "vertical-size--scrolling": "usage-vertical-size--scrolling", "minimized-third-column": "usage-minimized-third-column", "selecting-a-different-item": "usage-selecting-a-different-item", "deleting-an-item": "usage-deleting-an-item", "behavior-on-filtering": "usage-behavior-on-filtering", "tabanchor-navigation": "usage-tabanchor-navigation", "dialogs": "usage-dialogs", "footer-toolbar": "usage-footer-toolbar", "responsive-behavior": "usage-responsive-behavior", "size-l-and-xl-screen-width--1024-px": "usage-size-l-and-xl-screen-width--1024-px", "size-m-screen-width-between-600-px-and-1023-px": "usage-size-m-screen-width-between-600-px-and-1023-px", "size-s-screen-width--599-px": "usage-size-s-screen-width--599-px", "related-links": "usage-related-links", "components-1": "usage-components-1", "implementation-1": "usage-implementation-1"}} -->
