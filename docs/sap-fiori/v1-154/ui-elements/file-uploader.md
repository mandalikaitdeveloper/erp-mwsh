# File Uploader

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/file-uploader)

The file uploader allows users to select single or multiple files and upload to a specific location.

<a id="page-ui5-file-uploader"></a>

#### ui5-file-uploader

<a id="tab-usage"></a>

[Sumber usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/file-uploader/usage)

<a id="usage-intro"></a>

## Intro

The file uploader lets users select one or more files using their local file explorer and upload them to the application. Uploading starts automatically as soon as users select the files.

Unlike the [upload collection](https://sap.github.io/ui5-webcomponents/components/fiori/UploadCollection/) component, the file uploader includes only an input field or button and is designed for simple upload tasks.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/file-uploader/media_1077a8917461f9eed54517d2ca6f62bf3234054b4.png?width=750&format=png&optimize=medium)

*File uploader with an input field*

<a id="usage-when-to-use"></a>

## When to Use

Do

Use the file uploader:

- To upload one or more files using the local file explorer.
- To upload files by dragging and dropping them.

Don't

Don’t use the file uploader:

- To upload large files that may take a long time to upload.
- When users need to see the upload status.
- When users need a preview of the uploaded file.
- If users may need to rename uploaded files.

In all these cases, use the [upload collection](https://sap.github.io/ui5-webcomponents/components/fiori/UploadCollection/) component instead.

toptip

- The file uploader works best for uploading **single files**.
- Use the [upload collection](https://sap.github.io/ui5-webcomponents/components/fiori/UploadCollection/) component when users need to manage multiple uploads (such as deleting individual files, rearranging files, and renaming files).

<a id="usage-anatomy"></a>

## Anatomy

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/file-uploader/media_18353ad7595a6dd7843f350fef491ab0399290063.png?width=750&format=png&optimize=medium)

*Anatomy of the file uploader*

1. **Input:** Container field.
2. **Placeholder text:** Upload hint.
3. **Browse button:** Removes any uploaded files and opens the file explorer dialog of the local operating system.

1. **Token:** Read-only token showing the name of the uploaded file.
2. ***Remove All Files*** **button:** Removes all previous uploads. This button is shown only if at least one file has been uploaded.
3. **Example with two uploaded files:** Each file has its own token.

<a id="usage-types"></a>

## Types

The file uploader offers two options for uploading files, an input field and a button.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/file-uploader/media_1a954abdea858a2119ded0673bdc06494de6fdd96.png?width=750&format=png&optimize=medium)

*File uploader types*

**A. File uploader with input field**\
**B. File uploader button only**

guideline

If you use the button-only variant, make sure users can see the file name after the upload finishes. This guideline doesn’t specify how to display the file name.

<a id="usage-states"></a>

## States

<a id="usage-component-states"></a>

### Component States

The file uploader has two basic [component states](../foundations/interaction/states/interaction-foundations-component-states.md#page-top): enabled and disabled.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/file-uploader/media_18a7d3a90f3f2a9b74865277d16d66d2d78fab12e.png?width=750&format=png&optimize=medium)

*File uploader component states*

**A. Enabled**\
**B. Disabled**

<a id="usage-interaction-states"></a>

### Interaction States

The file uploader has three basic [interaction states](../foundations/interaction/states/interaction-foundations-interaction-states.md#page-top) (regular, hover, down) and a busy state. For the busy state, you can also display a message with additional information below the field.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/file-uploader/media_1daed4ecb3e504158b47e674d108575630e07d08f.png?width=750&format=png&optimize=medium)

*File uploader interaction states*

**A. Regular**\
**B. Hover**\
**C. Down**\
**D. Busy**

<a id="usage-focus-states"></a>

### Focus States

The file uploader has three basic [focus states](../foundations/interaction/states/interaction-foundations-focus-states.md#page-top): on focus, on focus while uploaded, and token focus.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/file-uploader/media_18138729d59f1169bb7b12e8c99f2ae8a871ab781.png?width=750&format=png&optimize=medium)

*File uploader focus states*

**A. On focus**\
**B. On focus while uploaded**\
**C. Token focus**

<a id="usage-value-states"></a>

### Value States

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/file-uploader/media_1c5d58a13d92ac01460391763fc0cd946d7bb5dcf.png?width=750&format=png&optimize=medium)

*File uploader value states*

The file uploader has four basic [value states](../foundations/interaction/states/interaction-foundations-value-states.md#page-top):

**A. Positive**\
**B. Critical**\
**C. Negative**\
**D. Information**\
\
For all value states, you can also display a message with additional information below the field.

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

The upload flow depends on whether you use the file uploader with an input field or only an upload button.

<a id="usage-file-uploader-with-an-input-field"></a>

### File Uploader with an Input Field

<a id="usage-new-upload--select-using-file-explorer"></a>

#### New Upload – Select Using File Explorer

**A. Start upload using file explorer:** The user clicks the browse button or an empty area inside the input field.

**B. Select files:** The local file explorer opens in a dialog. The user selects files to upload and confirms the selection.

**C. Upload in progress:** While files upload, each file token shows a busy indicator. An information message indicates which files are being uploaded.

**D. Upload result:**

- **Success:** The uploader shows a success state in the input field and displays a message confirming the upload. After uploading, each token displays the file name. The system sets the focus on the last uploaded token.
- **Error:** If there's an error – for example, when the file size exceeds the upload limit – the component doesn't upload the file, and no token is displayed. The input field shows an error state and an error message. The error state remains visible until the user uploads a new file.
- **Error when uploading multiple files:**\
  If one file in a batch has an error, the error message names that file. No files are uploaded, and no tokens appear. The user must reselect all files for upload.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/file-uploader/media_186107007b2141c5b5ff627f79a5f88a40921658f.png?width=750&format=png&optimize=medium)

*Upload flow with an input field using the file explorer*

<a id="usage-new-upload--select-using-drag-and-drop"></a>

#### New Upload – Select Using Drag and Drop

**A. Start upload using drag and drop**: The user drops the file(s) into the input field.

**B. Upload in progress:** While files upload, each file token shows a busy indicator. An information message indicates which files are being uploaded.

**C. Upload result:**

- **Success:** The uploader shows a success state in the input field and displays a message confirming the upload. After uploading, each token displays the file name. The system sets the focus on the last uploaded token.
- **Error:** If there's an error – for example, when the file size exceeds the upload limit – the component doesn't upload the file, and no token is displayed. The input field shows an error state and an error message. The error state remains visible until the user uploads a new file.
- **Error when uploading multiple files:**\
  If one file in a batch has an error, the error message names that file. No files are uploaded, and no tokens appear. The user must reselect all files for upload.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/file-uploader/media_1a73e7aa8eaa0edc51b7e34423602ea50b9b8eccb.png?width=750&format=png&optimize=medium)

*Upload flow with an input field using drag and drop*

<a id="usage-uploading-files-when-the-file-uploader-is-busy"></a>

#### Uploading Files When the File Uploader Is Busy

**A. Files are uploading**

**B. Restart upload:** To start a new upload, the user clicks the browse button or an empty area inside the input field.

**C. Select new files:** A dialog opens with the local file explorer. The user picks new files and confirms the selection.

**D. Upload complete:** Each successfully uploaded file appears as a token. The focus moves to the last token.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/file-uploader/media_1f2b6d7ab44a325effdc523e32b7b8105a34db554.png?width=750&format=png&optimize=medium)

*Uploading new files when the file uploader is busy*

<a id="usage-replacing-files"></a>

#### Replacing Files

The user must replace all existing files when making a new selection. Adding files to the current selection isn't possible. The uploader replaces the files and uploads the newly selected files.

**A. Start upload:** To start a new upload, the user clicks the browse button or an empty area inside the input field.

**B. Select new files:** A dialog opens with the local file explorer. The user picks new files and confirms the selection.

**C. Upload in progress:** While files upload, each file token shows a busy indicator.

**D. Upload complete:** Each successfully uploaded file appears as a token. The focus moves to the last token.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/file-uploader/media_1a51ca7e7e8c8236f43ca51e82d258fcac0e1f66a.png?width=750&format=png&optimize=medium)

Replacing files

<a id="usage-removing-uploaded-files"></a>

#### Removing Uploaded Files

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/file-uploader/media_17a792ca69f3ba13e935b2271d4bb5d7fb2d7ee86.png?width=750&format=png&optimize=medium)

*Removing all uploaded files*

**A. Uploaded files:** Previously uploaded files display as tokens in the input field.\
**B. Remove all files:** Clicking the *Remove All Files* button removes all uploaded files. This button appears only when uploaded files are present.\
**C: Cleared field:** Users can upload new files by starting the upload process again.

<a id="usage-truncation"></a>

#### Truncation

File names on tokens are truncated when there isn't enough space.

If the tokens don’t all fit in the input field, the component shows an overflow button (with "n more" or "n items"). For more information, see [Multi Input](multi-input-web-component.md#page-top).

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/file-uploader/media_182a609d53dc7c6fc2dd917b8753d0f0ac65b8267.png?width=750&format=png&optimize=medium)

*Truncation in the file uploader*

**A. Truncated placeholder text**\
**B. Single file with truncated token text**\
**C. Multiple files –** ***n more*****overflow button:** At least one file name appears as a token in the input field next to the "n more" button.

<a id="usage-file-uploader-with-an-upload-button"></a>

### File Uploader with an Upload Button

**A. Start upload:** The user clicks the upload button

**B. Select files:** The local file explorer opens in a dialog. The user selects files to upload and confirms the selection.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/file-uploader/media_14867a69137a912186200ba4dda1624b3ab389474.png?width=750&format=png&optimize=medium)

*Upload flow with only a button*

guideline

Display the uploaded files next to the file uploader button. Users must always be able to see which files have already been uploaded.

<a id="usage-localization"></a>

## Localization

File uploader supports left-to-right (LTR) and right-to-left (RTL) reading directions.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/file-uploader/media_192165454ab561d5dd8d1dcf99b06e7e5691fd84f.png?width=750&format=png&optimize=medium)

*File uploader in left-to-right mode*

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/file-uploader/media_1457ee1a65447f3e1e97c0db0cb0870c85c5c9583.png?width=750&format=png&optimize=medium)

*File uploader in right-to-left mode*

<a id="usage-related-links"></a>

## Related Links

<a id="usage-guidelines-1"></a>

#### Guidelines

- [Multi Input](multi-input-web-component.md#page-top)

<a id="usage-implementation-1"></a>

#### Implementation

- [File Uploader](https://sap.github.io/ui5-webcomponents/components/FileUploader/) (UI5 Web Components documentation)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/file-uploader/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/file-uploader": {"": "page-top", "file-uploader": "page-top", "ui5-file-uploader": "page-ui5-file-uploader", "usage": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "states": "usage-states", "component-states": "usage-component-states", "interaction-states": "usage-interaction-states", "focus-states": "usage-focus-states", "value-states": "usage-value-states", "behavior-and-interaction": "usage-behavior-and-interaction", "file-uploader-with-an-input-field": "usage-file-uploader-with-an-input-field", "new-upload--select-using-file-explorer": "usage-new-upload--select-using-file-explorer", "new-upload--select-using-drag-and-drop": "usage-new-upload--select-using-drag-and-drop", "uploading-files-when-the-file-uploader-is-busy": "usage-uploading-files-when-the-file-uploader-is-busy", "replacing-files": "usage-replacing-files", "removing-uploaded-files": "usage-removing-uploaded-files", "truncation": "usage-truncation", "file-uploader-with-an-upload-button": "usage-file-uploader-with-an-upload-button", "localization": "usage-localization", "related-links": "usage-related-links", "guidelines-1": "usage-guidelines-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/file-uploader/usage": {"": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "states": "usage-states", "component-states": "usage-component-states", "interaction-states": "usage-interaction-states", "focus-states": "usage-focus-states", "value-states": "usage-value-states", "behavior-and-interaction": "usage-behavior-and-interaction", "file-uploader-with-an-input-field": "usage-file-uploader-with-an-input-field", "new-upload--select-using-file-explorer": "usage-new-upload--select-using-file-explorer", "new-upload--select-using-drag-and-drop": "usage-new-upload--select-using-drag-and-drop", "uploading-files-when-the-file-uploader-is-busy": "usage-uploading-files-when-the-file-uploader-is-busy", "replacing-files": "usage-replacing-files", "removing-uploaded-files": "usage-removing-uploaded-files", "truncation": "usage-truncation", "file-uploader-with-an-upload-button": "usage-file-uploader-with-an-upload-button", "localization": "usage-localization", "related-links": "usage-related-links", "guidelines-1": "usage-guidelines-1", "implementation-1": "usage-implementation-1"}} -->
