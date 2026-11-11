# Checkbox

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/checkbox-web-component)

A checkbox allows users to set a binary value to “true” or “false”, indicating whether or not an item has been chosen. If a checkbox acts as a parent for a group of checkboxes (for example, Select All), it can also display an indeterminate state to indicate that not all subitems have been checked.

<a id="page-ui5-checkbox"></a>

#### ui5-checkbox

## Usage

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/checkbox-web-component/usage)

<a id="usage-intro"></a>

### Intro

A checkbox allows users to set a binary value to “true” or “false”, indicating whether or not an item has been chosen. If a checkbox acts as a parent for a group of checkboxes (for example, *Select All*), it can also display an indeterminate state to indicate that not all subitems have been checked.

[https://www.sap.com/design-system/live-examples/Checkbox/CheckBox\_LE\_States.html](https://www.sap.com/design-system/live-examples/Checkbox/CheckBox_LE_States.html)

[https://www.sap.com/design-system/live-examples/Checkbox/CheckBox\_LE\_ValueStates.html](https://www.sap.com/design-system/live-examples/Checkbox/CheckBox_LE_ValueStates.html)

[https://www.sap.com/design-system/live-examples/Checkbox/CheckBox\_LE\_Indeterminate.html](https://www.sap.com/design-system/live-examples/Checkbox/CheckBox_LE_Indeterminate.html)

*Different checkbox states – live examples*

<a id="usage-when-to-use"></a>

### When to Use

Do

Use the checkbox to:

- Select or deselect. Use it only if the meaning is obvious.
- Offer a list of options that can be selected independently of each other.
- Group multiple suboptions under a parent option that requires an indeterminate selection state.

Don't

Don’t use the checkbox:

- To offer multiple selection for a large list of options that don’t need to be displayed permanently on the UI. Consider using a [multi combobox](multi-combo-box-web-component.md#page-top) instead.
- To choose only one option from a list. For a small list, use a [radio button](radio-button-web-component.md#page-top) group instead. For a large list, use the [select](select-web-component.md#page-top) component.
- To perform an instantaneous action that doesn’t need reviewing or confirming. Consider using the [switch](switch-web-component.md#page-top) instead.
- If there is not enough space available on the screen. Use a [combobox](combo-box-web-component.md#page-top) instead.

<a id="usage-anatomy"></a>

### Anatomy

![Anatomy of a checkbox](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/checkbox-web-component/media_1b474e3668604087733ed6b33665b1e6db9007cce.png?width=750&format=png&optimize=medium)

*Anatomy of a checkbox*

The checkbox component has two parts:

1. **Box**: Checkbox with 3 possible settings: checked, unchecked, or indeterminate.
2. **Text**: Describes the purpose of checkbox.\
   If the purpose of the checkbox is already described by other elements, the checkbox text is optional.

<a id="usage-behavior-and-interaction"></a>

### Behavior and Interaction

Clicking a checkbox toggles the state of the checkbox between checked and unchecked. Checked means that the state described by the checkbox text applies, or that the item has been chosen. Unchecked means that it doesn’t apply.

Clicking a checkbox triggers a visual indication of focus: a solid line surrounds the entire component.

A parent checkbox can also display an indeterminate, partially selected state, indicating that some but not all of the dependent input fields are selected. This state is commonly used for a group of checkboxes and is only a visual, non-interactive state. If all dependent checkboxes are checked, the parent checkbox is also checked automatically, and vice versa.

[https://www.sap.com/design-system/live-examples/Checkbox/CheckBox\_LE\_Indeterminate.html](https://www.sap.com/design-system/live-examples/Checkbox/CheckBox_LE_Indeterminate.html)

*Checkbox group – live example*

<a id="usage-related-links"></a>

### Related Links

<a id="usage-components-1"></a>

##### Components

- [Radio Button](radio-button-web-component.md#page-top)
- [Switch](switch-web-component.md#page-top)
- [Combobox](combo-box-web-component.md#page-top)
- [Select](select-web-component.md#page-top)
- [Multi Combobox](multi-combo-box-web-component.md#page-top)

<a id="usage-implementation-1"></a>

##### Implementation

- [Checkbox](https://sap.github.io/ui5-webcomponents/components/CheckBox/)\
  (UI5 Web Components documentation)

## Style

<a id="tab-style"></a>

[Sumber Style](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/checkbox-web-component/style)

<a id="style-accessing-the-component-in-the-sap-web-ui-kit"></a>

### Accessing the component in the SAP Web UI Kit

The SAP Web UI Kit represents the visual appearance of the component. Design characteristics such as color, metrics and general states can be directly inspected. All the variants of the component can be turned on and off when used in a design file via the property list on the right side of the canvas.

[https://www.figma.com/proto/sJJYBiIu2FVY2MFYmvM1Gx/%CD%8F?page-id\=\&node-id\=225-7035\&viewport\=133%2C88%2C0.65\&t\=kHWs5DfT66N1YeYj-1\&scaling\=scale-down-width\&content-scaling\=fixed](https://www.figma.com/proto/sJJYBiIu2FVY2MFYmvM1Gx/%CD%8F?page-id=&node-id=225-7035&viewport=133%2C88%2C0.65&t=kHWs5DfT66N1YeYj-1&scaling=scale-down-width&content-scaling=fixed)

<a id="style-related-links"></a>

### Related Links

[Design Language Basics](../foundations/visual/look-feel-and-wording.md#page-top)

Check the Visual Foundations section for design language essentials.

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/checkbox-web-component/usage /design-system/fiori-design-web/v1-154/ui-elements/checkbox-web-component/style -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/checkbox-web-component": {"": "page-top", "checkbox": "page-top", "ui5-checkbox": "page-ui5-checkbox", "usage": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "behavior-and-interaction": "usage-behavior-and-interaction", "related-links": "usage-related-links", "components-1": "usage-components-1", "implementation-1": "usage-implementation-1", "style": "tab-style", "accessing-the-component-in-the-sap-web-ui-kit": "style-accessing-the-component-in-the-sap-web-ui-kit"}, "/design-system/fiori-design-web/v1-154/ui-elements/checkbox-web-component/usage": {"": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "behavior-and-interaction": "usage-behavior-and-interaction", "related-links": "usage-related-links", "components-1": "usage-components-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/checkbox-web-component/style": {"": "tab-style", "accessing-the-component-in-the-sap-web-ui-kit": "style-accessing-the-component-in-the-sap-web-ui-kit", "related-links": "style-related-links"}} -->
