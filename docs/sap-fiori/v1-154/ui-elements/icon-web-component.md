# Icon

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/icon-web-component)

An icon is a symbol that is used to depict an item, action, or status.

<a id="page-ui5-icon"></a>

#### ui5-icon

## Usage

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/icon-web-component/usage)

<a id="usage-intro"></a>

### Intro

An [icon](../foundations/visual/iconography/iconography-horizon.md#page-top) is a symbol that is used to depict an item, action, or status. It represents an embedded icon font or a resizable vector graphic. Icons can be purely decorative or used within interactive elements.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/icon-web-component/media_15f2cdd9e19a7723a5f438468581130b546cd16c0.png?width=750&format=png&optimize=medium)

*Icons used in buttons*

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/icon-web-component/media_1a3826e03ee82170b49878a043dea63048d11121b.png?width=750&format=png&optimize=medium)

*Icons used in avatars*

<a id="usage-when-to-use"></a>

### When to Use

Do

**Use the icon:**

- To label actions when space is limited.
- To add value for users by conveying semantic information in a standardized visual form.

Don't

**Don’t use the icon:**

- For decoration only. An icon must always add meaning by conveying additional semantic information.
- To link to a webpage or object. Use a [link](link-web-component.md#page-top) instead.
- If you require an interactive icon to visualize an action. Use the transparent icon [button](button-web-component.md#page-top) (with integrated icon) instead.

<a id="usage-anatomy"></a>

### Anatomy

undefined

All icons are based on a geometric grid system.

For more information, see [Iconography – The Geometric Icon Grid System](../foundations/visual/iconography/iconography-horizon.md).

<a id="usage-types"></a>

### Types

<a id="usage-icon-collections--font-formats"></a>

#### Icon Collections / Font Formats

The icon component can consume any of the **SAP icon fonts** below.

\<div\> \<div\>Icon Font\</div\> \<div\>Usage\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fui5.sap.com%2Ftest-resources%2Fsap%2Fm%2Fdemokit%2FiconExplorer%2Fwebapp%2Findex.html%23%2Foverview%2FSAP-icons"\>SAP Icons\</a\>\</div\> \<div\>The default icon set.\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fui5.sap.com%2Ftest-resources%2Fsap%2Fm%2Fdemokit%2FiconExplorer%2Fwebapp%2Findex.html%23%2Foverview%2FBusinessSuiteInAppSymbols"\>SAP Business Suite\</a\>\</div\> \<div\>Icons tailored to SAP S/4HANA application scenarios.\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fui5.sap.com%2Ftest-resources%2Fsap%2Fm%2Fdemokit%2FiconExplorer%2Fwebapp%2Findex.html%23%2Foverview%2FSAP-icons-TNT"\>SAP Fiori Tools\</a\>\</div\> \<div\>Icons created for SAP BTP applications.\</div\> \</div\>

<a id="usage-semantic-icon-design"></a>

#### Semantic Icon Design

You can apply a value state to display the icon in the corresponding semantic color.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/icon-web-component/media_1bb290250d0f5d376f584115f88f0950bfead1ab2.png?width=750&format=png&optimize=medium)

*Icons with different semantic colors*

<a id="usage-behavior-and-interaction"></a>

### Behavior and Interaction

If interaction is required, **always display the icon in an appropriate container** and apply the interaction to this container component.

Examples:

- Transparent icon [button](button-web-component.md#page-top) (with an integrated icon)
- Product or user icons in an interactive [avatar](avatar-web-component.md#page-top)

<a id="usage-responsive-behavior"></a>

### Responsive Behavior

The icon component does not have its own responsive or adaptive behavior. It follows the responsive or adaptive behavior of the surrounding layout container or component, such as a form or table.​

<a id="usage-inclusive-design"></a>

### Inclusive Design

Only use icons that are universally understood or known in your business domain.

Be aware that metaphors and symbols can have local meanings that may differ from your intended meaning. A well-chosen, well-designed icon must be able to convey its meaning to all users – regardless of their country, culture, or individual background.

<a id="usage-related-links"></a>

### Related Links

<a id="usage-components-1"></a>

##### Components

- [Button](button-web-component.md#page-top)
- [Iconography](../foundations/visual/iconography/iconography-horizon.md#page-top)

<a id="usage-implementation-1"></a>

##### Implementation

- [Icon](https://sap.github.io/ui5-webcomponents/components/Icon/)\
  (UI5 Web Components documentation)
- [Button](https://sap.github.io/ui5-webcomponents/components/Button/)\
  (UI5 Web Components documentation)
- [Icon Explorer](https://ui5.sap.com/test-resources/sap/m/demokit/iconExplorer/webapp/index.html)

## Style

<a id="tab-style"></a>

[Sumber Style](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/icon-web-component/style)

<a id="style-accessing-the-component-in-the-sap-web-ui-kit"></a>

### Accessing the component in the SAP Web UI Kit

The SAP Web UI Kit represents the visual appearance of the component. Design characteristics such as color, metrics and general states can be directly inspected. All the variants of the component can be turned on and off when used in a design file via the property list on the right side of the canvas.

[https://www.figma.com/proto/sJJYBiIu2FVY2MFYmvM1Gx/%CD%8F?page-id\=445%3A9859\&node-id\=445-12827\&viewport\=707%2C493%2C0.63\&t\=APjd9YUmG2rBzZQl-1\&scaling\=scale-down-width\&content-scaling\=fixed](https://www.figma.com/proto/sJJYBiIu2FVY2MFYmvM1Gx/%CD%8F?page-id=445%3A9859&node-id=445-12827&viewport=707%2C493%2C0.63&t=APjd9YUmG2rBzZQl-1&scaling=scale-down-width&content-scaling=fixed)

<a id="style-related-links"></a>

### Related Links

[Design Language Basics](../foundations/visual/look-feel-and-wording.md#page-top)

Check the Visual Foundations section for design language essentials.

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/icon-web-component/usage /design-system/fiori-design-web/v1-154/ui-elements/icon-web-component/style -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/icon-web-component": {"": "page-top", "icon": "page-top", "ui5-icon": "page-ui5-icon", "usage": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "icon-collections--font-formats": "usage-icon-collections--font-formats", "semantic-icon-design": "usage-semantic-icon-design", "behavior-and-interaction": "usage-behavior-and-interaction", "responsive-behavior": "usage-responsive-behavior", "inclusive-design": "usage-inclusive-design", "related-links": "usage-related-links", "components-1": "usage-components-1", "implementation-1": "usage-implementation-1", "style": "tab-style", "accessing-the-component-in-the-sap-web-ui-kit": "style-accessing-the-component-in-the-sap-web-ui-kit"}, "/design-system/fiori-design-web/v1-154/ui-elements/icon-web-component/usage": {"": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "icon-collections--font-formats": "usage-icon-collections--font-formats", "semantic-icon-design": "usage-semantic-icon-design", "behavior-and-interaction": "usage-behavior-and-interaction", "responsive-behavior": "usage-responsive-behavior", "inclusive-design": "usage-inclusive-design", "related-links": "usage-related-links", "components-1": "usage-components-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/icon-web-component/style": {"": "tab-style", "accessing-the-component-in-the-sap-web-ui-kit": "style-accessing-the-component-in-the-sap-web-ui-kit", "related-links": "style-related-links"}} -->
