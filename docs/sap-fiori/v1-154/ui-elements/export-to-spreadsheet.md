# Export to Spreadsheet

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/export-to-spreadsheet)

“Export to Spreadsheet” is a utility for exporting data from an app to a spreadsheet, enabling users to work with the data in common spreadsheet applications. Typical use cases are to mix the data with other sources, perform complex calculations, or change the layout of the data (for example, to present the content differently).

<a id="page-sapuiexportspreadsheet"></a>

#### sap.ui.export.Spreadsheet

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/export-to-spreadsheet/usage)

<a id="usage-intro"></a>

## Intro

“Export to Spreadsheet” is a utility for exporting data from an app to a spreadsheet, enabling users to work with the data in common spreadsheet applications. Typical use cases are to mix the data with other sources, perform complex calculations, or change the layout of the data (for example, to present the content differently).

<a id="usage-usage"></a>

## Usage

<a id="usage-use-export-to-spreadsheet-if"></a>

### Use “Export to Spreadsheet” if:

- Users need to work with the data in common spreadsheet applications.
- Exported data should be the same as displayed (for example, taking visible columns, column order, filter, and sort settings into account).
- The amount of data to be exported is limited.

<a id="usage-do-not-use-export-to-spreadsheet-if"></a>

### Do not use “Export to Spreadsheet” if:

- You want to export a complete database table. Use custom-built exporters instead.
- You need to export large tables. Use custom-built exporters instead.

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

“Export to Spreadsheet” can be used in all cases where the exported data can be represented in a tabular format. The export is independent of the control used to display the data in the app. It can be used not only for [tables](../foundations/best-practices/ui-elements/tables/table-overview.md#page-top), but also for all other controls that work internally with tabular or hierarchical data, such as [charts](chart.md#page-top).

<a id="usage-content-formatting"></a>

### Content Formatting

The exported file contains only simple read-only text content. Basic data type information can be configured per column, such as text, integer number, floating point number, percentage, date/time (UTC or local time), and so on. Since spreadsheet applications provide their own formatting for cell content, SAPUI5 [formatters](../foundations/best-practices/ui-elements/formatting/formatting-data-overview.md#page-top) (for example, for dates, times, and numbers) are not taken into account.

You can combine several data points and display them in one cell, or spread them over several cells.

In the spreadsheet files, tree structures are displayed using the grouping functionality (first seven levels) and double indentation (all levels).

<a id="usage-exporting-readable-texts"></a>

#### Exporting Readable Texts

By default, the *Export to Spreadsheet* feature only uses data from the back end. Front-end formatting is not considered. For example, if the back-end database value is “F” and the value displayed in the front end is “Finished”, the exported value is still “F”.

To ensure that the data is exported as it is displayed on the screen, you can define key value pairs to overwrite the back-end values for a given column or columns (such as “F” for “Finished”).

If you opt to use this feature, bear the following in mind:

- The correct translated text must be provided by the application. It isn’t done by the framework.
- The text is just replaced, without additional formatting.

In [this sample](https://sapui5nightly.int.sap.eu2.hana.ondemand.com/#/entity/sap.ui.export.Spreadsheet/sample/sap.ui.export.sample.formatting) the exported texts for the *Enumeration* column in the exported file are identical with those shown on the UI, even though the database values are 1, 2, and 3\.

<a id="usage-exporting"></a>

#### Exporting

During the export, a modal progress [dialog](dialog.md#page-top) is displayed. The user can cancel the export at any time.

As soon as the spreadsheet file has been created, it is offered for download automatically.

warning

The file size of the exported file is limited by the available browser memory. Exporting large tables can therefore lead to memory overflows and browser crashes.

The recommended maximum table size is 1 million table cells for desktop browsers or 100,000 table cells on tablets and phones.

For larger tables, consider using custom-built, specialized export solutions instead.

![A screenshot of a computer Description automatically generated](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/export-to-spreadsheet/media_1304a2eca1d0416daeab79b76cfeff61031a58336.png?width=750&format=png&optimize=medium)

*Exporting to a spreadsheet*

<a id="usage-components"></a>

## Components

<a id="usage-menu-button"></a>

### Menu Button

Provide a [split menu button](button.md) for triggering the export (for example, on the [toolbar](toolbar-overview.md#page-top) of the corresponding control).

Design the menu button as follows:

The **export icon** starts the export with default settings, or custom settings chosen previously by the user in the *Export As* [dialog](dialog.md#page-top).

The **dropdown arrow** opens a menu with two options:

- ***Export***\
  Exports the table with default settings, or custom settings chosen by the user via the *Export As* dialog.
- ***Export As…***\
  Opens a dialog for specifying the export settings. The settings are stored until the user changes them again.

For *Export As…*, use the shortcut: **Shift\+Ctrl\+E**

The [tooltip](../foundations/best-practices/ui-elements/using-tooltips.md#page-top) label of the button is “*Export Table*“

![A screenshot of a phone Description automatically generated](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/export-to-spreadsheet/media_11e7a59af92c742ab1fddf3a43c1c81cc0c8118b5.png?width=750&format=png&optimize=medium)

*'Export to Spreadsheet' menu button*

<a id="usage-export-as-dialog"></a>

### Export As Dialog

The dialog allows the users to define export settings, including:

- The exported file name
- The format for the exported file
- An option to include the current filter settings. If the user selects this option, the current filter is included on a second sheet in the exported file.
- An option to split cells with multiple values into separate columns.

Selected, the option exports data best suited for calculating and filtering it in a spreadsheet application.

When the option is unselected, the results in exported data with formatting best suited for presentations.

The primary action label is “*Export”* or, if cloud is enabled and selected as the destination, “*Export To…”*.

After the primary action is triggered, the settings are stored until the user changes them again.

hint

For smart tables, the menu button and dialog are available out of the box.

For freestyle apps, however, both the dialog and the triggering menu button must be implemented by the app team. The “export to spreadsheet” function provides only the underlying export functionality.

![A screenshot of a computer Description automatically generated](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/export-to-spreadsheet/media_142a63a2496f61ff728eb51014dd0e7fc9514f8cc.png?width=750&format=png&optimize=medium)

*'Export As' dialog*

<a id="usage-export-to-cloud"></a>

#### Export to Cloud

When cloud is enabled on the client’s instance, the dialog displays the *Destination* select field below the *Format* field. It opens a menu where the users can select *Cloud*, the default, or *Local*.

For the cloud destination, the primary action label in the dialog is “*Export To…*” and opens a [cloud file browser](https://www.sap.com/design-system/fiori-design-web/ui-elements/cloud-file-browser/cloud-file-browser) where users choose the target location for the exported file through a remote repository.

*Exporting to cloud with the cloud file browser*

![A screenshot of a screenshot of a screen Description automatically generated](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/export-to-spreadsheet/media_12353cf1169710be15585c7b9a6eb5084b59abae8.png?width=750&format=png&optimize=medium)

<a id="usage-guidelines"></a>

## Guidelines

<a id="usage-default-configuration"></a>

### Default Configuration

When you configure the exporter, ensure that your data is converted to a tabular representation. For example, when exporting a [list item](list-overview.md#page-top), configure the exporter to display each data point in a separate column.

For [tables](../foundations/best-practices/ui-elements/tables/table-overview.md#page-top) export the data as it is displayed on the screen:

- Export all visible columns in the same order.
- Combine data points as they are combined on the screen (for example text and ID in one cell).
- Take the [view settings](../foundations/best-practices/ui-elements/tables/overview-table-personalization.md#page-top) (sort, group, filter, …) into account.
- Use the same column header texts.
- Do not include the filter settings.

When exporting, convert non-text elements to a text-only representation. Non-text elements include [icons](../foundations/visual/iconography/icons.md#page-top), [images](image.md#page-top), [micro charts](micro-chart.md#page-top), or controls like [checkboxes](checkbox.md#page-top) and [buttons](button.md#page-top). Converting them to text ensures that the data is not lost in the exported spreadsheet file.

<a id="usage-resources"></a>

## Resources

<a id="usage-elements-and-controls"></a>

#### Elements and Controls

- [Table Overview](../foundations/best-practices/ui-elements/tables/table-overview.md#page-top)
- [Dialog](dialog.md#page-top)
- [Cloud File Browser](https://www.sap.com/design-system/fiori-design-web/ui-elements/cloud-file-browser/cloud-file-browser)

<a id="usage-implementation"></a>

#### Implementation

- [Export to Spreadsheet](https://ui5.sap.com/#/entity/sap.ui.export.Spreadsheet) (SAPUI5 samples)
- [Export to Spreadsheet](https://ui5.sap.com/#/api/sap.ui.export.Spreadsheet) (SAPUI5 API reference)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/export-to-spreadsheet/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/export-to-spreadsheet": {"": "page-top", "export-to-spreadsheet": "page-top", "sapuiexportspreadsheet": "page-sapuiexportspreadsheet", "usage": "tab-usage", "intro": "usage-intro", "use-export-to-spreadsheet-if": "usage-use-export-to-spreadsheet-if", "do-not-use-export-to-spreadsheet-if": "usage-do-not-use-export-to-spreadsheet-if", "behavior-and-interaction": "usage-behavior-and-interaction", "content-formatting": "usage-content-formatting", "exporting-readable-texts": "usage-exporting-readable-texts", "exporting": "usage-exporting", "components": "usage-components", "menu-button": "usage-menu-button", "export-as-dialog": "usage-export-as-dialog", "export-to-cloud": "usage-export-to-cloud", "guidelines": "usage-guidelines", "default-configuration": "usage-default-configuration", "resources": "usage-resources", "elements-and-controls": "usage-elements-and-controls", "implementation": "usage-implementation"}, "/design-system/fiori-design-web/v1-154/ui-elements/export-to-spreadsheet/usage": {"": "tab-usage", "intro": "usage-intro", "usage": "usage-usage", "use-export-to-spreadsheet-if": "usage-use-export-to-spreadsheet-if", "do-not-use-export-to-spreadsheet-if": "usage-do-not-use-export-to-spreadsheet-if", "behavior-and-interaction": "usage-behavior-and-interaction", "content-formatting": "usage-content-formatting", "exporting-readable-texts": "usage-exporting-readable-texts", "exporting": "usage-exporting", "components": "usage-components", "menu-button": "usage-menu-button", "export-as-dialog": "usage-export-as-dialog", "export-to-cloud": "usage-export-to-cloud", "guidelines": "usage-guidelines", "default-configuration": "usage-default-configuration", "resources": "usage-resources", "elements-and-controls": "usage-elements-and-controls", "implementation": "usage-implementation"}} -->
