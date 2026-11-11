# Breadcrumbs

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/breadcrumbs-web-component)

A breadcrumb is a type of secondary navigation that indicates the position of a page in the application hierarchy.

<a id="page-ui5-breadcrumbs"></a>

#### ui5-breadcrumbs

## Usage

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/breadcrumbs-web-component/usage)

<a id="usage-intro"></a>

### Intro

A breadcrumb is a type of secondary navigation that indicates the position of a page in its application hierarchy. It enables users to navigate between items by providing a list of links to previous steps in the user’s navigation path.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/breadcrumbs-web-component/media_16001aad44c6e104ec8aebbe717b516617098db88.png?width=750&format=png&optimize=medium)

*Basic breadcrumb*

<a id="usage-when-to-use"></a>

### When to Use

Do

Use the breadcrumbs component:

- To show secondary navigation on an object page.
- To show navigation in a table.
- To show navigation in charts.

Don't

Don’t use the breadcrumbs component:

- If your hierarchy contains only one level.
- To navigate to pages that are not part of the application hierarchy (for example, navigation to an object page in another application).

<a id="usage-anatomy"></a>

### Anatomy

1. **Parent page:** The first link in the breadcrumb (the point of origin).
2. **Child pages**
3. **Current page:** The page the user is looking at.
4. **Dropdown**
5. **First link in the hierarchy**

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/breadcrumbs-web-component/media_1346f22722154d0550f6d09f1c4e67b17fd40f698.png?width=750&format=png&optimize=medium)

*Anatomy of a breadcrumb*

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/breadcrumbs-web-component/media_16bd284249337c66abd99359d052ab3712591efa4.png?width=750&format=png&optimize=medium)

*Anatomy of a breadcrumb \- dropdown*

<a id="usage-types"></a>

### Types

<a id="usage-without-current-page"></a>

#### Without Current Page

You can opt to show the breadcrumb without the current page. By default, the breadcrumb shows the current page.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/breadcrumbs-web-component/media_158f7e80823252160d6a23853fd1b385c4b4f0587.png?width=750&format=png&optimize=medium)

*Breadcrumb without the current page*

<a id="usage-separator-style"></a>

#### Separator Style

You can set the separator style. The the following options are available:

- Slash (default)
- Backslash
- Double slash
- Double backslash
- Greater than
- Double greater than

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/breadcrumbs-web-component/media_1c757e38d85b867d475c0905cba2a345d99c2e5d9.png?width=750&format=png&optimize=medium)

*Examples of different breadcrumb separators*

<a id="usage-behavior-and-interaction"></a>

### Behavior and Interaction

To navigate to a previous page, the user clicks the respective link in the trail.

<a id="usage-responsive-behavior"></a>

### Responsive Behavior

Breadcrumbs are responsive. If there is insufficient horizontal space, the links in the breadcrumb trail collapse into a dropdown menu:

- The first link in the breadcrumb (the point of origin) collapses first, followed by the next link in the hierarchy.
- The last element in the breadcrumb is always visible and doesn’t collapse into the dropdown menu.
- If there isn’t enough horizontal space, the last element is truncated.

<a id="usage-related-links"></a>

### Related Links

<a id="usage-components-1"></a>

##### Components

- [Link](link-web-component.md#page-top)

<a id="usage-implementation-1"></a>

##### Implementation

- [Breadcrumbs](https://sap.github.io/ui5-webcomponents/components/Breadcrumbs/)\
  (UI5 Web Components documentation)

## Style

<a id="tab-style"></a>

[Sumber Style](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/breadcrumbs-web-component/style)

<a id="style-accessing-the-component-in-the-sap-web-ui-kit"></a>

### Accessing the component in the SAP Web UI Kit

The SAP Web UI Kit represents the visual appearance of the component. Design characteristics such as color, metrics and general states can be directly inspected. All the variants of the component can be turned on and off when used in a design file via the property list on the right side of the canvas.

[https://www.figma.com/proto/sJJYBiIu2FVY2MFYmvM1Gx/%CD%8F?page-id\=291%3A9305\&node-id\=291-9306\&viewport\=407%2C264%2C0.54\&t\=diTxArp2qwctzTLm-1\&scaling\=scale-down-width\&content-scaling\=fixed](https://www.figma.com/proto/sJJYBiIu2FVY2MFYmvM1Gx/%CD%8F?page-id=291%3A9305&node-id=291-9306&viewport=407%2C264%2C0.54&t=diTxArp2qwctzTLm-1&scaling=scale-down-width&content-scaling=fixed)

<a id="style-related-links"></a>

### Related Links

[Design Language Basics](../foundations/visual/look-feel-and-wording.md#page-top)

Check the Visual Foundations section for design language essentials.

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/breadcrumbs-web-component/usage /design-system/fiori-design-web/v1-154/ui-elements/breadcrumbs-web-component/style -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/breadcrumbs-web-component": {"": "page-top", "breadcrumbs": "page-top", "ui5-breadcrumbs": "page-ui5-breadcrumbs", "usage": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "without-current-page": "usage-without-current-page", "separator-style": "usage-separator-style", "behavior-and-interaction": "usage-behavior-and-interaction", "responsive-behavior": "usage-responsive-behavior", "related-links": "usage-related-links", "components-1": "usage-components-1", "implementation-1": "usage-implementation-1", "style": "tab-style", "accessing-the-component-in-the-sap-web-ui-kit": "style-accessing-the-component-in-the-sap-web-ui-kit"}, "/design-system/fiori-design-web/v1-154/ui-elements/breadcrumbs-web-component/usage": {"": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "without-current-page": "usage-without-current-page", "separator-style": "usage-separator-style", "behavior-and-interaction": "usage-behavior-and-interaction", "responsive-behavior": "usage-responsive-behavior", "related-links": "usage-related-links", "components-1": "usage-components-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/breadcrumbs-web-component/style": {"": "tab-style", "accessing-the-component-in-the-sap-web-ui-kit": "style-accessing-the-component-in-the-sap-web-ui-kit", "related-links": "style-related-links"}} -->
