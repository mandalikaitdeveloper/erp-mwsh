# PDF Viewer

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/pdf-viewer)

The PDF viewer control displays PDF documents within your app.

<a id="page-sapmpdfviewer"></a>

#### sap.m.PDFViewer

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/pdf-viewer/usage)

<a id="usage-intro"></a>

## Intro

The PDF viewer control displays PDF documents within your app. It can be embedded in your page layout, or you can set it to open in a popup dialog. In addition, this control allows you to print and download the PDF documents it displays.

<a id="usage-usage"></a>

## Usage

<a id="usage-use-the-pdf-viewer-control-if"></a>

### Use the PDF viewer control if:

- You want your app to display PDF files on all devices and platforms.
- You want the users of your app to be able to preview their documents as PDF files right inside your app.
- You need to ensure the consistent behavior of PDF files across all SAP Fiori apps.
- You need to work with events (loaded, validation, error) provided by the PDF viewer.

<a id="usage-do-not-use-the-pdf-viewer-if"></a>

### Do not use the PDF viewer if:

- You need to provide an interactive PDF file (such as a data input form).

<a id="usage-responsiveness"></a>

## Responsiveness

The PDF viewer control is fully responsive on large-screen devices (size L). The range of responsive behavior available on desktop devices depends on the display mode.

- **When the PDF viewer opens in a dialog popup:**\
  By default, the dialog supports two or more actions, such as *Close* and *Download*. On large-screen (desktop) devices, the action buttons are right-aligned. Use compact mode to ensure optimal padding and margins on desktop devices.\
  If the content height is increased beyond the screen height, the dialog height cannot go beyond 4 rem from the top and bottom of the screen.\
  The dialog popup must be resized automatically and cannot support dragging or custom resizing.
- **When the PDF viewer is embedded in a container on the app page:**\
  The dimensions of the frame in which the PDF file is displayed are defined by the PDF viewer properties.\
  The control in which the PDF viewer is embedded must have at least 1 rem (16 px) padding to set it apart from the rest of the content.\
  Only vertical scrolling is allowed. The behavior of desktop touch devices should follow the default behavior of the device or platform.

On mobile devices (smartphones and tablets), the PDF viewer control renders a toolbar with the title and a download icon, which behaves as a standard device/browser file link.

If required, you can customize the behavior for mobile devices and trigger the default device action for the file link from a different anchor in the application.

![Size L \- Popup mode](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/pdf-viewer/media_1bfa25b86afee6191679c8e74904e96c327bba1db.png?width=750&format=png&optimize=medium)

*Size L \- Popup mode*

![Size L \- Embedded mode](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/pdf-viewer/media_11a7fc473e9c785bf8b674503a12afe900e63eeed.png?width=750&format=png&optimize=medium)

*Size L \- Embedded mode*

![Size M \- Tablet](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/pdf-viewer/media_1fde79e8dbfab13f9e5bd1c98fd175b7459443c5d.png?width=750&format=png&optimize=medium)

*Size M \- Tablet*

![Size S \- Mobile](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/pdf-viewer/media_13ca0663a97c4d9c89d811b97133536b1b042b5dc.png?width=750&format=png&optimize=medium)

*Size S \- Mobile*

<a id="usage-layout"></a>

## Layout

<a id="usage-displaying-pdf-files-in-a-dialog"></a>

#### Displaying PDF Files in a Dialog

The dialog is positioned in the center of the screen. It opens in a modal window to attract the user’s attention when it displays emergency states. The dialog consists of:

- A dialog header
- A dialog PDF content
- A dialog footer

<a id="usage-displaying-embedded-pdf-files"></a>

#### Displaying Embedded PDF Files

The secondary mode of the PDF viewer displays PDF files directly on the page. The application owner, using the PDF viewer control, provides the dimensions of the frame in which the PDF file is embedded. The container should have at least 1 rem (16px) padding from the other content on the page to allow users to distinguish between the embedded PDF and the rest of the page’s content.

When the PDF viewer is embedded on the page, it comprises:

- An overflow toolbar header
- A container for rendering the PDF file (determined by the application owner)

![Schematic visualization of popup mode](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/pdf-viewer/media_14643b1c0e6177954c4985ccbe247d88ffed0dbab.png?width=750&format=png&optimize=medium)

*Schematic visualization of popup mode*

![Schematic visualization of embedded mode](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/pdf-viewer/media_1dd6cd8b23158652829bb18fbc1014b9dc2925285.png?width=750&format=png&optimize=medium)

*Schematic visualization of embedded mode*

hint

The footer can be extended by any desired buttons. However, both the *Close* and *Download* buttons must be displayed. This is to ensure that the accessibility requirements are fulfilled. Additional information about action placement and order can be found in the [Action Placement](../foundations/best-practices/global-patterns/action-placement.md#page-top) article.

<a id="usage-components"></a>

## Components

The PDF viewer in **popup mode** is rendered within a [Dialog](dialog.md#page-top) and consists of:

*Title(Header)*: The title text appears in the dialog header.

*Content*: This area contains the actual PDF file displayed within the content of the dialog.

*Footer with actions*: The footer contains two mandatory buttons: *Close* and *Download.* Other actions can be added to the footer as well.

The PDF viewer in **embedded mode** can be rendered in any container desired by the application.

The title is displayed within the [Toolbar](header-toolbar.md#page-top) (Overflow Toolbar).

hint

Use a [Flexbox](https://sapui5nightly.int.sap.eu2.hana.ondemand.com/#/entity/sap.m.FlexBox/samples) container to wrap the embedded mode of the PDF viewer inside the application.

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

All the interactions for the PDF files themselves must remain the same across platforms and browsers: paging, scrolling, zooming, and print must all be available.

**Download** – For accessibility reasons, the PDF viewer always provides an additional download button for downloading the displayed PDF file and gives users the option to download the embedded PDF renderer on a specific device or system (not all PDF reader plugins have their own download button).

**Popup mode interactions:**

- No custom resizing of the dialog
- No dragging of the dialog

<a id="usage-guidelines"></a>

## Guidelines

To avoid the risk of performance issues, do not embed more than three instances of the PDF viewer per page. You may embed more instances of the PDF viewer in one page if the number of PDFs does not affect performance. Carry out benchmark tests to ensure that performance will not be affected.

The PDF viewer can be used within other sap.m components, such as carousel and panel, respecting the specific guidelines of these components.

The embedded mode of the PDF viewer can be used on the [Object Page](../page-types/floorplans/object-page.md#page-top) if the container is as wide as the object page. If this is not the case, use the popup mode of the PDF viewer instead.

The PDF viewer can provide accessibility options when used with screen readers and other accessibility software. To ensure that all the accessibility options are supported, you need to have Adobe PDF Reader installed.

<a id="usage-resources"></a>

## Resources

Want to dive deeper? Follow the links below to find out more about related controls, the SAPUI5 implementation, and the visual design.

<a id="usage-elements-and-controls-1"></a>

#### Elements and Controls

- [Dialog](dialog.md#page-top) (guidelines)

<a id="usage-implementation-1"></a>

#### Implementation

- [PDF Viewer](https://ui5.sap.com/#/entity/sap.m.PDFViewer) (SAPUI5 samples)
- [Dialog](https://ui5.sap.com/#/entity/sap.m.Dialog) (SAPUI5 samples)
- [Dialog](https://ui5.sap.com/#/api/sap.m.Dialog) (SAPUI5 API reference)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/pdf-viewer/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/pdf-viewer": {"": "page-top", "pdf-viewer": "page-top", "sapmpdfviewer": "page-sapmpdfviewer", "usage": "tab-usage", "intro": "usage-intro", "use-the-pdf-viewer-control-if": "usage-use-the-pdf-viewer-control-if", "do-not-use-the-pdf-viewer-if": "usage-do-not-use-the-pdf-viewer-if", "responsiveness": "usage-responsiveness", "layout": "usage-layout", "displaying-pdf-files-in-a-dialog": "usage-displaying-pdf-files-in-a-dialog", "displaying-embedded-pdf-files": "usage-displaying-embedded-pdf-files", "components": "usage-components", "behavior-and-interaction": "usage-behavior-and-interaction", "guidelines": "usage-guidelines", "resources": "usage-resources", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/pdf-viewer/usage": {"": "tab-usage", "intro": "usage-intro", "usage": "usage-usage", "use-the-pdf-viewer-control-if": "usage-use-the-pdf-viewer-control-if", "do-not-use-the-pdf-viewer-if": "usage-do-not-use-the-pdf-viewer-if", "responsiveness": "usage-responsiveness", "layout": "usage-layout", "displaying-pdf-files-in-a-dialog": "usage-displaying-pdf-files-in-a-dialog", "displaying-embedded-pdf-files": "usage-displaying-embedded-pdf-files", "components": "usage-components", "behavior-and-interaction": "usage-behavior-and-interaction", "guidelines": "usage-guidelines", "resources": "usage-resources", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}} -->
