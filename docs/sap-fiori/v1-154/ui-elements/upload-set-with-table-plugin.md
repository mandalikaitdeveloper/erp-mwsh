# Upload Set with Table Plugin

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/upload-set-with-table-plugin)

The upload set with table plugin allows users to upload a single file, multiple files, or a directory of files from a device (desktop, tablet, or phone) to an SAP Fiori app.

Sap.m.plugins.UploadSetwithTable

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/upload-set-with-table-plugin/usage)

<a id="usage-intro"></a>

## Intro

The upload set with table plugin allows users to upload a single file, multiple files, or a directory of files from a device (desktop, tablet, or phone) to an SAP Fiori app.

Despite its name, the upload set with table plugin is not limited to upload scenarios. You can also use it for cases where users can only download files uploaded by other users, due to the context or access rights.

The successor to the upload set control, the upload set with table plugin is enhanced with new features. While the upload set control was designed for the list UI control, the upload set with table plugin was designed to work with the table control.

This plugin can be connected to tables, such as the [grid table](grid-table.md#page-top), the [responsive table](responsive-table.md#page-top), or the Meta Driven Controls (MDC) table.

information

For more information, see:

- [MDC table](https://sapui5.hana.ondemand.com/#/entity/sap.ui.mdc.Table) (SAPUI5 samples)
- [MDC table](https://sapui5.hana.ondemand.com/#/api/sap.ui.mdc.valuehelp.content.MDCTable) (SAPUI5 API reference)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/upload-set-with-table-plugin/media_1379fc67197900e632d5964ef3cb1ce582182e72a.png?width=750&format=png&optimize=medium)

*Upload set plugin in a responsive table*

<a id="usage-when-to-use"></a>

## When to Use

Do

Use the upload set with table plugin:

- To show uploaded files in a table row that can be modified.
- To allow users to add or remove several files, and to change the file names
- To replace an older or deprecated control:

  - sap.ca.ui.FileUpload
  - sap.m.UploadCollection (deprecated since SAPUI5 version 1.88.
  - sap.m.upload.UploadSet

Don't

Don’t use the upload set with table plugin:

- To allow users to upload only one file to the app
- Instead, use the sap.ui.unified.FileUploader control.

<a id="usage-upload-actions"></a>

## Upload Actions

The plugin offers the following upload actions:

- *Upload* for uploading files from the local file system
- *Upload from Cloud* for uploading files from the connected cloud workspace account

<a id="usage-additional-actions"></a>

### Additional Actions

Additionally, you can provide an action to:

- Download a file
- Rename a file
- Add a URL: The URL is used to create the file

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/upload-set-with-table-plugin/media_1aba95cc469fc709d8ec6a13d11ba9c2a4338ec53.png?width=750&format=png&optimize=medium)

*Upload buttons and menu*

hint

You implement the additional actions with the following public APIs:

- [Download a file](https://sapui5.hana.ondemand.com/#/api/sap.m.plugins.UploadSetwithTable%23methods/download)
- [Rename a file](https://sapui5.hana.ondemand.com/#/api/sap.m.plugins.UploadSetwithTable%23methods/renameItem)
- [Upload a file without content](https://sapui5.hana.ondemand.com/#/api/sap.m.plugins.UploadSetwithTable%23methods/uploadItemWithoutFile)
- [Upload a file via a URL](https://sapui5.hana.ondemand.com/#/api/sap.m.plugins.UploadSetwithTable%23methods/uploadItemViaUrl)

<a id="usage-file-preview"></a>

## File Preview

Users can preview uploaded files with a specialized file preview dialog control that displays the file content.

The plugin supports the preview for only specific file types listed in the [FilePreviewDialog](https://sapui5.hana.ondemand.com/#/api/sap.m.upload.FilePreviewDialog) (SAP UI5 API reference).

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/upload-set-with-table-plugin/media_1a3be936a973d95f106c4b4fc09f9c5a9f770f38e.png?width=750&format=png&optimize=medium)

*File preview in a dialog*

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

<a id="usage-uploading-files"></a>

### Uploading Files

The users drop files onto the table area or they click the *OK* button in the file selection dialog.

Depending on the working mode that the application development team uses for the upload set, the user experience differs slightly:

- With the **default** working mode, instant upload, the files are uploaded immediately.
- With the working mode, manual upload with item validation, a dialog is displayed with the files that the users selected. In the dialog, users can confirm or cancel the upload and:

  - Browse for additional files to upload
  - Select the type for the documents that they are uploading
  - Delete the items selected for upload

If some users are allowed only to download the files that others have uploaded, you can disable the upload option.

The upload set with table plugin allows you to use a custom uploader, unlike the deprecated upload collection control,

hint

You implement the additional actions with the following public APIs:

- The default working mode is instant upload.
- For manual upload, where the users trigger the upload explicitly and with item validation callback, configure the itemValidationHandler. The selected files are uploaded only after a promise from the callback is resolved.
- The Boolean property, uploadEnabled controls whether or not users can upload files.

<a id="usage-empty-state"></a>

#### Empty State

If the table is empty, the plugin provides an [illustrated message](illustrated-message.md#page-top) that tells the users to upload files by dragging and dropping them into a large zone in the table area or by using the *Upload* button.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/upload-set-with-table-plugin/media_1ec47de89ec58e7258b7913873845d37284ddb665.png?width=750&format=png&optimize=medium)

*Table with an empty state*

<a id="usage-drag-and-drop"></a>

#### Drag and Drop

To start the upload, users can select one or more files from their computer and drag them onto the table’s drop area. The same process is used as the one for the *Upload* button.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/upload-set-with-table-plugin/media_132746461b6e5b192efbf24258a42b7ea372a8c57.png?width=750&format=png&optimize=medium)

*Dragging a file into a table*

<a id="usage-previewing-files"></a>

### Previewing Files

To preview files, users click the file name of the attachment. The preview opens in a dialog.

When necessary, on mobile devices, a dialog opens where users can select an app that supports the respective file type, such as \*.doc or \*.pptx.

hint

The API openFilePreview integration or configuration is essential for previewing files. For example, the openFilePreview API is invoked when the file name is clicked.

For more information, see the [openFilePreview](https://sapui5.hana.ondemand.com/#/api/sap.m.plugins.UploadSetwithTable%23methods/openFilePreview) API reference.

<a id="usage-renaming-files"></a>

### Renaming Files

The *Rename* action works identically on desktop and mobile devices.

The action is enabled when the user selects an entry from the table. It opens the *Rename Document* dialog.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/upload-set-with-table-plugin/media_145824ec40caed5aaaeb2ee7d16546e036c697824.png?width=750&format=png&optimize=medium)

*Rename dialog*

<a id="usage-adding-a-url"></a>

### Adding a URL

The users can upload a file using a URL, rather than a file. The URL is then used to create the file.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/upload-set-with-table-plugin/media_1c1d7f4675608bae3acf7ceee8ca23b2ade0544fc.png?width=750&format=png&optimize=medium)

*Add a URL dialog*

hint

- The API uploadItemViaUrl returns a promise that initiates an upload when it is resolved.

<a id="usage-related-links"></a>

## Related Links

<a id="usage-elements-and-controls"></a>

#### Elements and Controls

- [Responsive Table](responsive-table.md#page-top) (guidelines)
- [Grid Table](grid-table.md#page-top) (guidelines)

<a id="usage-implementation"></a>

#### Implementation

- [Upload Set with Table Plugin](https://sapui5.hana.ondemand.com/#/entity/sap.m.plugins.UploadSetwithTable) (SAPUI5 samples)
- [Upload Set with Table Plugin](https://sapui5.hana.ondemand.com/#/api/sap.m.plugins.UploadSetwithTable) (SAPUI5 API reference)
- [MDC Table](https://sapui5.hana.ondemand.com/#/api/sap.ui.mdc.Table) (SAPUI5 API reference)
- [Responsive Table](https://sapui5.hana.ondemand.com/#/api/sap.m.Table) (SAPUI5 API reference)
- [Grid Table](https://sapui5.hana.ondemand.com/#/api/sap.ui.table.Table) (SAPUI5 API reference)
- [File Preview Dialog](https://sapui5.hana.ondemand.com/#/api/sap.m.upload.FilePreviewDialog) (SAPUI5 API reference)
- [UploadItem](https://sapui5.hana.ondemand.com/#/api/sap.m.upload.UploadItem) (SAPUI5 API reference)
- [UploaderTableItem](https://sapui5.hana.ondemand.com/#/api/sap.m.upload.UploaderTableItem) (SAPUI5 API reference)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/upload-set-with-table-plugin/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/upload-set-with-table-plugin": {"": "page-top", "upload-set-with-table-plugin": "page-top", "usage": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "upload-actions": "usage-upload-actions", "additional-actions": "usage-additional-actions", "file-preview": "usage-file-preview", "behavior-and-interaction": "usage-behavior-and-interaction", "uploading-files": "usage-uploading-files", "empty-state": "usage-empty-state", "drag-and-drop": "usage-drag-and-drop", "previewing-files": "usage-previewing-files", "renaming-files": "usage-renaming-files", "adding-a-url": "usage-adding-a-url", "related-links": "usage-related-links", "elements-and-controls": "usage-elements-and-controls", "implementation": "usage-implementation"}, "/design-system/fiori-design-web/v1-154/ui-elements/upload-set-with-table-plugin/usage": {"": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "upload-actions": "usage-upload-actions", "additional-actions": "usage-additional-actions", "file-preview": "usage-file-preview", "behavior-and-interaction": "usage-behavior-and-interaction", "uploading-files": "usage-uploading-files", "empty-state": "usage-empty-state", "drag-and-drop": "usage-drag-and-drop", "previewing-files": "usage-previewing-files", "renaming-files": "usage-renaming-files", "adding-a-url": "usage-adding-a-url", "related-links": "usage-related-links", "elements-and-controls": "usage-elements-and-controls", "implementation": "usage-implementation"}} -->
