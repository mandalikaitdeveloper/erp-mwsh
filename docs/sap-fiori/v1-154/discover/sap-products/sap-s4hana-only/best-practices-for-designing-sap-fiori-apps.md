# Best Practices for Designing SAP Fiori Apps

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/sap-products/sap-s4hana-only/best-practices-for-designing-sap-fiori-apps)

<a id="page-intro"></a>

## Intro

After the “Discover” phase of the [design-led development process](../../sap-design-system/vision-and-mission/design-led-development-process-external.md#page-top), your product team knows which apps need to be designed for whom. In other words, you know the user’s business role and tasks.

![Design phase](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/sap-products/sap-s4hana-only/media_1b27db6dd4b6c0eec3b05bd02699ba8e86b44bd1a.png?width=750&format=png&optimize=medium)

*Design phase*

How do you translate this into an SAP Fiori design?

Start by deciding on the [SAP Fiori design language](../../sap-design-system/sap-fiori.md):

- Is a native mobile app required because you need device capabilities such as a camera, or offline capabilities?
- Does it make sense to offer the app in a conversational bot for managing service calls, for example?
- Do you need to make the app available in different design languages to make use of their specific capabilities?

If your use case doesn’t require any device-specific capabilities or modifications, use SAP Fiori for web as your design language. Due to the [responsive and adaptive](../../sap-design-system/vision-and-mission/responsiveness-adaptiveness.md#page-top) design, web apps run on both desktop and mobile devices. The apps run in the device browser, so there’s no need to install any software.

<a id="page-the-basics"></a>

## The Basics

If you’re designing SAP Fiori web applications, familiarize yourself with the essentials:

- [Keep the design principles in mind](https://www.sap.com/design-system/fiori-design-web/discover/get-started/best-practices-for-designing-sap-fiori-apps#keep-the-design-principles-in-mind)
- [Understand the launchpad](https://www.sap.com/design-system/fiori-design-web/discover/get-started/best-practices-for-designing-sap-fiori-apps#understand-the-launchpad)
- [Get to know the information architecture](https://www.sap.com/design-system/fiori-design-web/discover/get-started/best-practices-for-designing-sap-fiori-apps#get-to-know-the-information-architecture-layouts-floorplans-ui-elements): Layouts, floorplans, UI elements
- [Get to know the most important general patterns](https://www.sap.com/design-system/fiori-design-web/discover/get-started/best-practices-for-designing-sap-fiori-apps#get-to-know-the-most-important-general-patterns)

<a id="page-stick-to-the-guidelines-for-sap-fiori-for-web"></a>

### 

<a id="page-keep-the-design-principles-in-mind"></a>

### Keep the design principles in mind

Use the SAP Fiori [design principles](../../sap-design-system/vision-and-mission/design-principles.md#page-top) as the overarching guidance: Role-based, adaptive, simple, coherent, and delightful.

<a id="page-understand-the-launchpad"></a>

### Understand the launchpad

The SAP Fiori launchpad is a shell that provides a role-based access to SAP Fiori apps (using the [home page](../../../foundations/integration-and-services/sap-fiori-launchpad/home-page.md#page-top) and [spaces](../../../foundations/integration-and-services/sap-fiori-launchpad/sap-fiori-launchpad-spaces.md#page-top)) and a [shell bar](../../../ui-elements/shell-bar.md#page-top) on top that hosts a logo, navigation options, enterprise search, notifications, personalization, and more. The shell bar is always visible.

<a id="page-get-to-know-the-information-architecture-layouts-floorplans-ui-elements"></a>

### Get to know the information architecture: Layouts, floorplans, UI elements

SAP Fiori is based on modular components that together build a consistent information architecture. In this section, we’ll explain what we mean by pages, layouts, floorplans, and UI elements. You’ll then see how pages are structured and populated with UI elements.

<a id="page-pages-layouts-floorplans"></a>

### Pages, Layouts, Floorplans

The basic entity in SAP Fiori is a **page**. A page uses the entire viewport of an app and consists of three main areas: A header, a content area, and an optional footer toolbar. We call this **layout** the [dynamic page](../../../page-types/page-layouts/dynamic-page-layout.md#page-top).

The following picture shows how a page is composed:

![](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/sap-products/sap-s4hana-only/media_1c4d78afccc080f19471585c3c3a457cddaaef55e.png?width=750&format=png&optimize=medium)

*Page*

*Dynamic page*

*Floorplan – List report*

For use cases relevant to many applications, we have defined standard page layouts, which we refer to as **floorplans.**

Examples:

- The list report, for finding, identifying, and selecting business objects.
- The object page, for displaying, creating, and editing a single business object.

You can find all floorplans in the *Floorplans* section of the navigation structure.

Most floorplans are based on the dynamic page and come with a specific combination of UI elements in the header and content areas. For use cases that cannot be designed using a floorplan, take the dynamic page as a basis.

information

**UI elements** are the smallest entities in SAP Fiori, ranging from simple **controls,** such as buttons, to **complex controls,** such as toolbars, tables, and forms. Complex controls themselves use other controls. For example, a toolbar contains buttons and a smart table contains a title, a toolbar, and items.

Instead of showing one page at a time, you can also show up to three pages next to each other if they have a list-detail relationship. We call this the **flexible column layout**. For example, the first column contains a list report floorplan with all business objects, and the second the object page floorplan of the selected business object.

The following picture shows a flexible column layout with three pages:

![Flexible column layout with 3 pages](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/sap-products/sap-s4hana-only/media_11e5cc7aea4d772b1185c9ad2f04ee18180aaf807.png?width=750&format=png&optimize=medium)

*Flexible column layout with 3 pages*

<a id="page-dynamic-page-structure-of-header-and-content-area"></a>

### Dynamic Page: Structure of Header and Content Area

Most of the actual business content appears in the page header and content area.

- The **header** contains content that is relevant for the entire page and is visible at all times.
- The **content area** is the user’s main work area.

**Header**

The following picture shows the structure of the page header.

![Header structure](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/sap-products/sap-s4hana-only/media_171fb235eab9723d0c7aa109650ca2298c08f4f1a.png?width=750&format=png&optimize=medium)

*Header structure*

The header consists of:

- A title bar with a title and an optional toolbar.
- Content (optional).
- Header navigation (optional).\
  The header navigation is used to quickly access specific parts of the content area. You can either set anchors on the page or split the content in different tabs. Keep in mind that even if the content is split in different tabs, it is still one page.

**Content Area**

The structure of the content area varies depending on the header navigation. There are three options:

<a id="page-no-header-navigation"></a>

#### No header navigation

The content area is organized in one or more content blocks.

<a id="page-anchor-navigation"></a>

#### Anchor navigation

The content area is organized in sections. Each section contains one or more content blocks.

<a id="page-tab-navigation"></a>

#### Tab navigation

The content area uses a tab container. The tab container contains one or more content blocks.

![Content area \- No header navigation](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/sap-products/sap-s4hana-only/media_1d0661de86ff69b4489c42bb8e24344933b11723f.png?width=750&format=png&optimize=medium)

*Content area \- No header navigation*

![Content area \- Anchor navigation](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/sap-products/sap-s4hana-only/media_1dfec279fe691435e9efe5ebce0c120d5d2b52c57.png?width=750&format=png&optimize=medium)

*Content area \- Anchor navigation*

![Content area \- Tab navigation](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/sap-products/sap-s4hana-only/media_1f2dd08028a029a4874c603c9a199931aa0651588.png?width=750&format=png&optimize=medium)

*Content area \- Tab navigation*

**Content blocks** represent different aspects of the overall page content, such as a business object or a workflow. The blocks help you design the content area in a well-balanced way. A content block itself is a container with a title and an optional toolbar on top, and a layout to arrange the controls:

![Content block](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/sap-products/sap-s4hana-only/media_1adc0c193e211b70b9dec2d8f15f22a9a64776488.png?width=750&format=png&optimize=medium)

*Content block* **Example**

The example below shows a page without header navigation and with 3 content blocks in the content area:

![Content area with 3 content blocks](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/sap-products/sap-s4hana-only/media_1d200745e51dd73e66a41381148a73172b932b8c5.png?width=750&format=png&optimize=medium)

*Content area with 3 content blocks*

The three blocks above contain:

<a id="page-no"></a>

#### No.

<a id="page-content-block"></a>

#### Content Block

<a id="page-description"></a>

#### Description

1

![](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/sap-products/sap-s4hana-only/media_17561daa9065ce2f210ed40a0b2e2045da9aa7442.png?width=750&format=png&optimize=medium)

Form container with:

- Title bar, showing the title (a) and toolbar (b)
- 2 form groups (c), each form group contains a form with a title and label-value pairs

2

![](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/sap-products/sap-s4hana-only/media_125fe58537605b19e95cb9e40743d53a002d0ec6d.png?width=750&format=png&optimize=medium)

Chart container with:

- Title bar, showing a title (a)
- Column chart (b)

3

![](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/sap-products/sap-s4hana-only/media_12ece5e8b6ee34a0275be56faef948d9e2c7ce99e.png?width=750&format=png&optimize=medium)

Table container with:

- Title bar, showing the title (a) and toolbar (b)
- Table with items (c)

<a id="page-floorplan-structure"></a>

### Floorplan Structure

Floorplans come with a predefined structure in the header and content areas, some more restrictive, such as the list report, some less, such as the object page floorplan. See the respective floorplan articles for a detailed description.

The picture shows a simplified representation of a list report (for a complete description, see [List Report](../../../page-types/floorplans/list-report-floorplan-sap-fiori-element.md#page-top)):

- The **header** title bar contains a title and a toolbar, and the header content contains a filter bar with search fields. No other controls apart from the filter bar are allowed in the header content. You could use the header navigation to show different tables and/or charts in the content area.
- The **content area** holds a table and/or a chart. No other content blocks, such as forms, are allowed.

Explore all [layouts and floorplans](../../../page-types.md#page-top) and [UI elements](../../../ui-elements.md#page-top).

![List report header](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/sap-products/sap-s4hana-only/media_1f26fd3884700a4c0e8d7be1bea2388e14280772c.png?width=750&format=png&optimize=medium)

*List report header*

![List report content](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/sap-products/sap-s4hana-only/media_187a32a8cfa1e96b444fd7b3e10709e64ab49b533.png?width=750&format=png&optimize=medium)

*List report content*

<a id="page-get-to-know-the-most-important-general-patterns"></a>

### Get to know the most important general patterns

SAP Fiori includes interaction patterns that we use consistently in all SAP Fiori web apps. Make yourself familiar with these patterns. We recommend starting with:

\<div\> \<div\>Pattern\</div\> \<div\>Learn…\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Ffoundations%2Fbest-practices%2Fglobal-patterns%2Fobject-handling%2Fmanage-objects"\>Object Handling\</a\>\</div\> \<div\>About all object actions (create, edit, delete) and the different edit flows, such as editing a complete object or only parts of an object.\</div\> \</div\> \<div\> \<div\> \<p\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Ffoundations%2Fbest-practices%2Fglobal-patterns%2Fmessaging%2Fmessaging"\>Message Handling\</a\>\</p\> \<p\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Fform-field-validation%2F"\>Form Field Validation\</a\>\</p\> \</div\> \<div\>About the different message types, such as information, error, warning, and how to present them to the user. See also how messages are shown when entries in forms are validated.\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Ffoundations%2Fbest-practices%2Fglobal-patterns%2Faction-placement"\>Action Placement\</a\>\</div\> \<div\>Where to place actions and their order in toolbars.\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Ffoundations%2Fbest-practices%2Fglobal-patterns%2Fnavigation%2Fnavigation"\>Navigation\</a\>\</div\> \<div\>How to navigate within an app and between apps, either using the shell bar options or using UI elements on the pages, such as smart links or quick views.\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Ffoundations%2Fbest-practices%2Fglobal-patterns%2Fobject-handling%2Fdraft-handling"\>Draft Handling\</a\>\</div\> \<div\>About implicit saving in SAP Fiori.\</div\> \</div\>

You can find all patterns in the *General Patterns* area in the navigation structure.

<a id="page-see-sap-fiori-in-action"></a>

## See SAP Fiori in Action



Reading guidelines is one thing, trying out how it works another.

[SAPUI5 samples](https://ui5.sap.com/#/controls) allow you to check the behavior of layouts and controls, such as the dynamic page, tables, and buttons.

warning

Keep in mind that SAPUI5 samples may not always be 100% SAP Fiori compliant. This is because SAPUI5 is also consumed by products not using the SAP Fiori design system.

<a id="page-steps-toward-a-consistent-sap-fiori-design"></a>

## 3 Steps Toward a Consistent SAP Fiori Design

<a id="page-step-1-download-the-latest-ui-kit"></a>

### Step 1: Download the Latest UI Kit

The design assets in the UI kit are high-fidelity drafts of SAP Fiori layouts, floorplans, and UI elements. Because the design assets follow the guidelines, they can help you to create consistent and guideline-compliant SAP Fiori apps. You also need to download the SAP typeface 72 and the SAP icon font.

To download the UI kit, go to [SAP S/4HANA Web UI Kit](https://www.sap.com/design-system/fiori-design-web/resources/libraries/cloud-erp/design-stencils-for-figma).

<a id="page-step-2-choose-your-floorplans-and-layouts"></a>

### Step 2: Choose Your Floorplans and Layouts

- If possible, use one of the existing floorplans.\
  For more information, see [When to Use Which Floorplan](../../../page-types/floorplans/when-to-use-which-floorplan.md#page-top)

<a id="page-step-3-craft-the-details"></a>

### 



<a id="page-get-help"></a>

### 

<a id="page-device-frames-for-usability-testing"></a>

###

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/discover/sap-products/sap-s4hana-only/best-practices-for-designing-sap-fiori-apps": {"": "page-top", "best-practices-for-designing-sap-fiori-apps": "page-top", "intro": "page-intro", "the-basics": "page-the-basics", "stick-to-the-guidelines-for-sap-fiori-for-web": "page-stick-to-the-guidelines-for-sap-fiori-for-web", "keep-the-design-principles-in-mind": "page-keep-the-design-principles-in-mind", "understand-the-launchpad": "page-understand-the-launchpad", "get-to-know-the-information-architecture-layouts-floorplans-ui-elements": "page-get-to-know-the-information-architecture-layouts-floorplans-ui-elements", "pages-layouts-floorplans": "page-pages-layouts-floorplans", "dynamic-page-structure-of-header-and-content-area": "page-dynamic-page-structure-of-header-and-content-area", "no-header-navigation": "page-no-header-navigation", "anchor-navigation": "page-anchor-navigation", "tab-navigation": "page-tab-navigation", "no": "page-no", "content-block": "page-content-block", "description": "page-description", "floorplan-structure": "page-floorplan-structure", "get-to-know-the-most-important-general-patterns": "page-get-to-know-the-most-important-general-patterns", "see-sap-fiori-in-action": "page-see-sap-fiori-in-action", "steps-toward-a-consistent-sap-fiori-design": "page-steps-toward-a-consistent-sap-fiori-design", "step-1-download-the-latest-ui-kit": "page-step-1-download-the-latest-ui-kit", "step-2-choose-your-floorplans-and-layouts": "page-step-2-choose-your-floorplans-and-layouts", "step-3-craft-the-details": "page-step-3-craft-the-details", "get-help": "page-get-help", "device-frames-for-usability-testing": "page-device-frames-for-usability-testing"}} -->
