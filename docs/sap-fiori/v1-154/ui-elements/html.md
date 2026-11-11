# HTML

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/html)

The HTML control allows you to display rich text or add freestyle HTML to your apps.

<a id="page-sapuicorehtml"></a>

#### sap.ui.core.HTML

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/html/usage)

<a id="usage-intro"></a>

## Intro

The HTML control allows you to display rich text or add freestyle HTML to your apps. This helps to cover use cases that would otherwise not be possible with standard SAP Fiori controls.

warning

If you opt to use freestyle HTML, **you must make sure that standard capabilities such as theming, accessibility, and responsiveness are supported**.

For more information, see [Top Tips](https://www.sap.com/internal/fiori-design-web/HTML/#toptips) below.

<a id="usage-when-to-use"></a>

## When to Use

information

Be aware that implementing custom content **costs time and effort for development**.

<a id="usage-use-the-html-control-to-display"></a>

### Use the HTML control to display:

- (External) HTML content, such as work instructions or articles with images or videos.
- User-created HTML content.
- Content created with the [rich text editor](rich-text-editor.md#page-top) (as a live view during creation, or in read-only mode).\
  (While [formatted text](formatted-text.md#page-top) only supports a limited set of tags, using HTML will give you the full set of HTML tags.)

<a id="usage-do-not-use-the-html-control-to-display"></a>

### Do not use the HTML control to display:

- In-app help or explanations on how to use your app. Use [SAP Companion](https://www.sap.com/design-system/fiori-design-web/foundations/writing-and-wording/ux-writing/web-assistant) instead.
- A simple and short text. Use the [text](text.md#page-top) control instead.
- A semantically-colored text or a status. Use the [object status](object-display-elements.md) instead.
- An object name with a brief descriptive text. Use the [object identifier](object-display-elements.md#page-top) instead.
- A number or total. Use the [object number](object-display-elements.md#usage-object-number) instead.
- A currency. Use the [currency](currency.md#page-top) control instead.
- A label. Use the [label](label.md#page-top) control instead.
- A single headline. Use the [title](title.md#page-top) control instead.

<a id="usage-components"></a>

## Components

Where possible, reuse existing controls inside your freestyle content. Do not reinvent standard controls, such as [buttons](button.md#page-top) or [popovers](popover.md#page-top). Instead, use the the available controls that are described in the SAP Fiori Design Guidelines.

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

When creating freestyle content, always apply the [SAP Fiori design principles](../discover/sap-design-system/vision-and-mission/design-principles.md#page-top). Design your interactions on the basis of these principles and build upon existing, established patterns.

If part of your content looks similar to an existing control, it should behave similarly. Do not change established interactions or patterns just because freestyle HTML allows you to, or because it looks more fancy. Users appreciate consistency.

<a id="usage-responsiveness"></a>

## Responsiveness

Using freestyle HTML comes with responsibilities. Making sure your content is responsive and adaptive is one of them.

If you have a large amount of content, consider an adaptive approach: Don’t try to cram all the content you show on a desktop into a mobile version of your app. Instead, think about how your customers would use this app while away from their PC. For more information, see [Multi-Device Support](../discover/sap-design-system/vision-and-mission/responsiveness-adaptiveness.md#page-top).

<a id="usage-example"></a>

## Example

The following image showcases how freestyle HTML can be used to create step-by-step work instructions by combining formatted rich text and videos. If you follow the SAP Fiori design guidelines, the freestyle section integrates seamlessly into the SAP Fiori application (shown here as a schematic object page layout).

![Freestyle HTML application example](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/html/media_19b84bf34545fee97d63137d2ec1147dc6fa299fc.png?width=750&format=png&optimize=medium)

*Freestyle HTML application example*

<a id="usage-top-tips"></a>

## Top Tips

Using freestyle HTML means that you are responsible for taking care of certain aspects that are otherwise covered automatically by standard SAP Fiori controls:

- [SAP Fiori design principles](../discover/sap-design-system/vision-and-mission/design-principles.md#page-top)
- [Theming](../foundations/visual/theming.md#page-top): Ensure correct theming if the HTML is part of the UI. This is not necessary if the HTML content is entirely user-created.
- [Accessibility](https://www.sap.com/design-system/fiori-design-web/discover/sap-design-system/product-standards/accessibility-in-sap-fiori): For example: contrast ratios, screen reader support, HCB
- [Multi-device support](../discover/sap-design-system/vision-and-mission/responsiveness-adaptiveness.md#page-top): Support all screen sizes for both touch- and mouse-enabled devices, including adaptive and responsive behavior.
- **Multi-browser support**: Make sure your custom content is displayed correctly on all prevalent browsers.
- **Performance**: Optimize performance and ensure that your custom content does not slow down the app or the user’s workflow.
- **Translatability**: Make sure that your content is translated correctly.
- **Security**: See the warning below.

warning

By default, the HTML content (property: content) is not sanitized and is therefore open to XSS attacks. App teams must either sanitize the content themselves, or activate automatic sanitizing with the sanitizeContent property. For more information, see the [API reference](https://sapui5nightly.int.sap.eu2.hana.ondemand.com/#/api/sap.ui.core.HTML).

<a id="usage-related-links"></a>

## Related Links

<a id="usage-elements-and-controls"></a>

#### Elements and Controls

- [SAP Fiori Design Principles](../discover/sap-design-system/vision-and-mission/design-principles.md#page-top) (guideline)
- [Multi-Device Support](../discover/sap-design-system/vision-and-mission/responsiveness-adaptiveness.md#page-top) (guideline)
- [Theming](../foundations/visual/theming.md#page-top) (guideline)
- [Accessibility](https://www.sap.com/design-system/fiori-design-web/discover/sap-design-system/product-standards/accessibility-in-sap-fiori) (guideline)

<a id="usage-implementation"></a>

#### Implementation

- [HTML](https://ui5.sap.com/#/entity/sap.ui.core.HTML) (SAPUI5 samples)
- [HTML](https://ui5.sap.com/#/api/sap.ui.core.HTML) (SAPUI5 API reference)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/html/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/html": {"": "page-top", "html": "page-top", "sapuicorehtml": "page-sapuicorehtml", "usage": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "use-the-html-control-to-display": "usage-use-the-html-control-to-display", "do-not-use-the-html-control-to-display": "usage-do-not-use-the-html-control-to-display", "components": "usage-components", "behavior-and-interaction": "usage-behavior-and-interaction", "responsiveness": "usage-responsiveness", "example": "usage-example", "top-tips": "usage-top-tips", "related-links": "usage-related-links", "elements-and-controls": "usage-elements-and-controls", "implementation": "usage-implementation"}, "/design-system/fiori-design-web/v1-154/ui-elements/html/usage": {"": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "use-the-html-control-to-display": "usage-use-the-html-control-to-display", "do-not-use-the-html-control-to-display": "usage-do-not-use-the-html-control-to-display", "components": "usage-components", "behavior-and-interaction": "usage-behavior-and-interaction", "responsiveness": "usage-responsiveness", "example": "usage-example", "top-tips": "usage-top-tips", "related-links": "usage-related-links", "elements-and-controls": "usage-elements-and-controls", "implementation": "usage-implementation"}} -->
