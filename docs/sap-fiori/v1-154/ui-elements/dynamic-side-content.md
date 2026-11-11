# Dynamic Side Content

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/dynamic-side-content)

Dynamic side content is a layout control that displays additional content to help the user better understand the data that’s being displayed on the screen.

<a id="page-sapuilayoutdynamicsidecontent"></a>

#### sap.ui.layout.DynamicSideContent

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/dynamic-side-content/usage)

<a id="usage-intro"></a>

## Intro

Dynamic side content is a flexible layout container that enables the displays of additional contextual information alongside the main content. It adapts responsively to different screen sizes, automatically repositioning the side content on smaller devices.

The side content container can be configured to stay visible, move below the main content, or hide entirely on smaller screens.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/dynamic-side-content/media_153fbf7ccb2cdab975c8e44b27dce97f17f1549c1.png?width=750&format=png&optimize=medium)

*Dynamic side content layout*

<a id="usage-when-to-use"></a>

## When to Use

Do

Use dynamic side content if:

- You want to display supporting information that enriches the main content or helps users complete their tasks.
- The information only makes sense when placed next to the main content.
- The content influences the main view (for example, filters for lists, chart settings, or map details).
- Users can still access all critical functionality and information even if the side content is hidden on smaller screens.

Don't

Don’t use dynamic side content if:

- You want to display critical information that should be visible all the time. The dynamic side content is not meant to split the page into two equally important sections.
- You want to display navigation or drilldown. For drilldown scenarios, use the [Flexible Column Layout](../page-types/page-layouts/flexible-column-layout.md#page-top).
- You want to display a list-detail scenario. Instead, use the [Flexible Column Layout](../page-types/page-layouts/flexible-column-layout.md#page-top).

information

Currently Dynamic Side Content is not available in Fiori Elements.

<a id="usage-anatomy"></a>

## Anatomy

Dynamic side content is a layout container that can hold any type of UI elements, such as lists, tables, form fields placed alongside the main content.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/dynamic-side-content/media_122ffbc14869fabc814c7ee303a7f8fa1d4f62af1.png?width=750&format=png&optimize=medium)

*Dynamic side content anatomy*

1. **Dynamic side content:** Additional content area that appears next to the main content.
2. **Main content\*:** The primary area of the page where the main content is displayed.

*\* The main content is not part of the dynamic side content component. It is included here to illustrate how the side content appears in relation to the rest of the page.*

<a id="usage-types"></a>

## Types

The size and position of the dynamic side content depend on the configuration and the available screen width.

<a id="usage-size"></a>

### Size

Two size options are supported:

- **Default split** – 25% or 33% of the total screen width, depending on resolution.
- **Equal split** – 50% of the total screen width.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/dynamic-side-content/media_1a22b12018d20bd6b7d699791968adab5b22dc10c.png?width=750&format=png&optimize=medium)

*Dynamic side content with default and equal split*

<a id="usage-position"></a>

### Position

You can specify whether the side content is shown on the right or on the left.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/dynamic-side-content/media_18e91d52483ad5d8864a24c6f7b1e94146cc1ed4c.png?width=750&format=png&optimize=medium)

*Dynamic side content with left and right position*

If the side content width falls below 320 px, the side content automatically slides under the main content, unless the app development team specifies that it should disappear.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/dynamic-side-content/media_19d4d6e9fbb0c1044276e2a2239d7ec7a2a239d85.png?width=750&format=png&optimize=medium)

*Dynamic side content below the main content*

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

Dynamic side content is displayed to the left or right of the main content container.

The dynamic side content can be closed by a [button](button.md#page-top) that is displayed in its toolbar.

The dynamic side content can be opened, if it set to hidden, with an action within the container to which it is directly related, or by an action displayed in the container-related toolbar, if it is available.

When the dynamic side content is displayed side-by-side to the main content container, it doesn’t overlay it. Instead, the main content area narrows to make room for the additional content.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/dynamic-side-content/media_18da2d333dfa5086f629a1adc1f3921df8fff8f23.png?width=750&format=png&optimize=medium)

*Dynamic side content displayed next to the main content container without overlapping*

<a id="usage-responsiveness"></a>

## Responsiveness

The dynamic side content control is built for different screen sizes and layouts.

<a id="usage-dynamic-side-content-resizing-for-different-devices"></a>

### Dynamic Side Content Resizing for Different Devices

The dynamic side content adapts its size and layout to suit device and screen width, keeping both main and side content visually balanced across different screen sizes. It can be hidden or revealed depending on the user’s needs and available space.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/dynamic-side-content/media_109951f2299d999e9d91be1bb6b646c3d5368cd6d.png?width=750&format=png&optimize=medium)

*Different sizes of dynamic side content \- desktop view on the left; middle shows a mobile view with a link to display the side content; right shows the side content in focus as the “Activities” panel.*

<a id="usage-dynamic-side-content-in-default-layout-on-large-desktops"></a>

### Dynamic Side Content in Default Layout on Large Desktops

The default screen layout features the side content on the left or right side of the screen, covering 25% of the screen width **on a large desktop (over 1440 px)**.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/dynamic-side-content/media_1f90360d7b3acda5cec208b22ee13f4a32fa21359.png?width=750&format=png&optimize=medium)

*Dynamic side content \- default layout*

<a id="usage-dynamic-side-content-in-smaller-screen-layouts"></a>

### Dynamic Side Content in Smaller Screen Layouts

**On smaller screen sizes (under 1440 px)**, the side content occupies 33% of the screen width to accommodate the nested controls. If the side content width falls below 320 px, the side content automatically slides under the main content, unless the app development team specifies that it should disappear.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/dynamic-side-content/media_161834e1414212c44292b62c2f0fedbb16a9f1f33.png?width=750&format=png&optimize=medium)

*Dynamic side content \- smaller screen sizes*

**On screen sizes of less than or equal to 720 px**, the side content automatically disappears from the screen (unless specified to stay under the content) and can be triggered from a preset trigger (specified within the app). When the side content is triggered, it replaces the main content. We recommend that you always place the trigger for the side content in the same location, such as the container toolbar.

If only the side content is shown and the user increases the screen size, the main content is automatically displayed again. If the user then decreases the screen size, the side content disappears (unless specified to stay under the content), and can be opened again by the trigger.

<a id="usage-dynamic-side-content-in-an-equal-split-layout"></a>

### Dynamic Side Content in an Equal Split Layout

**Equal split**: A special view of the side content is the 50:50 view, which enables users to show more data, for example, for comparison purposes. The responsive behavior of the equal split is the same as in the standard view: The side content disappears on screen widths of less than 720 px and can only be viewed by triggering it.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/dynamic-side-content/media_1ee43c51c81296ca673e837a0689f0862d015de8d.png?width=750&format=png&optimize=medium)

*Dynamic side content \- equal split*

information

The app development team may specify that the side content should slide under the main content when the screen is resized to a smaller width. Sliding the side content under the main content on smaller screens allows it to remain on the screen at all times. However, it may only become visible after scrolling.

<a id="usage-navigation"></a>

## Navigation

The side content is always related to the main content, so it must show content that can be triggered from the main content. This also means minimizing navigation, such as drill-ins within the side content, and displaying content that is triggered from the main content area. An example would be showing additional details such as contact information or conversation history. If a different type of data relates to the main content, app developers can implement a switcher in the side content. However, we recommend that you keep the side content free of additional navigation elements.

<a id="usage-triggering-the-side-content"></a>

### Triggering the Side Content

The side content can be set to hidden by default, and it automatically disappears when the screen width is less than or equal to 720 px (except when it is set to be under the main content).The app design team can define the trigger point. Our recommendation is to put a transparent text [button](button.md#page-top) with a meaningful label in the container [toolbar](toolbar-overview.md#page-top), or an action inside the container the dynamic side content is related to. Ensure that the user can understand how to trigger the side content. Please, avoid using icons, because they can confuse the user.

<a id="usage-hiding-the-side-content"></a>

### Hiding the Side Content

The side content should be hidden from the header (top) section of the side content. The side content container itself has no header. We therefore strongly recommend that you use a toolbar control with a title, a transparent [button](button.md#page-top) labeled *Close*, and a spacer between them.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/dynamic-side-content/media_1fe71f278b0accc3e43b27ea800e430d8ab1a5a50.png?width=750&format=png&optimize=medium)

*Hiding side content – from the header section*

<a id="usage-guidelines"></a>

## Guidelines

<a id="usage-dynamic-side-content-in-object-page"></a>

### Dynamic Side Content in Object Page

Dynamic side content can be used within the [object page](../page-types/floorplans/object-page.md#page-top). Use dynamic side content within a section if you want to give the user additional data related to this section. If you want to display additional information about the object such as a [timeline](timeline.md#page-top), include this information as a new section.

Do not separate the screen into two panels. Do not use it for navigation, for drilldown, or for displaying information related to the entire object.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/dynamic-side-content/media_192b964fdc0e505fb5b947f69ea5b123960676297.png?width=750&format=png&optimize=medium)

*Correct and incorrect use of dynamic side content*

<a id="usage-dynamic-side-content-in-list-report"></a>

### Dynamic Side Content in List Report

Do not separate the page into two panels when you are using it inside the [list report](../page-types/floorplans/list-report-floorplan-sap-fiori-element.md#page-top). The dynamic side content should be placed directly next to the table or the chart container.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/dynamic-side-content/media_1f54cd1b57b73ff10ea79efb2b6cf4f7d02cc076c.png?width=750&format=png&optimize=medium)

*Correct and incorrect use of dynamic side content in list report*

<a id="usage-dynamic-side-content-in-dynamic-page"></a>

### Dynamic Side Content in Dynamic Page

Do not separate the page into two panels if you use dynamic side content within the [dynamic page](../page-types/page-layouts/dynamic-page-layout.md#page-top) layout. Place the dynamic side content directly next to the page container and under the header container. The header snaps manually and both sections have their own scrollbars.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/dynamic-side-content/media_126e8d207a327da8892b9130c03776d1b2492b3af.png?width=750&format=png&optimize=medium)

*Correct and incorrect use of dynamic side content in dynamic page*

<a id="usage-use-of-controls-in-the-dynamic-side-content"></a>

### Use of Controls in the Dynamic Side Content

You can use most of the main controls in the dynamic side content, such as [text](text.md#page-top), simple [form](form.md#page-top), [chart](chart.md#page-top), [list](list-overview.md#page-top), [panel](panel.md#page-top), [tree](tree.md#page-top), [timeline](timeline.md#page-top), or [feed and notes](feedinput.md#page-top). However, you must make sure that the control doesn’t result in the appearance of a horizontal scrollbar.

Do not use complex controls, such as tables.

<a id="usage-localization"></a>

## Localization

For right-to-left languages, such as Arabic or Hebrew, the position of the dynamic side content is mirrored.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/dynamic-side-content/media_1f617579a310db00ed932fc0ec3ae020e07e39d2a.png?width=750&format=png&optimize=medium)

Side content placement adapting to language direction (using the ‘Begin’ property)

hint

There are two properties that determine the position of the dynamic side content:

- Begin \- The side content is on the left side of the main container in left-to-right mode and on the right side in right-to-left mode.
- End \- The side content is on the right side of the main container in left-to-right mode and on the left side in right-to-left mode.

<a id="usage-related-links"></a>

## Related Links

<a id="usage-elements-and-controls"></a>

#### Elements and Controls

- [Object Page](../page-types/floorplans/object-page.md#page-top) (guidelines)
- [List Report](../page-types/floorplans/list-report-floorplan-sap-fiori-element.md#page-top) (guidelines)
- [Dynamic Page Layout](../page-types/page-layouts/dynamic-page-layout.md#page-top) (guidelines)

<a id="usage-implementation"></a>

#### Implementation

- [Dynamic Side Content](https://ui5.sap.com/#/api/sap.ui.layout.DynamicSideContent) (SAPUI5 API reference)
- [Dynamic Side Content](https://ui5.sap.com/#/entity/sap.ui.layout.DynamicSideContent) (SAPUI5 samples)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/dynamic-side-content/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/dynamic-side-content": {"": "page-top", "dynamic-side-content": "page-top", "sapuilayoutdynamicsidecontent": "page-sapuilayoutdynamicsidecontent", "usage": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "size": "usage-size", "position": "usage-position", "behavior-and-interaction": "usage-behavior-and-interaction", "responsiveness": "usage-responsiveness", "dynamic-side-content-resizing-for-different-devices": "usage-dynamic-side-content-resizing-for-different-devices", "dynamic-side-content-in-default-layout-on-large-desktops": "usage-dynamic-side-content-in-default-layout-on-large-desktops", "dynamic-side-content-in-smaller-screen-layouts": "usage-dynamic-side-content-in-smaller-screen-layouts", "dynamic-side-content-in-an-equal-split-layout": "usage-dynamic-side-content-in-an-equal-split-layout", "navigation": "usage-navigation", "triggering-the-side-content": "usage-triggering-the-side-content", "hiding-the-side-content": "usage-hiding-the-side-content", "guidelines": "usage-guidelines", "dynamic-side-content-in-object-page": "usage-dynamic-side-content-in-object-page", "dynamic-side-content-in-list-report": "usage-dynamic-side-content-in-list-report", "dynamic-side-content-in-dynamic-page": "usage-dynamic-side-content-in-dynamic-page", "use-of-controls-in-the-dynamic-side-content": "usage-use-of-controls-in-the-dynamic-side-content", "localization": "usage-localization", "related-links": "usage-related-links", "elements-and-controls": "usage-elements-and-controls", "implementation": "usage-implementation"}, "/design-system/fiori-design-web/v1-154/ui-elements/dynamic-side-content/usage": {"": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "size": "usage-size", "position": "usage-position", "behavior-and-interaction": "usage-behavior-and-interaction", "responsiveness": "usage-responsiveness", "dynamic-side-content-resizing-for-different-devices": "usage-dynamic-side-content-resizing-for-different-devices", "dynamic-side-content-in-default-layout-on-large-desktops": "usage-dynamic-side-content-in-default-layout-on-large-desktops", "dynamic-side-content-in-smaller-screen-layouts": "usage-dynamic-side-content-in-smaller-screen-layouts", "dynamic-side-content-in-an-equal-split-layout": "usage-dynamic-side-content-in-an-equal-split-layout", "navigation": "usage-navigation", "triggering-the-side-content": "usage-triggering-the-side-content", "hiding-the-side-content": "usage-hiding-the-side-content", "guidelines": "usage-guidelines", "dynamic-side-content-in-object-page": "usage-dynamic-side-content-in-object-page", "dynamic-side-content-in-list-report": "usage-dynamic-side-content-in-list-report", "dynamic-side-content-in-dynamic-page": "usage-dynamic-side-content-in-dynamic-page", "use-of-controls-in-the-dynamic-side-content": "usage-use-of-controls-in-the-dynamic-side-content", "localization": "usage-localization", "related-links": "usage-related-links", "elements-and-controls": "usage-elements-and-controls", "implementation": "usage-implementation"}} -->
