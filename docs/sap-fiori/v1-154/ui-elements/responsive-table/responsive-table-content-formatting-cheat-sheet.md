# Responsive Table – Content Formatting Cheat Sheet

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/responsive-table/responsive-table-content-formatting-cheat-sheet)

A table often implies a “boring” layout. It contains plain text, one value per cell, and fails to catch the user’s attention. In contrast, the responsive table is much more flexible and eye-catching. It also contains many options for formatting the table content. Due to small screen widths on mobile devices, these options are necessary in order to reduce the number of visible columns.This cheat sheet shows you how you can transform a plain table into the cutting edge style of SAP Fiori. Take a look at the example below.

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/responsive-table/responsive-table-content-formatting-cheat-sheet/usage)

<a id="usage-intro"></a>

## Intro

A table often implies a “boring” layout. It contains plain text, one value per cell, and fails to catch the user’s attention. In contrast, the [responsive table](../responsive-table.md#page-top) is much more flexible and eye-catching. It also contains many options for formatting the table content. Due to small screen widths on mobile devices, these options are necessary in order to reduce the number of visible columns.

This cheat sheet shows you how you can transform a plain table into the cutting edge style of SAP Fiori. Take a look at the example below.

<a id="usage-usage"></a>

## Usage

<a id="usage-use-this-cheat-sheet-if"></a>

### Use this cheat sheet if:

- You need to design content for a [responsive table](../responsive-table.md#page-top).
- You want to improve your content design for a [responsive table](../responsive-table.md#page-top).

<a id="usage-do-not-use-this-cheat-sheet-if"></a>

### Do not use this cheat sheet if:

- You need to design content for a [list](../list-overview.md#page-top), [tree](../tree.md#page-top), [grid table](../grid-table.md#page-top), [analytical table](../analytical-table-alv.md#page-top), or [tree table](../tree-table.md#page-top).

<a id="usage-guidelines"></a>

## Guidelines

<a id="usage-step-1"></a>

### Step 1

Starting point: A “traditional” table with one line of text per cell.

![Traditional table](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/responsive-table/responsive-table-content-formatting-cheat-sheet/media_14e178a516a2d1718be8b1ad27b69e14ca2df7e4b.png?width=750&format=png&optimize=medium)

*Traditional table*

<a id="usage-step-2"></a>

### Step 2

Change the alignment:

- Left-align text, IDs, phone numbers, URLs, passwords, email addresses, and status information.
- Right-align numbers (except IDs and phone numbers), dates, and times.

![Change the alignment](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/responsive-table/responsive-table-content-formatting-cheat-sheet/media_140044a1209c76b9a5ffaef2f7420d59696144be1.png?width=750&format=png&optimize=medium)

*Change the alignment*

<a id="usage-step-3"></a>

### Step 3

Use the [object identifier](../object-display-elements.md#page-top) control to display key identifiers.

![Use the object identifier control for key identifiers](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/responsive-table/responsive-table-content-formatting-cheat-sheet/media_1bcac69b3b012b23131a52be3b4fc5e2153cf39da.png?width=750&format=png&optimize=medium)

*Use the object identifier control for key identifiers*

<a id="usage-step-4"></a>

### Step 4

Use the [object number control](../object-display-elements.md#page-top) (sap.m.ObjectNumber, property: emphasized) to emphasize the key attribute (usually the value of a value-unit combination).

![Use the object number control to display key attributes](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/responsive-table/responsive-table-content-formatting-cheat-sheet/media_1b66e885b5f982b6bb41e506f251b5615953fb84c.png?width=750&format=png&optimize=medium)

*Use the object number control to display key attributes*

<a id="usage-step-5"></a>

### Step 5

To indicate status information, use an [object status control](../object-display-elements.md#page-top) with semantic text colors. For more information on semantic colors, see [colors](../../foundations/visual/colors/colors.md#page-semantic-colors).

![Use the object status control to display status information](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/responsive-table/responsive-table-content-formatting-cheat-sheet/media_188382e651d5e0ac8eefb2d660423e5be7fbf2527.png?width=750&format=png&optimize=medium)

*Use the object status control to display status information*

<a id="usage-step-6"></a>

### Step 6

Remove columns by displaying the ID in brackets after the corresponding name.

![Use ID-formatting to reduce the number of columns](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/responsive-table/responsive-table-content-formatting-cheat-sheet/media_1ccddd38d74d345209cd7a7f83df54e893421f37a.png?width=750&format=png&optimize=medium)

*Use ID-formatting to reduce the number of columns*

<a id="usage-step-7"></a>

### Step 7

To gain even more width per column, remove additional columns by combining them.

![Combine columns](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/responsive-table/responsive-table-content-formatting-cheat-sheet/media_1b3b9c8bef39094b2d6a136338bbc122fee7549e9.png?width=750&format=png&optimize=medium)

*Combine columns*

And you’re done. With just a few simple steps, you can easily bring the SAP Fiori style to a plain table.

<a id="usage-resources"></a>

## Resources

<a id="usage-elements-and-controls-1"></a>

#### Elements and Controls

- [Responsive Table](../responsive-table.md#page-top) (guidelines)
- [Object Display Components](../object-display-elements.md#page-top) (guidelines)

<a id="usage-implementation-1"></a>

#### Implementation

- [Responsive Table](https://ui5.sap.com/#/entity/sap.m.Table/samples) (SAPUI5 samples)
- [Responsive Table](https://ui5.sap.com/#/api/sap.m.Table.html) (SAPUI5 API reference)
- [Object Identifier](https://ui5.sap.com/#/entity/sap.m.ObjectIdentifier/samples) (SAPUI5 samples)
- [Object Identifier](https://ui5.sap.com/#/api/sap.m.ObjectIdentifier.html) (SAPUI5 API reference)
- [Object Number](https://ui5.sap.com/#/entity/sap.m.ObjectNumber/samples) (SAP UI5 Explored)
- [Object Number](https://ui5.sap.com/#/api/sap.m.ObjectNumber.html) (SAPUI5 API reference)
- [Object Status](https://ui5.sap.com/#/entity/sap.m.ObjectStatus/samples) (SAP UI5 Explored)
- [Object Status](https://ui5.sap.com/#/api/sap.m.ObjectStatus.html) (SAPUI5 API reference)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/responsive-table/responsive-table-content-formatting-cheat-sheet/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/responsive-table/responsive-table-content-formatting-cheat-sheet": {"": "page-top", "responsive-table--content-formatting-cheat-sheet": "page-top", "usage": "tab-usage", "intro": "usage-intro", "use-this-cheat-sheet-if": "usage-use-this-cheat-sheet-if", "do-not-use-this-cheat-sheet-if": "usage-do-not-use-this-cheat-sheet-if", "guidelines": "usage-guidelines", "step-1": "usage-step-1", "step-2": "usage-step-2", "step-3": "usage-step-3", "step-4": "usage-step-4", "step-5": "usage-step-5", "step-6": "usage-step-6", "step-7": "usage-step-7", "resources": "usage-resources", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/responsive-table/responsive-table-content-formatting-cheat-sheet/usage": {"": "tab-usage", "intro": "usage-intro", "usage": "usage-usage", "use-this-cheat-sheet-if": "usage-use-this-cheat-sheet-if", "do-not-use-this-cheat-sheet-if": "usage-do-not-use-this-cheat-sheet-if", "guidelines": "usage-guidelines", "step-1": "usage-step-1", "step-2": "usage-step-2", "step-3": "usage-step-3", "step-4": "usage-step-4", "step-5": "usage-step-5", "step-6": "usage-step-6", "step-7": "usage-step-7", "resources": "usage-resources", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}} -->
