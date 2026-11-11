# Table

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/table-web-component)

A table contains a set of data that is structured in rows and columns.

<a id="page-ui5-table--v10"></a>

#### ui5-table \| v1.0

## Usage

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/table-web-component/usage)

<a id="usage-intro"></a>

### Intro

A table contains a set of data that is structured in rows and columns.

Table cells can contain any kind of data, including interactive controls that allow users to edit the data, navigate, or trigger related actions.

[https://www.sap.com/design-system/live-examples/Table/Table\_LE\_basic.html](https://www.sap.com/design-system/live-examples/Table/Table_LE_basic.html)

*Table – live example*

<a id="usage-when-to-use"></a>

### When to Use

Do

Use the table:

- If you need to display tabular data.
- To enable selection of one or more items when details are needed to choose the correct item.
- If rows are independent of each other and no operations are required across columns.
- If you want to have only one implementation for all devices.

Don't

Don’t use the table:

- To display content that doesn’t require tabular data, such as text or images.
- To create a layout.

<a id="usage-anatomy"></a>

### Anatomy

<a id="usage-table"></a>

#### Table

1. **Column Header**: Contains the title for each column.
2. **Column**: Vertical arrangement of data within the table. A column represents a single type of information that is associated with each row in the table.
3. **Row**: Horizontal arrangement of data within the table. A row represents a line item for an entity with multiple data points, organized in columns.
4. **Cell**: A cell can contain any type of component. Each cell can contain one or more lines of text.

![Anatomy of a table](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/table-web-component/media_16aa7ce44bff38a270edb7dd91c79828f68b97401.png?width=750&format=png&optimize=medium)

*Anatomy of a table*

<a id="usage-group-row"></a>

#### Group Row

A group row is a visual separator between sets of data in the table. It is used to group related data and make it easier to read and understand.

Each group row contains a heading that describes the data below it. To preserve the intended design, we strongly recommend using text only.

![Table with group rows](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/table-web-component/media_1d56a6e7692332378b26316c9d5fad20669f62576.png?width=750&format=png&optimize=medium)

*Table with group rows*

<a id="usage-types"></a>

### Types

You can adapt the following table parameters

- [Set “sticky” column headers](table-web-component.md#usage-table-with-sticky-column-header)
- [Selection mode](table-web-component.md#usage-table-selection-mode)
- [Growing behavior](table-web-component.md#usage-growing-behavior)
- [Components per cell](table-web-component.md#usage-cells-with-additional-components)
- [“No data” message for empty tables](table-web-component.md#usage-table-with-no-data)
- [Display of a busy indicator](table-web-component.md#usage-busy-indicator)

<a id="usage-table-with-sticky-column-header"></a>

#### Table with Sticky Column Header

You can set the column header of the table to remain fixed at the top of the page during vertical scrolling as long as the table component is in the viewport.

<a id="usage-table-selection-mode"></a>

#### Table Selection Mode

The table supports different types of selection mode:

- None (default)
- Single selection
- Multiple selection

**Single selection:** Only one row can be selected.

[https://www.sap.com/design-system/live-examples/Table/Table\_SE\_SingleSelect.html](https://www.sap.com/design-system/live-examples/Table/Table_SE_SingleSelect.html)

*Table in single selection mode*

**Multiple selection:** Multiple rows can be selected. A checkbox appears at the beginning of each row.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/table-web-component/media_1fdcc6fcbff2e9d163e8b8376a9e80cad9a6ebace.png?width=750&format=png&optimize=medium)

*Table in multiple selection mode*

You can also specify if a visual response is provided upon press when the user clicks on a row or presses **Enter**.

<a id="usage-growing-behavior"></a>

#### Growing Behavior

You can let the table grow – either by adding a scrollbar to the table or by showing a *More* button. By default, the growing capability is switched off.

**Scroll:** More rows are loaded when the user scrolls to the bottom of the table.

**Button**: Shows a *More* button at the bottom of the table. Pressing the button loads more items.

[https://www.sap.com/design-system/live-examples/Table/Table\_SE\_GrowingButtonNoSubtext.html](https://www.sap.com/design-system/live-examples/Table/Table_SE_GrowingButtonNoSubtext.html)

*Growing mode with ‘More’ button*

You can change the text for the growing button.

In addition, you can display a subtext below the button.

[https://www.sap.com/design-system/live-examples/Table/Table\_SE\_GrowingButton.html](https://www.sap.com/design-system/live-examples/Table/Table_SE_GrowingButton.html)

*Growing mode with custom button text and subtext*

<a id="usage-cells-with-additional-components"></a>

#### Cells with Additional Components

You can add additional components to a cell. This allows you to provide additional information, include a visual representation, or otherwise increase usability. Only use components that make sense in the context of the table.

[https://www.sap.com/design-system/live-examples/Table/Table\_SE\_Components.html](https://www.sap.com/design-system/live-examples/Table/Table_SE_Components.html)

*Example: Product and product ID in one cell*

<a id="usage-table-with-no-data"></a>

#### Table with No Data

If no data is available in the table, a “No Data” text is displayed by default. App teams can customize the text.

[https://www.sap.com/design-system/live-examples/Table/Table\_SE\_NoData.html](https://www.sap.com/design-system/live-examples/Table/Table_SE_NoData.html)

*Table without data*

<a id="usage-busy-indicator"></a>

#### Busy Indicator

If the table is in the process of fetching data, show the busy indicator. The opacity of the table component is then reduced and the busy indicator is displayed on top of the table content.

[https://www.sap.com/design-system/live-examples/Table/Table\_SE\_Busy.html](https://www.sap.com/design-system/live-examples/Table/Table_SE_Busy.html)

*Table in a busy state*

<a id="usage-behavior-and-interaction"></a>

### Behavior and Interaction

<a id="usage-focus"></a>

#### Focus

Clicking a row sets the focus on that row.

[https://www.sap.com/design-system/live-examples/Table/Table\_LE\_basic.html](https://www.sap.com/design-system/live-examples/Table/Table_LE_basic.html)

*Focus on a table row – live example*

<a id="usage-single-selection-mode"></a>

#### Single Selection Mode

Selecting a row in single selection mode highlights the row.

[https://www.sap.com/design-system/live-examples/Table/Table\_LE\_SingleSelect.html](https://www.sap.com/design-system/live-examples/Table/Table_LE_SingleSelect.html)

*Table in single selection mode – live example*

<a id="usage-multiple-selection-mode"></a>

#### Multiple Selection Mode

In multiple selection mode, selecting the checkbox for a **row** selects the row and highlights it.

Selecting the checkbox in the **table header** selects all the table rows at once.

[https://www.sap.com/design-system/live-examples/Table/Table\_LE\_MultiSelect.html](https://www.sap.com/design-system/live-examples/Table/Table_LE_MultiSelect.html)

*Table in multiple selection mode – live example*

[https://www.sap.com/design-system/live-examples/Table/Table\_LE\_MultiSelectWithGrouping.html](https://www.sap.com/design-system/live-examples/Table/Table_LE_MultiSelectWithGrouping.html)

*Table with group rows in multiple selection mode – live example*

<a id="usage-sticky-column-header"></a>

#### Sticky Column Header

If the column headers are set to “sticky”, they remain in place when the user scrolls down.

[https://www.sap.com/design-system/live-examples/Table/Table\_LE\_StickyHeader.html](https://www.sap.com/design-system/live-examples/Table/Table_LE_StickyHeader.html)

*Table with sticky column headers – live example*

<a id="usage-touch-enablement"></a>

#### Touch Enablement

The behavior for selecting a row from the table on touch devices is similar to the mouse interaction.

The gesture for selecting a row is a **one-finger tap**.

<a id="usage-responsive-behavior"></a>

### Responsive Behavior

You can make tables responsive on smaller screens by hiding columns or by moving some content into the first column.

Use of these responsive features is optional. By default, the table just minimizes all visible columns until they are no longer readable.

**If you don’t implement the responsive behavior, ensure that you provide an adaptive solution for smaller screens.**

<a id="usage-minimum-width"></a>

#### Minimum Width

For each column, you can set the minimum table width that is required for the column to be displayed. In this way, you can determine which columns are shown for different screen sizes. You can also allow the column to “pop in” instead of hiding it (see below).

<a id="usage-pop-in-mode"></a>

#### Pop-In Mode

If the table isn’t wide enough to show all columns, you can opt to let the content of the missing columns “pop in” below the content of the first column.

**By default, the pop-in mode is switched off. App teams must activate it explicitly.**

For smaller screens, you can pick which columns remain in the one-column or two-column table. All other data is moved to the space between two rows, known as the “pop-in area”.

In this area, data for the corresponding cell is provided as a label/value pair. The label is defined by the column header, and the value is taken from the corresponding cell. Labels can be displayed next to the value or above the value.

Within the pop-in area, multiple label/value pairs can be displayed in two ways:

- **Inline**: Label/value pairs are listed next to each other.
- **Block**: Label/value pairs are listed one below the other.

Depending on how the table will be used, we recommend using the last column to show right-aligned content.

[https://www.sap.com/design-system/live-examples/Table/Table\_SE\_Popin.html](https://www.sap.com/design-system/live-examples/Table/Table_SE_Popin.html)

*Table in pop-in mode*

<a id="usage-content-density"></a>

#### Content Density

The table is available in two different sizes:

- **Cozy:** Broader spacing for touch devices
- **Compact:** Regular spacing for desktop devices

[https://www.sap.com/design-system/live-examples/Table/Table\_SE\_basic.html](https://www.sap.com/design-system/live-examples/Table/Table_SE_basic.html)

*Table in cozy mode*

[https://www.sap.com/design-system/live-examples/Table/Table\_SE\_Compact.html](https://www.sap.com/design-system/live-examples/Table/Table_SE_Compact.html)

*Table in compact mode*

<a id="usage-globalization-and-localization"></a>

### Globalization and Localization

For right-to-left languages, the table is mirrored. In pop-in mode, the content pops in on the right.

[https://www.sap.com/design-system/live-examples/Table/Table\_SE\_basic.html](https://www.sap.com/design-system/live-examples/Table/Table_SE_basic.html)

*Table in left-to-right mode*

[https://www.sap.com/design-system/live-examples/Table/Table\_SE\_RTL.html](https://www.sap.com/design-system/live-examples/Table/Table_SE_RTL.html)

*Table in right-to-left mode*

<a id="usage-related-links"></a>

### Related Links

<a id="usage-components-1"></a>

##### Components

- [Button](button-web-component.md#page-top)
- [Checkbox](checkbox-web-component.md#page-top)
- [Busy Indicator](busy-indicator-web-component.md#page-top)

<a id="usage-implementation-1"></a>

##### Implementation

- [Table](https://sap.github.io/ui5-webcomponents/components/Table/)\
  (UI5 Web Components documentation)

## Style

<a id="tab-style"></a>

[Sumber Style](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/table-web-component/style)

<a id="style-accessing-the-component-in-the-sap-web-ui-kit"></a>

### Accessing the component in the SAP Web UI Kit

The SAP Web UI Kit represents the visual appearance of the component. Design characteristics such as color, metrics and general states can be directly inspected. All the variants of the component can be turned on and off when used in a design file via the property list on the right side of the canvas.

[https://www.figma.com/proto/sJJYBiIu2FVY2MFYmvM1Gx/%CD%8F?page-id\=485%3A38693\&node-id\=485-38952\&viewport\=170%2C252%2C0.42\&t\=QxnatmwP70kX0Ec5-1\&scaling\=scale-down-width\&content-scaling\=fixed](https://www.figma.com/proto/sJJYBiIu2FVY2MFYmvM1Gx/%CD%8F?page-id=485%3A38693&node-id=485-38952&viewport=170%2C252%2C0.42&t=QxnatmwP70kX0Ec5-1&scaling=scale-down-width&content-scaling=fixed)

<a id="style-related-links"></a>

### Related Links

[Design Language Basics](../foundations/visual/look-feel-and-wording.md#page-top)

Check the Visual Foundations section for design language essentials.

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/table-web-component/usage /design-system/fiori-design-web/v1-154/ui-elements/table-web-component/style -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/table-web-component": {"": "page-top", "table": "page-top", "ui5-table--v10": "page-ui5-table--v10", "usage": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "group-row": "usage-group-row", "types": "usage-types", "table-with-sticky-column-header": "usage-table-with-sticky-column-header", "table-selection-mode": "usage-table-selection-mode", "growing-behavior": "usage-growing-behavior", "cells-with-additional-components": "usage-cells-with-additional-components", "table-with-no-data": "usage-table-with-no-data", "busy-indicator": "usage-busy-indicator", "behavior-and-interaction": "usage-behavior-and-interaction", "focus": "usage-focus", "single-selection-mode": "usage-single-selection-mode", "multiple-selection-mode": "usage-multiple-selection-mode", "sticky-column-header": "usage-sticky-column-header", "touch-enablement": "usage-touch-enablement", "responsive-behavior": "usage-responsive-behavior", "minimum-width": "usage-minimum-width", "pop-in-mode": "usage-pop-in-mode", "content-density": "usage-content-density", "globalization-and-localization": "usage-globalization-and-localization", "related-links": "usage-related-links", "components-1": "usage-components-1", "implementation-1": "usage-implementation-1", "style": "tab-style", "accessing-the-component-in-the-sap-web-ui-kit": "style-accessing-the-component-in-the-sap-web-ui-kit"}, "/design-system/fiori-design-web/v1-154/ui-elements/table-web-component/usage": {"": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "table": "usage-table", "group-row": "usage-group-row", "types": "usage-types", "table-with-sticky-column-header": "usage-table-with-sticky-column-header", "table-selection-mode": "usage-table-selection-mode", "growing-behavior": "usage-growing-behavior", "cells-with-additional-components": "usage-cells-with-additional-components", "table-with-no-data": "usage-table-with-no-data", "busy-indicator": "usage-busy-indicator", "behavior-and-interaction": "usage-behavior-and-interaction", "focus": "usage-focus", "single-selection-mode": "usage-single-selection-mode", "multiple-selection-mode": "usage-multiple-selection-mode", "sticky-column-header": "usage-sticky-column-header", "touch-enablement": "usage-touch-enablement", "responsive-behavior": "usage-responsive-behavior", "minimum-width": "usage-minimum-width", "pop-in-mode": "usage-pop-in-mode", "content-density": "usage-content-density", "globalization-and-localization": "usage-globalization-and-localization", "related-links": "usage-related-links", "components-1": "usage-components-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/table-web-component/style": {"": "tab-style", "accessing-the-component-in-the-sap-web-ui-kit": "style-accessing-the-component-in-the-sap-web-ui-kit", "related-links": "style-related-links"}} -->
