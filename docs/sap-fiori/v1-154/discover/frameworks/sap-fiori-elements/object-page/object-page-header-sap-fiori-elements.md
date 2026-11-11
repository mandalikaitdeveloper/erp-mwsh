# Object Page – Header

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/frameworks/sap-fiori-elements/object-page/object-page-header-sap-fiori-elements)

information

No longer maintained, this article reflects the SAPUI5 version 1.136 release of SAP Fiori Elements for OData V2 and SAP Fiori Elements for OData V4.

To explore the design capabilities of SAP Fiori elements for OData V4 and the various options for the building blocks, and to experiment with their behavior – both standalone and when used in standard floorplans or custom pages, see: the [SAP Fiori Development Portal](https://sapui5.hana.ondemand.com/test-resources/sap/fe/core/fpmExplorer/index.html#/topic/introduction).



<a id="page-intro"></a>

## Intro

The SAP Fiori elements object page template supports the features and settings for the object page header detailed below.

For design information, see the [Object Page Floorplan](../../../../page-types/floorplans/object-page.md#page-top) guidelines and the links below.

warning

**Always** build the object page using the [dynamic page header](../../../../page-types/floorplans/object-page.md#usage-dynamic-page-header-mandatory).

Set the [shellbar page title](../../../../ui-elements/shell-bar.md) to the name of the business object shown in the object page to indicate the user’s position in the system.

**Do not** use the current implementation of the “page variant” feature in SAP Fiori elements. This feature is technically available for object pages, but we are still working on the final design.

<a id="page-feature-availability"></a>

## Feature Availability

\<div\> \<div\> \<h4 id\="behavior-and-interaction"\>Behavior and Interaction\</h4\> \</div\> \<div\> \<h4 id\="availability"\>Availability\</h4\> \</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Fobject-page%2Fobject-page-header-sap-fiori-elements%23collapsedexpanded-state"\>Expanded State\</a\>\</div\> \<div\>Default on initial load\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Fobject-page%2Fobject-page-header-sap-fiori-elements%23collapsedexpanded-state"\>Collapsed State\</a\>\</div\> \<div\> \<p\>Default on scroll\</p\> \<p\>With SAP Fiori elements for OData V2, on mobile phone screens, the object page displays a summary line instead of the collapsed header.\</p\> \</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Fobject-page%2Fobject-page-header-sap-fiori-elements%23display-of-header-content"\>Header Content Display in Display Mode\</a\>\</div\> \<div\>In the header content area\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Fobject-page%2Fobject-page-header-sap-fiori-elements%23display-of-header-content"\>Header Content Display in Edit and Create Modes\</a\>\</div\> \<div\> \<p\>When the header is editable:\</p\> \<ul\> \<li\>The first dynamic section in the content area, the header section, displays all the fields in the header that can be rendered in a form — both editable and uneditable fields.\</li\> \<li\>UI elements in the header that cannot be rendered in a form, such as micro charts, are not shown.\</li\> \</ul\> \</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Fobject-page%2Fobject-page-header-sap-fiori-elements%23header-content-visibility"\>Header Content Visible\</a\>\</div\> \<div\>Default, you can hide it.\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Fobject-page%2Fobject-page-header-sap-fiori-elements%23header-content-visibility"\>Header Content Hidden\</a\>\</div\> \<div\>Available\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Fobject-page%2Fobject-page-header-sap-fiori-elements%23header-field-editability"\>Header Field Editability\</a\>\</div\> \<div\> \<p\>By default, in edit mode the header is:\</p\> \<ul\> \<li\>Not editable with SAP Fiori elements for OData V2\</li\> \<li\>Editable with SAP Fiori elements for OData V4\</li\> \</ul\> \<p\>You can change the default.\</p\> \</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Fobject-page%2Fobject-page-header-sap-fiori-elements%23highlighting-values-based-on-criticality"\>Highlighting Values Based on Criticality\</a\>\</div\> \<div\>Available\</div\> \</div\> \<div\> \<div\> \<h4 id\="components"\>Components\</h4\> \</div\> \<div\> \<h4 id\="availability-1"\>Availability\</h4\> \</div\> \</div\> \<div\> \<div\>Dynamic Page Header\</div\> \<div\>Mandatory, it must be configured.\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Fobject-page%2Fobject-page-header-sap-fiori-elements%23title"\>Title\</a\>\</div\> \<div\>Mandatory, you must define it.\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Fobject-page%2Fobject-page-header-sap-fiori-elements%23menu-for-saved-version-draft"\>Menu for Saved Version / Draft\</a\>\</div\> \<div\>Default for draft-enabled applications\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Fobject-page%2Fobject-page-header-sap-fiori-elements%23breadcrumbs"\>Breadcrumbs\</a\>\</div\> \<div\>Default\</div\> \</div\> \<div\> \<div\>Subtitle\</div\> \<div\>Available, you define the text.\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Fobject-page%2Fobject-page-header-sap-fiori-elements%23object-marker"\>Object Marker\</a\>\</div\> \<div\>Default in draft-enabled applications\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Fobject-page%2Fobject-page-header-sap-fiori-elements%23image"\>Image\</a\>\</div\> \<div\>Available\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Fobject-page%2Fobject-page-header-sap-fiori-elements%23paging-buttons"\>Paging Buttons on the First Object Page\</a\>\</div\> \<div\>Available with SAP Fiori elements for OData V2 only\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Fobject-page%2Fobject-page-header-sap-fiori-elements%23paging-buttons"\>Paging Buttons on the First Subobject Page\</a\>\</div\> \<div\>Default under certain conditions\</div\> \</div\> \<div\> \<div\>Toolbar\</div\> \<div\>Available\</div\> \</div\> \<div\> \<div\> \<h4 id\="toolbar-actions"\>Toolbar Actions\</h4\> \</div\> \<div\> \<h4 id\="availability-2"\>Availability\</h4\> \</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Fobject-page%2Fobject-page-header-sap-fiori-elements%23edit-and-delete"\>Edit and Delete\</a\>\</div\> \<div\> \<p\>Default, when the data allows these actions.\</p\> \<p\>You can turn one or both actions off.\</p\> \</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Fobject-page%2Fobject-page-header-sap-fiori-elements%23copy"\>Copy\</a\>\</div\> \<div\>Available with SAP Fiori elements for OData V2\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Fobject-page%2Fobject-page-header-sap-fiori-elements%23related-apps-menu-button"\>Related Apps Menu Button\</a\>\</div\> \<div\> \<p\>Available\</p\> \<p\>With SAP Fiori elements for OData V4, you can change the button name to \<em\>Open in…\</em\>\</p\> \</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Fobject-page%2Fobject-page-header-sap-fiori-elements%23generic-actions"\>Generic Actions\</a\>\</div\> \<div\>Default: \<em\>Share\</em\> is turned on for saved objects and turned off for drafts.\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Fobject-page%2Fobject-page-header-sap-fiori-elements%23applicationspecific-actions"\>Application-Specific Actions\</a\>\</div\> \<div\>Available, they must be configured.\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Fobject-page%2Fobject-page-header-sap-fiori-elements%23conditional-enablement-of-navigation-buttons"\>Conditional Enablement of Navigation Buttons\</a\>\</div\> \<div\> \<p\>Available with SAP Fiori elements for OData V4\</p\> \<p\>Requires an extension with SAP Fiori elements for OData V2\</p\> \</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Fobject-page%2Fobject-page-header-sap-fiori-elements%23order-of-toolbar-actions"\>Order of Toolbar Actions\</a\>\</div\> \<div\> \<p\>Default\</p\> \<p\>You can change the default order.\</p\> \</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Fobject-page%2Fobject-page-header-sap-fiori-elements%23grouping-actions-in-a-menu-button"\>Grouping Actions in a Menu Button\</a\>\</div\> \<div\>Available with SAP Fiori elements for OData V4\</div\> \</div\> \<div\> \<div\> \<h4 id\="additional-content-optional"\>Additional Content (Optional)\</h4\> \</div\> \<div\> \<h4 id\="availability-3"\>Availability\</h4\> \</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Fobject-page%2Fobject-page-header-sap-fiori-elements%23message-strip"\>Message Strip\</a\>\</div\> \<div\>Available to provide information related to the object as a whole, such as the object status\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Fobject-page%2Fobject-page-header-sap-fiori-elements%23simple-header-facets"\>Simple Header Facets\</a\>\</div\> \<div\>Available with SAP Fiori elements for OData V2 only\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Fobject-page%2Fobject-page-header-sap-fiori-elements%23plain-text-facets"\>Plain Text Facets\</a\>\</div\> \<div\>Available\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Fobject-page%2Fobject-page-header-sap-fiori-elements%23contact-facets"\>Contact Facets\</a\>\</div\> \<div\>Available\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Fobject-page%2Fobject-page-header-sap-fiori-elements%23micro-chart-facets"\>Micro Chart Facets\</a\>\</div\> \<div\>Available\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Fobject-page%2Fobject-page-header-sap-fiori-elements%23form-facets"\>Form Facets\</a\>\</div\> \<div\>Available\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Fobject-page%2Fobject-page-header-sap-fiori-elements%23address-facets"\>Address Facets\</a\>\</div\> \<div\>Available\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Fobject-page%2Fobject-page-header-sap-fiori-elements%23header-field-groups"\>Header Field Group\</a\>\</div\> \<div\>Available\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Fobject-page%2Fobject-page-header-sap-fiori-elements%23rating-indicator-facets"\>Rating Indicator Facets\</a\>\</div\> \<div\>Available\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Fobject-page%2Fobject-page-header-sap-fiori-elements%23progress-indicator-facets"\>Progress Indicator Facet\</a\>\</div\> \<div\>Available\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Fobject-page%2Fobject-page-header-sap-fiori-elements%23key-value-facets"\>Key Value Facet\</a\>\</div\> \<div\>Available\</div\> \</div\> \<div\> \<div\>Link\</div\> \<div\> \<p\>Available\</p\> \<p\>With SAP Fiori elements for OData V2:\</p\> \<ul\> \<li\>The default link shows the text and ID. You can remove the text or the ID from the link.\</li\> \<li\>You can include a link that navigates to a site external to the application.\</li\> \</ul\> \</div\> \</div\>

<a id="page-behavior-and-interaction"></a>

## Behavior and Interaction

<a id="page-collapsedexpanded-state"></a>

### Collapsed/Expanded State

When the object page header contains at least one facet:

- On the initial load of the object page, the header is expanded.
- When the user scrolls down the page, the header collapses.
- The *Expand/Collapse :icon-navigation-down-arrow :icon-navigation-up-arrow*button and the *Pin/Unpin :icon-pushpin-off*button are displayed.

When the object page header contains only a title and a subtitle, the *Expand/Collapse :icon-navigation-down-arrow :icon-navigation-up-arrow*button and the *Pin/Unpin :icon-pushpin-off*button are not displayed.

With SAP Fiori elements for OData V2, when users scroll on a mobile phone screen, the object page optimizes the screen space by displaying a summary line instead of the collapsed header.

Next to the title, an arrow :icon-navigation-down-arrow button lets the users expand the header.

For more information, see:

- [Dynamic Page Header (Mandatory)](../../../../page-types/floorplans/object-page.md#usage-dynamic-page-header-mandatory)
- [Header Toolbar](../../../../ui-elements/header-toolbar.md#page-top)
- [Header Features](../../../../page-types/page-layouts/dynamic-page-layout.md#usage-header-features)

![Summary Line for Object Page Header on Small Screens](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/frameworks/sap-fiori-elements/object-page/media_1648e6371a26398f6fbedc294b5e47e67b4599684.png?width=750&format=png&optimize=medium)

*Summary Line for Object Page Header on Small Screens*

<a id="page-display-of-header-content"></a>

### Display of Header Content

In display mode, the header content area displays **all** the header content.

In edit and create modes, when the header is:

- **Editable**

  - The first dynamic section in the content area, the header section, displays all the fields in the header that can be rendered in a form — both editable and uneditable fields.
- The header section is only present in the edit and create modes.

  - The first temporary section will have a section title called “Header” if there is no Anchor Bar available.
  - UI elements in the header that cannot be rendered in a form, such as micro charts, are not shown.
- **Not Editable**, the header is hidden.

Note that, by default, the header is

- Editable with SAP Fiori elements for OData V4
- Not editable with SAP Fiori elements for OData V2

You can ask the application developers to change the default.

For more information, see [Dynamic Page Header (Mandatory)](../../../../page-types/floorplans/object-page.md#usage-dynamic-page-header-mandatory).

hint

To change the default for the editability of the header, you can refer the application developers to: [Toggling the Editability of Header Fields](https://ui5.sap.com/#/topic/c8a9a40a5cee4fb4bcdf97d09420de5e).

<a id="page-header-content-visibility"></a>

### Header Content Visibility

By default, header content is visible.

You can set the following header components or selected content, fields, or actions in them to be displayed or hidden, according to the object’s state:

- Entire header facets
- Content, such as fields, in a header facet
- Content in quick views

With Fiori elements for OData V2, you can set:

- The header to be displayed in edit mode.
- Header facets to be visible in edit mode.

hint

For more information on the features, refer the development team to:

- [Hiding Features Using the UI.Hidden Annotation](https://ui5.sap.com/#/topic/ca00ee45fe344a73998f482cb2e669bb)
- [Adapting the UI: List Report and Object Page](https://ui5.sap.com/#/topic/0d2f1a9ebd2d4a4c906216ded1d33783.html)

<a id="page-header-field-editability"></a>

### Header Field Editability

By default, in edit mode the header is:

- Not editable with SAP Fiori elements for OData V2
- Editable with SAP Fiori elements for OData V4

You can change the default.

Even when the header is editable, certain fields or facets in the header may not be editable, for example, micro chart facets or text fields marked as ReadOnly.

hint

To change the default for the editability of the header, you can refer the application developers to: [Toggling the Editability of Header Fields](https://ui5.sap.com/#/topic/c8a9a40a5cee4fb4bcdf97d09420de5e).

<a id="page-highlighting-values-based-on-criticality"></a>

### Highlighting Values Based on Criticality

You can assign colors and icons to text to indicate the criticality of a field value.

With SAP Fiori elements for OData V4, you can add a quick view to text that’s been set to display in a color to indicate the criticality of its value. The text is displayed underlined as a link so users know the quick view is available.

<a id="page-components"></a>

## Components

<a id="page-title"></a>

### Title

By default, with:

- SAP Fiori elements for OData V2, the title area is empty.
- SAP Fiori elements for OData V4, the title area displays the text: (Unnamed Object).

guideline

Tell the developers which property to use as the title.

<a id="page-menu-for-saved-version--draft"></a>

### Menu for Saved Version / Draft

With this menu next to the object page title, users can navigate between the **saved** version of an object and the **draft** version that they’ve created. This is a default feature in applications with draft-handling,

<a id="page-breadcrumbs"></a>

### Breadcrumbs

Breadcrumbs are displayed above the object title.

guideline

Limit the breadcrumbs to the drilldown levels within the object page.

<a id="page-object-marker"></a>

### Object Marker

The object marker indicates the object is locked by another user in draft-enabled applications.

<a id="page-image"></a>

### Image

The image is an avatar control. By default, it has a square shape.

You can set:

- An image to display instead of the avatar. SAP Fiori elements for OData V4 uses the [lightbox](../../../../ui-elements/lightbox.md#page-top) control to allow a larger view of the image.
- The avatar to a have a circular shape.

When no image is set or found for the avatar, the avatar initials are displayed.

If those are not set or found either, an icon for the avatar is displayed:

- A square avatar for a product
- A circular avatar for a person.

For more information on the logic used for displaying an object, consult the development team and see [Using Images, Initials, and Icons](https://ui5.sap.com/#/topic/5760b638ea274d7aab59e4e434899528).

<a id="page-paging-buttons"></a>

### Paging Buttons

By default, with **both** SAP Fiori elements for OData V2 and V4, the paging buttons appear in the subobject page of applications that use the dynamic page layout in the following conditions:

- The user has navigated from a table in the object page to the subobject.
- The table in the object page contains at least two items.

With SAP Fiori elements for OData V2, you can:

- Enable the paging buttons to show on the first object page opened from a list report.
- Disable the default display of the paging buttons on the subobject page.

<a id="page-toolbar-actions"></a>

## Toolbar Actions

<a id="page-edit-and-delete"></a>

### Edit and Delete

By default, these actions are displayed when the data in the object page allows them.

You can:

- Set each enabled action to be displayed or hidden based on certain conditions in the back end. For example, you can hide the actions for a sales order that has already been paid.
- Disable the actions.

For more information, see:

- [Object Handling (Create, Edit, Delete)](../../../../foundations/best-practices/global-patterns/object-handling/manage-objects.md#page-top)
- [Edit](../../../../page-types/floorplans/object-page.md#usage-edit)

<a id="page-copy"></a>

### Copy

You can place a copy action button in the header to let the user create a new object with the same data as the current object with SAP Fiori elements for OData V2.

You set the label for the button according to your use case. Otherwise, the default label is *Copy*.

In the object page, the *Copy* button is displayed after the *Delete* button.

hint

Application developers can define a standard copy action button by annotating a function import action (DataFieldForAction) as a *Copy* action. For more information, refer them to: [Enabling Actions in the Object Page Header](https://ui5.sap.com/#/topic/5fe439613f9c4e259015951594c423dc).

<a id="page-related-apps-menu-button"></a>

### Related Apps Menu Button

You can enable the *Related Apps* menu button. It displays the actions available on the same object in different applications. Users select the action to open the same object in another application.

You can also:

- Hide specific actions in the menu.
- Change the button name to *Open In…* with SAP Fiori elements for OData V4.

<a id="page-generic-actions"></a>

### Generic Actions

By default, the Share button is displayed for saved objects and hidden for drafts.

It can include the:

- *Share in SAP Jam* menu item when SAP Jam integration is configured.
- *Microsoft Teams \> As Chat* and *As Card* options when the required settings have been made by the system administrators of SAP S/4HANA or SAP S/4HANA Cloud. This feature is part of collaborative ERP (enterprise resource planning), which integrates the best of SAP S/4HANA or SAP S/4HANA Cloud with Microsoft Teams. It’s not available for all users. When available, the menu item opens a separate window where users can directly share a link to a business application in the SAP S/4HANA or SAP S/4HANA Cloud system with co-workers.

With SAP Fiori elements for OData V4, you can control the visibility in the *Share* menu of the *Send E-mail* and *Share: Microsoft Teams*.

For more information, see:

- [Share (Generic)](../../../../ui-elements/header-toolbar.md#usage-share-generic-4)
- [Collaboration](../../../../foundations/best-practices/ui-elements/collaboration.md#page-top)

hint

For more information, refer application developers to:

- [The Share Functionality](https://ui5.sap.com/#/topic/022bf0dcae1d4d90961ebe23d642fca3)
- [Integrating Microsoft Teams](https://help.sap.com/docs/SAP_S4HANA_CLOUD/0f69f8fb28ac4bf48d2b57b9637e81fa/257ec7408db6420682462cd1d000e744.html) for SAP S/4HANA Cloud
- [Integration with Microsoft Teams](https://help.sap.com/docs/SAP_S4HANA_ON-PREMISE/8308e6d301d54584a33cd04a9861bc52/849465e69b7a490a88049fe0b24fb01e.html?version=2023.000) for SAP S/4HANA

<a id="page-application-specific-actions"></a>

### Application-Specific Actions

You can include the actions required for your use case.

The header toolbar displays application-specific actions to the left of the generic actions.

You can also define custom shortcuts for application-defined action buttons and navigation buttons.

hint

For more information, refer application developers to [Keyboard Shortcuts](https://ui5.sap.com/#/topic/0cd318c83ec5473d9a091c1782d03c21).

<a id="page-conditional-enablement-of-navigation-buttons"></a>

### Conditional Enablement of Navigation Buttons

With SAP Fiori elements for OData V4, you can enable buttons that navigate the user to another page or application based on the value of a specific field.

With SAP Fiori elements for OData V2, this feature requires extensions.

For example, you can enable the Generate Purchase Order button only for sales orders with the completed status.

guideline

Implement this feature only when the way to enable the button is obvious to end users.

<a id="page-order-of-toolbar-actions"></a>

### Order of Toolbar Actions

The default order — left to right — for actions in the object page toolbar is below:

- *Edit*
- *Delete*
- Copy with SAP Fiori elements for OData V2
- Application-specific action buttons
- *Related Apps* menu button
- *Share*

You can rearrange the order, for example, by setting an application-specific action that’s the primary action to the leftmost position on the toolbar.

For more information, see:

- [Action Placement](../../../../foundations/best-practices/global-patterns/action-placement.md#page-top)
- [Header Toolbar](../../../../ui-elements/header-toolbar.md#page-top)

<a id="page-grouping-actions-in-a-menu-button"></a>

### Grouping Actions in a Menu Button

With SAP Fiori elements for OData V4, you can group together actions with a similar business purpose in a menu button.

Note that when **all the actions** in the menu have one of the following states, the menu button does too:

- Disabled
- Hidden

<a id="page-additional-content"></a>

## Additional Content

<a id="page-message-strip"></a>

### Message Strip

You can add a message strip in the header to provide information related to the object, such as the object status.

The message strip is displayed under the object page title and optional subtitle. When the header is collapsed, the message strip remains visible.

When more than one message is relevant for the object as a whole, the message strip displays the text “*The object contains errors / warnings / information*.”

The user can find the individual messages via the message popover in the footer bar.

For more information, see:

- [Message Strip](../../../../ui-elements/message-strip.md#page-top)
- [Message Popover Button](../../../../ui-elements/message-popover.md#usage-message-button)

<a id="page-simple-header-facets"></a>

### Simple Header Facets

With SAP Fiori elements for OData V2:

- You can use a simple header facet to show simple data points that align horizontally across the header.
- When form fields contain **no** value, they display the [empty state indicator](../../../../ui-elements/form.md#usage-empty-state-indicator) (–).

<a id="page-plain-text-facets"></a>

### Plain Text Facets

You can use the plain text facet to display a continuous text in the header.

For more information, see [Plain Text Facet.](../../../../page-types/floorplans/object-page.md#usage-plain-text-facet)

<a id="page-contact-facets"></a>

### Contact Facets

You can enable a quick view for a contact.

For applications with Microsoft Teams integration, the contact card and the quick view card both display options for starting a Microsoft Teams audio call, video call, or chat with the contact.

With SAP Fiori elements for OData V4:

- When a quick view detail contains **no** value, the [empty state indicator](../../../../ui-elements/form.md#usage-empty-state-indicator) (–) is displayed.
- You can add a quick view to text that’s been set to display in a color to indicate the criticality of its value. The text is displayed underlined as a link, so users know the quick view is available.

For more information, see [Quick View](../../../../ui-elements/quickview.md#page-top).

<a id="page-micro-chart-facets"></a>

### Micro Chart Facets

You can display the following micro charts in the header:

- Area micro chart
- Bullet chart
- Radial chart
- Column chart
- Line micro chart
- Harvey ball chart
- Stacked bar chart

For more information, see [Micro Charts](../../../../ui-elements/micro-chart.md#page-top).

<a id="page-form-facets"></a>

### Form Facets

You can add a quick view to the form facet.

For more information, see [Form Facet (Dataset)](../../../../page-types/floorplans/object-page.md#usage-form-facet-dataset).

hint

For more information, refer the development team to [Form Facet](https://ui5.sap.com/#/topic/ebe05d52c43241c19aaf79dd5f1c69f1).

<a id="page-address-facets"></a>

### Address Facets

You can display an address such as a shipping address.

hint

For more information, refer the development team to [Address Facet in the Object Page Header](https://ui5.sap.com/#/topic/0b73cbbeda344d88b5d0f8bea4d4498e).

<a id="page-header-field-groups"></a>

### Header Field Groups

You can define fields to display together in a facet. For example, for the product object, in the *General Information* section, you can include the fields quantity, weight, and supplier.

<a id="page-rating-indicator-facets"></a>

### Rating Indicator Facets

You can add a rating indicator to the header. It is read-only in both display and edit modes.

By default, the maximum rating is five stars.

You can:

- Change the maximum rating.
- Specify more descriptive text for the subtitle.

**With extensions**, you can make the rating editable.

<a id="page-display-mode"></a>

#### Display Mode

The rating indicator shows with the:

- Title
- Subtitle with the total number of ratings
- Rating shown with stars: Both the aggregated and non-aggregated single rating types are supported.

<a id="page-edit-mode"></a>

#### Edit Mode

The rating indicator moves into the header facet and appears with only the title in edit mode.

For an aggregated rating, the number of ratings is shown in parentheses after the stars.

For more information, see:

- [Rating Indicator Facet](../../../../page-types/floorplans/object-page.md#usage-rating-indicator-facet)
- [Rating Indicator](../../../../ui-elements/rating-indicator.md#page-top)

<a id="page-progress-indicator-facets"></a>

### Progress Indicator Facets

You can add a progress indicator facet to the object header.

For more information, see:

- [Progress Indicator Facet](../../../../page-types/floorplans/object-page.md#usage-progress-indicator-facet)
- [Progress Indicator](../../../../ui-elements/progress-indicator.md#page-top)

<a id="page-key-value-facets"></a>

### Key Value Facets

You can add a key value facet to highlight important data or KPIs.

For more information, see [Key Value Facet](../../../../page-types/floorplans/object-page.md#usage-key-value-facet).

<a id="page-related-links"></a>

## Related Links

<a id="page-elements-and-controls"></a>

#### Elements and Controls

- [Object Page Floorplan](../../../../page-types/floorplans/object-page.md#page-top) (guidelines)
- [Object Handling (Create, Edit, Delete)](../../../../foundations/best-practices/global-patterns/object-handling/manage-objects.md#page-top) (guidelines)
- [Page Title and Navigation Menu](../../../../ui-elements/shell-bar.md) (guidelines)
- [Action Placement](../../../../foundations/best-practices/global-patterns/action-placement.md#page-top) (guidelines)

<a id="page-implementation"></a>

#### Implementation

- [Configuring Object Page Features](https://ui5.sap.com/#/topic/d26d3dd85f43441192e9c8b210746bf1)
- [Setting Up the Object Page Header](https://ui5.sap.com/#/topic/cce93e6f067a4133a8430c4f5d7b8fc7)
- [Using Images, Initials, and Icons](https://ui5.sap.com/#/topic/5760b638ea274d7aab59e4e434899528)

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/discover/frameworks/sap-fiori-elements/object-page/object-page-header-sap-fiori-elements": {"": "page-top", "object-page--header": "page-top", "intro": "page-intro", "feature-availability": "page-feature-availability", "behavior-and-interaction": "page-behavior-and-interaction", "collapsedexpanded-state": "page-collapsedexpanded-state", "display-of-header-content": "page-display-of-header-content", "header-content-visibility": "page-header-content-visibility", "header-field-editability": "page-header-field-editability", "highlighting-values-based-on-criticality": "page-highlighting-values-based-on-criticality", "components": "page-components", "title": "page-title", "menu-for-saved-version--draft": "page-menu-for-saved-version--draft", "breadcrumbs": "page-breadcrumbs", "object-marker": "page-object-marker", "image": "page-image", "paging-buttons": "page-paging-buttons", "toolbar-actions": "page-toolbar-actions", "edit-and-delete": "page-edit-and-delete", "copy": "page-copy", "related-apps-menu-button": "page-related-apps-menu-button", "generic-actions": "page-generic-actions", "application-specific-actions": "page-application-specific-actions", "conditional-enablement-of-navigation-buttons": "page-conditional-enablement-of-navigation-buttons", "order-of-toolbar-actions": "page-order-of-toolbar-actions", "grouping-actions-in-a-menu-button": "page-grouping-actions-in-a-menu-button", "additional-content": "page-additional-content", "message-strip": "page-message-strip", "simple-header-facets": "page-simple-header-facets", "plain-text-facets": "page-plain-text-facets", "contact-facets": "page-contact-facets", "micro-chart-facets": "page-micro-chart-facets", "form-facets": "page-form-facets", "address-facets": "page-address-facets", "header-field-groups": "page-header-field-groups", "rating-indicator-facets": "page-rating-indicator-facets", "display-mode": "page-display-mode", "edit-mode": "page-edit-mode", "progress-indicator-facets": "page-progress-indicator-facets", "key-value-facets": "page-key-value-facets", "related-links": "page-related-links", "elements-and-controls": "page-elements-and-controls", "implementation": "page-implementation"}} -->
