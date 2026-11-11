# Quick View

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/quickview)

The quick view is similar to a popover, but has a predefined structure, a fixed set of UI elements, and automatic UI rendering.

<a id="page-sapmquickview"></a>

#### sap.m.QuickView

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/quickview/usage)

<a id="usage-intro"></a>

## Intro

The quick view is similar to a [popover](popover.md#page-top), but has a predefined structure, a fixed set of UI elements, and automatic UI rendering.

<a id="usage-usage"></a>

## Usage

<a id="usage-use-the-quick-view-if"></a>

### Use the quick view if:

- You want to display a concise overview of an object.
- You want to display information about, for example, an employee or a company.
- You can split your information into groups (for example, contact details and company information).

<a id="usage-do-not-use-the-quick-view-if"></a>

### Do not use the quick view if:

- You want to provide information in a way other than displaying it in groups.
- You want to display complex information about an object.

<a id="usage-responsiveness"></a>

## Responsiveness

The quick view is based on the popover. It therefore inherits the same basic properties from it and provides the same responsiveness. For more information, see [popover](popover.md).

<a id="usage-layout"></a>

## Layout

<a id="usage-generic-quick-view"></a>

### Generic Quick View

The figure on the right shows how the content is structured within the quick view. At the top of the content area, you can display an [avatar](avatar.md) next to the title and subtitle. Additionally, groups and fields are used to structure the information. When a field is empty, the “–” character shows.

You can use the fallbackIcon property to define a backup icon. This icon is displayed if the initial avatar can’t be loaded.

![Example of a generic quick view](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/quickview/media_1c26630b4d844c4a3a3b964ac55788481a644a054.png?width=750&format=png&optimize=medium)

*Example of a generic quick view*

<a id="usage-quick-view-examples"></a>

### Quick View Examples

You can create your own quick view element or, as with the two examples below show, there are also basic structures for displaying employee and company information in a quick view.

![Example: Employee quick view](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/quickview/media_10bba054c3b978fd85297ab4cf0d64508fcc40da0.png?width=750&format=png&optimize=medium)

*Example: Employee quick view*

![Example: Company quick view](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/quickview/media_1054034075d8b4420935f7c55e1ed17a2902ced3e.png?width=750&format=png&optimize=medium)

*Example: Company quick view*

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

The quick view is based on the popover. It therefore inherits the same basic properties from it and provides the same interaction. For more information, see [popover](popover.md).

<a id="usage-resources"></a>

## Resources

<a id="usage-elements-and-controls-1"></a>

#### Elements and Controls

- [Popover](popover.md#page-top) (guidelines)

<a id="usage-implementation-1"></a>

#### Implementation

- [Quick View](https://ui5.sap.com/#/entity/sap.m.QuickView) (SAPUI5 samples)
- [Quick View](https://ui5.sap.com/#/api/sap.m.QuickView) (SAPUI5 API reference)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/quickview/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/quickview": {"": "page-top", "quick-view": "page-top", "sapmquickview": "page-sapmquickview", "usage": "tab-usage", "intro": "usage-intro", "use-the-quick-view-if": "usage-use-the-quick-view-if", "do-not-use-the-quick-view-if": "usage-do-not-use-the-quick-view-if", "responsiveness": "usage-responsiveness", "layout": "usage-layout", "generic-quick-view": "usage-generic-quick-view", "quick-view-examples": "usage-quick-view-examples", "behavior-and-interaction": "usage-behavior-and-interaction", "resources": "usage-resources", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/quickview/usage": {"": "tab-usage", "intro": "usage-intro", "usage": "usage-usage", "use-the-quick-view-if": "usage-use-the-quick-view-if", "do-not-use-the-quick-view-if": "usage-do-not-use-the-quick-view-if", "responsiveness": "usage-responsiveness", "layout": "usage-layout", "generic-quick-view": "usage-generic-quick-view", "quick-view-examples": "usage-quick-view-examples", "behavior-and-interaction": "usage-behavior-and-interaction", "resources": "usage-resources", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}} -->
