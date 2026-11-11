# List Report – Header

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/frameworks/sap-fiori-elements/list-report/list-report-header-sap-fiori-elements)

information

No longer maintained, this article reflects the SAPUI5 version 1.136 release of SAP Fiori Elements for OData V2 and SAP Fiori Elements for OData V4.

To explore the design capabilities of SAP Fiori elements for OData V4 and the various options for the building blocks, and to experiment with their behavior – both standalone and when used in standard floorplans or custom pages, see: the [SAP Fiori Development Portal](https://sapui5.hana.ondemand.com/test-resources/sap/fe/core/fpmExplorer/index.html#/topic/introduction).



<a id="page-intro"></a>

## Intro

The SAP Fiori elements list report template supports the features and settings for the list report header detailed below.

For design information, see the [List Report Floorplan](../../../../page-types/floorplans/list-report-floorplan-sap-fiori-element.md#page-top) guidelines and the links below.

warning

Put all controls for searching and filtering data in the list report filter bar.

**Do not** include the search or filter options that are available in the table header.

<a id="page-feature-availability"></a>

## Feature Availability

\<div\> \<div\> \<h4 id\="features"\>Features\</h4\> \</div\> \<div\> \<h4 id\="availability"\>Availability\</h4\> \</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Flist-report%2Flist-report-header-sap-fiori-elements%23page-level-view-management"\>Page-Level View Management\</a\>\</div\> \<div\>Default, you can turn it off.\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Flist-report%2Flist-report-header-sap-fiori-elements%23share-menu"\>Share Menu\</a\>\</div\> \<div\>Default\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Flist-report%2Flist-report-header-sap-fiori-elements%23update-mode"\>Manual Update Mode\</a\>\</div\> \<div\>Default\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Flist-report%2Flist-report-header-sap-fiori-elements%23update-mode"\>Live Update Mode\</a\>\</div\> \<div\>Available\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Flist-report%2Flist-report-header-sap-fiori-elements%23search"\>Search\</a\>\</div\> \<div\>Available\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Flist-report%2Flist-report-header-sap-fiori-elements%23filter-bar"\>Filter Bar\</a\>\</div\> \<div\>Default\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Flist-report%2Flist-report-header-sap-fiori-elements%23initial-state-of-header"\>Initial State of Header\</a\>\</div\> \<div\> \<p\>Default:\</p\> \<ul\> \<li\>Expanded on large screens\</li\> \<li\>Collapsed on medium and small screens when the application is configured to load the list report data on app launch\</li\> \</ul\> \</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Flist-report%2Flist-report-header-sap-fiori-elements%23pin-button"\>Pin Button\</a\>\</div\> \<div\>With SAP Fiori elements for OData V4, turned on when the list report contains at least one responsive table.\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Flist-report%2Flist-report-header-sap-fiori-elements%23editing-status-filter"\>Editing Status Filter\</a\>\</div\> \<div\> \<p\>Default for draft-enabled applications.\</p\> \<p\>You can hide it.\</p\> \</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Flist-report%2Flist-report-header-sap-fiori-elements%23input-controls-for-filters"\>Input Controls for Filters\</a\>\</div\> \<div\>Default\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Flist-report%2Flist-report-header-sap-fiori-elements%23adapt-filters"\>Adapt Filters UI Element\</a\>\</div\> \<div\> \<ul\> \<li\>Default: dialog with SAP Fiori elements for OData V2\</li\> \<li\>Default: popover with SAP Fiori elements for OData V4\</li\> \</ul\> \</div\> \</div\>

<a id="page-feature-details"></a>

## Feature Details

<a id="page-page-level-view-management"></a>

### Page-Level View Management

By default, page-level view management is enabled and the header displays a page title.

You can disable it.

guideline

If you disable page-level view management, you must display a header title.

For more information, see [Header Title](../../../../page-types/page-layouts/dynamic-page-layout.md#usage-header-title).

<a id="page-share-menu"></a>

### Share Menu

By default, the header contains the generic *Share* menu with the global actions *Send Email* and *Save as Tile.* It can also include the:

- *Share in SAP Jam* menu item when SAP Jam integration is configured.
- *Microsoft Teams \> As Chat* and *As Card* options when the required settings have been made by the system administrators of SAP S/4HANA or SAP S/4HANA Cloud. This feature is part of collaborative ERP (enterprise resource planning), which integrates the best of SAP S/4HANA or SAP S/4HANA Cloud with Microsoft Teams. It’s not available for all users. When available, the menu item opens a separate window where users can directly share a link to a business application in the SAP S/4HANA or SAP S/4HANA Cloud system with co-workers.

With SAP Fiori elements for OData V4, you can control the visibility in the *Share* menu of the *Send E-mail* and *Share: Microsoft Teams*.

**Save as Tile**

The tile created opens the list report with the same results shown at the time the tile was saved.

Users can also save a dynamic tile for results shown after the users have filtered for a relative date value, such as today or this year.

For more information, see:

- [Share (Generic)](../../../../ui-elements/header-toolbar.md#usage-share-generic-4)
- [Collaboration](../../../../foundations/best-practices/ui-elements/collaboration.md#page-top)

hint

For more information, refer application developers to:

- [The Share Functionality](https://ui5.sap.com/#/topic/022bf0dcae1d4d90961ebe23d642fca3)
- [Integrating Microsoft Teams](https://help.sap.com/docs/SAP_S4HANA_CLOUD/0f69f8fb28ac4bf48d2b57b9637e81fa/257ec7408db6420682462cd1d000e744.html) for SAP S/4HANA Cloud
- [Integration with Microsoft Teams](https://help.sap.com/docs/SAP_S4HANA_ON-PREMISE/8308e6d301d54584a33cd04a9861bc52/849465e69b7a490a88049fe0b24fb01e.html?version=2023.000) for SAP S/4HANA

<a id="page-update-mode"></a>

### Update Mode

By default, the update mode is manual.

You can enable live update mode instead.

For more information, see [Update Mode](../../../../ui-elements/filter-bar.md#usage-update-mode).

<a id="page-search"></a>

### Search

By default, the search is disabled.

You can enable it.

The limit for search strings is 1000 characters.

guideline

Work with the development team to define the searchable properties in the data.

For more information, see [Search](../../../../ui-elements/search.md#page-top).

<a id="page-filter-bar"></a>

### Filter Bar

SAP Fiori elements for OData V2 uses the [smart filter bar](../../../../ui-elements/smart-filter-bar-annotations.md#page-top).

SAP Fiori elements for OData V4 uses the [filter bar](../../../../ui-elements/filter-bar.md#page-top).

With SAP Fiori elements for OData V4, you can also show a *Clear* button on the filter bar to let users:

- Remove all filter values
- Reset the value in the *Editing Status* filter to All

warning

Put all controls for searching and filtering data in the list report filter bar.

**Do not** include the search or filter options that are available in the table header.

<a id="page-initial-state-of-header"></a>

### Initial State of Header

The default behavior is shown below:

\<div\> \<div\> \<h4 id\="screen-size"\>Screen Size\</h4\> \</div\> \<div\> \<h4 id\="application-starts-with-data"\>Application Starts with Data\</h4\> \</div\> \<div\> \<h4 id\="application-starts-without-data"\>Application Starts without Data\</h4\> \</div\> \</div\> \<div\> \<div\>\<strong\>S\</strong\>\</div\> \<div\>Collapsed\</div\> \<div\>Expanded\</div\> \</div\> \<div\> \<div\>\<strong\>M\</strong\>\</div\> \<div\>Collapsed\</div\> \<div\>Expanded\</div\> \</div\> \<div\> \<div\>\<strong\>L\</strong\>\</div\> \<div\>Expanded\</div\> \<div\>Expanded\</div\> \</div\> \<div\> \<div\>\<strong\>XL\</strong\>\</div\> \<div\>Expanded\</div\> \<div\>Expanded\</div\> \</div\>

<a id="page-pin-button"></a>

### Pin Button

With SAP Fiori elements for OData V4, the *Pin* :icon-pushpin-off/*Unpin* :icon-pushpin-on buttons are displayed under the header when a list report contains at least one responsive table,

The pin option keeps the header collapsed or expanded when the user scrolls.

The grid table and the analytical tables are not scrollable so the *Pin* :icon-pushpin-off/*Unpin* :icon-pushpin-on buttons are **not** displayed when the list report contains only these types of table.

For more information see, [Pinning the Header Content](../../../../page-types/page-layouts/dynamic-page-layout.md#usage-pinning-the-header-content).

<a id="page-editing-status-filter"></a>

### Editing Status Filter

By default, the filter is enabled for draft-enabled applications. You can disable it.

The filter is a select control. Its values and corresponding results are as follows:

- *All* (Default value):

  - All saved (or active) versions of the documents for which the current user has no drafts
  - All the users own drafts of unsaved changes to existing documents. The version last saved before the user began editing the draft is not shown in the results.
- *All (Hiding Drafts)*: Only the saved objects.
- *Own Draft*: Drafts that the current user can display or edit.
- *Locked by Another User:* Saved versions that are locked by other users. The current user cannot edit these versions.
- *Unsaved Changes by Another User*: Saved versions that were edited by another user but are no longer locked. The current user can edit and overwrite these versions, and the previous draft will be overwritten.
- *No Changes*: Saved versions with no corresponding draft.

For more information, see [Draft handling](../../../../foundations/best-practices/global-patterns/object-handling/draft-handling.md#page-top).

<a id="page-input-controls-for-filters"></a>

### Input Controls for Filters

You can decide which filter/input controls to use and set the following for them:

- The properties available as a filter criterion
- The labels for the filter fields
- The default filter values
- Mandatory filters: Marked by an asterisk (\*), they always show in the filter bar.
- Type-ahead for values entered
- Value help lists\
  By default, a dialog conditions tab is displayed for the value help. Remind application developers to define the right value help options.

hint

For information on defining the value help, refer application developers to [Field Help](https://ui5.sap.com/sdk/#/topic/a5608eabcc184aee99e1a7d88b28816c).

You can also:

- Decide on the selection controls for the filters
- Restrict the values accepted in the field. By default, the field accepts multiple values.

guideline

**Date Picker and Date / Time Picker**

By default, filter fields for the date picker (sap.m.DatePicker)and date/time picker (sap.m.DateTimePicker) result in a control that opens a dialog for adding **multiple** dates.

When your use case requires a date/time picker for a **single** value, specify this to the the application developers because it requires explicit configuration.

For more information refer them to: [Configuring Filter Fields](https://ui5.sap.com/#/topic/f5dcb29da3bf4e0091eba3e7ccef4580).

For more information, see:

- [Filter/Input Controls](../../../../ui-elements/filter-bar.md#usage-filter-input-controls)
- [Selection Controls](../../../../foundations/best-practices/ui-elements/which-selection-control-to-use.md#page-top)

<a id="page-adapt-filters"></a>

### Adapt Filters

By default, SAP Fiori elements for OData V2 uses the *Adapt Filters* dialog and SAP Fiori elements for OData V4 uses the *Adapt Filters* popover.

You can configure the following:

- Filters that are initially visible in the expanded filter bar. When you set filters to be visible by default, they are displayed under the Basic group in the dialog.
- Additional groups for the filters
- Show input fields: Visible by default. You can hide the *Hide value/Show value* button.

Users can add additional fields through views.

The *OK* and *Cancel* buttons are displayed when the application team or the user has chosen manual [update mode](../../../../ui-elements/filter-bar.md#usage-update-mode) for the filter bar.

By default, the *Reset* button is displayed, you cannot change this.

For more information, see: [Adapt Filters](../../../../ui-elements/filter-bar.md#usage-adapt-filters-dialog).

<a id="page-related-links"></a>

## Related Links

<a id="page-elements-and-controls"></a>

#### Elements and Controls

- [List Report Floorplan](../../../../page-types/floorplans/list-report-floorplan-sap-fiori-element.md#page-top) (guidelines)
- [Smart Filter Bar](../../../../ui-elements/smart-filter-bar-annotations.md#page-top) (guidelines)
- [Filter Bar](../../../../ui-elements/filter-bar.md#page-top) (guidelines)
- [Views (Variant Management)](../../../../ui-elements/variant-management.md#page-top) (guidelines)

<a id="page-implementation"></a>

#### Implementation

- [Managing Variants](https://ui5.sap.com/#/topic/8ce658e05498466d9a74823b94e840ac.html)
- [Configuring List Report Features](https://ui5.sap.com/#/topic/3af1d0381ffe4a97b8e86bf484eb94e3)
- [“Share” Functionality](https://ui5.sap.com/#/topic/022bf0dcae1d4d90961ebe23d642fca3)

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/discover/frameworks/sap-fiori-elements/list-report/list-report-header-sap-fiori-elements": {"": "page-top", "list-report--header": "page-top", "intro": "page-intro", "feature-availability": "page-feature-availability", "feature-details": "page-feature-details", "page-level-view-management": "page-page-level-view-management", "share-menu": "page-share-menu", "update-mode": "page-update-mode", "search": "page-search", "filter-bar": "page-filter-bar", "initial-state-of-header": "page-initial-state-of-header", "pin-button": "page-pin-button", "editing-status-filter": "page-editing-status-filter", "input-controls-for-filters": "page-input-controls-for-filters", "adapt-filters": "page-adapt-filters", "related-links": "page-related-links", "elements-and-controls": "page-elements-and-controls", "implementation": "page-implementation"}} -->
