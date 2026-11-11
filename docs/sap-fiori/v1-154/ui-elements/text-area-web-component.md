# Text Area

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/text-area-web-component)

The text area is an input component that allows the user to enter several lines of text.

<a id="page-ui5-textarea"></a>

#### ui5-textarea

## Usage

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/text-area-web-component/usage)

<a id="usage-intro"></a>

### Intro

The text area is an input component that allows the user to enter several lines of text.

[https://www.sap.com/design-system/live-examples/Text\_Area/TextArea\_LE\_Basic.html](https://www.sap.com/design-system/live-examples/Text_Area/TextArea_LE_Basic.html)

*Basic text area – live example*

<a id="usage-when-to-use"></a>

### When to Use

Do

Use the text area:

- If users need to enter more than one line of text.

Don't

Don’t use the text area:

- If you only want users to enter a single line of text. Use the [input](input-web-component.md#page-top) component instead.

<a id="usage-anatomy"></a>

### Anatomy

1. **Input field**: Container in which a user enters text.
2. **Text**: Placeholder or typed text. The placeholder is an optional prompt text that is displayed when the input field is empty.
3. **Scrollbar**
4. **Counter**: If you have set a [character limit](text-area-web-component.md#usage-text-area-with-character-limit) without restricting text input, the counter indicates how many characters are left, or how many characters exceed the limit.

![Anatomy of the text area](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/text-area-web-component/media_156f6803910810902246a6842ef5e51c5aff5c943.png?width=750&format=png&optimize=medium)

Anatomy of the text area

<a id="usage-types"></a>

### Types

<a id="usage-text-area-with-character-limit"></a>

#### Text Area with Character Limit

You can set a character limit for the text. In this case, you have two options for handling the text input:

<a id="usage-text-is-cut-off-after-the-character-limit"></a>

##### Text is cut off after the character limit

Once the character limit has been reached, users can no longer type or enter additional text. Pasted text is cut off. This is the default setting.

[https://www.sap.com/design-system/live-examples/Text\_Area/TextArea\_LE\_MaxLength\_Default\_Cutoff.html](https://www.sap.com/design-system/live-examples/Text_Area/TextArea_LE_MaxLength_Default_Cutoff.html)

*No text entry after 20-character limit is reached – live example*

<a id="usage-text-can-exceed-the-character-limit"></a>

##### Text can exceed the character limit

You can allow the user to enter text that exceeds the character limit. We strongly recommend using this variant because it offers users much better orientation:

- A character counter indicates how many characters are can still be entered, or how many characters are over the limit.
- If the text exceeds the limit, you can show a warning state and a message that explains the limit.
- If users type or paste a longer text, they can see the full text while they decide on how to best shorten it.

[https://www.sap.com/design-system/live-examples/Text\_Area/TextArea\_LE\_MaxLength.html](https://www.sap.com/design-system/live-examples/Text_Area/TextArea_LE_MaxLength.html)

*Text entered can exceed 20-character limit – live example*

<a id="usage-text-area-with-a-label"></a>

#### Text Area with a Label

You can add a label to the text area.

[https://www.sap.com/design-system/live-examples/Text\_Area/TextArea\_LE\_Label.html](https://www.sap.com/design-system/live-examples/Text_Area/TextArea_LE_Label.html)

*Text area with a label – live example*

<a id="usage-behavior-and-interaction"></a>

### Behavior and Interaction

<a id="usage-fixed-height"></a>

#### Fixed Height

You can configure the height of the text area to fit the space available on your UI. If the text doesn’t fit into the available space, a scrollbar appears.

[https://www.sap.com/design-system/live-examples/Text\_Area/TextArea\_SE\_ConfigurableHight.html](https://www.sap.com/design-system/live-examples/Text_Area/TextArea_SE_ConfigurableHight.html)

*Text area with a fixed height*

<a id="usage-growing-behaviour"></a>

#### Growing Behaviour

The text area component offers a growing property. If growing is active, the input container grows and shrinks automatically as the user types.

You can configure the minimum and maximum number of lines to be shown. If the text exceeds the maximum number of lines, the text area stops growing and a scrollbar appears.

[https://www.sap.com/design-system/live-examples/Text\_Area/TextArea\_LE\_GrowingProperty.html](https://www.sap.com/design-system/live-examples/Text_Area/TextArea_LE_GrowingProperty.html)

*Growing behavior (minimum 2 lines, maximum 5 lines) – live example*

<a id="usage-text-area-counter"></a>

#### Text Area Counter

If you have set a [character limit for the text area](text-area-web-component.md#usage-text-area-with-character-limit) but don’t restrict text entry, a character counter is displayed below the text.

If the text is over the limit:

- The user can continue typing.
- The counter indicates how many characters are over the limit.
- We recommend changing the text area to a warning state and displaying an appropriate message.

If the text is pasted into the field, any excess characters are selected automatically.

[https://www.sap.com/design-system/live-examples/Text\_Area/TextArea\_SE\_ExceededCharacters.html](https://www.sap.com/design-system/live-examples/Text_Area/TextArea_SE_ExceededCharacters.html)

*Show a warning state when the text exceeds the character limit*

<a id="usage-responsive-behavior"></a>

### Responsive Behavior

You can set the maximum number of lines to be shown. The amount of text depends on the size of the screen. On smaller screens, the user can scroll down the text area to see the entire text. To indicate that the text continues, the component shows only half of the last line. This also applies for mobile devices.

<a id="usage-related-links"></a>

### Related Links

<a id="usage-components-1"></a>

##### Components

- [Input](input-web-component.md#page-top)
- [Label](label-web-component.md#page-top)

<a id="usage-implementation-1"></a>

##### Implementation

- [Text Area](https://sap.github.io/ui5-webcomponents/components/TextArea/)\
  (UI5 Web Components documentation)
- [Input](https://sap.github.io/ui5-webcomponents/components/Input/)\
  (UI5 Web Components documentation)

## Style

<a id="tab-style"></a>

[Sumber Style](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/text-area-web-component/style)

<a id="style-accessing-the-component-in-the-sap-web-ui-kit"></a>

### Accessing the component in the SAP Web UI Kit

The SAP Web UI Kit represents the visual appearance of the component. Design characteristics such as color, metrics and general states can be directly inspected. All the variants of the component can be turned on and off when used in a design file via the property list on the right side of the canvas.

[https://www.figma.com/proto/sJJYBiIu2FVY2MFYmvM1Gx/%CD%8F?page-id\=485%3A48856\&node-id\=485-54725\&viewport\=689%2C381%2C0.34\&t\=wxvpKPKk71JzazWz-1\&scaling\=scale-down-width\&content-scaling\=fixed](https://www.figma.com/proto/sJJYBiIu2FVY2MFYmvM1Gx/%CD%8F?page-id=485%3A48856&node-id=485-54725&viewport=689%2C381%2C0.34&t=wxvpKPKk71JzazWz-1&scaling=scale-down-width&content-scaling=fixed)

<a id="style-related-links"></a>

### Related Links

[Design Language Basics](../foundations/visual/look-feel-and-wording.md#page-top)

Check the Visual Foundations section for design language essentials.

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/text-area-web-component/usage /design-system/fiori-design-web/v1-154/ui-elements/text-area-web-component/style -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/text-area-web-component": {"": "page-top", "text-area": "page-top", "ui5-textarea": "page-ui5-textarea", "usage": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "text-area-with-character-limit": "usage-text-area-with-character-limit", "text-is-cut-off-after-the-character-limit": "usage-text-is-cut-off-after-the-character-limit", "text-can-exceed-the-character-limit": "usage-text-can-exceed-the-character-limit", "text-area-with-a-label": "usage-text-area-with-a-label", "behavior-and-interaction": "usage-behavior-and-interaction", "fixed-height": "usage-fixed-height", "growing-behaviour": "usage-growing-behaviour", "text-area-counter": "usage-text-area-counter", "responsive-behavior": "usage-responsive-behavior", "related-links": "usage-related-links", "components-1": "usage-components-1", "implementation-1": "usage-implementation-1", "style": "tab-style", "accessing-the-component-in-the-sap-web-ui-kit": "style-accessing-the-component-in-the-sap-web-ui-kit"}, "/design-system/fiori-design-web/v1-154/ui-elements/text-area-web-component/usage": {"": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "text-area-with-character-limit": "usage-text-area-with-character-limit", "text-is-cut-off-after-the-character-limit": "usage-text-is-cut-off-after-the-character-limit", "text-can-exceed-the-character-limit": "usage-text-can-exceed-the-character-limit", "text-area-with-a-label": "usage-text-area-with-a-label", "behavior-and-interaction": "usage-behavior-and-interaction", "fixed-height": "usage-fixed-height", "growing-behaviour": "usage-growing-behaviour", "text-area-counter": "usage-text-area-counter", "responsive-behavior": "usage-responsive-behavior", "related-links": "usage-related-links", "components-1": "usage-components-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/text-area-web-component/style": {"": "tab-style", "accessing-the-component-in-the-sap-web-ui-kit": "style-accessing-the-component-in-the-sap-web-ui-kit", "related-links": "style-related-links"}} -->
