# Toolbar

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/toolbar-web-component)

A toolbar is a flexible container that can hold various other components.

<a id="page-ui5-toolbar--v10"></a>

#### ui5-toolbar \| v1.0

## Usage

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/toolbar-web-component/usage)

<a id="usage-intro"></a>

### Intro

A toolbar is a flexible container that can hold various other components.

[https://www.sap.com/design-system/live-examples/Toolbar/Toolbar\_LE.html](https://www.sap.com/design-system/live-examples/Toolbar/Toolbar_LE.html)

*Toolbar – live example*

<a id="usage-when-to-use"></a>

### When to Use

Do

Use the toolbar:

- For buttons with an icon **or** text.
- For user input elements.

<a id="usage-anatomy"></a>

### Anatomy

1. **Toolbar**: Contains all toolbar elements.
2. **Content**: Any toolbar elements that can be placed inside the toolbar.
3. **Spacer**: Can be used to create space between groups of elements. It can either be a fixed value, or take up all remaining space.
4. **Separator**: Separates two groups of elements without affecting their position.
5. **Overflow menu**: Contains remaining toolbar elements that cannot be displayed due to limited space.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/toolbar-web-component/media_15e3fbed46b86cc85fea60e1cfd906261a2b99cfd.png?width=750&format=png&optimize=medium)

Anatomy of a toolbar

<a id="usage-types"></a>

### Types

The toolbar elements can be aligned left (“Start”) or right (“End”) and used in conjunction with separators or spacers.

<a id="usage-with-spacer"></a>

#### With Spacer

[https://www.sap.com/design-system/live-examples/Toolbar/Toolbar\_withspacer\_LE.html](https://www.sap.com/design-system/live-examples/Toolbar/Toolbar_withspacer_LE.html)

*Toolbar with spacer – live example*

<a id="usage-with-separator"></a>

#### With Separator

[https://www.sap.com/design-system/live-examples/Toolbar/Toolbar\_LE.html](https://www.sap.com/design-system/live-examples/Toolbar/Toolbar_LE.html)

*Toolbar with separator – live example*

<a id="usage-left-aligned"></a>

#### Left-Aligned

[https://www.sap.com/design-system/live-examples/Toolbar/Toolbar\_start\_LE.html](https://www.sap.com/design-system/live-examples/Toolbar/Toolbar_start_LE.html)

*Toolbar aligned left (“Start”) – live example*

<a id="usage-responsive-behavior"></a>

### Responsive Behavior

<a id="usage-overflow"></a>

#### Overflow

The toolbar’s overflow behavior can transition action elements into a popover when there is not enough space.

You can specify which elements can move into the overflow (overflow priority “AlwaysOverflow”) and which elements always stay on the toolbar (overflow priority “NeverOverflow”). This ensures that the most important toolbar elements remain when the screen size decreases.

[https://www.sap.com/design-system/live-examples/Toolbar/Toolbar\_alwaysoverflow\_LE.html](https://www.sap.com/design-system/live-examples/Toolbar/Toolbar_alwaysoverflow_LE.html)

*Toolbar items can move to the overflow (“AlwaysOverflow”) – live example*

[https://www.sap.com/design-system/live-examples/Toolbar/Toolbar\_neveroverflow\_LE.html](https://www.sap.com/design-system/live-examples/Toolbar/Toolbar_neveroverflow_LE.html)

*Toolbar items that never move to the overflow (“NeverOverflow”) – live example*

<a id="usage-related-links"></a>

### Related Links

<a id="usage-components-1"></a>

##### Components

- [Button](button-web-component.md#page-top)
- [Menu](menu-web-component.md#page-top)

<a id="usage-implementation-1"></a>

##### Implementation

- [Toolbar](https://sap.github.io/ui5-webcomponents/components/Toolbar/)\
  (UI5 Web Components documentation)

## Style

<a id="tab-style"></a>

[Sumber Style](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/toolbar-web-component/style)

<a id="style-accessing-the-component-in-the-sap-web-ui-kit"></a>

### Accessing the component in the SAP Web UI Kit

The SAP Web UI Kit represents the visual appearance of the component. Design characteristics such as color, metrics and general states can be directly inspected. All the variants of the component can be turned on and off when used in a design file via the property list on the right side of the canvas.

[https://www.figma.com/proto/sJJYBiIu2FVY2MFYmvM1Gx/%CD%8F?page-id\=500%3A20332\&node-id\=500-20333\&viewport\=253%2C236%2C0.61\&t\=r42tT95aitxKuuxW-1\&scaling\=scale-down-width\&content-scaling\=fixed](https://www.figma.com/proto/sJJYBiIu2FVY2MFYmvM1Gx/%CD%8F?page-id=500%3A20332&node-id=500-20333&viewport=253%2C236%2C0.61&t=r42tT95aitxKuuxW-1&scaling=scale-down-width&content-scaling=fixed)

<a id="style-related-links"></a>

### Related Links

[Design Language Basics](../foundations/visual/look-feel-and-wording.md#page-top)

Check the Visual Foundations section for design language essentials.

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/toolbar-web-component/usage /design-system/fiori-design-web/v1-154/ui-elements/toolbar-web-component/style -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/toolbar-web-component": {"": "page-top", "toolbar": "page-top", "ui5-toolbar--v10": "page-ui5-toolbar--v10", "usage": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "with-spacer": "usage-with-spacer", "with-separator": "usage-with-separator", "left-aligned": "usage-left-aligned", "responsive-behavior": "usage-responsive-behavior", "overflow": "usage-overflow", "related-links": "usage-related-links", "components-1": "usage-components-1", "implementation-1": "usage-implementation-1", "style": "tab-style", "accessing-the-component-in-the-sap-web-ui-kit": "style-accessing-the-component-in-the-sap-web-ui-kit"}, "/design-system/fiori-design-web/v1-154/ui-elements/toolbar-web-component/usage": {"": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "with-spacer": "usage-with-spacer", "with-separator": "usage-with-separator", "left-aligned": "usage-left-aligned", "responsive-behavior": "usage-responsive-behavior", "overflow": "usage-overflow", "related-links": "usage-related-links", "components-1": "usage-components-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/toolbar-web-component/style": {"": "tab-style", "accessing-the-component-in-the-sap-web-ui-kit": "style-accessing-the-component-in-the-sap-web-ui-kit", "related-links": "style-related-links"}} -->
