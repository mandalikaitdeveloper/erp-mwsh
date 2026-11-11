# Label

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/label-web-component)

A label is the name assigned to a component or a group of related components.

<a id="page-ui5-label"></a>

#### ui5-label

## Usage

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/label-web-component/usage)

<a id="usage-intro"></a>

### Intro

A label is the name assigned to a component or a group of related components. Alternatively, a label can describe the purpose of a component or group of related components.

[https://www.sap.com/design-system/live-examples/Label/Label\_LE\_LabelsWithInputFields.html](https://www.sap.com/design-system/live-examples/Label/Label_LE_LabelsWithInputFields.html)

*Labels with input fields – live example*

<a id="usage-when-to-use"></a>

### When to Use

Do

Use the label:

- If you need a label for a component or group of components.
- In forms.

Don't

Don’t use the label:

- For the column header of a table. Use the [title](title-web-component.md#page-top) instead.

<a id="usage-anatomy"></a>

### Anatomy

1. **Text:** Describes the data displayed or expected in the corresponding component or group of components.
2. **Colon:** The colon (:) follows the label text.
3. **Asterisk (optional)**: The asterisk (\*) indicates that user input is required.

![Anatomy of the label](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/label-web-component/media_1cfbcd62d868069e193cd0ed23c485b499ec665cb.png?width=750&format=png&optimize=medium)

*Anatomy of the label*

<a id="usage-types"></a>

### Types

**Label:** The default label comes without the optional “Required” indicator. The user can continue without providing input in the corresponding component or components.

**Label for Required Entry** (optional): The label shows the “Required” indicator (\*) after the colon. To continue, the user must provide input in the corresponding component or components.

[https://www.sap.com/design-system/live-examples/Label/Label\_LE\_Variants.html](https://www.sap.com/design-system/live-examples/Label/Label_LE_Variants.html)

*Default label, label for a required entry*

<a id="usage-responsive-behavior"></a>

### Responsive Behavior

<a id="usage-wrapping-and-truncation"></a>

#### Wrapping and Truncation

Labels can be wrapped and truncated, depending on the use case.\
For labels within forms, use wrapping instead of truncation.\
Do not use wrapping to enable long labels. Instead, keep your labels short: a label is not a help text. It must be meaningful, succinct, short, and descriptive.

[https://www.sap.com/design-system/live-examples/Label/Label\_LE\_LabelsWithInputFieldsWrapping.html](https://www.sap.com/design-system/live-examples/Label/Label_LE_LabelsWithInputFieldsWrapping.html)

*Labels in a form – live example*

<a id="usage-related-links"></a>

### Related Links

<a id="usage-components-1"></a>

##### Components

- [Title](title-web-component.md#page-top)

<a id="usage-implementation-1"></a>

##### Implementation

- [Label](https://sap.github.io/ui5-webcomponents/components/Label/)\
  (UI5 Web Components documentation)

## Style

<a id="tab-style"></a>

[Sumber Style](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/label-web-component/style)

<a id="style-accessing-the-component-in-the-sap-web-ui-kit"></a>

### Accessing the component in the SAP Web UI Kit

The SAP Web UI Kit represents the visual appearance of the component. Design characteristics such as color, metrics and general states can be directly inspected. All the variants of the component can be turned on and off when used in a design file via the property list on the right side of the canvas.

[https://www.figma.com/proto/sJJYBiIu2FVY2MFYmvM1Gx/%CD%8F?page-id\=250%3A8912\&node-id\=250-9327\&viewport\=136%2C305%2C0.73\&t\=uA35PJPWtP7HhaAs-1\&scaling\=scale-down-width\&content-scaling\=fixed](https://www.figma.com/proto/sJJYBiIu2FVY2MFYmvM1Gx/%CD%8F?page-id=250%3A8912&node-id=250-9327&viewport=136%2C305%2C0.73&t=uA35PJPWtP7HhaAs-1&scaling=scale-down-width&content-scaling=fixed)

<a id="style-related-links"></a>

### Related Links

[Design Language Basics](../foundations/visual/look-feel-and-wording.md#page-top)

Check the Visual Foundations section for design language essentials.

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/label-web-component/usage /design-system/fiori-design-web/v1-154/ui-elements/label-web-component/style -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/label-web-component": {"": "page-top", "label": "page-top", "ui5-label": "page-ui5-label", "usage": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "responsive-behavior": "usage-responsive-behavior", "wrapping-and-truncation": "usage-wrapping-and-truncation", "related-links": "usage-related-links", "components-1": "usage-components-1", "implementation-1": "usage-implementation-1", "style": "tab-style", "accessing-the-component-in-the-sap-web-ui-kit": "style-accessing-the-component-in-the-sap-web-ui-kit"}, "/design-system/fiori-design-web/v1-154/ui-elements/label-web-component/usage": {"": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "responsive-behavior": "usage-responsive-behavior", "wrapping-and-truncation": "usage-wrapping-and-truncation", "related-links": "usage-related-links", "components-1": "usage-components-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/label-web-component/style": {"": "tab-style", "accessing-the-component-in-the-sap-web-ui-kit": "style-accessing-the-component-in-the-sap-web-ui-kit", "related-links": "style-related-links"}} -->
