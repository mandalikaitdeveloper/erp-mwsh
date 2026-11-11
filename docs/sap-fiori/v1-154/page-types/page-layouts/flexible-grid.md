# Flexible Grid

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/flexible-grid)

The flexible grid control enables responsive layouts with customizable columns and rows for optimal display on both desktop and mobile devices.

<a id="page-sapuilayoutcssgridcssgrid"></a>

#### sap.ui.layout.cssgrid.CSSGrid

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/flexible-grid/usage)

<a id="usage-intro"></a>

## Intro

The flexible grid control allows you to divide a layout into multiple columns and rows in which you can place UI elements. You can also customize the grid by aligning and arranging your elements to suit your content.

Since the flexible grid behaves responsively, it is suitable for both desktop and mobile devices. Depending on the available screen width, an optimized layout is loaded to ensure the best possible user experience on each device.

![Example of a flexible grid layout](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/flexible-grid/media_1aa1ad1f3fccb9dbb40debc7533de84f2611f4835.png?width=750&format=png&optimize=medium)

*Example of a flexible grid layout*

information

Flexible grid uses the properties of the CSS grid. For more information, see the [CSS Grid Layout](https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_Grid_Layout) on the Mozilla Developer Network.

The grid is not fully supported by all browser platforms. It doesn’t work with Internet Explorer 11\.

<a id="usage-when-to-use"></a>

## When to Use

The flexible grid can be used as an underlying layer for different types of page layouts, much like a template. You place elements such as cards or other SAP Fiori UI elements in the grid. This layout approach helps maintain one coherent experience within a page or across several pages.

Keep in mind that the elements placed in your grid are empty containers. Therefore, your grid layout is invisible until there is content in them to display.

![Flexible grid with examples of cell areas](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/flexible-grid/media_19ac27e379be2b85bc84c46e590f579eb97d12774.png?width=750&format=png&optimize=medium)

*Flexible grid with examples of cell areas*

![Flexible grid with examples of Fiori UI elements placed in cell areas](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/flexible-grid/media_191185f744caf712ce0508598964769028052a160.png?width=750&format=png&optimize=medium)

*Flexible grid with examples of Fiori UI elements placed in cell areas*

The flexible grid can be used within different types of pages, such as the [home page](../../foundations/integration-and-services/sap-fiori-launchpad/home-page.md#page-top) or other pages of an application. For an overview of the application page types, see the [Explore page](../../ui-elements.md#page-top).

You can determine how you want to use the available space in your grid and how the content flows by adding breakpoints.

Some features and behaviors are configurable to enable the flexible grid for a variety of use cases.

![Flexible grid with example of space and content flow](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/flexible-grid/media_13f591f59f16a8d4169e6e89353b17735648754a7.png?width=750&format=png&optimize=medium)

*Flexible grid with example of space and content flow*

![Flexible grid with example of space and content flow](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/flexible-grid/media_1d471838275090da722bd9ec7e91732e452a0d490.png?width=750&format=png&optimize=medium)

*Flexible grid with example of space and content flow*

<a id="usage-use-the-flexible-grid-if"></a>

### Use the flexible grid if:

- You want to display your content in columns and rows so that it adapts flexibly to changes in the screen size.
- You want to display your content in full-page layouts so that your content flows but stays aligned and spaced out evenly.
- The focus of your layout is on flexibility and responsiveness, not on constraining the content to grid cells.
- You want to include explicit or nested grid elements to have your elements or content adapt to any row or column size and to any breakpoints.
- You want to have only one implementation for all devices.
- You want to embed elements from another page into one of the columns.

<a id="usage-do-not-use-the-flexible-grid-if"></a>

### Do not use the flexible grid if:

- Your content is not appropriate for a card-like format, or for simple forms. For example, do not use the flexible grid for displaying a list or table that a user can edit or that needs to show a large number of items. Use a [grid table](../../ui-elements/grid-table.md#page-top) instead.
- You want to manage complex content, such as datasets that need to be extensively sorted, grouped, filtered, or edited. In this case, use a [grid table](../../ui-elements/grid-table.md#page-top) instead.
- You want to display a set of items on a grid. Consider using the [grid list](../../ui-elements/grid-list.md#page-top) instead.
- Your layout needs to be defined only by columns or only by rows, *not* both. Use a [flex box](https://sapui5.hana.ondemand.com/#/api/sap.m.FlexBox) instead.

<a id="usage-components"></a>

## Components

\<div\> \<div\>\</div\> \<div\>\</div\> \</div\> \<div\> \<div\>\[A\]{color\=pink-8} Column\</div\> \<div\>Elements can be placed in columns so they align horizontally in the layout.\</div\> \</div\> \<div\> \<div\>\[B Row\]{color\=pink-8}\</div\> \<div\>Elements can be placed in rows so they align vertically in the layout.\</div\> \</div\> \<div\> \<div\>\[C Gutter – Column\]{color\=pink-8}\</div\> \<div\>The gutters define the spacing between cells (space between columns).\</div\> \</div\> \<div\> \<div\>\[D Gutter – row\]{color\=pink-8}\</div\> \<div\>The gutters define the spacing between cells (space between rows).\</div\> \</div\> \<div\> \<div\>\[E Margin – left\]{color\=pink-8}\</div\> \<div\>The margins define the outer spacing of the grid layout (left, right, top, bottom).\</div\> \</div\> \<div\> \<div\>\[F Margin – bottom\]{color\=pink-8}\</div\> \<div\>\</div\> \</div\> \<div\> \<div\>\[G Margin – right\]{color\=pink-8}\</div\> \<div\>\</div\> \</div\> \<div\> \<div\>\[H Margin – top\]{color\=pink-8}\</div\> \<div\>\</div\> \</div\> \<div\> \<div\>\[I Cell\]{color\=pink-8}\</div\> \<div\>The cell is the smallest feature of the flexible grid. It is conceptually much like a table cell, and elements can be placed in a cell (or combination of cells) and aligned in columns and rows. The size of a cell depends on the width of a column and the height of a row. The width may differ from the height.\</div\> \</div\> \<div\> \<div\>\[J Cell area\]{color\=pink-8}\</div\> \<div\>In this example, the elements are placed or mapped to 2 cells (aligned horizontally) and 2 cells (aligned vertically).\</div\> \</div\>

<a id="usage-flexible-grid-elements"></a>

### Flexible Grid Elements

You can place elements (SAP Fiori controls) in the flexible grid and then define the size of the elements by how they are laid out in the grid.

The order in which you add the elements determines how they appear in the layout.

![Flexible grid elements with 9 columns and 5 rows](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/flexible-grid/media_190bb9d930a53ee0f01c8c61eeb68143515c6c53c.png?width=750&format=png&optimize=medium)

*Flexible grid elements with 9 columns and 5 rows*

![Flexible grid elements with 9 columns and 5 rows](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/flexible-grid/media_154bd275079f4a75a90eb9565bdc6d88102191e3a.png?width=750&format=png&optimize=medium)

*Flexible grid elements with 9 columns and 5 rows*

<a id="usage-placement-and-nesting"></a>

### Placement and Nesting

The grid layout can be used as a standalone, or inside other layout containers such as another page, a header, or a dialog.

The grid layout supports nesting, which allows you to place a flexible grid layout inside a grid element.

![Flexible grid with a nested grid](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/flexible-grid/media_14c7108febf572d97de90799552ecce61cffde2bb.png?width=750&format=png&optimize=medium)

*Flexible grid with a nested grid*

![Flexible grid with a nested grid](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/flexible-grid/media_1ccd31ef1a8f4c8828868e481de1b617957e13ef4.png?width=750&format=png&optimize=medium)

*Flexible grid with a nested grid*

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

<a id="usage-layout-flexibility"></a>

### Layout Flexibility

You can use the flexible grid to define a layout for more than one page. This means you don’t need to define a template for each page.

<a id="usage-size-of-elements-in-a-flexible-grid"></a>

### Size of Elements in a Flexible Grid

Depending on the use case, you can assign specific sizes to a grid element to ensure that the content in the grid layout is displayed correctly.

**Minimum and maximum size**

If necessary, you can apply a minimum and/or maximum size to a grid element. For example, if the minimum width for a grid element is three columns, the space used by the element will never be less than three columns, even when the layout is resized.

Grid elements can also have a combination of specified minimum and maximum sizes (such as a range of sizes). However, you can only use whole (not half) columns or rows when referencing a size unit (for example, 2×3, 4×4).

Note: Keep in mind that the number of columns for a grid element should never be less than the minimum number of columns of the flexible grid layout in its smallest form factor.

**Full-width elements**

Grid elements can be defined to span the full width of the grid (using all the columns) for one or several rows in the grid layout.

![Flexible grid and example of column widths](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/flexible-grid/media_1322c977781fd50ff962489c03afb9950fe565b8e.png?width=750&format=png&optimize=medium)

*Flexible grid and example of column widths*

![Flexible grid and example of column widths](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/flexible-grid/media_12c1a3a0c9439c1d64dd5c372d4e0ebe8c38e7666.png?width=750&format=png&optimize=medium)

*Flexible grid and example of column widths*

<a id="usage-defining-how-the-content-fills-the-space"></a>

### Defining How the Content Fills the Space

You can define how the content fills the space of grid elements by adjusting the content to the height of the row. This can affect visual balance and consistency in the overall flexible grid layout. You can also choose to constrain content to the height of the elements (with a card control, for example).

Conversely, if the content doesn’t fill up all the space of the layout elements, you can include areas of white space (or empty space) to have “breathing” room in your layout.

**Defining columns**

Always use the full width of the layout elements, so that the content spans across the full width of the page or the width of the column.

**Defining rows**

When placing grid elements in rows, we recommend adding some white space (breathing space) between rows, especially if the content displayed in the elements is dense.

Note: You can choose whether to use the full height of the layout elements or only the desired space.

![Flexible grid with example of how content adapts to the space in the layout](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/flexible-grid/media_1fb293e543e9170ca102d1891e3c5820668f13589.png?width=750&format=png&optimize=medium)

*Flexible grid with example of how content adapts to the space in the layout*

![Flexible grid with example of how content adapts to the space in the layout](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/flexible-grid/media_1dff4cacd35907e2494c4573fd3970a4ed4515d8d.png?width=750&format=png&optimize=medium)

*Flexible grid with example of how content adapts to the space in the layout*

<a id="usage-responsiveness"></a>

## Responsiveness

You can enable your flexible grid to adapt to the size of the screen on a device (desktop, tablet, or phone), as well as to the display orientation or the available space on the screen.

Responsiveness is fully configurable by the developer. It is possible to create an adjustable layout with the flexible grid so that the content “breathes” (includes empty space). In this case, the columns adjust the content in the layout depending on the width of the overall grid.

You can define a new flexible grid at any breakpoint. With the flexible grid properties it is possible to define:

- Columns, rows, and their sizes in the grid
- Vertical and horizontal gaps, space between the grid elements
- The flow algorithm when new elements are added to the grid.

The size of grid elements (or controls) is overridden when you specify how much space is used in the grid, or how many columns and rows the grid contains overall. If you specify the row or column from which an element starts, this overrides the automatically calculated position.

![Flexible grid with responsiveness and element positioning](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/flexible-grid/media_1acd0ba1697bc816d847d9bef324a0b017ccda7b0.png?width=750&format=png&optimize=medium)

*Flexible grid with responsiveness and element positioning*

![Flexible grid with responsiveness and shifted positioning](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/flexible-grid/media_1740c497439e204ea63d0737598cc6dc2895235a1.png?width=750&format=png&optimize=medium)

*Flexible grid with responsiveness and shifted positioning*

<a id="usage-row-height"></a>

### Row Height

There are only as many rows as needed by the grid elements. When resized, the grid adjusts the number of rows as content is added based on your predefined settings, such as the maximum number of rows and the minimum/maximum width of the grid.

<a id="usage-number-of-columns"></a>

### Number of Columns

There are three options for defining the number of available columns in your flexible grid:

- **Predefined number of columns using breakpoints** You can apply a predefined number of columns by using breakpoints based on the width of the screen. The width of the screen depends on the size of the device (S, M, L, and XL). When resizing the screen, the columns can “breathe” and every column width can be adjusted until a breakpoint is reached.
- **Flexible number of columns** The number of columns is calculated based on the available width of the screen. When you resize the screen, the columns adjust in width to allow the content to adapt to the space on the page when new columns are added or removed.
- **Fixed number of columns and column width** In this case, the number and size of columns is predefined. Therefore, depending on the width of the flexible grid, it might be necessary to show horizontal scroll bars. This approach is not responsive and should be avoided in layouts used on different form factors.

<a id="usage-columns-and-breakpoints"></a>

### Columns and Breakpoints

Note: For reference only. For more information, see [Responsive Spacing System](https://www.sap.com/design-system/fiori-design-web/page-types/layouts/spacing).

\<div\> \<div\>\<strong\>Screen\</strong\>\</div\> \<div\>\<strong\>Breakpoints\</strong\>\</div\> \</div\> \<div\> \<div\>\<strong\>S (phone)\</strong\>\</div\> \<div\>≤ 599 px\</div\> \</div\> \<div\> \<div\>\<strong\>M (Tablet)\</strong\>\</div\> \<div\>600 – 1023 px\</div\> \</div\> \<div\> \<div\>\<strong\>L (Desktop)\</strong\>\</div\> \<div\>1024 – 1439 px\</div\> \</div\> \<div\> \<div\>\<strong\>XL (Desktop)\</strong\>\</div\> \<div\>1440 – 1919 px\</div\> \</div\>

<a id="usage-arranging-grid-elements"></a>

### Arranging Grid Elements

We recommend arranging flexible grid elements in a sequence so that the elements have a specific position in the layout.

Whether you add, remove, or rearrange elements, elements already in the grid will shift to the next or previous column (or row), depending on where they were initially positioned.

<a id="usage-content-flow"></a>

### Content Flow

You can arrange layout elements so that the content displays or flows both horizontally and vertically in the flexible grid. If a column is set to auto-width and other columns have a fixed size, the auto-width column expands to the maximum width available, as defined by the overall grid width.

![Flexible grid with auto-width column](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/flexible-grid/media_112ccff691263c80084dca1e9b4f7c06277beb170.png?width=750&format=png&optimize=medium)

*Flexible grid with auto-width column*

Here are two flow designs for the flexible grid:

<a id="usage-z-flow-default"></a>

#### Z-Flow (default)

Grid items are displayed in a sequence row-by-row (or Z shape-pattern), top-to-bottom. The reading order is left-to-right (when RTL is enabled, it is right-to-left).

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/flexible-grid/media_1148a6a381cb8575917c726e49c59f44a7720dbac.png?width=750&format=png&optimize=medium)

<a id="usage-ᴎ-flow"></a>

#### ᴎ-Flow

Grid items are displayed in a column-by-column, top-to-bottom sequence (or N-shape pattern). The reading order is left-to-right (when RTL is enabled, it is right-to-left).

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/flexible-grid/media_19224a26141017111293eb8e5ab8575d1cb3f249c.png?width=750&format=png&optimize=medium)

<a id="usage-resizing-the-screen"></a>

### Resizing the Screen

When resizing the screen, the grid layout adapts to the available space, and the grid elements are automatically rearranged based on their position in the sequence. This allows you to apply the flexible grid to a variety of devices and use cases.

hint

The flexible grid is fully configurable by the developer. It is possible to let columns “breathe”, which means that the column widths grow/shrink depending on the grid size.

![Example of responsiveness and size of columns](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/flexible-grid/media_1f8ebcf94a8d6ad17cb0f0268f29bc87584de579c.png?width=750&format=png&optimize=medium)

*Example of responsiveness and size of columns*

![Example of responsiveness and resizing of columns](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/flexible-grid/media_1172b1892e8899b8a8ad606f79cb870c4dbdda8a2.png?width=750&format=png&optimize=medium)

*Example of responsiveness and resizing of columns*

<a id="usage-implicit-and-explicit-grid"></a>

### Implicit and Explicit Grid

The grid creates (implicit) rows and columns on its own when needed. For example, if a grid element is positioned in a row or column that is not explicitly sized, implicit rows or columns are created to hold it.

hint

Explicit grids are rows and columns defined with gridTemplateColumns and gridTemplateRows. Implicit rows or columns are defined with gridAutoColumns and gridAutoRows.

![Flexible grid with explicit and implicit grids](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/flexible-grid/media_11fbc7fb6358b00e1e2347dd3b507aa604de5c61f.png?width=750&format=png&optimize=medium)

*Flexible grid with explicit and implicit grids*

<a id="usage-top-tips"></a>

## Top Tips

Include UI elements and controls that make sense in a flexible grid layout. Their content should adapt appropriately when the grid is resized, or the elements rearranged.

Include UI elements for which you might want to customize both the vertical and horizontal alignment.

If you want to include nested grids, consider the UX investment you’ll need to make to achieve the desired visual and structural result with your grid layout.

We don’t recommend using several nested grids, as it might result in an over-complicated UI layout. Also, the UI elements in your grid might not align at all with other UI elements of the grid as intended.

<a id="usage-properties"></a>

## Properties

<a id="usage-sapuilayoutcssgridcssgrid"></a>

### sap.ui.layout.cssgrid.CSSGrid

The following additional properties are available for the flexible grid:

- The property **width** sets the width of the flexible grid.
- The property **gridTemplateColumns** defines the number of columns in the flexible grid.
- The property **gridTemplateRows** defines the number of rows in the flexible grid.
- The property **gridColumnGap** sets the width of the gap (gutter) between columns.
- The property **gridRowGap** sets the width of the gap (gutter) between rows.

<a id="usage-related-links"></a>

## Related Links

<a id="usage-guidelines-1"></a>

#### Guidelines

**Components**

- [Card](../floorplans/overview-page-ovp/overview-page-card.md#page-top)
- [List](../../ui-elements/list-overview.md#page-top)
- [Responsive Table](../../ui-elements/responsive-table.md#page-top)
- [Tile](../../ui-elements/tile.md#page-top)

**Foundations**

- [Multi-Device Support: Responsive vs Adapative](../../discover/sap-design-system/vision-and-mission/responsiveness-adaptiveness.md#page-top)
- [Responsive Spacing System](https://www.sap.com/design-system/fiori-design-web/page-types/layouts/spacing)

<a id="usage-implementation-1"></a>

#### Implementation

**SAPUI5**

- [CSS Grid](https://sapui5.hana.ondemand.com/#/entity/sap.ui.layout.cssgrid.CSSGrid) (samples)
- [Grid List](https://sapui5.hana.ondemand.com/#/entity/sap.f.GridList) (samples)
- [Grid List](https://sapui5.hana.ondemand.com/#/api/sap.f.GridList) (API reference)
- [Generic Tile](https://sapui5.hana.ondemand.com/#/entity/sap.m.GenericTile) (samples)
- [Simple Form](https://sapui5.hana.ondemand.com/#/entity/sap.ui.layout.form.SimpleForm) (samples)
- [List Report and Object Page](https://sapui5.hana.ondemand.com/#/topic/c0eec49db81a441e878f528c8f3d28de) (developer guide)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/page-types/page-layouts/flexible-grid/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/page-types/page-layouts/flexible-grid": {"": "page-top", "flexible-grid": "page-top", "sapuilayoutcssgridcssgrid": "page-sapuilayoutcssgridcssgrid", "usage": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "use-the-flexible-grid-if": "usage-use-the-flexible-grid-if", "do-not-use-the-flexible-grid-if": "usage-do-not-use-the-flexible-grid-if", "components": "usage-components", "flexible-grid-elements": "usage-flexible-grid-elements", "placement-and-nesting": "usage-placement-and-nesting", "behavior-and-interaction": "usage-behavior-and-interaction", "layout-flexibility": "usage-layout-flexibility", "size-of-elements-in-a-flexible-grid": "usage-size-of-elements-in-a-flexible-grid", "defining-how-the-content-fills-the-space": "usage-defining-how-the-content-fills-the-space", "responsiveness": "usage-responsiveness", "row-height": "usage-row-height", "number-of-columns": "usage-number-of-columns", "columns-and-breakpoints": "usage-columns-and-breakpoints", "arranging-grid-elements": "usage-arranging-grid-elements", "content-flow": "usage-content-flow", "z-flow-default": "usage-z-flow-default", "\u1d0e-flow": "usage-\u1d0e-flow", "resizing-the-screen": "usage-resizing-the-screen", "implicit-and-explicit-grid": "usage-implicit-and-explicit-grid", "top-tips": "usage-top-tips", "properties": "usage-properties", "related-links": "usage-related-links", "guidelines-1": "usage-guidelines-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/page-types/page-layouts/flexible-grid/usage": {"": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "use-the-flexible-grid-if": "usage-use-the-flexible-grid-if", "do-not-use-the-flexible-grid-if": "usage-do-not-use-the-flexible-grid-if", "components": "usage-components", "flexible-grid-elements": "usage-flexible-grid-elements", "placement-and-nesting": "usage-placement-and-nesting", "behavior-and-interaction": "usage-behavior-and-interaction", "layout-flexibility": "usage-layout-flexibility", "size-of-elements-in-a-flexible-grid": "usage-size-of-elements-in-a-flexible-grid", "defining-how-the-content-fills-the-space": "usage-defining-how-the-content-fills-the-space", "responsiveness": "usage-responsiveness", "row-height": "usage-row-height", "number-of-columns": "usage-number-of-columns", "columns-and-breakpoints": "usage-columns-and-breakpoints", "arranging-grid-elements": "usage-arranging-grid-elements", "content-flow": "usage-content-flow", "z-flow-default": "usage-z-flow-default", "\u1d0e-flow": "usage-\u1d0e-flow", "resizing-the-screen": "usage-resizing-the-screen", "implicit-and-explicit-grid": "usage-implicit-and-explicit-grid", "top-tips": "usage-top-tips", "properties": "usage-properties", "sapuilayoutcssgridcssgrid": "usage-sapuilayoutcssgridcssgrid", "related-links": "usage-related-links", "guidelines-1": "usage-guidelines-1", "implementation-1": "usage-implementation-1"}} -->
