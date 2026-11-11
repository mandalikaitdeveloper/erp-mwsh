# UI Elements in the SAP Design System

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/get-started/ui-elements-sap-design-system)

<a id="page-intro"></a>

## Intro

This page explains what “UI elements” are in the SAP Design System for web, introduces our key implementation technologies – SAPUI5 and SAP Web Components – and describes how guidance for these technologies is presented in the component guidelines.

<a id="page-ui-element-types"></a>

## UI Element Types

In the SAP Design System, "UI elements" is an umbrella term that includes both components and patterns.

A **component** is a reusable building block used to create user interfaces. Simple components perform basic functions, such as a button or a link. Complex components are composed of simpler ones, such as a toolbar that includes several buttons. Components can also be combined to form patterns.

A **pattern** describes a solution for a common use case. Patterns consist of multiple components and may include user interactions. Application teams can follow these patterns to implement proven design approaches, such as exporting data to a spreadsheet or displaying a card with a list of items.

information

Once a pattern is implemented in a UI technology or framework, it is typically treated as a “component” or “control” in technical documentation.

<a id="page-implementation-technologies"></a>

## Implementation Technologies

The SAP Design System for web offers UI components implemented in SAPUI5 and SAP Web Components. These are the primary technologies featured in our SAP Fiori for Web guidelines.

<a id="page-sapui5"></a>

### SAPUI5

[SAPUI5](https://www.sap.com/design-system/fiori-design-web/discover/get-started/ui5) is a framework for building consistent and responsive web applications that run on smartphones, tablets, and desktop browsers. It is SAP’s leading UI technology for web applications and serves as the reference implementation for the web design system.

<a id="page-sap-web-components"></a>

### SAP Web Components

SAP Web Components is a library of reusable UI components created with web components technology, provided and supported by SAP. These framework-agnostic components can be easily integrated into front-end frameworks and libraries, such as Angular and React.

SAP Web Components include the UI5 Web Components, which are available as an open-source offering at [https://ui5.github.io/webcomponents/](https://ui5.github.io/webcomponents/).

<a id="page-cross-technology-alignment"></a>

### Cross-technology alignment

To ensure a seamless and predictable experience across all front-end frameworks and libraries, we are actively working to align the features of our main components across SAPUI5 and SAP Web Components.

The goal is to provide a consistent set of essential features, enabling application teams to deliver coherent user experiences regardless of the front-end technology in use.

<a id="page-ui-element-design-guidelines"></a>

## UI Element Design Guidelines

<a id="page-exploring-the-guidelines"></a>

### Exploring the guidelines

In the [UI Elements library](../../ui-elements.md#page-top), you’ll find the latest guidelines for components and patterns. On this page, you can:

- Search for UI elements
- Set filters (for example, by technology or UI element type)
- Toggle between card and list views

<a id="page-technology-specific-component-guidelines"></a>

### Technology-specific component guidelines

To support teams working with different frameworks, we currently provide two guidelines for each main component: one for SAPUI5 and one for SAP Web Components. The technology is indicated by a tag in the page header or on preview cards.

These separate guidelines reflect differences in implementation scope between SAPUI5 and SAP Web Components.

<a id="page-transition-to-unified-component-guidelines"></a>

### Transition to unified component guidelines

As [alignment between SAPUI5 and SAP Web Components](ui-elements-sap-design-system.md#page-cross-technology-alignment) progresses, we are moving toward a single, unified guideline for each component.

This transition will happen gradually as groups of components are aligned over time. For now, you may see both technology-specific and unified guidelines, depending on the component.

The unified guidelines describe the features shared by both the SAPUI5 component and the corresponding web component, based on SAPUI5 as the reference implementation. Any differences in the two implementations are highlighted in the text and summarized in a comparison table at the end of each page.

<a id="page-related-links"></a>

## Related Links

<a id="page-implementation"></a>

#### Implementation

[SAPUI5 Development Toolkit (SDK)](https://ui5.sap.com/sdk)

[SAP Web Components](https://ui5.github.io/webcomponents/)

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/discover/get-started/ui-elements-sap-design-system": {"": "page-top", "ui-elements-in-the-sap-design-system": "page-top", "intro": "page-intro", "ui-element-types": "page-ui-element-types", "implementation-technologies": "page-implementation-technologies", "sapui5": "page-sapui5", "sap-web-components": "page-sap-web-components", "cross-technology-alignment": "page-cross-technology-alignment", "ui-element-design-guidelines": "page-ui-element-design-guidelines", "exploring-the-guidelines": "page-exploring-the-guidelines", "technology-specific-component-guidelines": "page-technology-specific-component-guidelines", "transition-to-unified-component-guidelines": "page-transition-to-unified-component-guidelines", "related-links": "page-related-links", "implementation": "page-implementation"}} -->
