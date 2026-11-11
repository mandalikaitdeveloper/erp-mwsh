# Lightbox

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/lightbox)

The lightbox control allows the user to view an image in its original size.

<a id="page-sapmlightbox"></a>

#### sap.m.LightBox

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/lightbox/usage)

<a id="usage-intro"></a>

## Intro

The lightbox control allows the user to view an image in its original size. This control displays the image in a popup while dimming the rest of the screen.

<a id="usage-usage"></a>

## Usage

<a id="usage-use-the-lightbox-if"></a>

### Use the lightbox if:

- The thumbnail view is not detailed enough, and it would help the user to see the image in its original size.
- The original size of the image is bigger than the thumbnail.

<a id="usage-do-not-use-the-lightbox-if"></a>

### Do not use the lightbox if:

- The image you are using is smaller than or as big as the thumbnail.
- There is another click event attached to the [image control](image.md#page-top).
- You are using an image placeholder to display the object.

<a id="usage-responsiveness"></a>

## Responsiveness

The lightbox container is displayed in the middle of the screen.

The image is displayed in its original size unless the original image size is bigger than the size of the screen. In this case, the image is resized proportionally in order to be fully visible and fit on the screen.

On a mobile device, flipping the device to landscape mode will flip the lightbox. The image will then be adjusted to fit the new dimensions.

![Lightbox \- Size XL](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/lightbox/media_1b90785d7cd883c0b78b64033924ec34fe0ac3166.png?width=750&format=png&optimize=medium)

*Lightbox \- Size XL*

![Lightbox \- Size S](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/lightbox/media_1d6723a059718ca73d991d03e28fdc842916c8aae.png?width=750&format=png&optimize=medium)

*Lightbox \- Size S*

<a id="usage-components"></a>

## Components

The lightbox contains the following components:

1. **Lightbox container:** This is the main container that holds all other components.
2. **Image:** This component is an embedded [image control](image.md#page-top) that displays the image file with the maximum available size. The size of the image should not exceed the original size and it should fit within the screen.
3. **Image title:** This component is mandatory and is used to describe the object to which the image is attached.
4. **Image subtitle:** This component is optional and is used to give additional information about the object.
5. ***Close* button:** This is a mandatory component and is used to close the lightbox container.

![Components of the lightbox](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/lightbox/media_16846116296d6a809f19b5ab2b1c80735b42c05a3.png?width=750&format=png&optimize=medium)

*Components of the lightbox*

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

<a id="usage-basic-interactions"></a>

### Basic Interactions

The lightbox control is attached to the press event of the [image control](image.md#page-top). To trigger the lightbox, the user should click an image. Every image with an attached lightbox control is indicated with a zoom icon on the bottom right.

![Lightbox \- Zoom icon](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/lightbox/media_1ba9abe9c1b55b35e595b24b508162f37459d8a73.png?width=750&format=png&optimize=medium)

*Lightbox \- Zoom icon*

When the lightbox control is triggered, the lightbox overlays the page content and the rest of the screen is dimmed out.

If it takes more than one second to load the original image, a [busy indicator](busy-indicator.md#page-top) is shown inside the lightbox container.

The user can close the lightbox by clicking the *Close* button or by clicking outside of the lightbox container.

![Lightbox \- Image loading](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/lightbox/media_121e84297f02f050f4b8b9fe36048096ca4c10393.png?width=750&format=png&optimize=medium)

*Lightbox \- Image loading*

![Lightbox \- Basic interactions](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/lightbox/media_197b42e2966993fc39d53a82983c1264d76976252.png?width=750&format=png&optimize=medium)

*Lightbox \- Basic interactions*

<a id="usage-error-handling"></a>

### Error Handling

An [illustrated message](illustrated-message.md#page-top) is displayed inside the lightbox when:

- The original file is missing or the connection to the server is lost.
- The image takes more than 10 seconds to load due to a server error or the size of the image.

hint

The URL of the image is mandatory. If it is not specified, the lightbox will not be triggered.

![Lightbox \- Error message](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/lightbox/media_10ffa8cada50d4e3cfd0177e3443e580683030de6.png?width=750&format=png&optimize=medium)

*Lightbox \- Error message*

<a id="usage-resources"></a>

## Resources

<a id="usage-elements-and-controls-1"></a>

#### Elements and Controls

- [Image](image.md#page-top) (guidelines)
- [Illustrated Message](illustrated-message.md#page-top) (guidelines)

<a id="usage-implementation-1"></a>

#### Implementation

- [Lightbox](https://ui5.sap.com/#/entity/sap.m.LightBox) (SAPUI5 samples)
- [Lightbox](https://ui5.sap.com/#/api/sap.m.LightBox) (SAPUI5 API reference)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/lightbox/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/lightbox": {"": "page-top", "lightbox": "page-top", "sapmlightbox": "page-sapmlightbox", "usage": "tab-usage", "intro": "usage-intro", "use-the-lightbox-if": "usage-use-the-lightbox-if", "do-not-use-the-lightbox-if": "usage-do-not-use-the-lightbox-if", "responsiveness": "usage-responsiveness", "components": "usage-components", "behavior-and-interaction": "usage-behavior-and-interaction", "basic-interactions": "usage-basic-interactions", "error-handling": "usage-error-handling", "resources": "usage-resources", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/lightbox/usage": {"": "tab-usage", "intro": "usage-intro", "usage": "usage-usage", "use-the-lightbox-if": "usage-use-the-lightbox-if", "do-not-use-the-lightbox-if": "usage-do-not-use-the-lightbox-if", "responsiveness": "usage-responsiveness", "components": "usage-components", "behavior-and-interaction": "usage-behavior-and-interaction", "basic-interactions": "usage-basic-interactions", "error-handling": "usage-error-handling", "resources": "usage-resources", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}} -->
