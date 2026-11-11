# Dynamic Side Content

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/dynamic-side-content-web-component)

The dynamic side content is a layout component that allows you to display additional content in a way that adapts flexibly to different screen sizes.

<a id="page-ui5-dynamic-side-content"></a>

#### ui5-dynamic-side-content

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/dynamic-side-content-web-component/usage)

<a id="usage-intro"></a>

## Intro

The dynamic side content is a layout component that allows you to display additional content in a way that adapts flexibly to different screen sizes. The side content appears in a container next to or directly below the main content. The width or height of the main content area adapts accordingly.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/dynamic-side-content-web-component/media_1fe415f4bc8c1e172587b5990270b79f26caed549.png?width=750&format=png&optimize=medium)

*Dynamic side content*

<a id="usage-when-to-use"></a>

## When to Use

Do

Use the dynamic side content to display information that:

- Enriches the main content and helps users perform their tasks
- Only makes sense when displayed next to the main content (side by side)
- Influences the main content (such as a filter for list, settings for chart, or details for map)

**Important:** Ensure that users have access to all of the key functions and critical information even if they don’t see the side content. It might not be easy for users to access the side content on smaller screens.

Don't

Don’t use dynamic side content:

- If you want to display navigation or critical information that prevents users from completing a task when they have no access to the side content.
- If the content doesn’t relate to the main content.

<a id="usage-anatomy"></a>

## Anatomy

Dynamic side content is a layout container that can contain any type of component, such as lists, tables, form fields, and more.

1. **Dynamic side content**
2. *Main content\**

*\* The main content is not part of the dynamic side content component. It is included here to illustrate how the side content appears in relation to the rest of the page.*

![Layout with dynamic side content](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/dynamic-side-content-web-component/media_15fc5bbbb16b1aff3f23d9ffa7ad2a376608b9e79.png?width=750&format=png&optimize=medium)

*Layout with dynamic side content*

<a id="usage-types"></a>

## Types

The size and position of the dynamic side content depend on the configuration and the available screen width. The following variants are available:

<a id="usage-size"></a>

### Size

**Default split –** 25% or 30% of the total screen width, depending on the resolution.

**Equal split –** 50% of the total screen width.

![Default split](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/dynamic-side-content-web-component/media_1976fdae337e77c7d9243ba9126bfa02d93190e8e.png?width=750&format=png&optimize=medium)

*Default split*

![Equal split](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/dynamic-side-content-web-component/media_15a9340fefd904192b4efafde2d7846c0bd6a2473.png?width=750&format=png&optimize=medium)

*Equal split*

<a id="usage-position"></a>

### Position

You can specify whether the side content is shown on the right or on the left. At certain breakpoints, the side content slides below the main content (see [Responsive Behavior](dynamic-side-content-web-component.md#usage-responsive-behavior)).

**Left**

![Dynamic side content on the left](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/dynamic-side-content-web-component/media_1e8f1372072b0d63d6b33021806ff0d36cf5b1694.png?width=750&format=png&optimize=medium)

*Dynamic side content on the left*

**Right**

![Dynamic side content on the right](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/dynamic-side-content-web-component/media_1976fdae337e77c7d9243ba9126bfa02d93190e8e.png?width=750&format=png&optimize=medium)

*Dynamic side content on the right*

**Below main content**

![Dynamic side content below the main content](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/dynamic-side-content-web-component/media_12562b703fe6bc134e52e01766078c85d74db82ab.png?width=750&format=png&optimize=medium)

*Dynamic side content below the main content*

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

Whether the side content is displayed or hidden depends on the current visibility setting and the screen size (see [Responsive Behavior](dynamic-side-content-web-component.md#usage-responsive-behavior)). To enable users to display the supplementary content as needed, it is important to provide options for opening and closing the side content.

**Default State**

By default, the side content is initially visible, but you can opt to hide it.

**Opening the Dynamic Side Content**

Add a trigger for opening the side content. This is typically a button in the main content area with a meaningful label. We recommend that you always place the trigger for the side content in the same location.

**Closing the Dynamic Side Content**

Enable users to close the side panel from the side panel header. Since the dynamic side panel doesn’t have a built-in header, we strongly recommend adding a toolbar with a title, a transparent Close button, and a spacer in between.

<a id="usage-responsive-behavior"></a>

## Responsive Behavior

**Screen width \> 1440 px**

- The ratio of the main content to side content is **3:1** (with a minimum of 320 px each).
- If you define a trigger, the side content can be hidden.

**Screen width \<\= 1440 px and \> 1024 px**

- The ratio of the main content to side content is **2:1** (with a minimum of 320 px each). If the width of the side content falls below 320 px, it automatically slides under the main content, unless you specify that it should disappear.

**Screen width \<\= 1024 px and \> 720 px**

- The side content ratio is fixed at 340 px and the remaining width is used for the main content.
- If you opt to move the component below the main content, and screen width is \<\= 960 px and \>720 px, the side content drops below the main content.

**Screen width \<\= 720 px (for example, on a mobile device)**

- The side content automatically disappears from the screen, unless you specify that it should stay below the main content. The side content is opened by the trigger you offer in the main content. When the side content is triggered, it replaces the main content. For the triggering action, use a label that indicates the type of content shown in the side panel.

**Special case: comparison mode**

If you opt to split the screen equally for comparisons (50% each for the main and side content), the responsive behaviour is the same as for the standard view. If the screen width falls below 720 px, the side content disappears and can only be viewed if it’s actively triggered.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/dynamic-side-content-web-component/media_17cc155be5f516e6cbc6f522c612c92829b9915b5.png?width=750&format=png&optimize=medium)

*Dynamic side content on a mobile device*

<a id="usage-related-links"></a>

## Related Links

<a id="usage-components-1"></a>

#### Components

- [Button](button-web-component.md#page-top)
- [Title](title-web-component.md#page-top)
- [Toggle Button](toggle-button-web-component.md#page-top)

<a id="usage-demo-systems-1"></a>

#### Demo Systems

- [Dynamic Side Content](https://sap.github.io/ui5-webcomponents/components/fiori/DynamicSideContent/) (UI5 Web Components documentation)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/dynamic-side-content-web-component/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/dynamic-side-content-web-component": {"": "page-top", "dynamic-side-content": "page-top", "ui5-dynamic-side-content": "page-ui5-dynamic-side-content", "usage": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "size": "usage-size", "position": "usage-position", "behavior-and-interaction": "usage-behavior-and-interaction", "responsive-behavior": "usage-responsive-behavior", "related-links": "usage-related-links", "components-1": "usage-components-1", "demo-systems-1": "usage-demo-systems-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/dynamic-side-content-web-component/usage": {"": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "size": "usage-size", "position": "usage-position", "behavior-and-interaction": "usage-behavior-and-interaction", "responsive-behavior": "usage-responsive-behavior", "related-links": "usage-related-links", "components-1": "usage-components-1", "demo-systems-1": "usage-demo-systems-1"}} -->
