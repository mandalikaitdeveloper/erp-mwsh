# SAP Fiori Elements – Overview

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/frameworks/sap-fiori-elements/smart-templates)

<a id="page-intro"></a>

## Intro

The UI-development framework of choice for all projects, the SAP Fiori elements framework:

- Drives UX consistency across applications with common layout and interaction patterns in building blocks that align with SAP's design principles and user-centric approach.
- Offers flexibility to adapt the applications for specific solutions within the framework.
- Speeds development by reducing the frontend code required to build SAP applications.

This article introduces you to the SAP Fiori elements framework and links to other sources of information about its capabilities so you can optimize your collaboration as an application team.

information

To explore the design capabilities of SAP Fiori elements for OData V4 and the various options for the building blocks, and to experiment with their behavior – both standalone and when used in standard floorplans or custom pages, see: the [SAP Fiori development portal](https://sapui5.hana.ondemand.com/test-resources/sap/fe/core/fpmExplorer/index.html#/topic/introduction).

<a id="page-sap-fiori-elements-framework"></a>

## SAP Fiori Elements Framework

![](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/frameworks/sap-fiori-elements/media_1b0cd14a870b2c7ed05b87813f8ee717b45a23c70.png?width=750&format=png&optimize=medium)

SAP Fiori elements building blocks

To create SAP Fiori applications, at runtime, the SAP Fiori elements framework generates the UI based on OData service metadata, annotations, and application-specific configurations.

New applications are developed with SAP Fiori elements for OData V4, based on the OData (Open Data Protocol) version 4\.

<a id="page-building-blocks"></a>

### Building Blocks

Visual layout patterns that range from basic patterns like the field to complex patterns like tables. Building blocks can be used in standard floorplans, custom pages, or a combination of the two, as best fits your application requirements.

See: [Building Blocks](https://sapui5.hana.ondemand.com/test-resources/sap/fe/core/fpmExplorer/index.html#/buildingBlocks/buildingBlocks).

![](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/frameworks/sap-fiori-elements/media_1562530037647b12935341679617fc0b188f8c441.png?width=750&format=png&optimize=medium)

<a id="page-global-patterns"></a>

### Global Patterns

Non-visual building blocks as common interaction patterns like side effects or draft handling.

See: [Global Patterns.](https://sapui5.hana.ondemand.com/test-resources/sap/fe/core/fpmExplorer/index.html#/controllerExtensions/editFlow)

<a id="page-standard-floorplans"></a>

### Standard Floorplans

Standard floorplans combine the most common building blocks and patterns in predefined layouts with added optimizations for component interaction at the floorplan level. They provide for the most efficient application development and can be extended for use-case-specific deviations.

The most common floorplans are list report and object page with their variations.

Through extension points, these standard floorplans can be adjusted if needed.

See: [Standard Floorplans](https://sapui5.hana.ondemand.com/test-resources/sap/fe/core/fpmExplorer/index.html#/topic/floorplans)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/frameworks/sap-fiori-elements/media_1131eb1b628191c899c142e8eaf9b55db180ab89a.png?width=750&format=png&optimize=medium)

<a id="page-custom-pages"></a>

### Custom Pages

Custom pages flexibly combine building blocks to achieve custom layouts that benefit from the framework capabilities.

Additional SAPUI5 coding can be used to complement the custom layout.

See [Custom Pages](https://sapui5.hana.ondemand.com/test-resources/sap/fe/core/fpmExplorer/index.html#/topic/customPage).

![](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/frameworks/sap-fiori-elements/media_1f4e67de49581d03f191c3802c8da1c115f571857.png?width=750&format=png&optimize=medium)

<a id="page-usage"></a>

## Usage

Your use case determines how your project team develops the application with SAP Fiori elements:

- Do the SAP Fiori elements floorplans deliver all the features you need to provide to the users?
- If the SAP Fiori elements floorplans offer a close fit, your project team can explore the extension options to include building blocks or SAPUI5 in a floorplan.
- If your SAP Fiori application requires a custom layout, choose the building blocks and global patterns that developers add to a custom page and retain the benefits of the SAP Fiori elements framework.
- You can combine standard floorplans and custom pages within an application to satisfy the user’s needs.

<a id="page-extensions"></a>

### Extensions

Although extensions require effort to develop and maintain, they also retain benefits of the SAP Fiori elements framework that save on other efforts. Check out the [extension options for each floorplan](https://sapui5.hana.ondemand.com/test-resources/sap/fe/core/fpmExplorer/index.html#/controllerExtensions/guidanceControllerExtensions) or explore the [custom layout options with custom pages](https://sapui5.hana.ondemand.com/test-resources/sap/fe/core/fpmExplorer/index.html#/topic/customPage) in the SAP Fiori development portal.

<a id="page-placeholder-texts"></a>

### Placeholder Texts

Some UI texts that the SAP Fiori elements framework provides are generic placeholders. Always replace them with text that is meaningful to your user, for example:

\<div\> \<div\>Floorplan\</div\> \<div\>Placeholder Text\</div\> \<div\>Replacement Text\</div\> \</div\> \<div\> \<div\>List Report\</div\> \<div\>\<em\>Create Object\</em\>\</div\> \<div\>\<em\>Create Sales Order\</em\>\</div\> \</div\> \<div\> \<div\>Object Page\</div\> \<div\>\<em\>New Object\</em\>\</div\> \<div\>\<em\>New Sales Order\</em\>\</div\> \</div\> \<div\> \<div\>Overview Page\</div\> \<div\>\<em\>Could not perform action\</em\>\</div\> \<div\>\<em\>Unable to approve\</em\>\</div\> \</div\>

For more information, see: [Replacing Placeholder Text](replacing-placeholder-text.md#page-top).

hint

For more information about placeholder texts in SAP Fiori elements, see [Replacing Standard UI Texts](https://ui5.sap.com/#/topic/b8cb649973534f08a6047692f8c6830d).

<a id="page-for-application-developers"></a>

### For Application Developers

SAP Fiori elements is shipped with SAPUI5 and supports both SAP Fiori elements for OData V4 and SAP Fiori elements for OData V2.

- Build new applications with SAP Fiori elements for OData V4.
- Refer to the [SAP Fiori development portal](https://sapui5.hana.ondemand.com/test-resources/sap/fe/core/fpmExplorer/index.html#/topic/introduction) provides all capabilities for SAP Fiori elements for OData V4.
- For an overview of all available SAPUI5 versions and their maintenance status, see [SAPUI5 Versions Maintenance Status](https://ui5.sap.com/versionoverview.html).

<a id="page-related-links"></a>

## Related Links

<a id="page-elements-and-controls"></a>

#### Elements and Controls

- [UI Text Guidelines for SAP Fiori Apps](../../../foundations/writing-and-wording/ux-writing/ui-text-guidelines-for-sap-fiori.md#page-top) (guidelines)
- [SAP Fiori Development Portal](https://sapui5.hana.ondemand.com/test-resources/sap/fe/core/fpmExplorer/index.html#/topic/introduction) (central source for all project team members)

<a id="page-implementation"></a>

#### Implementation

- [Developing Apps with SAP Fiori Elements](https://ui5.sap.com/#/topic/03265b0408e2432c9571d6b3feb6b1fd)
- [SAP Fiori Elements Feature Map](https://ui5.sap.com/#/topic/62d3f7c2a9424864921184fd6c7002eb)
- [Localization of UI Texts](https://ui5.sap.com/#/topic/b8cb649973534f08a6047692f8c6830d)

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/discover/frameworks/sap-fiori-elements/smart-templates": {"": "page-top", "sap-fiori-elements--overview": "page-top", "intro": "page-intro", "sap-fiori-elements-framework": "page-sap-fiori-elements-framework", "building-blocks": "page-building-blocks", "global-patterns": "page-global-patterns", "standard-floorplans": "page-standard-floorplans", "custom-pages": "page-custom-pages", "usage": "page-usage", "extensions": "page-extensions", "placeholder-texts": "page-placeholder-texts", "for-application-developers": "page-for-application-developers", "related-links": "page-related-links", "elements-and-controls": "page-elements-and-controls", "implementation": "page-implementation"}} -->
