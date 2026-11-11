# List Report – Content Area

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/frameworks/sap-fiori-elements/list-report/list-report-content-area-fiori-elements)

information

No longer maintained, this article reflects the SAPUI5 version 1.136 release of SAP Fiori Elements for OData V2 and SAP Fiori Elements for OData V4.

To explore the design capabilities of SAP Fiori elements for OData V4 and the various options for the building blocks, and to experiment with their behavior – both standalone and when used in standard floorplans or custom pages, see: the [SAP Fiori Development Portal](https://sapui5.hana.ondemand.com/test-resources/sap/fe/core/fpmExplorer/index.html#/topic/introduction).



<a id="page-intro"></a>

## Intro

The SAP Fiori elements list report template supports the three content area layouts detailed below.

For design information, see [General Layout](../../../../page-types/floorplans/list-report-floorplan-sap-fiori-element.md#usage-general-layout) and the links below.

<a id="page-simple-content-layout"></a>

## Simple Content Layout

The default layout for the content area is the simple content layout and displays the data for one business object in a single table view. It supports:

- Display of one business object in one table, or — with SAP Fiori elements for OData V2 — in one list
- Automatic data loading
- One table toolbar
- Creation of business objects via a dialog
- Creation of cards for the *Insights* section of *My Home* in SAP S/4HANA Cloud, when My Home in SAP S/4HANA Cloud has been enabled. The *Add Card to Insights* option automatically appears in the overflow toolbar of the table in list report. You can turn off this feature.

warning

- We **strongly recommend against** table-level view management, but it is supported.
- With SAP Fiori elements for OData V4 these restrictions apply for the Insights cards:

  - When users navigate from the card in the *Insights* section of the *My Home* page to the list report table, the table view is similar to its state at card creation, but it does not retain the changes in the position or removal of filter fields or table columns.
  - The formatting of unit of measure fields differs between the Insights card and the list report table.

hint

For more information on card creation and disabling it, refer application developers to [Creating Cards for the Insights Section of My Home in SAP S/4HANA Cloud](https://sapui5.hana.ondemand.com/#/topic/9b13559ef978405a99e8b624a87daf31).

![Simple content layout (default)](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/frameworks/sap-fiori-elements/list-report/media_1ddbe2b3cfec7d3c7233c7a334aa3817626202a6e.png?width=750&format=png&optimize=medium)

*Simple content layout (default)*

<a id="page-multiple-view-layout"></a>

## Multiple View Layout

For more complex scenarios, you can turn on the multiple view layout which supports:

- Display of multiple views of a table that shows one business object, for example, each view of the same table can display different prefiltered states
- The segmented button for a maximum of three views or the select control for four or more views\
  Note that the SAP Fiori elements framework determines the switch control automatically based on the number of views.
- Display of the count or number of total rows in the view (must be enabled)
- One table toolbar
- Automatic data loading
- Creation of business objects via a dialog with SAP Fiori elements for OData V2
- Creation of cards for the *Insights* section of *My Home* in SAP S/4HANA Cloud, by default when My Home in SAP S/4HANA Cloud has been enabled. You can turn off this feature.

warning

- We **strongly recommend against** table-level view management, but it is supported.
- With SAP Fiori elements for OData V4 these restrictions apply for the Insights cards:

  - When users navigate from the card in the *Insights* section of the *My Home* page to the list report table, the table view is similar to its state at card creation, but it does not retain the changes in the position or removal of filter fields or table columns.
  - The formatting of unit of measure fields differs between the Insights card and the list report table.

hint

For more information on card creation and disabling it, refer application developers to [Creating Cards for the Insights Section of My Home in SAP S/4HANA Cloud](https://sapui5.hana.ondemand.com/#/topic/9b13559ef978405a99e8b624a87daf31).

![Multiple view layout \- Segmented button](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/frameworks/sap-fiori-elements/list-report/media_1e658d86f49ab4c298b284fbfb366d2886a54c7a4.png?width=750&format=png&optimize=medium)

*Multiple view layout \- Segmented button*

![Muliple view layout \- Select control](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/frameworks/sap-fiori-elements/list-report/media_1fcd8ac3bbf2f0162b34ddde9bded7cc6a62aa67a.png?width=750&format=png&optimize=medium)

*Muliple view layout \- Select control*

<a id="page-multiple-content-layout"></a>

## Multiple Content Layout

To support even more complex scenarios, you can turn on the multiple content layout which supports:

- Display of one or more business objects in multiple tables, for example, you can display a customer overview with different tables for invoices, deliveries, and overdue payments. All the tables can be filtered by a specific customer and a specific date
- Text-only icon tab bar to switch among the tabs
- Views with data visualization in either table or chart format with both SAP Fiori elements for OData V2 and V4
- Automatic data loading
- Different toolbars for each view

warning

- We **strongly recommend against** table-level or chart-level view management, but it is supported.
- Creation of business objects **must** be done in an object page. Doing it via a dialog is not supported
- **Do not** use a mix of responsive and non-responsive tables.

hint

Application developers may be unfamiliar with the designer term “multiple content layout.”

For more information on implementing this feature, refer the development team to:

- [Defining Multiple Views on a List Report Table – Single Table Mode](https://sapui5.hana.ondemand.com/#/topic/0d390fed360c4c58a0f0619338938de1)
- [Defining Multiple Views on a List Report Table – Multiple Table Mode](https://sapui5.hana.ondemand.com/#/topic/37aeed74e17a42caa2cba3123f0c15fc)

![Multiple content layout](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/frameworks/sap-fiori-elements/list-report/media_1b35f7a02a86bae452ed533972eba12a678cd5b7e.png?width=750&format=png&optimize=medium)

*Multiple content layout*

<a id="page-related-links"></a>

## Related Links

Want to dive deeper? Better understand the related desgin guidelines? Or, refer the development team to the related documentation for implementation? Follow the links below.

<a id="page-elements-and-controls"></a>

#### Elements and Controls

- [List Report Floorplan](../../../../page-types/floorplans/list-report-floorplan-sap-fiori-element.md#page-top) (guidelines)

<a id="page-implementation"></a>

#### Implementation

- [Multiple Views on List Report Tables](https://sapui5.hana.ondemand.com/#/topic/a37df408044e41ef84e67207c8658d4f.html)
- [Configuring List Report Features](https://sapui5.hana.ondemand.com/#/topic/3af1d0381ffe4a97b8e86bf484eb94e3)
- [Creating Cards for the Insights Section of My Home in SAP S/4HANA Cloud](https://sapui5.hana.ondemand.com/#/topic/9b13559ef978405a99e8b624a87daf31)

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/discover/frameworks/sap-fiori-elements/list-report/list-report-content-area-fiori-elements": {"": "page-top", "list-report--content-area": "page-top", "intro": "page-intro", "simple-content-layout": "page-simple-content-layout", "multiple-view-layout": "page-multiple-view-layout", "multiple-content-layout": "page-multiple-content-layout", "related-links": "page-related-links", "elements-and-controls": "page-elements-and-controls", "implementation": "page-implementation"}} -->
