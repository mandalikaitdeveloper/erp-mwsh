# Table Toolbar

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/frameworks/sap-fiori-elements/tables-and-lists/tables-toolbar)

information

No longer maintained, this article reflects the SAPUI5 version 1.136 release of SAP Fiori Elements for OData V2 and SAP Fiori Elements for OData V4.

To explore the design capabilities of SAP Fiori elements for OData V4 and the various options for the building blocks, and to experiment with their behavior – both standalone and when used in standard floorplans or custom pages, see: the [SAP Fiori Development Portal](https://sapui5.hana.ondemand.com/test-resources/sap/fe/core/fpmExplorer/index.html#/topic/introduction).



<a id="page-intro"></a>

## Intro

The SAP Fiori elements templates support the features and settings for the table toolbar detailed below.

For design information, see the guidelines starting with [Table Overview](../../../../foundations/best-practices/ui-elements/tables/table-overview.md#page-top), and see the links below.

<a id="page-feature-availability"></a>

## Feature Availability

\<div\> \<div\> \<h4 id\="list-report-and-object-page-features"\>List Report and Object Page Features\</h4\> \</div\> \<div\> \<h4 id\="availability"\>Availability\</h4\> \</div\> \</div\> \<div\> \<div\>Title\</div\> \<div\> \<p\>Visible by default.\</p\> \<p\>You can hide it.\</p\> \<p\>You can show the table row count next to the title.\</p\> \</div\> \</div\> \<div\> \<div\>Infobar\</div\> \<div\>Default for all table types, the \<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Finfobar%2F"\>infobar\</a\> summarizes the filter criteria applied to the table data. It is displayed below the table toolbar and above the column headings when at least one filter is set.\</div\> \</div\> \<div\> \<div\>Order of Toolbar Actions\</div\> \<div\>With SAP Fiori elements for OData V4, you can order the toolbar actions according to their importance, starting with the most frequently-used action and ending with the most seldom-used action, regardless of whether the action is a custom or standard one.\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Ftables-and-lists%2Ftables-toolbar%23table-personalization-actions"\>Table Personalization Actions\</a\>\</div\> \<div\>Default, you can turn them off.\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Ftables-and-lists%2Ftables-toolbar%23show-hide-details"\>Show/Hide Details\</a\>\</div\> \<div\>Available in responsive tables\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Ftables-and-lists%2Ftables-toolbar%23mass-edit"\>Mass Edit\</a\>\</div\> \<div\> \<p\>Available in draft-enabled applications:\</p\> \<ul\> \<li\>In both the list report and object page with SAP Fiori elements for OData V4\</li\> \<li\>In the list report with SAP Fiori elements for OData V2\</li\> \</ul\> \</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Ftables-and-lists%2Ftables-toolbar%23export"\>Export\</a\>\</div\> \<div\> \<p\>With SAP Fiori elements for OData V4:\</p\> \<ul\> \<li\>\<em\>Export to Spreadsheet\</em\> is enabled by default.\</li\> \<li\>\<em\>Export to PDF\</em\> is available.\</li\> \</ul\> \<p\>With SAP Fiori elements for OData V2, \<em\>Export to Excel\</em\> is enabled by default in:\</p\> \<ul\> \<li\>A list report table\</li\> \<li\>An object page table \<strong\>only if\</strong\> the \<em\>Paste\</em\> icon is displayed\</li\> \</ul\> \</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Ftables-and-lists%2Ftables-toolbar%23copy-to-clipboard"\>Copy to Clipboard\</a\>\</div\> \<div\>The \<em\>Copy\</em\> button is displayed in the table toolbar by default.\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Ftables-and-lists%2Ftables-toolbar%23paste-from-clipboard"\>Paste from Clipboard\</a\>\</div\> \<div\>The \<em\>Paste\</em\> icon is displayed \<strong\>only if\</strong\> the table supports the paste action.\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Ftables-and-lists%2Ftables-toolbar%23applicationspecific-actions"\>Application-Specific Actions\</a\>\</div\> \<div\>Available\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Ftables-and-lists%2Ftables-toolbar%23actions-disabled-until-the-user-selects-a-row"\>Actions Disabled Before Row Selection\</a\>\</div\> \<div\>Available\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Ftables-and-lists%2Ftables-toolbar%23conditional-enablement-of-navigation-buttons"\>Conditional Enablement of Navigation Buttons\</a\>\</div\> \<div\> \<p\>Available with SAP Fiori elements for OData V4\</p\> \<p\>Requires an extension with SAP Fiori elements for OData V2\</p\> \</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Ftables-and-lists%2Ftables-toolbar%23grouping-actions-in-a-menu-button"\>Grouping Actions in a Menu Button\</a\>\</div\> \<div\>Available with SAP Fiori elements for OData V4\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Ftables-and-lists%2Ftables-toolbar%23messages-for-critical-actions"\>Messages for Critical Actions\</a\>\</div\> \<div\>Available\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Ftables-and-lists%2Ftables-toolbar%23messages-for-destructive-actions"\>Messages for Destructive Actions\</a\>\</div\> \<div\>Available\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Ftables-and-lists%2Ftables-toolbar%23multiple-views-for-a-table"\>Multiple Views on a Table\</a\>\</div\> \<div\>Available\</div\> \</div\> \<div\> \<div\> \<h4 id\="list-report-only-features"\>List Report Only Features\</h4\> \</div\> \<div\> \<h4 id\="availability-1"\>Availability\</h4\> \</div\> \</div\> \<div\> \<div\>Toolbar Sticky Behavior\</div\> \<div\>Default, you can turn it off.\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Ftables-and-lists%2Ftables-toolbar%23standard-actions"\>Standard Actions\</a\>: \<em\>Create\</em\> and \<em\>Delete\</em\>\</div\> \<div\>Default, you can turn them off.\</div\> \</div\> \<div\> \<div\>Object Creation via an Object Page\</div\> \<div\>Default, you can change it.\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Ftables-and-lists%2Ftables-toolbar%23via-a-dialog"\>Object Creation via a Dialog\</a\>\</div\> \<div\>Available\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Ftables-and-lists%2Ftables-toolbar%23via-a-dialog-with-a-reference-to-an-existing-object-of-the-same-type"\>Object Creation with Reference to Another Object\</a\>\</div\> \<div\>Available as a custom create with SAP Fiori elements for OData V4\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Ftables-and-lists%2Ftables-toolbar%23copy-object"\>Copy Object\</a\>\</div\> \<div\> \<p\>Available\</p\> \<p\>You determine the label on the action button.\</p\> \</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Ftables-and-lists%2Ftables-toolbar%23hiding-actions-in-multiple-content-layout"\>Hiding Actions in Multiple Content Layout\</a\>\</div\> \<div\>Available\</div\> \</div\> \<div\> \<div\>Message Strip for the Table\</div\> \<div\>Available, a message strip can display all the messages related to the table in their order of severity.\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Ftables-and-lists%2Ftables-toolbar%23add-card-to-insights"\>Add Card to Insights\</a\>\</div\> \<div\> \<p\>Default when My Home in SAP S/4HANA Cloud is enabled.\</p\> \<p\>You can turn it off.\</p\> \</div\> \</div\> \<div\> \<div\> \<h4 id\="object-page-only-features"\>Object Page Only Features\</h4\> \</div\> \<div\> \<h4 id\="availability-2"\>Availability\</h4\> \</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Ftables-and-lists%2Ftables-toolbar%23search"\>Search\</a\>\</div\> \<div\>Available, when the data allows it.\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Ftables-and-lists%2Ftables-toolbar%23edit"\>Edit\</a\>\</div\> \<div\>Default, when the data allows it.\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Ftables-and-lists%2Ftables-toolbar%23delete"\>Delete\</a\>\</div\> \<div\>Default, when the data allows it.\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Ftables-and-lists%2Ftables-toolbar%23subobject-creation"\>Subobject Creation via Subobject Page\</a\>\</div\> \<div\>Default, you can change it.\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Ftables-and-lists%2Ftables-toolbar%23subobject-creation"\>Subobject Creation via Dialog\</a\>\</div\> \<div\>Available for applications that are not draft-enabled in certain conditions\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Ftables-and-lists%2Ftables-toolbar%23create-action-visibility"\>Create Not Visible\</a\>\</div\> \<div\>In certain conditions\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Ftables-and-lists%2Ftables-toolbar%23inline-creation"\>Inline Creation\</a\>\</div\> \<div\>Available, in draft-enabled applications for grid and responsive tables\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Ftables-and-lists%2Ftables-toolbar%23prefilling-fields-for-a-new-object"\>Prefilling Fields for New Object Creation\</a\>\</div\> \<div\>Available, in draft-enabled applications\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Ftables-and-lists%2Ftables-toolbar%23full-screen-mode-for-table-display"\>Full Screen Mode for Table Display\</a\>\</div\> \<div\>Available, not recommended\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Ftables-and-lists%2Ftables-toolbar%23content-switch-for-table-views"\>Segmented Button for Switching Table Views\</a\>\</div\> \<div\>Default for a table with a maximum of three views\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Ftables-and-lists%2Ftables-toolbar%23content-switch-for-table-views"\>Select Control for Switching Table Views\</a\>\</div\> \<div\>Default for a table with four or more views\</div\> \</div\>

<a id="page-list-report-and-object-page-features"></a>

## List Report and Object Page Features

The information below relates to table toolbar actions and settings in **both** the list report and object page floorplans.

<a id="page-table-personalization-actions"></a>

### Table Personalization Actions

By default, sort, group and order actions are enabled for the table. They are available in the *Personalization* dialog as tabs. Users open the dialog with the *Settings* icon button.

For specific use cases, you can disable the actions.

Table-level view management is not a prerequisite for personalization.

For more information, see [Table Personalization (Overview)](../../../../foundations/best-practices/ui-elements/tables/overview-table-personalization.md#page-top).

<a id="page-show--hide-details"></a>

### Show / Hide Details

The responsive table toolbar displays the *Show Details* action when at least one column is hidden from the screen because of limited onscreen space.

After the user clicks *Show Details*, the the table displays the hidden information in the [pop-in area](../../../../ui-elements/responsive-table.md#usage-responsiveness), and the action changes to *Hide Details*.

The importance assigned to a column determines whether or not the table displays its values onscreen when screen space is limited:

- The values from high importance columns are always displayed onscreen — as columns or in the pop-in area, depending on the screen size.
- The values in columns with low importance are first to be hidden.

By default, in responsive tables:

- Key fields have the importance set to high in list reports.
- Other columns have the importance set to none and are handled like columns assigned medium importance.

You can change the level of importance.

<a id="page-mass-edit"></a>

### Mass Edit

You can enable mass edit in responsive tables and grid tables for applications with draft handling in the:

- List report with SAP Fiori elements for OData V2
- List report and object page with SAP Fiori elements for OData V4

<a id="page-list-report"></a>

#### List Report

Users cannot apply the mass edit to a draft record.

The edit is applied to all the objects selected that don’t return errors or warnings during the update. When they **do** return an error or warning, none of their fields are updated.

<a id="page-object-page"></a>

#### Object Page

With SAP Fiori elements for OData V4, you can enable the mass edit for a table in the object page. When the object page is in display mode, users can apply the mass edit to the subobjects in a table.

<a id="page-fields-displayed-in-the-edit-dialog"></a>

#### Fields Displayed in the Edit Dialog

By default, the *Edit* dialog contains all the table columns that are currently visible and editable.

The application team can define the fields that display in the dialog, by both:

- Including fields in the dialog that **are not** displayed in the table
- Excluding fields from the dialog fields that **are** displayed in the table

hint

For more information on enabling this feature for an object page table with SAP Fiori elements for OData V4, you can refer application developers to [Using the Mass Edit Functionality](https://sapui5.hana.ondemand.com/#/topic/965ef5b2895641bc9b6cd44f1bd0eb4d).

<a id="page-export"></a>

### Export

The export action exports the values in a table. When enabled, it is displayed in the table toolbar.

- With SAP Fiori elements for OData V4:

  - *Export to Spreadsheet* is enabled by default.
  - *Export to PDF* is available.
  - By default, a maximum of 1000 rows can be exported. The application development team can change the limit.
  - Columns that contain a [multi-input field](../../../../ui-elements/multiinput.md#page-top) (1:N) are not exported.
- With SAP Fiori elements for OData V2 *Export to Excel* is enabled by default in:

  - A list report table
  - An object page table if the *Paste* icon is available

For more information see [Export to Spreadsheet](../../../../ui-elements/export-to-spreadsheet.md#page-top).

hint

For more information, refer application developers to:

- [Using the Export Button (SAP Fiori elements for OData V4)](https://sapui5.hana.ondemand.com/sdk/#/topic/4bab6f2043814257974b52d4dafe1dcd)
- [Adapting the UI: List Report and Object Page (SAP Fiori elements for OData V2)](https://sapui5.hana.ondemand.com/sdk/#/topic/0d2f1a9ebd2d4a4c906216ded1d33783)

<a id="page-copy-and-paste"></a>

### Copy and Paste

Users can copy to the clipboard data from other SAP Fiori elements applications or from external applications — such as Microsoft Excel or Microsoft Word — and then, paste the data from the clipboard to tables in SAP Fiori elements applications that are editable.

<a id="page-copy-to-clipboard"></a>

#### Copy to Clipboard

By default, the *Copy* action is displayed in the table toolbar. This includes tables with the selection type of none with SAP Fiori elements for OData V2.

With it, users can copy multiple rows or ranges of rows and columns to the clipboard.

They can select a range of cells in rows or columns:

- With their mouse, by clicking and holding the mouse button while they select the cells
- With the key combinations, described in [Copying Multiple Rows and Range Selections](https://sapui5.hana.ondemand.com/sdk/#/topic/c0f6592a592e47f9bb6d09900de47412)

<a id="page-paste-from-clipboard"></a>

#### Paste from Clipboard

The *Paste* action is displayed in the table toolbar if the table supports it.

After users copy data from another SAP Fiori elements application or an external application, they can paste it to:

- **The table**

Users set the focus on the table or select an empty row before pasting the data. One or more new rows are created for the pasted data.

This feature is available only for draft-enabled applications and for tables where inline creation or the insertion of empty rows has been enabled.

- **A cell or range of cells, only in grid and responsive tables**

Users select a cell or cell range within the table and paste the data. If the selected cell or cells are in:

- - Active or draft rows, the pasted data replaces the values in those rows.
  - An empty row, new rows are created for the pasted data.

To paste, they can use the *Paste* action in the toolbar or use a keyboard shortcut (**Ctrl\+V** for Microsoft Windows, **Cmd\+V** for MacOS).

<a id="page-limitations"></a>

#### Limitations

- Pasting is supported only for fields that contain a single value, not for complex fields, such as smart links and images.
- If there are validation errors, a dialog displays an error message so the user can take remedial action.
- The greater the number of records copied, the longer the paste operation takes.
- The order of the of the data copied from the spreadsheet can differ from the order in the table in the application after the paste. SAP Fiori elements cannot control this.
- Users cannot paste data into custom columns of tables.
- This feature is not supported for custom tables.

information

Pasting the data from the clipboard into another SAP Fiori elements table can cause formatting issues because the copy action doesn’t separate the content of fields that include more than one value, for example, a field with both an amount and a currency or both a value and its description.

Instead, we recommend users [export the data into a spreadsheet](../../../../ui-elements/export-to-spreadsheet.md#page-top) format that separates multiple values in one field into separate columns, with a single value in each, and then, adjust the format to match the one the target table.

hint

For more information, refer application developers to

- [Tables](https://sapui5.hana.ondemand.com/sdk/#/topic/c0f6592a592e47f9bb6d09900de47412)
- [Copying and Pasting from External Applications to Tables](https://ui5.sap.com/#/topic/f6a8fd2812d9442a9bba2f6fb296c42e)

<a id="page-application-specific-actions"></a>

### Application-Specific Actions

You can define these actions and the text displayed on the buttons.

The application team can control when the action button is displayed and enabled.

For application-specific actions, application teams can define custom keyboard shortcuts.

For more information, see:

- [Action Placement](../../../../foundations/best-practices/global-patterns/action-placement.md#page-top)
- [Terminology for Common Actions](https://www.sap.com/internal/fiori-design-web/terminology-for-common-actions/)

hint

For more information on shortcuts, refer application developers to [Keyboard Shortcuts](https://sapui5.hana.ondemand.com/#/topic/0cd318c83ec5473d9a091c1782d03c21).

<a id="page-actions-disabled-until-the-user-selects-a-row"></a>

### Actions Disabled Until the User Selects a Row

You can set actions in the table toolbar to display as disabled until the user selects one or more table rows for the action.

Note that the development team may call actions that require selection “context-dependent” actions and actions that are enabled without a selection “context-independent” actions.

For more information, see [UI Element States](../../../../foundations/best-practices/ui-elements/ui-element-states.md#page-top).

<a id="page-conditional-enablement-of-navigation-buttons"></a>

### Conditional Enablement of Navigation Buttons

With SAP Fiori elements for OData V4, you can enable buttons that navigate the user to another page or application based on the value of a specific field.

With SAP Fiori elements for OData V2, this feature requires extensions.

For example, you can enable the Generate Purchase Order button only for sales orders with the completed status.

guideline

Implement this feature only when the way to enable the button is obvious to end users.

<a id="page-grouping-actions-in-a-menu-button"></a>

### Grouping Actions in a Menu Button

With SAP Fiori elements for OData V4, you can group actions that have a similar business purpose in a menu button.

Note that when **all the actions** in the the menu have one of the following states, the menu button state matches the one:

- Disabled
- Hidden

<a id="page-messages-for-critical-actions"></a>

### Messages for Critical Actions

For actions that you set as critical, you can display one of the following after the user triggers the action:

- A message toast confirmation
- A confirmation message box to ensure the user wants to proceed with specific critical actions

Also, the backend can require a confirmation on some actions. In this case, the confirmation message is always shown in a message box.

guideline

Overwrite the default message text so it’s meaningful to the users, as shown in the example below. Provide the new text to the development team. Then, the development team updates it in the application’s internationalization (i18n) file for the object type.

Ask the development team whether or not the backend requires confirmations for your use case.

<a id="page-example"></a>

#### Example

\<div\> \<div\>\</div\> \<div\>\<strong\>SAP Fiori elements for OData V2\</strong\>\</div\> \<div\>\<strong\>SAP Fiori elements for OData V4\</strong\>\</div\> \</div\> \<div\> \<div\>\<strong\>Default Text\</strong\>\</div\> \<div\> \<p\>“Do you really want to execute the action \<Action Label\>?”\</p\> \<p\>\<Action Label\> is the label shown on the button.\</p\> \</div\> \<div\>“Do you really want to perform this action?\</div\> \</div\> \<div\> \<div\>\<strong\>Replacement Text\</strong\>\</div\> \<div\>“Activate this product?”\</div\> \<div\>“Do you want to activate this product?”\</div\> \</div\>

For more information, see:

- [Replacing Placeholder Text](../replacing-placeholder-text.md#page-top)
- [Message Handling](../../../../foundations/best-practices/global-patterns/messaging/messaging.md#page-top)
- [UI Text Guidelines for SAP Fiori Apps](../../../../foundations/writing-and-wording/ux-writing/ui-text-guidelines-for-sap-fiori.md#page-top)

<a id="page-messages-for-destructive-actions"></a>

### Messages for Destructive Actions

By default, a message is displayed for confirmation of an action that will delete or destroy important data.

guideline

Overwrite the default message text so it’s meaningful to the users, as shown in the example below. Provide the new text to the development team. Then, the development team updates it in the application’s internationalization (i18n) file for the object type.

Ask the development team whether or not the backend requires confirmations for your use case.

<a id="page-example-1"></a>

#### Example

\<div\> \<div\>\</div\> \<div\>\<strong\>SAP Fiori elements for OData V2\</strong\>\</div\> \<div\>\<strong\>SAP Fiori elements for OData V4\</strong\>\</div\> \</div\> \<div\> \<div\>\<strong\>Default Text\</strong\>\</div\> \<div\> \<p\>The default message reuses the title and the description defined for the object in the table.\</p\> \<ul\> \<li\>In flexible column layout: Delete object \<title\> \<description\>?\</li\> \<li\>For example, “Delete object 12345 (Sales Order)?”\</li\> \<li\>In full screen mode: Delete object \<title\>?\</li\> \<li\>For example, “Delete object 12345?”\</li\> \</ul\> \</div\> \<div\>“Do you really want to perform this action?\</div\> \</div\> \<div\> \<div\>\<strong\>Replacement Text\</strong\>\</div\> \<div\>“Are you sure you really want to delete this product?”\</div\> \<div\>“Are you sure you really want to delete this product?”\</div\> \</div\>

For more information, see:

- [Message Handling](../../../../foundations/best-practices/global-patterns/messaging/messaging.md#page-top)
- [UI Text Guidelines for SAP Fiori Apps](../../../../foundations/writing-and-wording/ux-writing/ui-text-guidelines-for-sap-fiori.md#page-top)

<a id="page-multiple-views-for-a-table"></a>

### Multiple Views for a Table

You can display a table with multiple views, for example, each view of the same table can display different columns or prefiltered states.

For a maximum of three views, a segmented button is displayed. For four or more, the select control is displayed.

With SAP Fiori elements for V4, you can also display the row count for each view next to the view name.

<a id="page-list-report-only-features"></a>

## List Report Only Features

The information below relates **only** to table toolbar actions and settings in the list report floorplan.

<a id="page-standard-actions"></a>

### Standard Actions

By default, *Create* and *Delete* are enabled.

You can disable them.

You can also enable or disable the *Delete* button based on conditions specified in the backend.

**Example**

You can disable deletion for a sales order that has already been paid. When a user selects an item that cannot be deleted, the *Delete* button is disabled. In addition, if the user navigates from this item in the list report to the object page, the *Delete* button is hidden.

warning

In a responsive table, if you put a *Delete* button in the toolbar, do not enable the inline *Delete* for table rows.

<a id="page-create-object-actions"></a>

### Create Object Actions

By default, the create via the object page feature is enabled. The create action opens the object page in create mode so the user can enter the data. Alternatively, you can enable object creation as described the sections below:

<a id="page-via-a-dialog"></a>

#### Via a Dialog

The action opens a dialog in modal view so the user can enter the data.

With both versions of SAP Fiori elements, you can:

- Include a maximum of eight fields in the dialog
- Enable filter values saved in the filter bar to prefill fields in the dialog. This feature requires an extension with SAP Fiori elements for OData V2.

warning

When you enable the object creation via a dialog feature, users cannot navigate to an object page in create mode. Instead, they can navigate to the object page in display mode and switch to edit mode.

Note that when a user clicks *Cancel* in the create dialog, no draft states are maintained.

hint

For more information, refer application developers to:

- [Enabling Object Creation Using the Dialog in the List Report](https://ui5.sap.com/#/topic/ceb9284b16f64f30865ce999dbd56064)

<a id="page-with-default-values-that-prefill-fields-for-the-new-object"></a>

#### With Default Values That Prefill Fields for the New Object

This feature is available with:

- SAP Fiori elements for OData V2 for applications **without** draft handling
- SAP Fiori elements for OData V4

<a id="page-via-a-dialog-with-a-reference-to-an-existing-object-of-the-same-type"></a>

#### Via a Dialog with a Reference to an Existing Object of the Same Type

With SAP Fiori elements for OData V4, application developers can build a custom create action via a dialog that lets the user create a new object with a reference to an existing object of the same type.

The user:

1. Clicks the action button.\
   You can name the button to suit your use case.
2. Selects the value of the existing object to reference in the dialog.
3. Completes the fields for the new object by selecting one or more values to copy from the existing one.
4. Completes additional fields for the new object in the object page.

![Create from existing object](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/frameworks/sap-fiori-elements/tables-and-lists/media_104a4cc90b3026bd75b11042940583fa5b5548916.png?width=750&format=png&optimize=medium)

*Create from existing object*

hint

For more information, refer application developers to:

- [Actions](https://sapui5.hana.ondemand.com/#/topic/cbf16c599f2d4b8796e3702f7d4aae6c)
- [Handling of the preferredmode Parameter](https://sapui5.hana.ondemand.com/#/topic/bfaf3ccf3d6d4735990cc793b21f5529)

<a id="page-copy-object"></a>

### Copy Object

You can place a copy action button in the table toolbar to allow the user to create a new object with the same data as the selected object.

You set the label for the button according to your use case. Otherwise, the default label is *Copy*.

In the toolbar, the *Copy* button is displayed after the *Create* button.

hint

Application developers can define a standard copy action button by annotating a function import action (DataFieldForAction) as a *Copy* action. For more information, refer them to: [Actions in the List Report](https://sapui5.hana.ondemand.com/#/topic/993e99eae4414b73bc7afef9518c79bf).

<a id="page-hiding-actions-in-multiple-content-layout"></a>

### Hiding Actions in Multiple Content Layout

You can hide an action from a toolbar for a specific table when the list report contains multiple views with multiple tables.

For more information, see:

- [Multiple Content Layout](../list-report/list-report-content-area-fiori-elements.md#page-multiple-content-layout)
- [General Layout](../../../../page-types/floorplans/list-report-floorplan-sap-fiori-element.md#usage-general-layout)

<a id="page-add-card-to-insights"></a>

### Add Card to Insights

By default, the *Add Card to Insights* option is displayed in the overflow toolbar of list report tables with the single content layouts when My Home in SAP S/4HANA Cloud is enabled.

You can ask the application development team to turn the option off.

For more information, see: [Simple Content Layout](../list-report/list-report-content-area-fiori-elements.md).

hint

For more information on card creation and disabling it, refer application developers to [Creating Cards for the Insights Section of My Home in SAP S/4HANA Cloud](https://sapui5.hana.ondemand.com/#/topic/9b13559ef978405a99e8b624a87daf31).

<a id="page-object-page-only-features"></a>

## Object Page Only Features

The information below relates **only** to table toolbar actions and settings in the object page floorplan.

<a id="page-search"></a>

### Search

You can enable a search on the table.

The limit for search strings is 1000 characters.

For more information, see [Search](../../../../ui-elements/search.md#page-top).

<a id="page-edit"></a>

### Edit

By default, *Edit* is displayed when the business object shown in the table is editable.

<a id="page-delete"></a>

### Delete

By default, *Delete* is displayed in edit mode when the business object shown in the table is deletable.

You can enable or disable the *Delete* action to allow users to delete only in certain conditions.

For example, after the sales items for a Sales Order have shipped, you can hide the *Delete* action for the items. When a user selects an item that cannot be deleted, the *Delete* action is disabled.

When multiple selection is enabled for the table, the *Delete* action is enabled if at least one selected item is deletable.

warning

In a responsive table, if you put a *Delete* action in the toolbar, do not enable the inline *Delete* for table rows.

<a id="page-subobject-creation"></a>

### Subobject Creation

By default:

- *Create* is displayed in edit mode when the business object shown in the table is editable. For specific circumstances when the *Create* button is disabled, see [Create Action Visibility](tables-toolbar.md#page-create-action-visibility) below.
- The default creation action is via the suboject page — the action opens the subobject page in create mode so the user can enter the data.

You can:

- Enable or disable the *Create* action to allow users to create subobjects only in certain conditions. For example, after a sales order reaches the Delivery is Shipped status, you can hide the *Create Sales Item* action.
- Enable creation of a subobject via a dialog with 8 fields maximum. The action opens a dialog in modal view so the user can enter the data. The dialog must contain all the mandatory fields for the subobject. With SAP Fiori elements for OData V2, you can enable filter values saved in the filter bar to prefill fields in the *Create* dialog.
- Enable inline create for draft-enabled applications in grid and responsive tables with SAP Fiori elements for V4. See [Inline Creation](tables-toolbar.md#page-inline-creation) below.
- Enable default values to prefill the fields for the new object. This feature is available with SAP Fiori elements for OData V4, and with SAP Fiori elements for OData V2 for applications **without** draft handling.

guideline

Replace the default dialog title or subobject page title “New Item” to reflect the name of the subobject and to provide a name for unnamed objects that’s meaningful to the user.

For more information, see:

- [Create Items](../../../../foundations/best-practices/global-patterns/object-handling/manage-objects-with-the-global-flow.md#page-create-items)
- [Add Items](../../../../ui-elements/responsive-table.md#usage-add-items)

<a id="page-create-action-visibility"></a>

### Create Action Visibility

Whether or not the *Create* action is visible in the table toolbar depends on:

- The object page mode.
- Whether the flow is global or local.
- Where the user enters the data for the new subobject — in the subobject page or directly in the table with the inline edit.

\<div\> \<div\>\<strong\>Flow Type\</strong\>\</div\> \<div\>\<strong\>Read Mode for All Tables\</strong\>\</div\> \<div\>\<strong\>Edit Mode for Tables with Subobject Pages\</strong\>\</div\> \<div\>\<strong\>Edit Mode for Tables with Inline Edit\</strong\>\</div\> \</div\> \<div\> \<div\>\<strong\>Global Flow for Draft-Enabled Applications with Fiori Elements for OData V2\</strong\>\</div\> \<div\> \<ul\> \<li\>Navigation indicators \<span class\="icon icon-navigation-right-arrow"\>\</span\>are visible (if required).\</li\> \<li\>\<em\>Create\</em\> button is not visible.\</li\> \</ul\> \</div\> \<div\> \<ul\> \<li\>Navigation indicators \<span class\="icon icon-navigation-right-arrow"\>\</span\>are visible (if required).\</li\> \<li\>\<em\>Create\</em\> button is visible.\</li\> \</ul\> \</div\> \<div\> \<ul\> \<li\>Navigation indicators \<span class\="icon icon-navigation-right-arrow"\>\</span\>are visible (if required).\</li\> \<li\>\<em\>Create\</em\> button is visible.\</li\> \</ul\> \</div\> \</div\> \<div\> \<div\>\<strong\>Local Flow for Non-Draft Enabled Applications\</strong\>\</div\> \<div\> \<ul\> \<li\>Navigation indicators \<span class\="icon icon-navigation-right-arrow"\>\</span\>are visible (if required).\</li\> \<li\>\<em\>Create\</em\> button is visible.\</li\> \</ul\> \</div\> \<div\> \<ul\> \<li\>Navigation indicators \<span class\="icon icon-navigation-right-arrow"\>\</span\>are not visible.\</li\> \<li\>\<em\>Create\</em\> button is not visible.\</li\> \</ul\> \</div\> \<div\>Not Supported.\</div\> \</div\>

<a id="page-inline-creation"></a>

### Inline Creation

You can enable inline creation of entries for applications with draft handling enabled. The *Create* action is displayed in the table toolbar in edit mode.

The inline creation adds a new row to the table where the users can enter the subobject data.

By default, the new row is highlighted in blue and displayed at the top of the table. The highlighting disappears after the users save the data.

You can:

- Work with the development team to define a custom sort order.
- Enable default values to prefill the fields for the new object.

For more information, see [Add Items](../../../../ui-elements/responsive-table.md#usage-add-items).

<a id="page-prefilling-fields-for-a-new-object"></a>

### Prefilling Fields for a New Object

You can turn this on in draft-enabled applications for the default create action via the object page, where the user navigates to another application to enter the data in the new object page.

The new object must be the main object on the object page.

You determine both the fields to prefill and the default values for the fields.

<a id="page-full-screen-mode-for-table-display"></a>

### Full Screen Mode for Table Display

You can enable full screen mode for a table. However, it is generally not recommended.

Users click the *Maximize* action in the toolbar to display to the table in a dialog. They can return to the object page by clicking either the *Minimize* or *Close* action.

For more information on the restrictions for this feature, see [Maximize/Minimize](../../../../ui-elements/smart-table.md#usage-maximize--minimize).

<a id="page-content-switch-for-table-views"></a>

### Content Switch for Table Views

The number of views defined for a table determines the UI control that lets users [switch the table views](../../../../ui-elements/table-bar.md#usage-content-switch):

- A [segmented button](../../../../ui-elements/button.md) for a maximum of three views
- A [select control](../../../../ui-elements/select.md#page-top) for four or more views.

By default, the count or number of records in the view is not displayed next to the title of the content switch for table views for performance reasons. Talk to the development team about how displaying the counts impacts performance for your use case.

<a id="page-related-links"></a>

## Related Links

<a id="page-elements-and-controls"></a>

#### Elements and Controls

- [Table Overview](../../../../foundations/best-practices/ui-elements/tables/table-overview.md#page-top) (guidelines)
- [Table Personalization (Overview)](../../../../foundations/best-practices/ui-elements/tables/overview-table-personalization.md#page-top) (guidelines)
- [List Report Floorplan](../../../../page-types/floorplans/list-report-floorplan-sap-fiori-element.md#page-top) (guidelines)
- [Object Page Floorplan](../../../../page-types/floorplans/object-page.md#page-top) (guidelines)
- [Infobar](../../../../ui-elements/infobar.md#page-top) (guidelines)

<a id="page-implementation"></a>

#### Implementation

- [Configuring Tables](https://sapui5.hana.ondemand.com/sdk/#/topic/f4eb70f4808b48adb6ea03a4017aba24.html)
- [Configuring Further Common Features](https://sapui5.hana.ondemand.com/#/topic/a4d3c46175b34ac095245167dd2b787f)
- [Settings for List Report Tables](https://sapui5.hana.ondemand.com/#/topic/4c2d17aec55b4162b19f1b573b5a4f99)
- [Settings for Object Page Tables](https://sapui5.hana.ondemand.com/#/topic/47425bb6d37b426da027621abf4a14c3)
- [Adapting the UI: List Report and Object Page](https://sapui5.hana.ondemand.com/#/topic/0d2f1a9ebd2d4a4c906216ded1d33783)

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/discover/frameworks/sap-fiori-elements/tables-and-lists/tables-toolbar": {"": "page-top", "table-toolbar": "page-top", "intro": "page-intro", "feature-availability": "page-feature-availability", "list-report-and-object-page-features": "page-list-report-and-object-page-features", "table-personalization-actions": "page-table-personalization-actions", "show--hide-details": "page-show--hide-details", "mass-edit": "page-mass-edit", "list-report": "page-list-report", "object-page": "page-object-page", "fields-displayed-in-the-edit-dialog": "page-fields-displayed-in-the-edit-dialog", "export": "page-export", "copy-and-paste": "page-copy-and-paste", "copy-to-clipboard": "page-copy-to-clipboard", "paste-from-clipboard": "page-paste-from-clipboard", "limitations": "page-limitations", "application-specific-actions": "page-application-specific-actions", "actions-disabled-until-the-user-selects-a-row": "page-actions-disabled-until-the-user-selects-a-row", "conditional-enablement-of-navigation-buttons": "page-conditional-enablement-of-navigation-buttons", "grouping-actions-in-a-menu-button": "page-grouping-actions-in-a-menu-button", "messages-for-critical-actions": "page-messages-for-critical-actions", "example": "page-example", "messages-for-destructive-actions": "page-messages-for-destructive-actions", "example-1": "page-example-1", "multiple-views-for-a-table": "page-multiple-views-for-a-table", "list-report-only-features": "page-list-report-only-features", "standard-actions": "page-standard-actions", "create-object-actions": "page-create-object-actions", "via-a-dialog": "page-via-a-dialog", "with-default-values-that-prefill-fields-for-the-new-object": "page-with-default-values-that-prefill-fields-for-the-new-object", "via-a-dialog-with-a-reference-to-an-existing-object-of-the-same-type": "page-via-a-dialog-with-a-reference-to-an-existing-object-of-the-same-type", "copy-object": "page-copy-object", "hiding-actions-in-multiple-content-layout": "page-hiding-actions-in-multiple-content-layout", "add-card-to-insights": "page-add-card-to-insights", "object-page-only-features": "page-object-page-only-features", "search": "page-search", "edit": "page-edit", "delete": "page-delete", "subobject-creation": "page-subobject-creation", "create-action-visibility": "page-create-action-visibility", "inline-creation": "page-inline-creation", "prefilling-fields-for-a-new-object": "page-prefilling-fields-for-a-new-object", "full-screen-mode-for-table-display": "page-full-screen-mode-for-table-display", "content-switch-for-table-views": "page-content-switch-for-table-views", "related-links": "page-related-links", "elements-and-controls": "page-elements-and-controls", "implementation": "page-implementation"}} -->
