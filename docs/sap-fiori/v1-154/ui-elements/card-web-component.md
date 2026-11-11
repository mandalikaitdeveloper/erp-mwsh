# Card

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/card-web-component)

Cards are containers for different types of app content. They provide an entry-level view of the most pertinent app data for a given topic or issue.

<a id="page-ui5-card"></a>

#### ui5-card

## Usage

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/card-web-component/usage)

<a id="usage-intro"></a>

### Intro

Cards are containers for different types of app content. They provide an entry-level view of the most pertinent app data for a given topic or issue.

Cards allow users to get direct insights without leaving the current screen. A card can also offer further navigation options or actions.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/card-web-component/media_174f7473dfd3d164352d5456678e4787ce65bda3f.png?width=750&format=png&optimize=medium)

Card with icon and button in header

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/card-web-component/media_1483e22b40d4ff196caf5e6d0a05ac11c3144677b.png?width=750&format=png&optimize=medium)

Card with interactive header

There are some predefined elements for the card header like an image (avatar component), a counter or a button, whereas the card content area can be filled with any component(s). It is also possible to show the card header only, or no header at all.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/card-web-component/media_1998fc33884e61978449c4bce0cd737a62fa37ea9.png?width=750&format=png&optimize=medium)

Card example with list items

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/card-web-component/media_1f1c2df1fc6ea0c964cc7e485ce99a0c990a61457.png?width=750&format=png&optimize=medium)

Card example with table

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/card-web-component/media_17760068da5c57969fe16e29a888c15d8236bf5cc.png?width=750&format=png&optimize=medium)

Card example with image

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/card-web-component/media_13549f5e4f03bb6cd0e066c97e9886ec59c223335.png?width=750&format=png&optimize=medium)

Card example with header only

<a id="usage-when-to-use"></a>

### When to Use

Do

Use cards:

- As an entry point to an app.
- If you want the user to focus on a single object or topic, or on a group of objects.

Don't

Don’t use cards:

- For decoration only.

<a id="usage-anatomy"></a>

### Anatomy

A card comprises two components: a header area and a content area. Both areas are optional.

<a id="usage-card-header"></a>

#### 1\. Card Header

The card header consists of the following elements:

**A. Avatar (optional):** An image.

**B. Title**: Describes the card content.

**C. Subtitle (optional)**: You can use the subtitle to qualify the title, offer an explanation, or show a status. The use of the subtitle can differ, depending on the card type.

**D. Counter (optional)**: Displays how many items are on the card in relation to the total number of relevant items.\
Format: \[Items on Card\] of \[Total Items\]\
Example: *5 of 40*

**E. Button (optional)**: An action.

<a id="usage-card-content"></a>

#### 2\. Card Content

You can use other web components inside the content area, such as a list, table, timeline, or the components of a form. The structure of the card depends on the type of information it contains.

![Anatomy of a card](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/card-web-component/media_17747cd53cc790058ef2dcefdec78a13ecaf2d494.png?width=750&format=png&optimize=medium)

*Anatomy of a card*

<a id="usage-behavior-and-interaction"></a>

### Behavior and Interaction

You can opt to make the header interactive and specify a click event.

Within the card content area, all the interactions depend on the components used.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/card-web-component/media_1b282723bb2a742d6e0db09da37c5f2a7d74f84c3.png?width=750&format=png&optimize=medium)

Card with an interactive header

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/card-web-component/media_13a35eebcc60857149d56766bb60214f3b1a0cbf8.png?width=750&format=png&optimize=medium)

Card with an interactive UI element

<a id="usage-globalization-and-localization"></a>

### Globalization and Localization

When designing an application, bear in mind that cards can also be used with right-to-left languages, such as Arabic or Hebrew. In this case, the UI of the card header is mirrored in both display and edit modes.

The globalization and localization behavior for the component within the card content area is defined by the guideline of corresponding component itself.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/card-web-component/media_15c6fd948517de0cd95dc39df8db1a1ebb6856da1.png?width=750&format=png&optimize=medium)

RTL view for card with list items

<a id="usage-related-links"></a>

### Related Links

<a id="usage-components-1"></a>

##### Components

- [Avatar](avatar-web-component.md#page-top)
- [Button](button-web-component.md#page-top)
- [List](list-web-component.md#page-top)
- [Table](table-web-component.md#page-top)

<a id="usage-implementation-1"></a>

##### Implementation

- [Card](https://sap.github.io/ui5-webcomponents/components/Card/)\
  (UI5 Web Components documentation)

## Style

<a id="tab-style"></a>

[Sumber Style](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/card-web-component/style)

<a id="style-accessing-the-component-in-the-sap-web-ui-kit"></a>

### Accessing the component in the SAP Web UI Kit

The SAP Web UI Kit represents the visual appearance of the component. Design characteristics such as color, metrics and general states can be directly inspected. All the variants of the component can be turned on and off when used in a design file via the property list on the right side of the canvas.

[https://www.figma.com/proto/sJJYBiIu2FVY2MFYmvM1Gx/%CD%8F?page-id\=339%3A3934\&node-id\=378-8960\&viewport\=78%2C315%2C0.79\&t\=j9CNgd3MplkFAlzS-1\&scaling\=scale-down-width\&content-scaling\=fixed](https://www.figma.com/proto/sJJYBiIu2FVY2MFYmvM1Gx/%CD%8F?page-id=339%3A3934&node-id=378-8960&viewport=78%2C315%2C0.79&t=j9CNgd3MplkFAlzS-1&scaling=scale-down-width&content-scaling=fixed)

<a id="style-related-links"></a>

### Related Links

[Design Language Basics](../foundations/visual/look-feel-and-wording.md#page-top)

Check the Visual Foundations section for design language essentials.

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/card-web-component/usage /design-system/fiori-design-web/v1-154/ui-elements/card-web-component/style -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/card-web-component": {"": "page-top", "card": "page-top", "ui5-card": "page-ui5-card", "usage": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "card-header": "usage-card-header", "card-content": "usage-card-content", "behavior-and-interaction": "usage-behavior-and-interaction", "globalization-and-localization": "usage-globalization-and-localization", "related-links": "usage-related-links", "components-1": "usage-components-1", "implementation-1": "usage-implementation-1", "style": "tab-style", "accessing-the-component-in-the-sap-web-ui-kit": "style-accessing-the-component-in-the-sap-web-ui-kit"}, "/design-system/fiori-design-web/v1-154/ui-elements/card-web-component/usage": {"": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "card-header": "usage-card-header", "card-content": "usage-card-content", "behavior-and-interaction": "usage-behavior-and-interaction", "globalization-and-localization": "usage-globalization-and-localization", "related-links": "usage-related-links", "components-1": "usage-components-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/card-web-component/style": {"": "tab-style", "accessing-the-component-in-the-sap-web-ui-kit": "style-accessing-the-component-in-the-sap-web-ui-kit", "related-links": "style-related-links"}} -->
