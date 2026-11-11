# Object Page – Content Area

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/frameworks/sap-fiori-elements/object-page/object-page-content-area-sap-fiori-elements)

information

No longer maintained, this article reflects the SAPUI5 version 1.136 release of SAP Fiori Elements for OData V2 and SAP Fiori Elements for OData V4.

To explore the design capabilities of SAP Fiori elements for OData V4 and the various options for the building blocks, and to experiment with their behavior – both standalone and when used in standard floorplans or custom pages, see: the [SAP Fiori Development Portal](https://sapui5.hana.ondemand.com/test-resources/sap/fe/core/fpmExplorer/index.html#/topic/introduction).



<a id="page-intro"></a>

## Intro

The SAP Fiori elements object page template supports the features and settings for the object page content area detailed below.

For design information, see the [Object Page Floorplan](../../../../page-types/floorplans/object-page.md#page-top) guidelines and the links below.

warning

**Always** build the object page using the [dynamic page header](../../../../page-types/floorplans/object-page.md#usage-dynamic-page-header-mandatory).

Set the [shellbar page title](../../../../ui-elements/shell-bar.md) to the name of the business object shown in the object page to indicate the user’s position in the system.

**Do not** use the current implementation of the “page view management” feature in SAP Fiori elements. This feature is technically available for object pages, but we are still working on the final design.

<a id="page-feature-availability"></a>

## Feature Availability

\<div\> \<div\> \<h4 id\="content-area"\>Content Area\</h4\> \</div\> \<div\> \<h4 id\="availability"\>Availability\</h4\> \</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fv1-124%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Fobject-page%2Fobject-page-content-area-sap-fiori-elements%23draft-object-validation"\>Draft Object Validation\</a\>\</div\> \<div\> \<p\>Default\</p\> \<p\>Users can trigger the validation by pressing the Enter key while their cursor is in a field on the object or subobject page.\</p\> \</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fv1-124%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Fobject-page%2Fobject-page-content-area-sap-fiori-elements%23navigation-bar"\>Navigation Bar: Anchor Bar\</a\>\</div\> \<div\>Default, you can turn it off when you only have one section.\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fv1-124%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Fobject-page%2Fobject-page-content-area-sap-fiori-elements%23navigation-bar"\>Navigation Bar: Tab Bar\</a\>\</div\> \<div\>Available\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fv1-124%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Fobject-page%2Fobject-page-content-area-sap-fiori-elements%23sections-and-subsections"\>Sections and Subsections\</a\>\</div\> \<div\>Available\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fv1-124%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Fobject-page%2Fobject-page-content-area-sap-fiori-elements%23reuse-components-as-sections"\>Reuse Components as Sections\</a\>\</div\> \<div\>Available\</div\> \</div\> \<div\> \<div\> \<h4 id\="subsections"\>Subsections\</h4\> \</div\> \<div\> \<h4 id\="availability-1"\>Availability\</h4\> \</div\> \</div\> \<div\> \<div\>Link\</div\> \<div\> \<p\>Available\</p\> \<p\>With SAP Fiori elements for OData V4, you can display an \<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Flink%2F%23link-with-icon"\>icon or image with the link\</a\>.\</p\> \<p\>With SAP Fiori elements for OData V2, the default link shows the text and ID. You can remove the text or the ID.\</p\> \</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fsap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Fobject-page%2Fobject-page-content-area-sap-fiori-elements%23contact-facets"\>Contact Facets\</a\>\</div\> \<div\>Available\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fv1-124%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Fobject-page%2Fobject-page-content-area-sap-fiori-elements%23tables"\>Tables\</a\>\</div\> \<div\>Available\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fv1-124%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Fobject-page%2Fobject-page-content-area-sap-fiori-elements%23charts"\>Charts\</a\>\</div\> \<div\>Available\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fv1-124%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Fobject-page%2Fobject-page-content-area-sap-fiori-elements%23views-for-tables-and-charts"\>Views for Tables and Charts\</a\>\</div\> \<div\>Available\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fv1-124%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Fobject-page%2Fobject-page-content-area-sap-fiori-elements%23address"\>Address\</a\>\</div\> \<div\>Available\</div\> \</div\> \<div\> \<div\>Display of Related Properties Together\</div\> \<div\> \<p\>Available with SAP Fiori elements for OData for V4\</p\> \<p\>The properties can also display as links.\</p\> \</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Fobject-page%2Fobject-page-content-area-sap-fiori-elements%23forms"\>Forms\</a\>\</div\> \<div\> \<p\>Available\</p\> \<p\>The number of columns in a form depends on the screen size. With SAP Fiori elements for OData V2 you can change the number of columns for an extra large screen size.\</p\> \</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fv1-124%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Fobject-page%2Fobject-page-content-area-sap-fiori-elements%23text-control"\>Text Control\</a\>\</div\> \<div\> \<p\>With SAP Fiori elements V4, in edit mode, the default length of the text entry area allows for four lines of text.\</p\> \<p\>You can:\</p\> \<ul\> \<li\>Change the maximum\</li\> \<li\>Enable growing mode\</li\> \<li\>Show users the number of characters allowed in the text area\</li\> \</ul\> \</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fv1-124%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Fobject-page%2Fobject-page-content-area-sap-fiori-elements%23file-upload"\>File Upload\</a\>\</div\> \<div\>With SAP Fiori elements for OData V4, users can upload a file to an object page property and delete it.\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fv1-124%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Fobject-page%2Fobject-page-content-area-sap-fiori-elements%23dynamic-side-content"\>Dynamic Side Content\</a\>\</div\> \<div\>Available with an extension\</div\> \</div\> \<div\> \<div\> \<h4 id\="subsection-behavior"\>Subsection Behavior\</h4\> \</div\> \<div\> \<h4 id\="availability-2"\>Availability\</h4\> \</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fv1-124%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Fobject-page%2Fobject-page-content-area-sap-fiori-elements%23subsection-loading-behavior"\>Subsection Starts Loading After the Object Page Elements Are Loaded\</a\>\</div\> \<div\>Default, you can change the behavior.\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fv1-124%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Fobject-page%2Fobject-page-content-area-sap-fiori-elements%23width-for-content-display-in-a-subsection"\>Adjustment of the Width for Content Display in a Subsection\</a\>\</div\> \<div\>Available\</div\> \</div\> \<div\> \<div\> \<h4 id\="content-visibility"\>Content Visibility\</h4\> \</div\> \<div\> \<h4 id\="availability-3"\>Availability\</h4\> \</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fv1-124%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Fobject-page%2Fobject-page-content-area-sap-fiori-elements%23sections-subsections-quickviews-and-tables"\>Visible Sections, Subsections, Quickviews, and Tables\</a\>\</div\> \<div\>Default\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fv1-124%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Fobject-page%2Fobject-page-content-area-sap-fiori-elements%23sections-subsections-quickviews-and-tables"\>Hiding Section, Subsection, Quickview and Table Content\</a\>\</div\> \<div\>Available\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fv1-124%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Fobject-page%2Fobject-page-content-area-sap-fiori-elements%23usercontrolled-visibility"\>User-Controlled Visibility with \<em\>Show More/Show Less\</em\>\</a\>\</div\> \<div\>Available\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fv1-124%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Fobject-page%2Fobject-page-content-area-sap-fiori-elements%23visibility-of-smart-form-fields"\>Visible Smart Form Fields\</a\>\</div\> \<div\>Default, you can hide them in certain conditions.\</div\> \</div\>

<a id="page-content-area"></a>

## Content Area

<a id="page-draft-object-validation"></a>

### Draft Object Validation

By default, data validation for the object page happens only when the users save the object so they enter data without interruption.

They can trigger data validation by pressing the **Enter** key while their cursor is in a field on the object or subobject page.

For more information, see: [Form Field Validation](../../../../ui-elements/form-field-validation.md#page-top)

<a id="page-navigation-bar"></a>

### Navigation Bar

By default, the anchor bar is generated when the object page has **more than one** section.

It lets users navigate to the individual content area sections.

You can:

- Hide the anchor bar when you only have one section.
- Replace it with a tab bar.

**With extensions**, you can replace the buttons with another type of control.

If there is no Anchor Bar, but there is editable information in the header, the first temporary section in the Object Page which controls the header content will have a section title called ‘Header’.

For more information, see:

- [Navigation Bar](../../../../page-types/floorplans/object-page.md#usage-navigation-bar)
- [Anchor Bar Navigation](../../../../page-types/floorplans/object-page.md#usage-anchor-bar-navigation)
- [Tab Bar Navigation](../../../../page-types/floorplans/object-page.md)

<a id="page-sections-and-subsections"></a>

### Sections and Subsections

You can add sections and subsections to the content area.

Sections contain only subsections. You build the subsection content with tables, charts, and forms.

When the object page uses:

- Tab bar navigation, the section title isn’t displayed in the content area
- Anchor bar navigation, only the title of the first section is hidden in the content area, unless the first section contains a table

guideline

When you assign a section or subsection title, do not use a comma (,) in it because commas serve as delimiters in SAP Fiori elements.

<a id="page-section-and-subsection-titles"></a>

#### Section and Subsection Titles

To minimize both the number of titles displayed and redundancies among the title values:

- When a section or subsection contains a single table or chart control, only the control title is displayed, but its value is replaced by the section or subsection title.
- For sections or subsections that contain a single text area, with SAP Fiori elements for OData V4, application teams can enable an option to display the section or subsection title instead of the text area label when the object page is in display mode. With the option enabled, the label is only displayed in edit mode if the field is mandatory.

For more information, see: [Sections and Subsections](../../../../page-types/floorplans/object-page.md#usage-sections).

<a id="page-reuse-components-as-sections"></a>

### Reuse Components as Sections

You can embed a reuse component as a section in the object page.

warning

A reuse component that is used in an SAP Fiori elements-based application cannot be used in a freestyle application.

Consult the development team on the requirements for the reuse component.

<a id="page-subsections"></a>

## Subsections

<a id="page-contact-facets"></a>

### Contact Facets

With both versions of SAP Fiori elements, in subsections, you can include a link that users can click to see additional information in a quickview.

For applications with Microsoft Team integration, the contact card and the quick view card both display options for starting a Microsoft Teams audio call, video call, or chat with the contact.

For more information, see:

- [Smart Link](../../../../ui-elements/smart-link.md#page-top)
- [Quick View](../../../../ui-elements/quickview.md#page-top)
- [Quick View Examples](../../../../ui-elements/quickview.md#usage-quick-view-examples)

<a id="page-tables"></a>

### Tables

You can include a table in a subsection.

When a table is the only content in a subsection, the subsection title is not displayed. Instead, the title of the table shows the value assigned to the subsection title.

For more information on SAP Fiori elements capabilities for tables, see the articles under SAP Fiori Elements: Table, starting with [Table Types](../tables-and-lists/table-types-sap-fiori-elements.md#page-top).

<a id="page-charts"></a>

### Charts

You can include a single chart facet in a subsection.

In the chart, you can:

- Display measures, their aggregation calculations, and dimensions to categorize the measures.
- Add custom actions to the toolbar for a chart and define whether they are enabled at all times or only after the user selects part of the chart for the action.
- Allow users to personalize the chart settings

When a chart is the only content in a subsection, the subsection title is not displayed. Instead the title of the chart shows the value assigned to the subsection title.

<a id="page-sap-fiori-elements-for-odata-v2"></a>

#### SAP Fiori Elements for OData V2

Charts are only supported for business objects or services that are **not draft enabled** or are **read-only**.

<a id="page-sap-fiori-elements-for-odata-v4"></a>

#### SAP Fiori Elements for OData V4

You can define a chart for a draft-enabled business object. The chart only displays active data, not data entered into an unsaved draft record.

For more information, see [Chart (VizFrame)](../../../../ui-elements/chart.md#page-top).

For more information on chart options, see [Chart](https://www.sap.com/internal/fiori-design-web/chart-sap-fiori-elements/).

hint

For more information, refer application developers to [Configuring Charts](https://ui5.sap.com/#/topic/653ed0f4f0d743dbb33ace4f68886c4e).

<a id="page-views-for-tables-and-charts"></a>

### Views for Tables and Charts

You can turn on views for:

- All the tables and charts on the page
- Individual tables and charts

For more information, see [Views (Variant Management)](../../../../ui-elements/variant-management.md#page-top).

<a id="page-address"></a>

### Address

You can add one or more address fields:

- As a separate subsection
- As part of a field group within a subsection
- To a quick view with smart link navigation

For more information, see:

- [Quick View](../../../../ui-elements/quickview.md#page-top)
- [Quick View Examples](../../../../ui-elements/quickview.md#usage-quick-view-examples)

<a id="page-display-of-related-properties-together"></a>

### Display of Related Properties Together

You can display two related properties side-by-side and with a single label in display mode.

For example, the label *Date Time* can display with the properties date and time side-by-side, even when they are distinct properties in the back end.

You can separate the values with a delimiter such as a slash (/) or a hyphen (-).

In edit mode, the fields can be edited separately.

<a id="page-related-properties-as-links"></a>

#### Related Properties as Links

The related properties can also display as links.

![Side-by-side display of related properties](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/frameworks/sap-fiori-elements/object-page/media_11fd078b8b3628d4618205383af52e7d4aa52da69.png?width=750&format=png&optimize=medium)

*Side-by-side display of related properties*

![Related properties as links](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/frameworks/sap-fiori-elements/object-page/media_1339284f7a937837ff674019daa3317bb06771b3f.png?width=750&format=png&optimize=medium)

*Related properties as links*

hint

Application developers call the related properties semantically connected fields. For more information on this feature, you can refer them to [Grouping of Fields](https://ui5.sap.com/#/topic/cb1748ea9b984251addc03718d98df35).

<a id="page-forms"></a>

### Forms

You can add action buttons to the toolbar for a form contained in a subsection.

With SAP Fiori elements for OData V4, you can also add an action next to the form header.

The action types can be:

- Actions that occur in the system while the user stays on the object page.
- Actions that navigate to a different application, for example, when the user can open a purchase requisition from a specific purchase order.

<a id="page-conditional-enablement-of-navigation-buttons"></a>

#### Conditional Enablement of Navigation Buttons

You can enable buttons that navigate the user to another page or application based on the value of a specific field with SAP Fiori elements for OData V4. To achieve this with SAP Fiori elements for OData V2 requires extensions.

For example, you can enable the *Generate Purchase Order* button only for sales orders with the completed status.

guideline

Implement this feature only when the way to enable the button is obvious to end users.

<a id="page-columns-in-a-form"></a>

#### Columns in a Form

To optimize horizontal onscreen space, the number of columns in a form depends on the screen size, as shown in the table below.

With SAP Fiori elements for OData V2, you change the number of columns for the extra large screen size to 4\.

\<div\> \<div\> \<h4 id\="screen-size"\>Screen Size\</h4\> \</div\> \<div\> \<h4 id\="number-of-columns"\>Number of Columns\</h4\> \</div\> \</div\> \<div\> \<div\>Small\</div\> \<div\>1\</div\> \</div\> \<div\> \<div\>Medium\</div\> \<div\>3\</div\> \</div\> \<div\> \<div\>Large\</div\> \<div\>4\</div\> \</div\> \<div\> \<div\>Extra large\</div\> \<div\>6\</div\> \</div\>

<a id="page-groups-in-a-form"></a>

#### Groups in a Form

You can group fields in a form and assign a name to the group.

Note that the group name is displayed **only** when a group contains fields.

<a id="page-user-controlled-load-of-fields-with-low-importance"></a>

#### User-Controlled Load of Fields with Low Importance

To improve the performance on application startup, you can prevent form fields with **low** importance from loading until the user clicks *Show Details* with SAP Fiori element for OData V4.

After the user clicks the button, the fields are loaded and the *Hide Details* button is displayed.

<a id="page-text-control"></a>

#### Text Control

By default, with SAP Fiori elements for OData V4, in edit mode, the default length of the text control allows for the entry of four lines of text.

You can:

- Set a maximum number of lines for the text control that’s greater than four.
- Enable growing mode: The length of the text control on first load allows for four lines. After the user has entered that number of lines, the length grows by one line at a time until it reaches the maximum number. A scrollbar is displayed next to the text entry area.
- Display below the text area the number of characters allowed in it. As the users enter text, the number decreases to show how many characters remain.

A notification is displayed if the users try to enter text beyond the limit.

In display mode, the text is truncated to 100 characters and a *More* link allows the user to display the full text. Alternatively, you can set the full text to display in a popover when the the user clicks *More*.

<a id="page-file-upload"></a>

#### File Upload

With SAP Fiori elements for OData V4, users can upload a file to an object page property and delete the file.

For example, the sales order object can have a property for a contract and users can upload the contract file to the property.

The application developers can define the file size and types allowed for upload.

<a id="page-dynamic-side-content"></a>

### Dynamic Side Content

You can display additional content to the right of an object page subsection. Consult with the development team on doing this with a standard extension.

With this feature, the subsection toolbar contains a *Show Details/Hide Details* action for users to control the display of the dynamic side content. By default, the side content is hidden. You can show it instead. You can also rename the action to make it meaningful to the end user.

guideline

- Do not use tables in the side content panel.
- Do not add content that may introduce a horizontal scroll bar to the dynamic side content.
- For the best view of the dynamic side content, set it to display in 50% of the screen.

For more information, see:

- [Dynamic Side Content](../../../../ui-elements/dynamic-side-content.md#page-top)
- Object Page: [Dynamic Side Content](../../../../page-types/floorplans/object-page.md#usage-dynamic-side-content)

hint

For more information, see [Adding Dynamic Side Content to Object Page Sections](https://ui5.sap.com/#/topic/8e01a463d3984bfa8b23c2270d40e38c).

<a id="page-subsection-behavior"></a>

## Subsection Behavior

<a id="page-subsection-loading-behavior"></a>

### Subsection Loading Behavior

By default, the subsection starts loading after the main object page elements are loaded.

You can change the loading behavior to load the subsection after the header data is loaded.

**Example**

When the subsection contains a table or chart and you want to allow the user to filter in the header before subsection data loads.

<a id="page-width-for-content-display-in-a-subsection"></a>

### Width for Content Display in a Subsection

When you mix content — such as forms and tables — in one subsection, you can adjust the width allotted to each content type to display a table next to a form.

<a id="page-content-visibility"></a>

## Content Visibility

<a id="page-sections-subsections-quickviews-and-tables"></a>

### Sections, Subsections, Quickviews, and Tables

By default, the object page displays these components.

You can set the entire components or selected content in the components to be displayed or hidden in the content area, according to the object’s state. For example, you can hide the Delivery section in a Sales Order until the order has a status where the delivery is planned.

<a id="page-user-controlled-visibility"></a>

### User-Controlled Visibility

You can enable the *Show More/Show Less* button in the bottom right corner of a section to let users control the display of subsection content.

- When the subsection is hidden, *Show More* is displayed.
- When the subsection shows, the *Show Less* link is displayed.

<a id="page-visibility-of-smart-form-fields"></a>

### Visibility of Smart Form Fields

By default, all smart form fields have the high importance setting and show on all screen sizes.

You can lower the level of importance for the fields to hide them on smaller screens.

According to the importance assigned to the field, it is displayed as follows:

- High (default): On all (small, medium, and large) screen sizes.
- Medium: On large and medium screens only.
- Low: On large screens only

For more information, see [Responsiveness](../../../../page-types/floorplans/object-page.md).

<a id="page-related-links"></a>

## Related Links

<a id="page-elements-and-controls"></a>

#### Elements and Controls

- [Object Page Floorplan](../../../../page-types/floorplans/object-page.md#page-top) (guidelines)
- [Smart Link](../../../../ui-elements/smart-link.md#page-top) (guidelines)
- [Quickview](../../../../ui-elements/quickview.md#page-top) (guidelines)
- [Smart Chart](../../../../ui-elements/smart-chart.md#page-top) (guidelines)
- [Views (Variant Management](../../../../ui-elements/variant-management.md#page-top) (guidelines)
- [Responsiveness](../../../../page-types/floorplans/object-page.md) (guidelines)

<a id="page-implementation"></a>

#### Implementation

- [Defining and Adapting Sections](https://ui5.sap.com/#/topic/facfea09018d4376acaceddb7e3f03b6)
- [Hiding Features Using the UI.Hidden Annotation](https://ui5.sap.com/#/topic/ca00ee45fe344a73998f482cb2e669bb)
- [Configuring Object Page Features](https://ui5.sap.com/#/topic/d26d3dd85f43441192e9c8b210746bf1)

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/discover/frameworks/sap-fiori-elements/object-page/object-page-content-area-sap-fiori-elements": {"": "page-top", "object-page--content-area": "page-top", "intro": "page-intro", "feature-availability": "page-feature-availability", "content-area": "page-content-area", "draft-object-validation": "page-draft-object-validation", "navigation-bar": "page-navigation-bar", "sections-and-subsections": "page-sections-and-subsections", "section-and-subsection-titles": "page-section-and-subsection-titles", "reuse-components-as-sections": "page-reuse-components-as-sections", "subsections": "page-subsections", "contact-facets": "page-contact-facets", "tables": "page-tables", "charts": "page-charts", "sap-fiori-elements-for-odata-v2": "page-sap-fiori-elements-for-odata-v2", "sap-fiori-elements-for-odata-v4": "page-sap-fiori-elements-for-odata-v4", "views-for-tables-and-charts": "page-views-for-tables-and-charts", "address": "page-address", "display-of-related-properties-together": "page-display-of-related-properties-together", "related-properties-as-links": "page-related-properties-as-links", "forms": "page-forms", "conditional-enablement-of-navigation-buttons": "page-conditional-enablement-of-navigation-buttons", "columns-in-a-form": "page-columns-in-a-form", "groups-in-a-form": "page-groups-in-a-form", "user-controlled-load-of-fields-with-low-importance": "page-user-controlled-load-of-fields-with-low-importance", "text-control": "page-text-control", "file-upload": "page-file-upload", "dynamic-side-content": "page-dynamic-side-content", "subsection-behavior": "page-subsection-behavior", "subsection-loading-behavior": "page-subsection-loading-behavior", "width-for-content-display-in-a-subsection": "page-width-for-content-display-in-a-subsection", "content-visibility": "page-content-visibility", "sections-subsections-quickviews-and-tables": "page-sections-subsections-quickviews-and-tables", "user-controlled-visibility": "page-user-controlled-visibility", "visibility-of-smart-form-fields": "page-visibility-of-smart-form-fields", "related-links": "page-related-links", "elements-and-controls": "page-elements-and-controls", "implementation": "page-implementation"}} -->
