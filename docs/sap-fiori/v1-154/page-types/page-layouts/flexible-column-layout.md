# Flexible Column Layout

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/flexible-column-layout)

The flexible column layout enables seamless navigation across multiple floorplans on a single page with resizable columns and various layout options.

<a id="page-sapfflexiblecolumnlayout"></a>

#### sap.f.FlexibleColumnLayout

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/flexible-column-layout/usage)

<a id="usage-intro"></a>

## Intro

The flexible column layout is a layout control that displays multiple floorplans on a single page. This allows faster and more fluid navigation between multiple floorplans than the usual page-by-page navigation. The flexible column layout offers different layouts with up to three columns (1, 2, 3). Users can freely resize the columns, switch between different layouts, and view the rightmost column in full screen mode.

![Flexible column layout \- Example with three columns](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/flexible-column-layout/media_1be0116a17f6906d6b170b0f48ddd63da33da9aac.jpg?width=750&format=jpg&optimize=medium)

*Flexible column layout \- Example with three columns*

The flexible column layout behaves responsively, which makes it suitable for both desktop and mobile devices. Depending on the available screen width, an optimized layout is loaded to ensure the best possible user experience on each device. The flexible column layout is a generic control. As a layout container, it does not provide any content itself.

The flexible column layout is already incorporated within [SAP Fiori elements](../../discover/frameworks/sap-fiori-elements/smart-templates.md#page-top).

<a id="usage-usage"></a>

## Usage

<a id="usage-use-the-flexible-column-layout-if"></a>

### Use the flexible column layout if:

- You want to create a list-detail or list-detail-detail layout, in which the user can drill down or navigate.

<a id="usage-do-not-use-the-flexible-column-layout-if"></a>

### Do not use the flexible column layout if:

- You want to build a workbench or tools layout. The flexible column layout is not meant to provide a main column with additional side columns on the left and/or right. If you want to display additional content to enrich the main content and to help users better perform their tasks, use the [dynamic side content](../../ui-elements/dynamic-side-content.md#page-top) instead.
- You want to create a dashboard with context-independent pages.
- You want to open multiple instances of the same object type. Use the [multi-instance handling floorplan](multi-instance-handling-floorplan.md#page-top) instead.
- You want to split a single object into multiple columns, or display only a small amount of information.
- You want to embed the [SAP Fiori launchpad](../../foundations/integration-and-services/sap-fiori-launchpad/launchpad.md#page-top) or [overview page](../floorplans/overview-page.md#page-top) into one of the columns.

<a id="usage-structure"></a>

## Structure

As with all layouts, the flexible column layout is embedded in the [shell bar](../../ui-elements/shell-bar.md#page-top) of the SAP Fiori launchpad. From the shell bar, users have access to the launchpad services, including the home page, search, settings, and help. Apps are embedded in the shell and have little influence over its features. The shell bar also provides the back navigation and the app title, including the navigation menu.

Depending on the current layout and display size, the flexible column layout consists of one, two, or three horizontally-aligned columns. Each column contains content that is not provided by the flexible column layout itself. The flexible column layout is not restricted to a specific floorplan, as long as the floorplan you use is responsive down to phone size. However, we recommend using the [dynamic page](dynamic-page-layout.md#page-top).

information

It is not possible to use the [SAP Fiori launchpad](../../foundations/integration-and-services/sap-fiori-launchpad/launchpad.md#page-top) or the [overview page](../floorplans/overview-page.md#page-top) in one of the columns.

<a id="usage-possible-layouts"></a>

### Possible Layouts

To give users a better overview, the flexible column layout offers different layouts with one, two, or three columns. Depending on the screen size, up to five alternative default layouts are available.

By default, the ratio is fixed:

- 33% : 66% or 66% : 33% for 2 columns
- 25% : 25% : 50%, 25% : 50% : 25%, or 50% : 25% : 25% for 3 columns

The user can also change the size of a column freely by dragging the splitter (for example, 15% : 85%).

information

<a id="usage-language-dependency"></a>

#### Language Dependency

For simplicity, this article assumes that the last column (the lowest drilldown level in the hierachy) is the rightmost column (left-to-right languages).

For right-to-left languages, however, the last column is the leftmost column.

![Flexible column layout \- Structure example (25% : 50% : 25%)](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/flexible-column-layout/media_11b352295ccfa1571d7f1f0bc84d71c09699b6e32.jpg?width=750&format=jpg&optimize=medium)

*Flexible column layout \- Structure example (25% : 50% : 25%)*

<a id="usage-size-l-and-xl-desktop"></a>

#### Size L and XL (Desktop)

There are five different default layouts in sizes L and XL: a full screen layout, as well as two different 2-column and 3-column layouts.

![Available layouts in sizes L and XL](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/flexible-column-layout/media_136779f200a13926ad75b10dfcc5e464de71a4d6d.jpg?width=750&format=jpg&optimize=medium)

*Available layouts in sizes L and XL*

<a id="usage-size-m-tablet"></a>

#### Size M (Tablet)

There are three different default layouts in size M: a full screen layout and two different 2-column layouts. There is no 3-column layout due to the limited width. However, you can still load 3 pages in size M. Instead of showing them all side-by-side, the user can switch between columns 1/2 and 2/3.

![Available layouts in size M](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/flexible-column-layout/media_1b241a7926f0126f69dd50cebca3739a18d58cb52.jpg?width=750&format=jpg&optimize=medium)

*Available layouts in size M*

<a id="usage-size-s-phone"></a>

#### Size S (Phone)

Because of the limited width, there is no multi-column layout for Size S. Instead, the rightmost column is shown in full screen mode.

![Available layout in size S](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/flexible-column-layout/media_16729e0cdfa3479936dfe1963fbaf02fe3769ff53.jpg?width=750&format=jpg&optimize=medium)

*Available layout in size S*

<a id="usage-components"></a>

## Components

The flexible column layout offers a few simple actions that allow users to adapt the current layout according to their needs.

**Note:** Some of the actions (illustrated by blue lines in the image below) recover the last state of the layout to which they refer. In other words, the result of the action depends on the previous state of the layout.

<a id="usage-layout-splitter"></a>

### Layout Splitter

The layout splitter is a control that allows users to freely resize the columns by dragging the splitter, thereby changing the layout. However, this action cannot be used to expand a column to full screen mode. There is a separate action for that purpose.

The layout splitter is next to the divider between the columns. If a column cannot be resized any further, the layout splitter is hidden.

<a id="usage-enter-full-screen-mode"></a>

### Enter Full Screen Mode

With the *Full Screen* icon :icon-full-screen, the user can switch the rightmost column to full screen mode. The action is located in the rightmost column, and is only offered if there is more than one column.

<a id="usage-exit-full-screen-mode"></a>

### Exit Full Screen Mode

By selecting the *Exit Full Screen* icon :icon-exitfullscreen, the user can exit the full screen and switch back to the multi-column (side-by-side) view. The action is only available while in full screen mode.

information

The actions are not available in size S, which only displays a single column.

<a id="usage-entering-and-exiting-full-screen-mode"></a>

#### Entering and Exiting Full Screen Mode

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/flexible-column-layout/media_1b8bfc12536bbb7c34c75ebfb10088d5f8e42eb58.jpg?width=750&format=jpg&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/flexible-column-layout/media_17d1f00bd0288356f804c396543e06b97c09c505c.jpg?width=750&format=jpg&optimize=medium)

<a id="usage-close"></a>

### Close

With the *Close* icon :icon-decline, the user can close the last (rightmost) column. If the user selects this action in the second column while the third column is minimized, both columns are closed. *Close* is also available in full screen mode, and in the second/third column for size S.

<a id="usage-close-action"></a>

#### Close Action

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/flexible-column-layout/media_1a531fd63f84a2571a00bedf9ba303421040594bf.jpg?width=750&format=jpg&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/flexible-column-layout/media_123fcd4b8240e0e0eb1e6dcee135037a60e857b73.jpg?width=750&format=jpg&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/flexible-column-layout/media_1e3ac447d13787d274e6a081a599c5b20d32bb5b8.jpg?width=750&format=jpg&optimize=medium)

information

The Close and Enter Full Screen / Exit Full Screen actions:

- Are only displayed in the third column (or in the second column if there is no third column, or if the third column is minimized).
- Are displayed as the last actions in the [layout action section](dynamic-page-layout.md) (or in the global actions toolbar if there is no layout action section in the floorplan). The layout action section is displayed to the right of the global actions on columns ≥1280 px wide, and in a separate line above the global actions on columns \<1280 px wide.
- Never move into the overflow.
- Are always shown side-by-side (*Enter Full Screen / Exit Full Screen* icon left, *Close* icon right).\
  Exception: There is no *Enter Full Screen* action in size S.

hint

The actions for entering and exiting full screen mode and closing columns are not provided automatically by the flexible column layout control, and need to be implemented manually. However, you can use the [semantic page](semantic-page.md#page-top), which supports these actions for freestyle applications (only available with the [dynamic page](dynamic-page-layout.md#page-top)).

<a id="usage-navigation"></a>

### Navigation

In addition to the actions specific to the flexible column layout, the user can also use the forward and backward navigation to navigate through the flexible column layout. Drilling in or navigating forward opens a new column, while *Back* closes a column or exits the full screen mode (depending on what the last action was).\
Please note: *Back* does not restore layout changes (such as switching from 33% : 67% to 67% : 33%). It also doesn’t reopen columns that were closed previously using the *Close* button ( :icon-decline).

Because the flexible column layout only supports a maximum of 3 columns, any follow-on pages are loaded in full screen mode. These pages do not contain *Close* or *Enter Full Screen* / *Exit Full Screen* actions.

By default, the width is initially 33% for the second column and 25% for the third column. You can also set the width of the second column to 67%, or the third to 50% **if your use case requires it**.

hint

To implement the navigation/routing, you can use the SemanticHelper class, which provides predefined behavior to simplify the implementation.

<a id="usage-forward-navigation"></a>

#### Forward Navigation

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/flexible-column-layout/media_1650844116bc5e25f3f92b819502f2e6410961b81.jpg?width=750&format=jpg&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/flexible-column-layout/media_1a5a025f3639984f5f31d4206f6576448c074497c.jpg?width=750&format=jpg&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/flexible-column-layout/media_1fef565bc297953dd2110f15169e85c1ddc08330d.jpg?width=750&format=jpg&optimize=medium)

<a id="usage-backward-navigation"></a>

#### Backward Navigation

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/flexible-column-layout/media_19735a563aa04e2c6bd5d92618664b721dbf38d9a.jpg?width=750&format=jpg&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/flexible-column-layout/media_174acdcbc70edeb68e3710e8f52a3bb5c6fa9afbb.jpg?width=750&format=jpg&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/flexible-column-layout/media_1d1ce1dd4a2409655e57ed3e33708b0e520e6d2d0.jpg?width=750&format=jpg&optimize=medium)

<a id="usage-responsiveness"></a>

## Responsiveness

The flexible column layout changes its behavior for sizes XL, L, M and S in real time whenever the user resizes the screen.

If no previous state has been saved, ensure that the default layout appears automatically. For example, if the flexible column layout was initially loaded in size S and then, the user navigates to the second column and changes the browser window to size M, the default 2-column layout for size M (67% : 33%) should be shown.

![Responsiveness of the flexible column layout](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/flexible-column-layout/media_1d2a3ac08a5915496b64d21d5e71d32ff8625c86a.jpg?width=750&format=jpg&optimize=medium)

*Responsiveness of the flexible column layout*

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

<a id="usage-dialogs"></a>

### Dialogs

Dialogs triggered in one of the columns are centered over the entire screen.

Do

![Center dialogs triggered in a column](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/flexible-column-layout/media_11679ee480250f7781a9b347ec87c50e29f74ed3c.jpg?width=750&format=jpg&optimize=medium)

*Center dialogs triggered in a column*

Don't

![Do not right-align dialogs triggered in a column](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/flexible-column-layout/media_1680b2cf2faacba0318d77452da3596e8bb8ff5b5.jpg?width=750&format=jpg&optimize=medium)

*Do not right-align dialogs triggered in a column*

<a id="usage-vertical-size--scrolling"></a>

### Vertical Size / Scrolling

Each column inside the flexible column layout contains an independent floorplan with its own scrolling behavior. There is no “all-encompassing” scrollbar which scrolls all columns simultaneously. The height of each floorplan is defined by the screen size.

Do

![Give each column its own scrollbar](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/flexible-column-layout/media_17c0c6aa1c6afbab470b90db8e266921476edfa2c.jpg?width=750&format=jpg&optimize=medium)

*Give each column its own scrollbar*

Don't

![There is no universal scrollbar for all columns](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/flexible-column-layout/media_13b19cf843508524d77dfebdbeca386c5466b4c03.jpg?width=750&format=jpg&optimize=medium)

*There is no universal scrollbar for all columns*

<a id="usage-scroll-position"></a>

### Scroll Position

During column resizing, the navigated item in the list column may no longer be in the visible screen area. In such cases, we recommend setting the scroll position to the item currently open in the details column (“navigated” item). This allows the user to see at a glance which item from the list or table is being displayed in the details column.

hint

To get the right scroll position, you can use the “columnResize” event. For more information, see the [API reference](https://openui5nightly.hana.ondemand.com/api/sap.f.FlexibleColumnLayout#events).

<a id="usage-two-columns-list-detail-mode"></a>

### Two Columns (List-Detail Mode)

By default, the flexible column layout starts off with one column. The user opens new columns by navigating forward. You can also use just two columns **if your use case requires it**. Do not start your application with three columns. Too much information at the beginning can confuse users.

**Note:**

- If you start with two columns, make sure that size S shows the first column. Otherwise, users see the second column first, which might be confusing. (Showing the second column is the normal responsive behavior of the flexible column layout, which always shows the last column in size S.)
- Even if you start with two columns, offer the layout splitter and the *Close* action in the second column.

![Examples: Starting with two columns (sizes L and XL)](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/flexible-column-layout/media_1e9f10bd46a9d7ddde04f23f9a885de0ed1072d41.jpg?width=750&format=jpg&optimize=medium)

*Examples: Starting with two columns (sizes L and XL)*

<a id="usage-titles--breadcrumbs--up-and-down-arrows"></a>

### Titles / Breadcrumbs / Up and Down Arrows

If more than one column is visible, show the application title in the [shell bar](../../ui-elements/shell-bar.md#page-top). If the user switches to full screen mode, show the page title. Also show the page title for size S, where only one column is visible.

If multiple columns are visible, hide the breadcrumbs and up/down arrows.

![Application title in the shell bar](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/flexible-column-layout/media_1d88adf00070cc7e2641c4330294bc1a160b91198.jpg?width=750&format=jpg&optimize=medium)

*Application title in the shell bar*

![Page title in the shell bar](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/flexible-column-layout/media_13aca60387e274557470d5b18be5909eba00c6766.jpg?width=750&format=jpg&optimize=medium)

*Page title in the shell bar*

<a id="usage-bookmarks"></a>

### Bookmarks

Every layout inside the flexible column layout can be bookmarked. For example, if the user bookmarks a 3-column layout set to 25% : 50% : 25%, load this layout when the user opens the bookmark.

<a id="usage-minimized-third-column"></a>

### Minimized Third Column

When the user expands the first column in a 3-column layout, the third column is minimized. *Close*, *Enter Full Screen*, and layout splitter actions also appear on the right-hand border of the second column to allow the user to return to the original 3-column layout.

**Close:** The second and third (minimized) columns close. A [dialog](../../ui-elements/dialog.md#page-top) can appear to warn the user about any unsaved data in the third column.

**Full screen:** When the user clicks the *Enter Full Screen* icon, the second column switches to full screen mode. The third column remains open (but not visible), and closes as soon as the user selects another item in the second column, or uses the *Close* action in the second column. If the user selects the same item in the second column, it opens in the same state as before it was minimized.

![Example of a minimized third column (33% : 67%)](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/flexible-column-layout/media_111cfabffe9635b4635eefb2ebed0098db2b86bbb.jpg?width=750&format=jpg&optimize=medium)

*Example of a minimized third column (33% : 67%)*

**Layout splitter**: When the third column is minimized, the second splitter is only available when the second column is bigger than the first column (by default 33% : 67%). Otherwise, the second splitter is hidden.

![Example of a second splitter interaction](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/flexible-column-layout/media_1e791d19a39a1a477d9262aa3f0410444a6e828f3.jpg?width=750&format=jpg&optimize=medium)

*Example of a second splitter interaction*

<a id="usage-using-close-in-combination-with-back-navigation"></a>

### Using *Close* in Combination with Back Navigation

The back navigation must not restore a column that was previously closed with the *Close* icon :icon-decline.

Example: The user closes the third column by clicking the *Close* icon :icon-decline in the upper-right corner. If the user then navigates back (UI or browser), the second column closes.

![Using 'Close' in combination with back navigation](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/flexible-column-layout/media_12552024a2b931d00d0d27077c072c777de4d230e.jpg?width=750&format=jpg&optimize=medium)

*Using 'Close' in combination with back navigation*

<a id="usage-columns-in-size-m"></a>

### 3 Columns in Size M

To offer a desktop-like experience in size M, the flexible column layout displays either the *first and second* or the *second and third* columns. The user can switch between these views by dragging the layout splitter to the left or right side of the flexible column layout. **Note:** This behavior is only intended for size M. Do not use it for sizes L or XL.

![3-column interaction in size M](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/flexible-column-layout/media_17927acb47af818e30750480bc3d2f1c80aa9613c.jpg?width=750&format=jpg&optimize=medium)

*3-column interaction in size M*

<a id="usage-letterboxing"></a>

### Letterboxing

Do not use [letterboxing](letter-boxing.md#page-top) in combination with the flexible column layout, as it will reduce the size of the usable screen area.

Do

![Proper use of usable screen area](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/flexible-column-layout/media_1de7a944a0fa3c56b525b144dda8167ccd2b31465.jpg?width=750&format=jpg&optimize=medium)

*Proper use of usable screen area*

Don't

![Improper use of usable screen area with letterboxing](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/flexible-column-layout/media_17c5b2083e42173e0a8395b51d27ef49e3e5a82db.jpg?width=750&format=jpg&optimize=medium)

*Improper use of usable screen area with letterboxing*

<a id="usage-full-screen-navigation"></a>

### Full Screen Navigation

After switching a column to full screen mode, selecting the *Back* icon exits the full screen mode.

If the screen is in full screen mode, and the user navigates forward, also show the next column in full screen mode. If the user navigates backward, go back in full screen mode until the point where the user initially switched to full screen. If the user then clicks *Back* again, return to the multi-column mode.

![Using full screen mode in combination with navigation](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/flexible-column-layout/media_1d67e38931efbb28f02e399025a3292ad78104a41.jpg?width=750&format=jpg&optimize=medium)

*Using full screen mode in combination with navigation*

<a id="usage-footer-toolbar"></a>

### Footer Toolbar

Each column of the flexible column layout can have its own footer toolbar. There is no overall footer toolbar that spans several columns.

Do

![Give each column its own footer toolbar](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/flexible-column-layout/media_1934cbaf4cb12034694fb3f060448980f79e90e9c.jpg?width=750&format=jpg&optimize=medium)

*Give each column its own footer toolbar*

Don't

![There is no overall footer toolbar spanning several columns](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/flexible-column-layout/media_1589ddb9902d46dc9c0baf0e4bb3659c92c5c700d.jpg?width=750&format=jpg&optimize=medium)

*There is no overall footer toolbar spanning several columns*

<a id="usage-overlapping-header"></a>

### Overlapping Header

The flexible column layout can display multiple floorplans side-by-side. However, it is not designed for splitting a single floorplan into several columns. As a result, there is no overall header that spans several columns. If you need to show additional content within a floorplan, use the [dynamic side content](../../ui-elements/dynamic-side-content.md#page-top).

Do

![Each column has its own header](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/flexible-column-layout/media_175f3b8d82c00eef13a3f33515bdcd5eaf4151225.jpg?width=750&format=jpg&optimize=medium)

*Each column has its own header*

Don't

![There is no overall header](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/flexible-column-layout/media_15739d5a39634de77435189745865c535038c2368.jpg?width=750&format=jpg&optimize=medium)

*There is no overall header*

<a id="usage-empty-details-column"></a>

### Empty Details Column

Do not display an empty details column when using the flexible column layout. For example, if no items have been selected in the second column, do not show an empty third column.

Do

![If no items are selected in the 2nd column, show only 2 columns](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/flexible-column-layout/media_104db29b8436a9f338f92ccc410b4673b5d78648b.jpg?width=750&format=jpg&optimize=medium)

*If no items are selected in the 2nd column, show only 2 columns*

Don't

![Do not show an empty 3rd column](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/flexible-column-layout/media_1e69925bc959e747670f8439744ab17efb969ec82.jpg?width=750&format=jpg&optimize=medium)

*Do not show an empty 3rd column*

<a id="usage-usage-with-one-or-several-initial-full-screen-pages"></a>

### Usage With One or Several Initial Full Screen Pages

Some use cases require starting an application with one or more full screen pages. You can do this by using the first column of the flexible column layout in full screen mode. This allows you to show one or several initial full screen pages with different content. Because of technical constraints, you must always use the flexible column layout to show this initial content.

![Using the flexible column layout with initial full screen pages](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/flexible-column-layout/media_147effe97630386740176bf7b0afee1bf54f8721c.jpg?width=750&format=jpg&optimize=medium)

*Using the flexible column layout with initial full screen pages*

<a id="usage-content-padding-inside-columns"></a>

### Content Padding Inside Columns

The flexible column layout doesn’t provide additional paddings around the content area. Since some controls have different internal paddings, please ensure that they are aligned correctly.

hint

If you are using the [dynamic page](dynamic-page-layout.md#page-top) inside the flexible column layout, you can use the class sapFDynamicPageAlignContent to overcome misalignment issues.

<a id="usage-navigation-indicator"></a>

### Navigation Indicator

It is important for users to be able to scan through the list and quickly identify the item for which the details are being shown in the second or third column. This is especially important for large lists. For this case, you can enable a “navigated” indicator for tables and lists to mark the item that was last opened.

If there are several tables/lists on one page, ensure that the indicator shows only for the last navigated item. There should never be two navigation indicators on one page.

![Navigation indicator and list without actions](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/flexible-column-layout/media_117079c628b83a31c9e2d6e657a73d404d1d94f4b.jpg?width=750&format=jpg&optimize=medium)

*Navigation indicator and list without actions*

![Navigation indicator and list with single selection](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/flexible-column-layout/media_1437675fde10db81f1acac784c8d922aaf9900132.jpg?width=750&format=jpg&optimize=medium)

*Navigation indicator and list with single selection*

![Navigation indicator and list with multiple selection](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/flexible-column-layout/media_1f833c89202be04f80634b6505e6a90f4f2f32927.jpg?width=750&format=jpg&optimize=medium)

*Navigation indicator and list with multiple selection*

<a id="usage-content-interaction"></a>

### Content Interaction

<a id="usage-selecting-a-different-item"></a>

#### Selecting a Different Item

If the user selects a different item in the list-detail or list-detail-detail layout, the content of the details column changes to reflect the data of the newly selected item. If the item is selected in the first column, and the last column was open before the new item was selected, selecting the item closes the last column.

![Selecting a different item](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/flexible-column-layout/media_173ea6c008d9dbfc8353ed880740ef201f23cf63c.jpg?width=750&format=jpg&optimize=medium)

*Selecting a different item*

<a id="usage-deleting-an-item"></a>

#### Deleting an Item

When an item is deleted, there are two options for handling the content of the details columns:

- Select the next item and change the content in the details column.\
  If the user deletes the last item, you can opt to either select the previous item or close the details column(s). If the user deletes all the objects, always close all columns, since there is no content to display.
- Do not select an item and close the other columns.

![Deleting and selecting the next item](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/flexible-column-layout/media_1fff2013c3431c705b173491fe6db6834b2d34081.jpg?width=750&format=jpg&optimize=medium)

*Deleting and selecting the next item*

![Deleting and closing the other columns](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/flexible-column-layout/media_193c9287ebb7831d063ef2923510213efb96a137c.jpg?width=750&format=jpg&optimize=medium)

*Deleting and closing the other columns*

<a id="usage-behavior-on-filtering"></a>

#### Behavior on Filtering

Filtering in one of the columns does not affect the content in the other columns.

Once a filter is applied, the results are shown in the same column. The content in the remaining columns does not change, unless another item is selected.

![Filtering does not affect the other columns](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/flexible-column-layout/media_1c83276b46f6c7dffe3013bfac085e791b9fcf038.jpg?width=750&format=jpg&optimize=medium)

*Filtering does not affect the other columns*

<a id="usage-tabanchor-navigation"></a>

#### Tab/Anchor Navigation

Tabs and anchors are used for navigation within an object or as a filter (for example, in object pages). They affect only the respective column and do not close or change the content in the other columns.

![Tab/anchor navigation does not affect the other columns](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/flexible-column-layout/media_148a336ab62c8e62e16888b041aeff4f3f5b03119.jpg?width=750&format=jpg&optimize=medium)

*Tab/anchor navigation does not affect the other columns*

<a id="usage-sap-fiori-elements"></a>

## SAP Fiori Elements

The flexible column layout is available in [SAP Fiori elements](../../discover/frameworks/sap-fiori-elements/smart-templates.md#page-top) for scenarios that use [draft handling](../../foundations/best-practices/global-patterns/object-handling/draft-handling.md#page-top). **If you use draft handling, we strongly recommend using the SAP Fiori elements implementation, wherever possible**. The implementation already includes the navigation and routing behavior, as well as the *Close* and *Full Screen* actions, for example. Starting the application with two columns is also supported by SAP Fiori elements.

<a id="usage-related-links"></a>

## Related Links

<a id="usage-guidelines-1"></a>

#### Guidelines

**SAP Fiori Elements**

- [Introduction to SAP Fiori Elements](../../discover/frameworks/sap-fiori-elements/smart-templates.md#page-top)

<a id="usage-implementation-1"></a>

#### Implementation

**SAPUI5**

- [Flexible Column Layout](https://sapui5nightly.int.sap.eu2.hana.ondemand.com/#/entity/sap.f.FlexibleColumnLayout) (samples)
- [Flexible Column Layout](https://sapui5nightly.int.sap.eu2.hana.ondemand.com/#/api/sap.f.FlexibleColumnLayout) (API reference)
- [Flexible Column Layout – Semantic Helper](https://sapui5nightly.int.sap.eu2.hana.ondemand.com/#/api/sap.f.FlexibleColumnLayoutSemanticHelper) (API reference)
- [Flexible Column Layout Semantic Helper](https://sapui5nightly.int.sap.eu2.hana.ondemand.com/#/topic/623b01e57b2349e0888d9dc16020b135) (SAPUI5 documentation)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/page-types/page-layouts/flexible-column-layout/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/page-types/page-layouts/flexible-column-layout": {"": "page-top", "flexible-column-layout": "page-top", "sapfflexiblecolumnlayout": "page-sapfflexiblecolumnlayout", "usage": "tab-usage", "intro": "usage-intro", "use-the-flexible-column-layout-if": "usage-use-the-flexible-column-layout-if", "do-not-use-the-flexible-column-layout-if": "usage-do-not-use-the-flexible-column-layout-if", "structure": "usage-structure", "possible-layouts": "usage-possible-layouts", "language-dependency": "usage-language-dependency", "size-l-and-xl-desktop": "usage-size-l-and-xl-desktop", "size-m-tablet": "usage-size-m-tablet", "size-s-phone": "usage-size-s-phone", "components": "usage-components", "layout-splitter": "usage-layout-splitter", "enter-full-screen-mode": "usage-enter-full-screen-mode", "exit-full-screen-mode": "usage-exit-full-screen-mode", "entering-and-exiting-full-screen-mode": "usage-entering-and-exiting-full-screen-mode", "close": "usage-close", "close-action": "usage-close-action", "navigation": "usage-navigation", "forward-navigation": "usage-forward-navigation", "backward-navigation": "usage-backward-navigation", "responsiveness": "usage-responsiveness", "behavior-and-interaction": "usage-behavior-and-interaction", "dialogs": "usage-dialogs", "vertical-size--scrolling": "usage-vertical-size--scrolling", "scroll-position": "usage-scroll-position", "two-columns-list-detail-mode": "usage-two-columns-list-detail-mode", "titles--breadcrumbs--up-and-down-arrows": "usage-titles--breadcrumbs--up-and-down-arrows", "bookmarks": "usage-bookmarks", "minimized-third-column": "usage-minimized-third-column", "using-close-in-combination-with-back-navigation": "usage-using-close-in-combination-with-back-navigation", "columns-in-size-m": "usage-columns-in-size-m", "letterboxing": "usage-letterboxing", "full-screen-navigation": "usage-full-screen-navigation", "footer-toolbar": "usage-footer-toolbar", "overlapping-header": "usage-overlapping-header", "empty-details-column": "usage-empty-details-column", "usage-with-one-or-several-initial-full-screen-pages": "usage-usage-with-one-or-several-initial-full-screen-pages", "content-padding-inside-columns": "usage-content-padding-inside-columns", "navigation-indicator": "usage-navigation-indicator", "content-interaction": "usage-content-interaction", "selecting-a-different-item": "usage-selecting-a-different-item", "deleting-an-item": "usage-deleting-an-item", "behavior-on-filtering": "usage-behavior-on-filtering", "tabanchor-navigation": "usage-tabanchor-navigation", "sap-fiori-elements": "usage-sap-fiori-elements", "related-links": "usage-related-links", "guidelines-1": "usage-guidelines-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/page-types/page-layouts/flexible-column-layout/usage": {"": "tab-usage", "intro": "usage-intro", "usage": "usage-usage", "use-the-flexible-column-layout-if": "usage-use-the-flexible-column-layout-if", "do-not-use-the-flexible-column-layout-if": "usage-do-not-use-the-flexible-column-layout-if", "structure": "usage-structure", "possible-layouts": "usage-possible-layouts", "language-dependency": "usage-language-dependency", "size-l-and-xl-desktop": "usage-size-l-and-xl-desktop", "size-m-tablet": "usage-size-m-tablet", "size-s-phone": "usage-size-s-phone", "components": "usage-components", "layout-splitter": "usage-layout-splitter", "enter-full-screen-mode": "usage-enter-full-screen-mode", "exit-full-screen-mode": "usage-exit-full-screen-mode", "entering-and-exiting-full-screen-mode": "usage-entering-and-exiting-full-screen-mode", "close": "usage-close", "close-action": "usage-close-action", "navigation": "usage-navigation", "forward-navigation": "usage-forward-navigation", "backward-navigation": "usage-backward-navigation", "responsiveness": "usage-responsiveness", "behavior-and-interaction": "usage-behavior-and-interaction", "dialogs": "usage-dialogs", "vertical-size--scrolling": "usage-vertical-size--scrolling", "scroll-position": "usage-scroll-position", "two-columns-list-detail-mode": "usage-two-columns-list-detail-mode", "titles--breadcrumbs--up-and-down-arrows": "usage-titles--breadcrumbs--up-and-down-arrows", "bookmarks": "usage-bookmarks", "minimized-third-column": "usage-minimized-third-column", "using-close-in-combination-with-back-navigation": "usage-using-close-in-combination-with-back-navigation", "columns-in-size-m": "usage-columns-in-size-m", "letterboxing": "usage-letterboxing", "full-screen-navigation": "usage-full-screen-navigation", "footer-toolbar": "usage-footer-toolbar", "overlapping-header": "usage-overlapping-header", "empty-details-column": "usage-empty-details-column", "usage-with-one-or-several-initial-full-screen-pages": "usage-usage-with-one-or-several-initial-full-screen-pages", "content-padding-inside-columns": "usage-content-padding-inside-columns", "navigation-indicator": "usage-navigation-indicator", "content-interaction": "usage-content-interaction", "selecting-a-different-item": "usage-selecting-a-different-item", "deleting-an-item": "usage-deleting-an-item", "behavior-on-filtering": "usage-behavior-on-filtering", "tabanchor-navigation": "usage-tabanchor-navigation", "sap-fiori-elements": "usage-sap-fiori-elements", "related-links": "usage-related-links", "guidelines-1": "usage-guidelines-1", "implementation-1": "usage-implementation-1"}} -->
