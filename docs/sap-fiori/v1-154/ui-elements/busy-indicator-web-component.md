# Busy Indicator

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/busy-indicator-web-component)

The busy indicator informs the user about an ongoing operation.

<a id="page-ui5-busy-indicator"></a>

#### ui5-busy-indicator

## Usage

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/busy-indicator-web-component/usage)

<a id="usage-intro"></a>

### Intro

The busy indicator informs the user about an ongoing operation.

[https://www.sap.com/design-system/live-examples/Busy\_Indicator/BusyIndicator\_LE\_Large.html](https://www.sap.com/design-system/live-examples/Busy_Indicator/BusyIndicator_LE_Large.html)

*Large busy indicator*

<a id="usage-when-to-use"></a>

### When to Use

Do

Use the busy indicator:

- To indicate an unspecified amount of wait time that is longer than 1 second.
- If progress isn’t detectable, or it’s not necessary to indicate how long an activity will take.
- If only part of the application or a particular component is affected.

Don't

Don’t use the busy indicator:

- If the operation takes less than 1 second.
- If the progress can be measured. In this case, use the [progress indicator](progress-indicator-web-component.md#page-top) instead.
- To indicate that a larger part of the screen is loading (for example on page load). Use a placeholder loading animation instead.

<a id="usage-anatomy"></a>

### Anatomy

The busy indicator component consists of two parts:

1. **Busy icon:** Animated dots that indicate the ongoing operation.
2. **Text (optional):** Provides additional information about the ongoing operation.

**Note:**

If the space where the busy indicator is to be placed is limited, avoid using a busy icon text. For example, don’t show a text if the busy indicator appears near a button in a small area. This can result in the busy indicator text appearing on top of the button text.

If you opt to display a text, place the busy indicator within a container, such as a toast or dialog, and allow it to wrap. This ensures that the text is always readable.

![Anatomy of the busy indicator](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/busy-indicator-web-component/media_1300c93feb04a7f178ee1ccf3da8dd49f5f3c2b07.png?width=750&format=png&optimize=medium)

*Anatomy of the busy indicator*

<a id="usage-size-variants"></a>

### Size Variants

The busy indicator comes with three predefined sizes:

- **Small:** Use inside areas smaller than 3×3 rem (for example, when reloading images or inside small components like compact table rows).
- **Medium**: Use inside areas larger than 3×3 rem (for example, inside a list item, tile, dialog, or a block overlay within a component).
- **Large**: Use inside a full screen block overlay.

[https://www.sap.com/design-system/live-examples/Busy\_Indicator/BusyIndicator\_LE\_allSize.html](https://www.sap.com/design-system/live-examples/Busy_Indicator/BusyIndicator_LE_allSize.html)

*Small, medium, and large busy indicators*

<a id="usage-related-links"></a>

### Related Links

<a id="usage-components-1"></a>

##### Components

- [Progress Indicator](progress-indicator-web-component.md#page-top)

<a id="usage-implementation-1"></a>

##### Implementation

- [Busy Indicator](https://sap.github.io/ui5-webcomponents/components/BusyIndicator/)\
  (UI5 Web Components documentation)

## Style

<a id="tab-style"></a>

[Sumber Style](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/busy-indicator-web-component/style)

<a id="style-accessing-the-component-in-the-sap-web-ui-kit"></a>

### Accessing the component in the SAP Web UI Kit

The SAP Web UI Kit represents the visual appearance of the component. Design characteristics such as color, metrics and general states can be directly inspected. All the variants of the component can be turned on and off when used in a design file via the property list on the right side of the canvas.

[https://www.figma.com/proto/sJJYBiIu2FVY2MFYmvM1Gx/%CD%8F?page-id\=253%3A1990\&node-id\=253-1991\&viewport\=548%2C273%2C1.22\&t\=uNiqMGvzfjghfs43-1\&scaling\=scale-down-width\&content-scaling\=fixed](https://www.figma.com/proto/sJJYBiIu2FVY2MFYmvM1Gx/%CD%8F?page-id=253%3A1990&node-id=253-1991&viewport=548%2C273%2C1.22&t=uNiqMGvzfjghfs43-1&scaling=scale-down-width&content-scaling=fixed)

<a id="style-related-links"></a>

### Related Links

[Design Language Basics](../foundations/visual/look-feel-and-wording.md#page-top)

Check the Visual Foundations section for design language essentials.

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/busy-indicator-web-component/usage /design-system/fiori-design-web/v1-154/ui-elements/busy-indicator-web-component/style -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/busy-indicator-web-component": {"": "page-top", "busy-indicator": "page-top", "ui5-busy-indicator": "page-ui5-busy-indicator", "usage": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "size-variants": "usage-size-variants", "related-links": "usage-related-links", "components-1": "usage-components-1", "implementation-1": "usage-implementation-1", "style": "tab-style", "accessing-the-component-in-the-sap-web-ui-kit": "style-accessing-the-component-in-the-sap-web-ui-kit"}, "/design-system/fiori-design-web/v1-154/ui-elements/busy-indicator-web-component/usage": {"": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "size-variants": "usage-size-variants", "related-links": "usage-related-links", "components-1": "usage-components-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/busy-indicator-web-component/style": {"": "tab-style", "accessing-the-component-in-the-sap-web-ui-kit": "style-accessing-the-component-in-the-sap-web-ui-kit", "related-links": "style-related-links"}} -->
