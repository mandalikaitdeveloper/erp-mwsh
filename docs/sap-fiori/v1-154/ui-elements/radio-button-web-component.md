# Radio Button

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/radio-button-web-component)

Radio buttons provide users with a set of mutually exclusive options.

<a id="page-ui5-radio-button"></a>

#### ui5-radio-button

## Usage

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/radio-button-web-component/usage)

<a id="usage-intro"></a>

### Intro

Radio buttons provide users with a set of mutually exclusive options. They allow users to select only one option from two or more choices. Each option is represented by a radio button.

[https://www.sap.com/design-system/live-examples/Radio\_Button/RadioButton\_LE\_States.html](https://www.sap.com/design-system/live-examples/Radio_Button/RadioButton_LE_States.html)

[https://www.sap.com/design-system/live-examples/Radio\_Button/RadioButton\_LE.html](https://www.sap.com/design-system/live-examples/Radio_Button/RadioButton_LE.html)

[https://www.sap.com/design-system/live-examples/Radio\_Button/RadioButton\_LE\_ValueStates.html](https://www.sap.com/design-system/live-examples/Radio_Button/RadioButton_LE_ValueStates.html)

*Different radio button states – live examples*

<a id="usage-when-to-use"></a>

### When to Use

Do

Use radio buttons:

- To choose quickly between at least two clearly distinct alternatives.
- For single-selection scenarios only.

Don't

Don’t use radio buttons:

- For multiple-selection scenarios. Use [checkboxes](checkbox-web-component.md#page-top) instead.
- To select list items.
- To offer more than 8 options. Use a dropdown box or list view instead.
- To offer only two mutually exclusive options. In this case, combine them into a single [checkbox](checkbox-web-component.md#page-top) or [toggle button](toggle-button-web-component.md#page-top). For example, use a checkbox for “I agree”.
- To offer options that are numbers with fixed intervals. Use a [slider](slider-web-component.md#page-top) instead.

<a id="usage-anatomy"></a>

### Anatomy

The radio button comprises two parts:

1. **Button**: Indicates whether the option is selected.
2. **Text**: Describes the purpose of the radio button. The text is optional if the purpose of the radio button is already indicated by other elements.

![Anatomy of the radio button](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/radio-button-web-component/media_11caa85173e10d1c8a2d4f1838ed460ddea510eea.png?width=750&format=png&optimize=medium)

*Anatomy of the radio button*

<a id="usage-behavior-and-interaction"></a>

### Behavior and Interaction

The user can select a radio button by clicking on the button or the content. Note that clicking again on a checked option does not uncheck it. However, clicking on a different option transfers selection to that option. The user can select only one option from a group of radio buttons.

[https://www.sap.com/design-system/live-examples/Radio\_Button/RadioButton\_LE.html](https://www.sap.com/design-system/live-examples/Radio_Button/RadioButton_LE.html)

*Radio button – live example*

<a id="usage-related-links"></a>

### Related Links

<a id="usage-components-1"></a>

##### Components

- [Combo Box](combo-box-web-component.md#page-top)
- [Checkbox](checkbox-web-component.md#page-top)
- [List](list-web-component.md#page-top)
- [Select](select-web-component.md#page-top)
- [Slider](slider-web-component.md#page-top)
- [Switch](switch-web-component.md#page-top)

<a id="usage-implementation-1"></a>

##### Implementation

- [Radio Button](https://sap.github.io/ui5-webcomponents/components/RadioButton/)\
  (UI5 Web Components documentation)

## Style

<a id="tab-style"></a>

[Sumber Style](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/radio-button-web-component/style)

<a id="style-accessing-the-component-in-the-sap-web-ui-kit"></a>

### Accessing the component in the SAP Web UI Kit

The SAP Web UI Kit represents the visual appearance of the component. Design characteristics such as color, metrics and general states can be directly inspected. All the variants of the component can be turned on and off when used in a design file via the property list on the right side of the canvas.

[https://www.figma.com/proto/sJJYBiIu2FVY2MFYmvM1Gx/%CD%8F?page-id\=152%3A14167\&node-id\=152-14168\&viewport\=130%2C345%2C0.43\&t\=HwcRlzmRY5UIjgtd-1\&scaling\=scale-down-width](https://www.figma.com/proto/sJJYBiIu2FVY2MFYmvM1Gx/%CD%8F?page-id=152%3A14167&node-id=152-14168&viewport=130%2C345%2C0.43&t=HwcRlzmRY5UIjgtd-1&scaling=scale-down-width)

<a id="style-related-links"></a>

### Related Links

[Design Language Basics](../foundations/visual/look-feel-and-wording.md#page-top)

Check the Visual Foundations section for design language essentials.

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/radio-button-web-component/usage /design-system/fiori-design-web/v1-154/ui-elements/radio-button-web-component/style -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/radio-button-web-component": {"": "page-top", "radio-button": "page-top", "ui5-radio-button": "page-ui5-radio-button", "usage": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "behavior-and-interaction": "usage-behavior-and-interaction", "related-links": "usage-related-links", "components-1": "usage-components-1", "implementation-1": "usage-implementation-1", "style": "tab-style", "accessing-the-component-in-the-sap-web-ui-kit": "style-accessing-the-component-in-the-sap-web-ui-kit"}, "/design-system/fiori-design-web/v1-154/ui-elements/radio-button-web-component/usage": {"": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "behavior-and-interaction": "usage-behavior-and-interaction", "related-links": "usage-related-links", "components-1": "usage-components-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/radio-button-web-component/style": {"": "tab-style", "accessing-the-component-in-the-sap-web-ui-kit": "style-accessing-the-component-in-the-sap-web-ui-kit", "related-links": "style-related-links"}} -->
