# Step Input

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/step-input-web-component)

The step input component allows the user to change the input value in predefined increments (steps).

<a id="page-ui5-step-input"></a>

#### ui5-step-input

## Usage

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/step-input-web-component/usage)

<a id="usage-intro"></a>

### Intro

The step input component allows the user to change the input value in predefined increments (steps).

[https://www.sap.com/design-system/live-examples/Step\_Input/StepInput\_LE\_basic.html](https://www.sap.com/design-system/live-examples/Step_Input/StepInput_LE_basic.html)

*Step input – live example*

<a id="usage-when-to-use"></a>

### When to Use

Do

Use the step input component:

- To adjust amounts, quantities, or other values quickly.
- To adjust values for a specific step (for example, in a shopping cart).

Don't

Don’t use the step input component:

- To enter a static number (for example, postal code, phone number, or ID).
- To display a value that rarely needs to be adjusted and does not pertain to a particular step.
- To enter dates or times.

<a id="usage-anatomy"></a>

### Anatomy

The step input component consists of:

1. **Icon buttons** to decrease or increase the value
2. An **input field**

![Step input anatomy](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/step-input-web-component/media_10f2c203045f97335f4234b5b21a761b33466290e.png?width=750&format=png&optimize=medium)

Step input anatomy

<a id="usage-types"></a>

### Types

The value in the input field can be aligned left, centered, or aligned right (default). To make it easier to compare numbers, we recommend using right alignment.

You can also use a label with the step input component.

[https://www.sap.com/design-system/live-examples/Step\_Input/StepInput\_LE\_basic.html](https://www.sap.com/design-system/live-examples/Step_Input/StepInput_LE_basic.html)

*Step input with right-aligned value (default) – live example*

[https://www.sap.com/design-system/live-examples/Step\_Input/StepInput\_LE\_centeraligned.html](https://www.sap.com/design-system/live-examples/Step_Input/StepInput_LE_centeraligned.html)

*Step input with centered value – live example*

[https://www.sap.com/design-system/live-examples/Step\_Input/StepInput\_SE\_withLabel.html](https://www.sap.com/design-system/live-examples/Step_Input/StepInput_SE_withLabel.html)

*Step input with label*

<a id="usage-behavior-and-interaction"></a>

### Behavior and Interaction

The user changes the value by clicking the increase/decrease buttons, by typing a number, or by scrolling. The buttons increase or decrease the value by the increment (step) you specify.

<a id="usage-initial-value"></a>

#### Initial Value

The input field always contains a value. You can set the initial value or leave the default initial value of 0\.

You can also add a placeholder text, which is visible when the value is deleted and the step input is active.

[https://www.sap.com/design-system/live-examples/Step\_Input/StepInput\_LE\_placeholder.html](https://www.sap.com/design-system/live-examples/Step_Input/StepInput_LE_placeholder.html)

*Step input with initial value set to 1 and placeholder – live example*

<a id="usage-value-precision"></a>

#### Value Precision

The step input component supports decimal values. You can specify the number of digits displayed after the decimal point.

[https://www.sap.com/design-system/live-examples/Step\_Input/StepInput\_LE\_ValuePrecision.html](https://www.sap.com/design-system/live-examples/Step_Input/StepInput_LE_ValuePrecision.html)

*Step input with value precision set to 1 decimal place – live example*

<a id="usage-minimum-and-maximum-values"></a>

#### Minimum and Maximum Values

You can specify minimum and maximum values. When the minimum or maximum value is reached, the corresponding increase/decrease button and up/down keyboard navigation are disabled.

If the user manually enters a value that is outside the permitted range, the step input component displays an error state and message.

[https://www.sap.com/design-system/live-examples/Step\_Input/StepInput\_LE\_MinMax.html](https://www.sap.com/design-system/live-examples/Step_Input/StepInput_LE_MinMax.html)

*Step input with a minimum value of -10 and a maximum value of 10 – live example*

<a id="usage-related-links"></a>

### Related Links

<a id="usage-components-1"></a>

##### Components

- [Input](input-web-component.md#page-top)

<a id="usage-implementation-1"></a>

##### Implementation

- [Step Input](https://sap.github.io/ui5-webcomponents/components/StepInput/)\
  (UI5 Web Components documentation)

## Style

<a id="tab-style"></a>

[Sumber Style](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/step-input-web-component/style)

<a id="style-accessing-the-component-in-the-sap-web-ui-kit"></a>

### Accessing the component in the SAP Web UI Kit

The SAP Web UI Kit represents the visual appearance of the component. Design characteristics such as color, metrics and general states can be directly inspected. All the variants of the component can be turned on and off when used in a design file via the property list on the right side of the canvas.

[https://www.figma.com/proto/sJJYBiIu2FVY2MFYmvM1Gx/%CD%8F?page-id\=485%3A37385\&node-id\=485-37386\&viewport\=191%2C308%2C0.58\&t\=z28v6PdlEW4qURu0-1\&scaling\=scale-down-width\&content-scaling\=fixed](https://www.figma.com/proto/sJJYBiIu2FVY2MFYmvM1Gx/%CD%8F?page-id=485%3A37385&node-id=485-37386&viewport=191%2C308%2C0.58&t=z28v6PdlEW4qURu0-1&scaling=scale-down-width&content-scaling=fixed)

<a id="style-related-links"></a>

### Related Links

[Design Language Basics](../foundations/visual/look-feel-and-wording.md#page-top)

Check the Visual Foundations section for design language essentials.

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/step-input-web-component/usage /design-system/fiori-design-web/v1-154/ui-elements/step-input-web-component/style -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/step-input-web-component": {"": "page-top", "step-input": "page-top", "ui5-step-input": "page-ui5-step-input", "usage": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "behavior-and-interaction": "usage-behavior-and-interaction", "initial-value": "usage-initial-value", "value-precision": "usage-value-precision", "minimum-and-maximum-values": "usage-minimum-and-maximum-values", "related-links": "usage-related-links", "components-1": "usage-components-1", "implementation-1": "usage-implementation-1", "style": "tab-style", "accessing-the-component-in-the-sap-web-ui-kit": "style-accessing-the-component-in-the-sap-web-ui-kit"}, "/design-system/fiori-design-web/v1-154/ui-elements/step-input-web-component/usage": {"": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "behavior-and-interaction": "usage-behavior-and-interaction", "initial-value": "usage-initial-value", "value-precision": "usage-value-precision", "minimum-and-maximum-values": "usage-minimum-and-maximum-values", "related-links": "usage-related-links", "components-1": "usage-components-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/step-input-web-component/style": {"": "tab-style", "accessing-the-component-in-the-sap-web-ui-kit": "style-accessing-the-component-in-the-sap-web-ui-kit", "related-links": "style-related-links"}} -->
