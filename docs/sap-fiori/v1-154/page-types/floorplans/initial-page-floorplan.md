# Initial Page Floorplan

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/initial-page-floorplan)

The flexible column layout displays multiple responsive floorplans on a single page, adaptable to various screen sizes.

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/initial-page-floorplan/usage)

<a id="usage-intro"></a>

## Intro

The initial page floorplan allows the user to **navigate to a single object** to view or edit it. The interaction point on the screen is a single input field that relies on assisted input to direct the user to the object in as few steps as possible (using features such as value help and live search). If you need to display more than one object, use the [list report floorplan](list-report-floorplan-sap-fiori-element.md#page-top) instead.

![Initial page interaction sequence](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/initial-page-floorplan/media_1c24b9881a2fb6ef7a56e348a9954eadb038b73b4.png?width=750&format=png&optimize=medium)

*Initial page interaction sequence*

<a id="usage-when-to-use"></a>

## When to Use

<a id="usage-use-the-initial-page-floorplan-if"></a>

### Use the initial page floorplan if:

- The user only needs to work on one object at a time. In this case, the list report floorplan would include a redundant step for viewing a list of items found by the search.

A typical use case for the initial page floorplan is a scanning app, where each new scan leads to an object with input fields. Once the user has submitted the entries, the screen is shown in read-only mode. The cursor returns to the input field, ready for the user to scan the next object.

<a id="usage-do-not-use-the-initial-page-floorplan-if"></a>

### Do not use the initial page floorplan if:

- The search is supposed to return a list of objects. This is the scenario for the [list report floorplan](list-report-floorplan-sap-fiori-element.md#page-top).

It is also advisable to use only one input field for finding the object. If you need to include detail views, or allow the user to switch between views, offer these features when displaying the object itself.

<a id="usage-components"></a>

## Components

The initial page is a floorplan based on the [object page](object-page.md#page-top), with a [dynamic page header](../page-layouts/dynamic-page-layout.md#usage-dynamic-page-header) and a content area.

1. Shell bar (mandatory)
2. Dynamic page header (mandatory)
3. Content Area (mandatory)
4. Input field (mandatory)
5. [Header features](../page-layouts/dynamic-page-layout.md#usage-header-features) (optional)
6. Footer toolbar (optional)

![Initial page structure](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/initial-page-floorplan/media_1cd25a27260540c0c0e306a8660bcf41abbada4e2.png?width=750&format=png&optimize=medium)

*Initial page structure*

**Dynamic page header**

The header area can contain the same content as the object page and thereby follows its defined structure, except for the title, which is replaced by an input field. The header initially displays in collapsed mode but expands when the user performs a search or finds an object using the input field. Choose the [selection control](../../foundations/best-practices/ui-elements/which-selection-control-to-use.md) best suited to your use case.

**Content area**

The content area is used to display the object. It can contain a navigation bar, sections, subsections, forms, and tables.

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

<a id="usage-initial-focus"></a>

### Initial Focus

When the initial page is loaded, set the initial focus on the input field in the header title area.

<a id="usage-live-search"></a>

### Live Search

The input field serves as the single starting point for finding the object. The assisted input uses the [live search feature](../../ui-elements/search.md#page-top) (search-as-you-type) to speed up the search. The live search feature can show anything from one attribute to an entire table of values. To guide the user, you can use an [illustrated message](../../ui-elements/illustrated-message.md#page-top) to display a hint, such as *Enter the ID manually* or *Scan the code*.

![Initial page with live search](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/initial-page-floorplan/media_18c76619ef0a5ffdb0f2db828e584084439c08987.png?width=750&format=png&optimize=medium)

*Initial page with live search*

<a id="usage-initial-screen-with-dialog"></a>

### Initial Screen with dialog

If multiple hits are possible for the same search terms, you may need to implement a [select dialog](../../ui-elements/select-dialog.md#page-top), [table select dialog](../../ui-elements/table-select-dialog.md#page-top), or [value help dialog](../../ui-elements/value-help-dialog.md#page-top). These dialogs let the user narrow down the list of items based on more specific criteria. When the user selects an object from the list, the dialog closes and the object is displayed in the content area.

![Initial page with dialog](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/initial-page-floorplan/media_1a5356f7995fac67bf2195d4581c16b515271b267.png?width=750&format=png&optimize=medium)

*Initial page with dialog*

<a id="usage-behavior-of-the-search-field"></a>

### Behavior of the Search Field

The content of the dynamic page header is initially collapsed and cannot be expanded. The input field is located in the header title area of the object page. If no other additional actions are provided, set the focus to the input field . This allows the user to enter the search term directly without clicking into the field. However, only consider doing this if there are no other elements that could be blocked by it, such as the on-screen keyboard on touch devices.

Once the user finds an object, the dynamic page header expands and displays the relevant information for the object.

The dynamic page header collapses on scrolling or by user interaction, but the input field for performing a different search is always visible.

If the user enters new search terms in the input field, the focus moves away from the field and the app triggers a new search. If no results are found, the initial view of the page is shown – with a collapsed header and a corresponding message in the content area.

![Initial page with error message](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/initial-page-floorplan/media_1980001a43694e35e3f5aa4fedcfc303464ca5d48.png?width=750&format=png&optimize=medium)

*Initial page with error message*

<a id="usage-responsiveness"></a>

## Responsiveness

The initial page features a single interaction point for the user: the input field near the top of the screen. Place the input field inside header title bar (sap.f.DynamicPageTitle). Configure the width to fit the width of the longest text (allowing some additional space for other languages), but do not make it significantly wider. When you set the maximum width of the input field, also consider the width available on mobile devices.

The field should never be as wide as the screen (except on smartphones).

![Initial page floorplan \- Size S](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/initial-page-floorplan/media_1aecf8745e352c87da3477b67eea2b3989bd00b90.png?width=750&format=png&optimize=medium)

*Initial page floorplan \- Size S*

![Initial page floorplan \- Size L](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/initial-page-floorplan/media_16694ffd9c7be71529182f144ba826c1ed9c11aa2.png?width=750&format=png&optimize=medium)

*Initial page floorplan \- Size L*

<a id="usage-related-links"></a>

## Related Links

<a id="usage-guidelines-1"></a>

#### Guidelines

<a id="usage-components-2"></a>

#### Components

- [Input Field (with value help)](../../ui-elements/input-field.md#page-top)

**Layouts and Floorplans**

- [Dynamic Page Layout](../page-layouts/dynamic-page-layout.md#page-top)
- [Floorplan Overview](../floorplan-overview.md#page-top)
- [Object Page Floorplan](object-page.md#page-top)

<a id="usage-implementation-1"></a>

#### Implementation

**SAPUI5**

- [Initial Page Pattern](https://ui5.sap.com/#/entity/sap.m.InitialPagePattern/sample/sap.m.sample.InitialPagePattern) (samples)
- [Input Field](https://ui5.sap.com/#/entity/sap.m.Input) (samples)
- [Input Field](https://ui5.sap.com/#/api/sap.m.Input) (API reference)
- [Value Help Dialog](https://ui5.sap.com/#/entity/sap.ui.comp.valuehelpdialog.ValueHelpDialog) (samples)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/page-types/floorplans/initial-page-floorplan/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/page-types/floorplans/initial-page-floorplan": {"": "page-top", "initial-page-floorplan": "page-top", "usage": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "use-the-initial-page-floorplan-if": "usage-use-the-initial-page-floorplan-if", "do-not-use-the-initial-page-floorplan-if": "usage-do-not-use-the-initial-page-floorplan-if", "components": "usage-components", "behavior-and-interaction": "usage-behavior-and-interaction", "initial-focus": "usage-initial-focus", "live-search": "usage-live-search", "initial-screen-with-dialog": "usage-initial-screen-with-dialog", "behavior-of-the-search-field": "usage-behavior-of-the-search-field", "responsiveness": "usage-responsiveness", "related-links": "usage-related-links", "guidelines-1": "usage-guidelines-1", "components-2": "usage-components-2", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/page-types/floorplans/initial-page-floorplan/usage": {"": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "use-the-initial-page-floorplan-if": "usage-use-the-initial-page-floorplan-if", "do-not-use-the-initial-page-floorplan-if": "usage-do-not-use-the-initial-page-floorplan-if", "components": "usage-components", "behavior-and-interaction": "usage-behavior-and-interaction", "initial-focus": "usage-initial-focus", "live-search": "usage-live-search", "initial-screen-with-dialog": "usage-initial-screen-with-dialog", "behavior-of-the-search-field": "usage-behavior-of-the-search-field", "responsiveness": "usage-responsiveness", "related-links": "usage-related-links", "guidelines-1": "usage-guidelines-1", "components-2": "usage-components-2", "implementation-1": "usage-implementation-1"}} -->
