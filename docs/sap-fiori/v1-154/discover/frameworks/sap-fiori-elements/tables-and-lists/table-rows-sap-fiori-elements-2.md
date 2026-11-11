# Table Rows

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/frameworks/sap-fiori-elements/tables-and-lists/table-rows-sap-fiori-elements-2)

information

No longer maintained, this article reflects the SAPUI5 version 1.136 release of SAP Fiori Elements for OData V2 and SAP Fiori Elements for OData V4.

To explore the design capabilities of SAP Fiori elements for OData V4 and the various options for the building blocks, and to experiment with their behavior – both standalone and when used in standard floorplans or custom pages, see: the [SAP Fiori Development Portal](https://sapui5.hana.ondemand.com/test-resources/sap/fe/core/fpmExplorer/index.html#/topic/introduction).



<a id="page-intro"></a>

## Intro

The SAP Fiori elements templates support the features and settings for table rows or inline items detailed below.

For design information see the table guidelines, starting with [Table Overview](../../../../foundations/best-practices/ui-elements/tables/table-overview.md#page-top), and the links below.

<a id="page-feature-availability"></a>

## Feature Availability

\<div\> \<div\>\</div\> \<div\>\</div\> \</div\> \<div\> \<div\> \<h4 id\="actions"\>Actions\</h4\> \</div\> \<div\> \<h4 id\="availability"\>Availability\</h4\> \</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Ftables-and-lists%2Ftable-rows-sap-fiori-elements-2%23empty-row-for-data-entry-in-create-and-edit-modes"\>Empty Row for Data Entry in Create and Edit Modes\</a\>\</div\> \<div\> \<p\>Available in an object page for responsive and grid tables: the table displays an empty row for data entry.\</p\> \<p\>You can turn it off for edit mode.\</p\> \</div\> \</div\> \<div\> \<div\>Editable Multi-Input Fields\</div\> \<div\>Available in an object page in edit mode for all tables.\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Ftables-and-lists%2Ftable-rows-sap-fiori-elements-2%23inline-actions"\>Inline Actions\</a\>\</div\> \<div\>Available\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Ftables-and-lists%2Ftable-rows-sap-fiori-elements-2%23direct-edit"\>Direct Edit\</a\>\</div\> \<div\>Available for responsive and grid tables with SAP Fiori elements for OData V2\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Ftables-and-lists%2Ftable-rows-sap-fiori-elements-2%23conditional-enablement-of-navigation-buttons"\>Conditional Enablement of Navigation Buttons\</a\>\</div\> \<div\> \<p\>For list report and object pages:\</p\> \<ul\> \<li\>Available with SAP Fiori elements for OData V4\</li\> \<li\>Requires an extension with SAP Fiori elements for OData V2\</li\> \</ul\> \</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Ftables-and-lists%2Ftable-rows-sap-fiori-elements-2%23item-selection"\>Single Item Selection\</a\>\</div\> \<div\>Default\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Ftables-and-lists%2Ftable-rows-sap-fiori-elements-2%23item-selection"\>Multiple Item Selection\</a\>\</div\> \<div\>Available\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Ftables-and-lists%2Ftable-rows-sap-fiori-elements-2%23item-selection"\>Item Limit for Multiple Selection\</a\>\</div\> \<div\>200 by default for grid tables, analytical tables and tree tables. You can change the limit.\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Ftables-and-lists%2Ftable-rows-sap-fiori-elements-2%23delete"\>Delete\</a\>\</div\> \<div\>Available in responsive tables only\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Ftables-and-lists%2Ftable-rows-sap-fiori-elements-2%23custom-actions"\>Custom Actions\</a\>\</div\> \<div\>Available\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Ftables-and-lists%2Ftable-rows-sap-fiori-elements-2%23messages-for-critical-actions"\>Messages for Critical Actions\</a\>\</div\> \<div\>Default, replace the generic placeholder text with meaningful text for the user.\</div\> \</div\> \<div\> \<div\> \<h4 id\="display"\>Display\</h4\> \</div\> \<div\> \<h4 id\="availability-1"\>Availability\</h4\> \</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Ftables-and-lists%2Ftable-rows-sap-fiori-elements-2%23read-only-field"\>Restrict Field to Read Only in a Table\</a\>\</div\> \<div\>Available with SAP Fiori elements for OData V4\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Ftables-and-lists%2Ftable-rows-sap-fiori-elements-2%23editing-status"\>Editing Status\</a\>\</div\> \<div\>For draft-enabled applications, displayed by default in the responsive table and grid table in a list report. With SAP Fiori elements for OData V4, it is also displayed by default in a tree table.\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Ftables-and-lists%2Ftable-rows-sap-fiori-elements-2%23rating-indicator"\>Rating Indicator\</a\>\</div\> \<div\>Available\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Ftables-and-lists%2Ftable-rows-sap-fiori-elements-2%23progress-indicator"\>Progress Indicator\</a\>\</div\> \<div\>Available\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Ftables-and-lists%2Ftable-rows-sap-fiori-elements-2%23quick-contact-view"\>Quick Contact View\</a\>\</div\> \<div\>Available\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Ftables-and-lists%2Ftable-rows-sap-fiori-elements-2%23avatar-and-other-images"\>Avatar\</a\>\</div\> \<div\>Available\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Ftables-and-lists%2Ftable-rows-sap-fiori-elements-2%23avatar-and-other-images"\>Avatar Tooltip\</a\>\</div\> \<div\>Available\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Ftables-and-lists%2Ftable-rows-sap-fiori-elements-2%23avatar-and-other-images"\>Other Images\</a\>\</div\> \<div\>Available with live box mode only\</div\> \</div\> \<div\> \<div\>Table Cells with Multiple Values\</div\> \<div\> \<p\>Available with SAP Fiori elements for OData V4\</p\> \<p\>In edit mode, the multiple values fields are editable in object page tables.\</p\> \<p\>The cells that displayed multiple values in the table onscreen are empty when exported to a spreadsheet.\</p\> \</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Ftables-and-lists%2Ftable-rows-sap-fiori-elements-2%23highlighting-line-items"\>Highlighting New Line Items\</a\>\</div\> \<div\> \<p\>Available with SAP Fiori elements for OData V2\</p\> \<p\>Default with SAP Fiori elements for OData V4 for grid and responsive tables in draft-enabled applications\</p\> \</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Ftables-and-lists%2Ftable-rows-sap-fiori-elements-2%23highlighting-line-items"\>Highlighting Line Items Based on Criticality\</a\>\</div\> \<div\>Available\</div\> \</div\> \<div\> \<div\> \<h4 id\="responsive-table-only"\>Responsive Table Only\</h4\> \</div\> \<div\> \<h4 id\="availability-2"\>Availability\</h4\> \</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Ftables-and-lists%2Ftable-rows-sap-fiori-elements-2%23multiple-fields-in-a-single-column"\>Multiple Fields in a Single Column\</a\>\</div\> \<div\>Available\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Ftables-and-lists%2Ftable-rows-sap-fiori-elements-2%23smart-micro-chart"\>Smart Micro Chart\</a\>\</div\> \<div\>Available\</div\> \</div\>

<a id="page-actions"></a>

## Actions

<a id="page-empty-row-for-data-entry-in-create-and-edit-modes"></a>

### Empty Row for Data Entry in Create and Edit Modes

With this feature, when the object page is in create or edit mode, responsive tables and grid tables display one empty row where the users can enter data for a new subobject.

The empty row:

- Is displayed at the top of the responsive table.\
  The toolbar has no *Create* button.
- Is displayed at the end of a grid table.\
  The *Create* button in the toolbar scrolls to the empty row at the end of the table and puts the focus on the first editable field.
- Has no inline navigation action to the item via the chevron.
- Cannot be sorted or grouped because it doesn’t exist in the table on the back end.

With SAP Fiori elements for OData V4, you can set the empty row to be deletable.

If the users delete all the empty rows in the table, a new one is added so they can continue data entry.

![An empty row is displayed in the responsive table in create or edit mode](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/frameworks/sap-fiori-elements/tables-and-lists/media_1948a2122825f177b562e760408c8a2a24ccbb7f9.png?width=750&format=png&optimize=medium)

*An empty row is displayed in the responsive table in create or edit mode*

<a id="page-automatic-creation-of-a-new-empty-row"></a>

#### Automatic Creation of a New Empty Row

After users start to enter data in one field in the empty row, a new empty row is added underneath it so they can continue data entry for either one column or one row at a time.

The row with data in one field:

- Is highlighted with a blue line to its left to show it’s a newly created draft
- Displays the navigation chevron
- Can also display an inline delete action
- Displays error messages for [mandatory fields](table-rows-sap-fiori-elements-2.md#page-mandatory-fields) without a value.

If users do not enter data in a new empty row, it is removed when the users save.

![After the user starts entering data in the empty row, a new one is displayed](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/frameworks/sap-fiori-elements/tables-and-lists/media_1ba3ae991c17d8b82d83b119bd80da97c83474726.png?width=750&format=png&optimize=medium)

*After the user starts entering data in the empty row, a new one is displayed*

<a id="page-drafts-saved-for-rows"></a>

#### Drafts Saved for Rows

A draft for a once empty row is saved after the users:

- Shift the focus away from the input field in the row with SAP Fiori elements for OData V4
- Have shifted their focus away from the input field in the row and an interval of 20 seconds has passed with SAP Fiori elements for OData V2

<a id="page-enablement-options"></a>

#### Enablement Options

In draft-enabled applications, with both versions of SAP Fiori elements, you can enable or disable this feature for:

- An application so the setting applies to all grid tables and responsive tables in all object pages
- A table so it applies only to the table

When settings are made at **both** application and table levels, the table setting takes priority.

Additionally, with SAP Fiori elements for OData V2, you can enable or disable the feature at the object page level. When the settings are made at application, object page, and table levels, the setting at the most granular level takes priority, as follows: table, object page, application.

<a id="page-user-enabled-creation-of-empty-rows-in-edit-mode"></a>

##### User-Enabled Creation of Empty Rows in Edit Mode

In edit mode, you can turn off the default creation of empty rows for tables whose maintenance mostly requires updating data in existing rows.

If the users want to create additional rows, the *Create* button lets them enable the automatic creation of one empty row.

On first click, the *Create* button creates the empty row. On subsequent clicks, the *Create* button moves the focus to the first editable field in the first empty table row. After the users save their changes, the automatic creation of empty rows is turned off.

<a id="page-additional-settings"></a>

#### Additional Settings

When you enable the empty row creation, for the empty row, you can also set:

- [Mandatory fields](table-rows-sap-fiori-elements-2.md#page-mandatory-fields)
- Default values to populate fields
- Fields to be read-only at creation time and become editable only after the row is saved

<a id="page-mandatory-fields"></a>

##### Mandatory Fields

In create and edit modes, both versions of SAP Fiori elements guide users in completing the required fields for an empty row, as follows:

- With SAP Fiori elements for OData V4, a red asterisk (\*) is displayed in the column header label for the mandatory fields.
- Both SAP Fiori elements for OData V2 and V4 show an error message strip above the table:

  - When the table does not display mandatory columns. It instructs users to display the columns from the table settings.
  - When mandatory fields are not filled. In addition to the message strip for the table, the mandatory field displays a value state message. “*Enter a value*” is the the placeholder message text.

guideline

Replace the placeholder text to specify the value to enter with wording more meaningful to the users, for example, “*Enter a delivery date.*”

You can do this in the i18n file for the application.

For more information see: [Replacing Placeholder Text (SAP Fiori Elements)](../replacing-placeholder-text.md#page-top).

<a id="page-inline-actions"></a>

### Inline Actions

You can define actions for table rows or inline items. The action types can be:

- Actions that occur in the system while the user stays on the list report screen, for example *Approve* or *Reject*.
- Actions that navigate to a different application, for example, when the user can open a purchase requisition from a specific purchase order in the table.

When a page contains a grid table, an analytical table, or tree table that leads to object or subobject pages, users can navigate to the object or subject page at row level. The *Show Detail* button is not displayed in these tables. Instead, users can click the navigation indicator: :icon-navigation-right-arrow.

<a id="page-direct-edit"></a>

#### Direct Edit

You can enable this action to let users navigate from the table row to the corresponding object page in edit mode with the *Edit* icon :icon-edit with SAP Fiori elements for OData V2.

This feature is available for responsive and grid tables. When it’s enabled, the object page footer displays the *[Save and Next](../object-page/object-page-footer-bar-sap-fiori-elements.md#page-save-and-next)* button.

For more information, see:

- [Action Placement](../../../../foundations/best-practices/global-patterns/action-placement.md#page-top)
- [UI Text Guidelines for SAP Fiori](../../../../foundations/writing-and-wording/ux-writing/ui-text-guidelines-for-sap-fiori.md#page-word-choice)

<a id="page-conditional-enablement-of-navigation-buttons"></a>

### Conditional Enablement of Navigation Buttons

In list reports and object pages:

- With SAP Fiori elements for OData V4, you can enable buttons that navigate the user to another page or application based on the value of a specific field.
- With SAP Fiori elements for OData V2, this feature requires extensions.

For example, you can enable the Generate Purchase Order button only for sales orders with the completed status.

guideline

Implement this feature only when the way to enable the button is obvious to end users.

<a id="page-item-selection"></a>

### Item Selection

Both versions of SAP Fiori elements allow you to determine whether users can select:

- One table row for a toolbar action, using a radio button.
- Multiple table rows for a toolbar action, using checkboxes.\
  For an object page, you can enable selection of multiple rows for **all the tables** on the page, or for **specific tables only**.\
  For an analytical table, grid table, or tree table, ask the development team to use the [Multi-Selection Plugin](../../../../ui-elements/analytical-table-alv.md#usage-select).

When the selection of multiple rows is enabled for a table, both versions of SAP Fiori elements have the following defaults that you can change:

- Display of either the *Clear All* or *Select All* checkbox in the header of the selection column. The two versions differ in the way they do this.\
  For complete information, see: [Clear All / Select All](table-features-sap-fiori-elements.md#page-clear-all--select-all).
- A limit of 200 rows that the user can select at once for grid tables, analytical tables and tree tables.\
  You can change the limit. We recommend you consult the application team on how a change would impact performance.

<a id="page-sap-fiori-elements-for-odata-v2"></a>

#### SAP Fiori Elements for OData V2

By default, single selection is enabled for a table. You can enable multiple item selection, known by application developers as multiselect.

<a id="page-sap-fiori-elements-for-odata-v4"></a>

#### SAP Fiori Elements for OData V4

With the default auto mode, the application checks whether any table toolbar actions depend on item selection to be enabled. If not:

- In display mode, item selection is not possible.
- In edit mode, when the delete action is enabled, multiple selection is also enabled.

Instead, you can enable one of the following selection modes:

- None:

  - Display mode allows no item selection.
  - Edit mode allows multiple item selection when a *Delete* action is available in the table toolbar.
- Single: Both display and edit modes allow single item selection.
- Multi: Both display and edit modes allow multiple item selection.

warning

When you enable multiple selection for the **table**, do not enable a delete action in the **table rows**. The application will fail to load when both these features are enabled.

Instead, enable a delete action for the **table**. The delete action is then available in the table toolbar.

For more information, see:

- Responsive Table: [Select](../../../../ui-elements/responsive-table.md#usage-select)
- Analytical Table: [Select](../../../../ui-elements/analytical-table-alv.md#usage-select)
- Grid Table: [Select](../../../../ui-elements/grid-table.md#usage-select)
- Tree Table: [Selection Modes](../../../../ui-elements/tree.md#usage-selection-modes)

hint

For more information, refer the development team to:

- [Enabling Multiple Selection in Tables](https://ui5.sap.com/#/topic/116b5d82e8c545e2a56e1b51b8b0a9bd)
- [Multi-Selection Plugin](../../../../ui-elements/analytical-table-alv.md#usage-select)

<a id="page-delete"></a>

### Delete

In responsive tables only, you can:

- Display an inline delete action.
- Prevent the deletion of certain rows.

In support of best design practices, SAP Fiori elements **does not** allow you to combine an **inline** delete action with a **central** delete action in the toolbar.

For more information, see [Delete Single Item Rows](../../../../ui-elements/responsive-table.md#usage-delete-single-item-rows).

<a id="page-custom-actions"></a>

### Custom Actions

You can define custom inline actions.

Because custom inline actions are grouped, you cannot control their exact display order. However, you can control which columns display the groups.

<a id="page-messages-for-critical-actions"></a>

### Messages for Critical Actions

For actions that you set as critical, you can display one of the following after the user triggers the action:

- A message toast confirmation
- A confirmation message box to check the users want to proceed with specific critical actions

Also, the backend can require a confirmation on some actions. In this case, the confirmation message is always shown in a message box.

guideline

Replace the generic placeholder text in the messages with text that’s meaningful to the users, as shown in the example below. You do this by providing the new text to the develoment team for update in the application’s internationalization (i18n) file for the object type.

Ask the development team whether or not the backend requires confirmations for your use case.

<a id="page-example"></a>

#### Example

\<div\> \<div\>\</div\> \<div\>\<strong\>SAP Fiori elements for OData V2\</strong\>\</div\> \<div\>\<strong\>SAP Fiori elements for OData V4\</strong\>\</div\> \</div\> \<div\> \<div\>\<strong\>Default Text\</strong\>\</div\> \<div\> \<p\>“Do you really want to execute the action \<Action Label\>?”\</p\> \<p\>\<Action Label\> is the label shown on the button.\</p\> \</div\> \<div\>“Do you really want to perform this action?\</div\> \</div\> \<div\> \<div\>\<strong\>Replacement Text\</strong\>\</div\> \<div\>“Are you sure you really want to activate this product?”\</div\> \<div\>“Are you sure you really want to activate this product?”\</div\> \</div\>

For more information, see [UI Text Guidelines for SAP Fiori Apps](../../../../foundations/writing-and-wording/ux-writing/ui-text-guidelines-for-sap-fiori.md#page-top).

<a id="page-display"></a>

## Display

You can include the display features described below in a table row or inline item.

<a id="page-read-only-field"></a>

### Read-Only Field

With SAP Fiori elements for OData V4, you can set a field to display as read-only in a table, but set it as editable in another place on the UI.

<a id="page-editing-status"></a>

### Editing Status

By default, for draft-enabled applications, in a list report, the editing status is displayed:

- In the first column of a responsive table
- In a separate column, next to the key column, in a grid table. The column is unlabeled. Users can hide or display it by deselecting or selecting *Edit Status* in the table personalization dialog.

You can also add the semantic key to the status.

The edit status reflects the state of the object or item in the processing cycle. For example, it can give the user information about the state of completion for the item or whether it’s currently available.

- For Unsaved Changes and Locked statuses, a popover displays the full name or technical name of the user who last changed the object when the name is available. “Another user” is displayed when it’s not.
- For Draft, Unsaved Changes and Locked statuses, a popover displays the user who last changed the item and the time of the change.

For more information, see [Tables](../../../../foundations/best-practices/global-patterns/object-handling/draft-handling.md#page-tables).

<a id="page-rating-indicator"></a>

### Rating Indicator

You can add an inline, read-only rating indicator and define a maximum rating of up to five stars. By default, five stars is the maximum.

The number of stars displayed depends on the value of a field in the backend. Decimal values are rounded up or down and when the value after the decimal point falls between x.25 and x.74, it is represented by a half star.

**With extensions,** you can enable editing of the rating indicator

For more information, see [Rating Indicator](../../../../ui-elements/rating-indicator.md#page-top).

<a id="page-progress-indicator"></a>

### Progress Indicator

You can:

- Enable an inline progress indicator to visually represent the level of completion of a project or goal, for example.
- Set the progress measure as a percentage or an absolute number, for example 3 or 8\.
- Configure the progress bar to reflect the state of progress with color, based on the criticality of the progress.

For more information, see [Progress Indicator](../../../../ui-elements/progress-indicator.md#page-top).

<a id="page-quick-contact-view"></a>

### Quick Contact View

You can add a quick view to a contact to display key contact details in a popover.

For applications with Microsoft Team integration, the contact quick view card displays options for starting an audio call, video call, or chat in with the contact in Microsoft Teams.

For more information, see [Quickview](../../../../ui-elements/quickview.md#page-top).

<a id="page-avatar-and-other-images"></a>

### Avatar and Other Images

You can display an avatar in the row and set a tooltip that displays when the focus is on the avatar.

warning

Other images are not displayed correctly within the table borders. Only use them with live box mode.

For more information, see [Avatar](../../../../ui-elements/avatar.md#page-top).

<a id="page-highlighting-line-items"></a>

### Highlighting Line Items

By default, with SAP Fiori elements for OData V4, in draft-enabled applications, a newly created item in draft status is always highlighted in blue in grid and responsive tables.

Highlighting of new line items in draft-enabled applications is available with both SAP Fiori elements for OData V2 and V4.

You can also define highlighting and icons for line items based on their criticality.

After a newly created item is saved, it is highlighted according to the criticality, as follows:

- Green for success (criticality value 3\)
- Yellow for warning (criticality value 2\)
- Red for error (criticality value 1\)
- No highlighting for no criticality (criticality value 0\)

<a id="page-responsive-table-only"></a>

## Responsive Table Only

In a responsive table, you can include the display features described below in a table row or inline item.

<a id="page-multiple-fields-in-a-single-column"></a>

### Multiple Fields in a Single Column

You can combine multiple IDs, descriptions, and action buttons in a single column in a responsive table.

For example, you can display the following in a single column:

- Company name
- Company ID
- Items in Stock
- Progress Indicator for Items in Stock
- Overall value of the Items
- Multiple Action buttons that allow the user to both:

  - Execute an action while staying on the list report page
  - Navigate to other objects and applications

The visibility and position in the table of a column that combines multiple fields can be changed.

<a id="page-field-labels"></a>

#### Field Labels

By default, with SAP Fiori elements for OData V4, when a column contains a field group with more than one field, the labels for those fields are not displayed.

You can enable the display of a label for each field. Then, the field group label is displayed as the column title in the header.

**Limitation on Export to Spreadsheet**

When users export a table with a column that contains multiple fields to a spreadsheet, only the **first piece of information** displayed in the column is exported.

<a id="page-related-links"></a>

## Related Links

<a id="page-elements-and-controls"></a>

#### Elements and Controls

- [Table Overview](../../../../foundations/best-practices/ui-elements/tables/table-overview.md#page-top) (guidelines)
- [List Report Floorplan](../../../../page-types/floorplans/list-report-floorplan-sap-fiori-element.md#page-top) (guidelines)
- [Object Page Floorplan](../../../../page-types/floorplans/object-page.md#page-top) (guidelines)

<a id="page-implementation"></a>

#### Implementation

- [Configuring Tables](https://ui5.sap.com/#/topic/f4eb70f4808b48adb6ea03a4017aba24.html)
- [Settings for List Report Tables](https://ui5.sap.com/#/topic/4c2d17aec55b4162b19f1b573b5a4f99)
- [Settings for Object Page Tables](https://ui5.sap.com/#/topic/47425bb6d37b426da027621abf4a14c3)
- [Adapting the UI: List Report and Object Page](https://ui5.sap.com/#/topic/0d2f1a9ebd2d4a4c906216ded1d33783)

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/discover/frameworks/sap-fiori-elements/tables-and-lists/table-rows-sap-fiori-elements-2": {"": "page-top", "table-rows": "page-top", "intro": "page-intro", "feature-availability": "page-feature-availability", "actions": "page-actions", "empty-row-for-data-entry-in-create-and-edit-modes": "page-empty-row-for-data-entry-in-create-and-edit-modes", "automatic-creation-of-a-new-empty-row": "page-automatic-creation-of-a-new-empty-row", "drafts-saved-for-rows": "page-drafts-saved-for-rows", "enablement-options": "page-enablement-options", "user-enabled-creation-of-empty-rows-in-edit-mode": "page-user-enabled-creation-of-empty-rows-in-edit-mode", "additional-settings": "page-additional-settings", "mandatory-fields": "page-mandatory-fields", "inline-actions": "page-inline-actions", "direct-edit": "page-direct-edit", "conditional-enablement-of-navigation-buttons": "page-conditional-enablement-of-navigation-buttons", "item-selection": "page-item-selection", "sap-fiori-elements-for-odata-v2": "page-sap-fiori-elements-for-odata-v2", "sap-fiori-elements-for-odata-v4": "page-sap-fiori-elements-for-odata-v4", "delete": "page-delete", "custom-actions": "page-custom-actions", "messages-for-critical-actions": "page-messages-for-critical-actions", "example": "page-example", "display": "page-display", "read-only-field": "page-read-only-field", "editing-status": "page-editing-status", "rating-indicator": "page-rating-indicator", "progress-indicator": "page-progress-indicator", "quick-contact-view": "page-quick-contact-view", "avatar-and-other-images": "page-avatar-and-other-images", "highlighting-line-items": "page-highlighting-line-items", "responsive-table-only": "page-responsive-table-only", "multiple-fields-in-a-single-column": "page-multiple-fields-in-a-single-column", "field-labels": "page-field-labels", "related-links": "page-related-links", "elements-and-controls": "page-elements-and-controls", "implementation": "page-implementation"}} -->
