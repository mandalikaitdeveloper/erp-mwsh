# Progress Indicator

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/progress-indicator-web-component)

The progress indicator visualizes the current advancement of a process or a degree of accomplishment.

<a id="page-ui5-progress-indicator"></a>

#### ui5-progress-indicator

## Usage

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/progress-indicator-web-component/usage)

<a id="usage-intro"></a>

### Intro

The progress indicator visualizes the current advancement of a process or a degree of accomplishment.

[https://www.sap.com/design-system/live-examples/Progress\_Indicator/ProgressIndicator\_LE\_ProcessIn0\_60\_100.html](https://www.sap.com/design-system/live-examples/Progress_Indicator/ProgressIndicator_LE_ProcessIn0_60_100.html)

*Progress indicator (progress at 0%, 60%, and 100%)*

<a id="usage-when-to-use"></a>

### When to Use

Do

Use the progress indicator:

- To show an ongoing process and provide an estimate of how long it will still take.
- To show the current status visually.
- To emphasize the current status visually.
- To help users compare different states easily on the fly.
- To show custom values or percentages.

Don't

Don’t use the progress indicator:

- If visual feedback is needed for an ongoing operation. Use a [busy indicator](busy-indicator-web-component.md#page-top) instead.
- If the progress is indeterminate. Use a [busy indicator](busy-indicator-web-component.md#page-top) instead.

<a id="usage-anatomy"></a>

### Anatomy

The progress indicator component consists of the following parts:

1. **Text**: Describes the current status. If no specific text is provided, the percentage value is displayed by default. You can also opt to hide the text.
2. **Start/end indicator**: Indicates the start and end points of the progression.
3. **Track**: Track representing the entire progression from start to finish.
4. **Progress bar**: Bar representing the current progress, based on the percentage value.
5. **Icon (semantic states only)**: Additional indicator showing the value state as an icon.

![Anatomy of the progress indicator](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/progress-indicator-web-component/media_1765ecfd6e380f478c39d36ef6716709c27f27098.png?width=750&format=png&optimize=medium)

*Anatomy of the progress indicator*

<a id="usage-semantic-states"></a>

### Semantic States

Use the progress indicator to add clarity and weight to an important state that needs to be perceived very quickly.

[https://www.sap.com/design-system/live-examples/Progress\_Indicator/ProgressIndicator\_LE\_StatusDisplay.html](https://www.sap.com/design-system/live-examples/Progress_Indicator/ProgressIndicator_LE_StatusDisplay.html)

*Progress indicator used to display a status*

The progress indicator lets you use a value state to convey semantic meaning.

You must describe the value state, which you can do with a label, text, or surrounding content.

[https://www.sap.com/design-system/live-examples/Progress\_Indicator/ProgressIndicator\_LE\_valueStates.html](https://www.sap.com/design-system/live-examples/Progress_Indicator/ProgressIndicator_LE_valueStates.html)

*Progress Indicator value states (from top to bottom: None, Error, Warning, Success, Information)*

<a id="usage-related-links"></a>

### Related Links

<a id="usage-components-1"></a>

##### Components

- [Busy Indicator](busy-indicator-web-component.md#page-top)

<a id="usage-implementation-1"></a>

##### Implementation

- [Progress Indicator](https://sap.github.io/ui5-webcomponents/components/ProgressIndicator/)\
  (UI5 Web Components documentation)

## Style

<a id="tab-style"></a>

[Sumber Style](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/progress-indicator-web-component/style)

<a id="style-accessing-the-component-in-the-sap-web-ui-kit"></a>

### Accessing the component in the SAP Web UI Kit

The SAP Web UI Kit represents the visual appearance of the component. Design characteristics such as color, metrics and general states can be directly inspected. All the variants of the component can be turned on and off when used in a design file via the property list on the right side of the canvas.

[https://www.figma.com/proto/sJJYBiIu2FVY2MFYmvM1Gx/%CD%8F?page-id\=448%3A11194\&node-id\=448-12357\&viewport\=49%2C123%2C0.87\&t\=lQjIWDK9CD6XVddY-1\&scaling\=scale-down-width\&content-scaling\=fixed](https://www.figma.com/proto/sJJYBiIu2FVY2MFYmvM1Gx/%CD%8F?page-id=448%3A11194&node-id=448-12357&viewport=49%2C123%2C0.87&t=lQjIWDK9CD6XVddY-1&scaling=scale-down-width&content-scaling=fixed)

<a id="style-related-links"></a>

### Related Links

[Design Language Basics](../foundations/visual/look-feel-and-wording.md#page-top)

Check the Visual Foundations section for design language essentials.

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/progress-indicator-web-component/usage /design-system/fiori-design-web/v1-154/ui-elements/progress-indicator-web-component/style -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/progress-indicator-web-component": {"": "page-top", "progress-indicator": "page-top", "ui5-progress-indicator": "page-ui5-progress-indicator", "usage": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "semantic-states": "usage-semantic-states", "related-links": "usage-related-links", "components-1": "usage-components-1", "implementation-1": "usage-implementation-1", "style": "tab-style", "accessing-the-component-in-the-sap-web-ui-kit": "style-accessing-the-component-in-the-sap-web-ui-kit"}, "/design-system/fiori-design-web/v1-154/ui-elements/progress-indicator-web-component/usage": {"": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "semantic-states": "usage-semantic-states", "related-links": "usage-related-links", "components-1": "usage-components-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/progress-indicator-web-component/style": {"": "tab-style", "accessing-the-component-in-the-sap-web-ui-kit": "style-accessing-the-component-in-the-sap-web-ui-kit", "related-links": "style-related-links"}} -->
