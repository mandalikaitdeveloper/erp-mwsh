# Introduction to SAP Fiori Elements

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/frameworks/smart-templates)

<a id="page-intro"></a>

## Intro

SAP Fiori elements (formerly known as smart templates) provide a framework for the most common application patterns.

The application team selects the relevant floorplan and adds semantic and structural data using metadata annotations. The framework then generates the application screen.

SAP Fiori elements ensure design consistency and compliance with the latest design guidelines, while reducing the amount of frontend code needed to build SAP Fiori apps.

information

SAP Fiori elements are part of the SAPUI5 delivery.

*SAP Fiori elements – The production line for UIs*

<a id="page-supported-floorplans-and-layouts"></a>

### Supported Floorplans and Layouts

The following floorplans are available as SAP Fiori elements:

- [Analytical list page](../../page-types/floorplans/analytical-list-page.md#page-top)
- [List report](../../page-types/floorplans/list-report-floorplan-sap-fiori-element.md#page-top)
- [Object page](../../page-types/floorplans/object-page.md#page-top)
- [Overview page](../../page-types/floorplans/overview-page.md#page-top)
- [Worklist](../../page-types/floorplans/work-list.md#page-top)

The SAP Fiori elements framework supports the [dynamic page layout](../../page-types/page-layouts/dynamic-page-layout.md#page-top) for all available floorplans. In addition, the [flexible column layout](../../page-types/page-layouts/flexible-column-layout.md#page-top) is supported for all available floorplans except the overview page, which is not allowed within the flexible column layout.

SAP Fiori elements use the [global edit flow](../../foundations/best-practices/global-patterns/object-handling/manage-objects-with-the-global-flow.md#page-top), which includes [draft handling](../../foundations/best-practices/global-patterns/object-handling/draft-handling.md#page-top), or the [local edit flow](../../foundations/best-practices/global-patterns/object-handling/manage-objects-with-local-flow.md#page-top) without draft handling. SAP Fiori elements also offer [message handling](../../foundations/best-practices/global-patterns/messaging/messaging.md#page-top).

information

*Overview page*

*List report*

*Worklist*

*Analytical list page*

*Object page*

<a id="page-usage"></a>

## Usage

You can use the SAP Fiori elements framework if the floorplan and layout you need for your app design are supported. The overview page floorplan, analytical list page floorplan, dynamic page layout, and flexible column layout are all fully supported. If you want to use the object page or list report floorplans, check the respective guideline articles to see which features are supported for SAP Fiori elements.

If you want to use floorplans that are not supported by the SAP Fiori elements framework, or if you require several features that are not supported by the respective floorplan in SAP Fiori elements, you should go with a freestyle app instead.

One of the big benefits of SAP Fiori elements is the reduction in development effort. This is especially important for features like draft handling or the flexible column layout. If you need these features in your app, you should go with SAP Fiori elements.

For an overview of all available floorplans and layouts, see [Overview – Layouts, Floorplans, and Frameworks](../../page-types/floorplan-overview.md#page-top).

For more information on when to use SAP Fiori elements, see the [usage guide](https://d.dam.sap.com/a/21EPJi8/SAP%20Fiori%20elements%20Usage%20Guide%20-%20August%202019.pdf).

<a id="page-responsiveness"></a>

## Responsiveness

The responsiveness of SAP Fiori elements depends on the responsiveness of the floorplans and controls used in your app.

The SAP Fiori elements framework lets you influence the responsiveness of certain controls. For example, you can adapt the overflow behavior of actions and fields in the overflow toolbar, or change the pop-in behavior of columns in a responsive table.

hint

You can use the priority annotation to influence the responsive behavior of certain controls. This annotation supports the values “high”, “medium”, and “low”.

<a id="page-adjustments"></a>

## Adjustments

The behavior and interaction generally follows the guidelines for the respective floorplan or concept. If the guideline offers choices, the SAP Fiori elements framework offers the most generic option or, where possible, provides different options to choose from.

For example, the default table for list reports is the responsive table (or, for aggregated services, the analytical table). Other table types are offered as well, but have to be actively enabled by the application developer.

Deviations from the guidelines are sometimes necessary due to technical limitations, which are listed in the respective guideline artices. These limitations are usually short term and will be solved in future releases.

hint

You can adjust certain features by implementing breakouts, by adapting the manifest.json of your app, or through annotations or UI adaptation.

<a id="page-mandatory-adjustments"></a>

### Mandatory Adjustments

Some UI texts provided by the SAP Fiori element contain generic placeholders. Always replace the default placeholders with an application-specific text. For more information about placeholder texts in SAP Fiori elements, see [Replacing Standard UI Texts](https://sapui5.hana.ondemand.com/guide/b8cb649973534f08a6047692f8c6830d.html).

Examples of generic and adjusted texts:

\<div\> \<div\>\</div\> \<div\>Default Text\</div\> \<div\>Adjusted Example\</div\> \</div\> \<div\> \<div\>List Report\</div\> \<div\>Create Object\</div\> \<div\>Create Sales Order\</div\> \</div\> \<div\> \<div\>Object Page\</div\> \<div\>New Object\</div\> \<div\>New Sales Order\</div\> \</div\> \<div\> \<div\>Overview Page\</div\> \<div\>Could not perform action\</div\> \<div\>Unable to approve the request\</div\> \</div\>

<a id="page-resources"></a>

## Resources

Want to dive deeper? Follow the links below to find out more about related controls, the SAPUI5 implementation, and the visual design.

<a id="page-elements-and-controls"></a>

#### Elements and Controls

- [List Report](https://www.sap.com/internal/fiori-design-web/v1-82/smart-template-list-report/) (guidelines)
- [Object Page](../../page-types/floorplans/object-page.md#page-top) (guidelines)
- [Overview Page](../../page-types/floorplans/overview-page.md#page-top) (guidelines)
- [Draft Handling](../../foundations/best-practices/global-patterns/object-handling/draft-handling.md#page-top) (guidelines)
- [Message Handling](../../foundations/best-practices/global-patterns/messaging/messaging.md#page-top) (guidelines)
- [Analytical List Page](../../page-types/floorplans/analytical-list-page.md#page-top) (guidelines)
- [Flexible Column Layout](../../page-types/page-layouts/flexible-column-layout.md#page-top) (guidelines)

<a id="page-implementation"></a>

#### Implementation

- [Developing Apps with SAP Fiori Elements](http://help.sap.com/viewer/468a97775123488ab3345a0c48cadd8f/LATEST/en-US/03265b0408e2432c9571d6b3feb6b1fd.html)
- [SAP Fiori Elements Feature Map](https://sapui5.hana.ondemand.com/#/topic/62d3f7c2a9424864921184fd6c7002eb)

<a id="page-visual-design"></a>

#### Visual Design

- No links.

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/discover/frameworks/smart-templates": {"": "page-top", "introduction-to-sap-fiori-elements": "page-top", "intro": "page-intro", "supported-floorplans-and-layouts": "page-supported-floorplans-and-layouts", "usage": "page-usage", "responsiveness": "page-responsiveness", "adjustments": "page-adjustments", "mandatory-adjustments": "page-mandatory-adjustments", "resources": "page-resources", "elements-and-controls": "page-elements-and-controls", "implementation": "page-implementation", "visual-design": "page-visual-design"}} -->
