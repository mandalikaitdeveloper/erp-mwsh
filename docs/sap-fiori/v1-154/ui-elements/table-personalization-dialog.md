# Table Personalization Dialog

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/table-personalization-dialog)

The table personalization dialog allows you to display and modify table settings.

<a id="page-sapmtablepersodialog"></a>

#### sap.m.TablePersoDialog

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/table-personalization-dialog/usage)

<a id="usage-intro"></a>

## Intro

The table personalization dialog allows you to display and modify table settings. It is a UI pattern that defines the column order and visibility.

<a id="usage-usage"></a>

## Usage

<a id="usage-use-the-table-personalization-dialog-if"></a>

### Use the table personalization dialog if:

- You have small [tables](responsive-table.md#page-top).
- You have a manageable number of columns.

<a id="usage-do-not-use-the-table-personalization-dialog-if"></a>

### Do not use the table personalization dialog if:

- You have large [tables](responsive-table.md#page-top).
- You have a lot of columns to manage.

For larger tables you can use the [P13n dialog](p13n-dialog-popup.md#page-top) instead.

<a id="usage-responsiveness"></a>

## Responsiveness

On a desktop and tablet, the control appears as a dialog window.

On smartphone devices, always display the table personalization dialog in full screen mode.

![Smartphone \- Size S](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/table-personalization-dialog/media_1c7b4b60cb1988ecc718fe3a83fc476697cc1dbee.png?width=750&format=png&optimize=medium)

*Smartphone \- Size S*

![Tablet \- Size M](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/table-personalization-dialog/media_155c043ba9f6312c7cd3fac6f5c2063518570062a.png?width=750&format=png&optimize=medium)

*Tablet \- Size M*

![Desktop \- Size L/XL](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/table-personalization-dialog/media_122650ae729b663774613c54fe16ed5955a89346e.png?width=750&format=png&optimize=medium)

*Desktop \- Size L/XL*

<a id="usage-layout"></a>

## Layout

<a id="usage-position-on-the-screen"></a>

### Position on the Screen

The dialog always opens in a modal window in the center of the screen.

For smartphones, stretch the dialog to fill the entire screen. For tablet and desktop devices, keep the modal window.

<a id="usage-layout-of-the-dialog"></a>

### Layout of the Dialog

The table personalization dialog comprises the following five areas:

(1) Header

(2) Toolbar

(3) List Header

(4) Column list

(5) Footer toolbar

![Table personalization dialog – Overview](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/table-personalization-dialog/media_132936ca28f3b9210270caeb656ef45d23a70fae9.png?width=750&format=png&optimize=medium)

*Table personalization dialog – Overview*

<a id="usage-components"></a>

## Components

The table personalization dialog contains the following sections:

<a id="usage-dialog-header"></a>

#### Dialog Header

The header displays the dialog title and the *Reset* button to revert to the initial state.

![Dialog header](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/table-personalization-dialog/media_182fe7136935a27d6a7b389f6137f58b6faf2a20c.png?width=750&format=png&optimize=medium)

*Dialog header*

<a id="usage-toolbar"></a>

#### Toolbar

The toolbar displays the *Move Column Up* and *Move Column Down* buttons, and the *Search* field.

![Toolbar](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/table-personalization-dialog/media_1ca7fbca3454df79128f71c946a05d44341560ea6.png?width=750&format=png&optimize=medium)

*Toolbar*

<a id="usage-list-header"></a>

#### List Header

The list header displays the *Select All* [checkbox](checkbox.md#page-top) for selecting all columns.

![List header](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/table-personalization-dialog/media_1f8f1502f273e2eb4eece8bad58c8e898fa81c6e2.png?width=750&format=png&optimize=medium)

*List header*

<a id="usage-column-list"></a>

#### Column list

The column list displays the available columns. The user can filter the selection using the search field in the toolbar.

![Column list](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/table-personalization-dialog/media_174add8dd9f1614210391ea2ded603fa3d3dacb84.png?width=750&format=png&optimize=medium)

*Column list*

<a id="usage-footer-toolbar"></a>

#### Footer toolbar

The [footer toolbar](footer-toolbar.md#page-top) displays an *OK* and a *Cancel* button.

![Footer toolbar](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/table-personalization-dialog/media_102c9430e3ac41654320ec749d2745ca76a2c4bec.png?width=750&format=png&optimize=medium)

*Footer toolbar*

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

The table personalization dialog is [resizable](dialog.md#usage-resizable).

<a id="usage-open-the-dialog"></a>

### Open the Dialog

To open the table personalization dialog, the user clicks the :icon-action-settings*(Settings)* button on the right-hand side of the table toolbar.

![Table with settings button](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/table-personalization-dialog/media_1876f313951c75abb335ac6458264ad6c815e5e35.png?width=750&format=png&optimize=medium)

*Table with settings button*

![Table personalization dialog opened](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/table-personalization-dialog/media_1479f73503ded28e52e22570c9f6cc1fc32cd875c.png?width=750&format=png&optimize=medium)

*Table personalization dialog opened*

<a id="usage-show-or-hide-columns"></a>

### Show or Hide Columns

To show or hide columns, the user selects or deselects the [checkbox](checkbox.md#page-top) for a column (list item).

![The column is hidden in the table](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/table-personalization-dialog/media_13f70e116f13040891192bba1d749e2d79b5a1f29.png?width=750&format=png&optimize=medium)

*The column is hidden in the table*

![The column is visible in the table](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/table-personalization-dialog/media_172be27c7479e3caa5fc640e0ca637bdb7c482a0d.png?width=750&format=png&optimize=medium)

*The column is visible in the table*

The user can also show or hide all columns with just one click. A checkbox on the left-hand side of the list header enables all list items to be selected or deselected.

![Show all](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/table-personalization-dialog/media_1bb219f25b0c00ad4ffbc37d8af1e47644d8e932e.png?width=750&format=png&optimize=medium)

*Show all*

![Hide all](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/table-personalization-dialog/media_1141cb0f7f7d9143ff8775306334d42cf5cb519b6.png?width=750&format=png&optimize=medium)

*Hide all*

<a id="usage-move-columns"></a>

### Move Columns

Users can change the order of the columns in the table using the :icon-navigation-up-arrow(*Move Column Up*) and :icon-navigation-down-arrow(*Move Column Down*) buttons in the toolbar.

To change the order, click an item (not on the check box, but on the rest of the line), and click the button: Items on top are farthest to the left in the table, items on bottom are farthest to the right.

![Move buttons](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/table-personalization-dialog/media_1e13bcb9564c66212bc343ac18921eee36b2897e8.png?width=750&format=png&optimize=medium)

*Move buttons*

![The column 'Supplier' will be moved. It is not checked, though, therefore the result of moving this column will not be visible in the table.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/table-personalization-dialog/media_1e6eaab760310fee40c0cec800ec7716871f37677.png?width=750&format=png&optimize=medium)

*The column 'Supplier' will be moved. It is not checked, though, therefore the result of moving this column will not be visible in the table.*

<a id="usage-searchfilter-columns"></a>

### Search/Filter Columns

Users can search for or filter columns using the search field in the toolbar.

![Search field](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/table-personalization-dialog/media_1080864763acdde692016e32046e2a25b61b2d2cc.png?width=750&format=png&optimize=medium)

*Search field*

The search is a live search (also known as “search-as-you-type”), which is triggered by each character the user enters or deletes. For more information, see [search](search.md#page-top).

To clear the filters, the user can delete all characters manually, or use the :icon-decline icon.

The list then shows all columns again.

![Search while you type](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/table-personalization-dialog/media_197a2f1fb840bdaf0a999414e0ff357cfe78ed17e.png?width=750&format=png&optimize=medium)

*Search while you type*

<a id="usage-reset-personalization"></a>

### Reset Personalization

The *Reset* button in the dialog header resets all settings to the initial state.

If the table personalization dialog is used together with [variant management](variant-management.md#page-top), the button resets the changes to the initial state of the selected variant.

![Reset button](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/table-personalization-dialog/media_18af54a17b8add24fb43c8cdcc6251ca20b03d8f2.png?width=750&format=png&optimize=medium)

*Reset button*

<a id="usage-confirmcancel-changes"></a>

### Confirm/Cancel Changes

The changes are applied when the user closes the dialog with the *OK* button.

The *Cancel* button closes the dialog without applying the changes.

![OK and Cancel buttons](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/table-personalization-dialog/media_1e5ac2261afd42fe8a56833dfbfb2001ba4e77359.png?width=750&format=png&optimize=medium)

*OK and Cancel buttons*

<a id="usage-resources"></a>

## Resources

<a id="usage-elements-and-controls-1"></a>

#### Elements and Controls

- [Toolbar](toolbar-overview.md#page-top) (guidelines)
- [Button](button.md#page-top) (guidelines)
- [Search](search.md#page-top) (guidelines)
- [List](list-overview.md#page-top) (guidelines)
- [Footer Toolbar](footer-toolbar.md#page-top) (guidelines)

<a id="usage-implementation-1"></a>

#### Implementation

- [Table Personalization Dialog](https://ui5.sap.com/#/sample/sap.m.sample.TablePerso/preview) (SAPUI5 samples)
- [Table Personalization Dialog](https://ui5.sap.com/#/api/sap.m.TablePersoDialog) (SAPUI5 API reference)
- [Table Personalization Controller](https://ui5.sap.com/#/api/sap.m.TablePersoController) (SAPUI5 API reference)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/table-personalization-dialog/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/table-personalization-dialog": {"": "page-top", "table-personalization-dialog": "page-top", "sapmtablepersodialog": "page-sapmtablepersodialog", "usage": "tab-usage", "intro": "usage-intro", "use-the-table-personalization-dialog-if": "usage-use-the-table-personalization-dialog-if", "do-not-use-the-table-personalization-dialog-if": "usage-do-not-use-the-table-personalization-dialog-if", "responsiveness": "usage-responsiveness", "layout": "usage-layout", "position-on-the-screen": "usage-position-on-the-screen", "layout-of-the-dialog": "usage-layout-of-the-dialog", "components": "usage-components", "dialog-header": "usage-dialog-header", "toolbar": "usage-toolbar", "list-header": "usage-list-header", "column-list": "usage-column-list", "footer-toolbar": "usage-footer-toolbar", "behavior-and-interaction": "usage-behavior-and-interaction", "open-the-dialog": "usage-open-the-dialog", "show-or-hide-columns": "usage-show-or-hide-columns", "move-columns": "usage-move-columns", "searchfilter-columns": "usage-searchfilter-columns", "reset-personalization": "usage-reset-personalization", "confirmcancel-changes": "usage-confirmcancel-changes", "resources": "usage-resources", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/table-personalization-dialog/usage": {"": "tab-usage", "intro": "usage-intro", "usage": "usage-usage", "use-the-table-personalization-dialog-if": "usage-use-the-table-personalization-dialog-if", "do-not-use-the-table-personalization-dialog-if": "usage-do-not-use-the-table-personalization-dialog-if", "responsiveness": "usage-responsiveness", "layout": "usage-layout", "position-on-the-screen": "usage-position-on-the-screen", "layout-of-the-dialog": "usage-layout-of-the-dialog", "components": "usage-components", "dialog-header": "usage-dialog-header", "toolbar": "usage-toolbar", "list-header": "usage-list-header", "column-list": "usage-column-list", "footer-toolbar": "usage-footer-toolbar", "behavior-and-interaction": "usage-behavior-and-interaction", "open-the-dialog": "usage-open-the-dialog", "show-or-hide-columns": "usage-show-or-hide-columns", "move-columns": "usage-move-columns", "searchfilter-columns": "usage-searchfilter-columns", "reset-personalization": "usage-reset-personalization", "confirmcancel-changes": "usage-confirmcancel-changes", "resources": "usage-resources", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}} -->
