# Image

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/image)

Images are a powerful way to capture the user’s attention and to communicate your message.

<a id="page-sapmimage"></a>

#### sap.m.Image

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/image/usage)

<a id="usage-intro"></a>

## Intro

Images are a powerful way to capture the user’s attention and to communicate your message. You can use the image control to integrate images into your apps for dedicated purposes.

<a id="usage-when-to-use"></a>

## When to Use

<a id="usage-use-the-image-control-if"></a>

### Use the image control if:

- You want to display decorative images. Decorative images serve as a visual eyecatcher and are useful to transport the brand identity. Usually, decorative images are used as hero images, headers, or background images.
- You want to display images to support or enhance the page content (for example, visual representations of an object’s design, functions, or features).
- You want to display images in a gallery.

<a id="usage-do-not-use-the-image-control-if"></a>

### Do not use the image control if:

- You want to display an image, initials, or a placeholder for a person. Use the [avatar](avatar.md#page-top) instead.
- You want to display standardized images for business-related content (such as products, parts, product and company logos, or ad campaign images). Use the [avatar](avatar.md#page-top) instead.
- You want to display icons. Use the [avatar](avatar.md#page-top) instead.
- You want to display images with a transparent background. Use the [avatar](avatar.md#page-top) instead.
- You want to display a placeholder image. Use the [avatar](avatar.md#page-top) instead.
- You want to display pictures in a carousel. Use the [carousel](carousel.md#page-top) control instead.

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

Images can be non-interactive or interactive. Most commonly, clicking an image opens a [lightbox](lightbox.md#page-top) or new tab/window and displays a larger version of the image. If you plan to open a popover or dialog, ensure that this information is announced by the screen reader beforehand (property: ariaHasPopup).

The control also offers an image map option, where one image can have several click areas. Don’t use this option. It’s a relic of past times and has the potential to cause usability issues.

<a id="usage-guidelines"></a>

## Guidelines

<a id="usage-screen-reader-details"></a>

### Screen Reader Details

- Provide an [alternative text](https://www.sap.com/design-system/fiori-design-web/discover/sap-design-system/product-standards/accessibility-in-sap-fiori#screen-reader-support) for each image for screen reader users. Use the alternative text to describe the visual content specifically for blind or visually impaired users. Only decorative images don’t require an alternative text. The alternative text can also be helpful for sighted users if the image is not available or cannot be displayed.
- An image can be decorative only. Images are considered as decorative if the same information is also conveyed in another content element and the image content is secondary. In other words, if the image doesn’t provide any additional value, it’s decorative. Decorative images are not announced by screen readers.
- In addition to the alternative text, you can also provide screen reader users with more details about an image (property: [ariaDetails](http://veui5infra.dhcp.wdf.sap.corp:8080/sapui5-sdk-internal/#/api/sap.m.Image%23associations)). For example, images that display technical or scientific content may require background knowledge to understand the image. In the image details, you can include this background knowledge in in text form. For example, if an image shows the construction of a turbine, and certain formulas are required to understand it, the details would describe the formulas first and then relate them to the displayed image content.

<a id="usage-image-file-and-quality"></a>

### Image File and Quality

- It is extremely important that you choose the right file format when saving your images. Four image formats are used consistently in browsers – PNG, JPG, GIF, and SVG.
- When choosing the format for your image, always be conscious of the image quality and file size.
- Optimize high-resolution images to avoid unnecessarily large files. Large image files can severely impede page performance.

![Good quality](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/image/media_16451af95fa2d40b83226fc5eb72c93be6114bf58.jpg?width=750&format=jpg&optimize=medium)

*Good quality*

![Poor quality](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/image/media_1c46739631c22b24e2fb344958b5b4c3c4a5d0bb2.jpg?width=750&format=jpg&optimize=medium)

*Poor quality*

<a id="usage-responsiveness"></a>

## Responsiveness

The image size adapts responsively to the screen size.

You can also set a fixed width and/or height for an image.

![Images on size S](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/image/media_1ed6fb62c7c122c9a3e15913c761ec41b709a9211.png?width=750&format=png&optimize=medium)

*Images on size S*

![Images on size M](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/image/media_1b2df5306d5657f4d0a91399b552d205e099c9a53.png?width=750&format=png&optimize=medium)

*Images on size M*

![Images on size L](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/image/media_17b39ef21ece634fe4bfb2b13bb41be4bed1240fb.png?width=750&format=png&optimize=medium)

*Images on size L*

<a id="usage-examples"></a>

## Examples

![Image on a small screen](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/image/media_1cfd95e032880b61841d0158dd2b0860de9f9a85c.png?width=750&format=png&optimize=medium)

*Image on a small screen*

![Image in a carousel](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/image/media_11b6dfa1bf7cdc7be6cf6de8312d2e27e7b0bfb63.png?width=750&format=png&optimize=medium)

*Image in a carousel*

<a id="usage-related-links"></a>

## Related Links

<a id="usage-elements-and-controls"></a>

#### Elements and Controls

- [Avatar](avatar.md#page-top) (guidelines)
- [Carousel](carousel.md#page-top) (guidelines)
- [Lightbox](lightbox.md#page-top) (guidelines)

<a id="usage-implementation"></a>

#### Implementation

- [Image](https://ui5.sap.com/#/entity/sap.m.Image) (SAPUI5 samples)
- [Image](https://ui5.sap.com/#/api/sap.m.Image) (SAPUI5 API reference)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/image/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/image": {"": "page-top", "image": "page-top", "sapmimage": "page-sapmimage", "usage": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "use-the-image-control-if": "usage-use-the-image-control-if", "do-not-use-the-image-control-if": "usage-do-not-use-the-image-control-if", "behavior-and-interaction": "usage-behavior-and-interaction", "guidelines": "usage-guidelines", "screen-reader-details": "usage-screen-reader-details", "image-file-and-quality": "usage-image-file-and-quality", "responsiveness": "usage-responsiveness", "examples": "usage-examples", "related-links": "usage-related-links", "elements-and-controls": "usage-elements-and-controls", "implementation": "usage-implementation"}, "/design-system/fiori-design-web/v1-154/ui-elements/image/usage": {"": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "use-the-image-control-if": "usage-use-the-image-control-if", "do-not-use-the-image-control-if": "usage-do-not-use-the-image-control-if", "behavior-and-interaction": "usage-behavior-and-interaction", "guidelines": "usage-guidelines", "screen-reader-details": "usage-screen-reader-details", "image-file-and-quality": "usage-image-file-and-quality", "responsiveness": "usage-responsiveness", "examples": "usage-examples", "related-links": "usage-related-links", "elements-and-controls": "usage-elements-and-controls", "implementation": "usage-implementation"}} -->
