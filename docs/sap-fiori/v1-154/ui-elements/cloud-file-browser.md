# Cloud File Browser

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/cloud-file-browser)

A tool for browsing through a remote repository, exporting data to the cloud, or importing files from the cloud to an SAP application.

<a id="page-sapsuiteuicommonscloudfilepicker"></a>

#### sap.suite.ui.commons.CloudFilePicker

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/cloud-file-browser/usage)

<a id="usage-intro"></a>

## Intro

The cloud file browser is a tool that allows users to browse through a remote repository, export data to the cloud, or import files from the cloud to an SAP application.

![Cloud file browser \- Export and import dialogs](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/cloud-file-browser/media_1b9c11ee4930035a8cbadb7cf376e0ce5e19b827a.png?width=750&format=png&optimize=medium)

*Cloud file browser \- Export and import dialogs*

<a id="usage-components"></a>

## Components

The cloud file browser is composed of the following controls embedded in a [dialog](dialog.md#page-top):

1. **A file share select field**
2. **A file name field** (export mode only)
3. **[Breadcrumb](breadcrumb.md#page-top) navigation**
4. **A *New Folder* button** (export mode only)
5. **A [responsive table](responsive-table.md#page-top)** with files and folders
6. **The finalizing and *Cancel* actions**

![Cloud file browser components](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/cloud-file-browser/media_137b93da1b8f15d9258237668c0088bf48f9ed097.png?width=750&format=png&optimize=medium)

*Cloud file browser components*

<a id="usage-iconography"></a>

### Iconography

1. **Spreadsheet** (Microsoft Excel, Google Sheets, CSV…)\
   Tooltip: *Spreadsheet*\
   sap-icon://excel-attachment
2. **Text Document** (Microsoft Word, Google Docs, RTF…)\
   Tooltip: *Document*\
   sap-icon://doc-attachment
3. **Presentation** (Microsoft PowerPoint, Google Slides…)\
   Tooltip: *Presentation*\
   sap-icon://ppt-attachment
4. **Portable Document Format (PDF)**\
   Tooltip: *PDF*\
   sap-icon://ppt-attachment
5. **Plain Text**\
   Tooltip: *Text File*\
   sap-icon://attachment-text-file
6. **HTML File**\
   Tooltip: *HTML File*\
   sap-icon://attachment-html
7. **Image File, Photo**\
   Tooltip: *Image File*\
   sap-icon://attachment-photo
8. **Audio File**\
   Tooltip: *Audio File*\
   sap-icon://attachment-audio
9. **Video File**\
   Tooltip: *Video File*\
   sap-icon://attachment-video
10. **Archive** (ZIP, RAR…)\
    Tooltip: *Archive*\
    sap-icon://attachment-zip-file
11. **Unknown Format**\
    Tooltip: *File*\
    sap-icon://document
12. **Folder**\
    Tooltip: *Folder*\
    sap-icon://folder-full
13. **Locked Folder**\
    Tooltip: *Files can’t be exported to this folder.*\
    sap-icon://locked

![Cloud file browser icons](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/cloud-file-browser/media_1c9f9acafb7487110e447242b69216b01c626c4a2.png?width=750&format=png&optimize=medium)

*Cloud file browser icons*

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

<a id="usage-export"></a>

### Export

When a data file is exported to the cloud, in the *[Export As](export-to-spreadsheet.md#usage-export-as-dialog)* dialog, the *Destination* field is set to the value *Cloud* and the finalizing action *Export To…* opens the cloud file browser.

![Export as dialog and cloud file browser](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/cloud-file-browser/media_12353cf1169710be15585c7b9a6eb5084b59abae8.png?width=750&format=png&optimize=medium)

*Export as dialog and cloud file browser*

The spreadsheet or data file can be exported in various file types according to the client’s configuration and the remote file share type. For example, CSV, Google Sheets, or Microsoft Excel.

For more details, see: [Export to Spreadsheet](export-to-spreadsheet.md#page-top).

<a id="usage-accessibility"></a>

#### Accessibility

The initial focus is placed in the *File Name* field.

Users can trigger the primary action while the focus is inside other controls in the dialog by using one of the following key combinations:

- Enter
- Ctrl \+ Enter (Windows)
- Cmd \+ Enter (Mac)

<a id="usage-update--overwrite-a-file"></a>

#### Update / Overwrite a file

To update an existing file, users can select the file in the list and export the new version.

The version history stores all older versions of the file.

The user is free to change the exported file name via the *File Name* field. According to the file share rules, if the user enters unauthorized characters, the field changes the error state accordingly.

More details about [field states](input-field.md).

For error prevention, the cloud file browser should display only the files of the type that has been chosen in the *Export As* dialog.

After the user has chosen the file format in the *Export As* dialog, they cannot change it via the file browser. Instead, they need to cancel the file browser and return to the settings dialog.

![Cloud file browser with file selected](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/cloud-file-browser/media_177a1479be6a8c2f565057b0f7f19612e502d3718.png?width=750&format=png&optimize=medium)

*Cloud file browser with file selected*

Depending on the file type, a *Warning* may inform the users that the file already exists and request user confirmation of the export.

It also informs users that older versions of the file are available in the version history.

![Warning message for file update](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/cloud-file-browser/media_10b2bc84e5ed499905962c49cee991b762e37a203.png?width=750&format=png&optimize=medium)

*Warning message for file update*

<a id="usage-create-a-folder"></a>

#### Create a Folder

The user can create a folder with the *New Folder* button or the keyboard shortcut Ctrl\+B.

The folder is created when the users move the focus away from the *Name* input field or press the Enter key.

After the folder is created, provide a [message toast](message-toast.md#page-top) to confirm the creation and open the new folder automatically.

Message text: *The new folder was created.*

![Folder creation](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/cloud-file-browser/media_1f8a500701458cb8f30eafdcb69602466c1faad8d.png?width=750&format=png&optimize=medium)

*Folder creation*

<a id="usage-locked-folders"></a>

#### Locked Folders

Users can browse locked folders, but cannot export files to them. In such cases, the *Locked* icon replaces the *Folder* icon and the *Export* button remains disabled.

For more details, check [Iconography](https://www.sap.com/design-system/fiori-design-web/ui-elements/cloud-file-browser/cloud-file-browser#iconography).

![Cloud file browser with locked folder](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/cloud-file-browser/media_1e67c09f6ba35d88547cdb441923b7c212411cbdf.png?width=750&format=png&optimize=medium)

*Cloud file browser with locked folder*

<a id="usage-import"></a>

### Import

The cloud file browser allows users to import files from the cloud to an SAP instance.

The *Upload* button is disabled until a file is selected for import.

<a id="usage-accessibility-1"></a>

#### Accessibility

The initial focus is placed on the first selectable item in the list.

The primary action can be triggered by a keyboard shortcut. For more details, see [Export: Accessiblity](https://www.sap.com/design-system/fiori-design-web/ui-elements/cloud-file-browser/cloud-file-browser#export).

![Import mode](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/cloud-file-browser/media_144e58527b93d4d2eaaa3a34803acb710229891b6.png?width=750&format=png&optimize=medium)

*Import mode*

<a id="usage-loading-data"></a>

### Loading Data

Use the busy indicator to cover the table space during the initial content loading.

If there are too many items to load, a limited number of items is loaded and more items load when the scroll hits the bottom of the list. The busy indicator shows at the bottom of the list.

![Busy indicator](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/cloud-file-browser/media_1f5823154177441161bd959a19f34bb85cd59e5a5.png?width=750&format=png&optimize=medium)

*Busy indicator*

<a id="usage-empty-states"></a>

### Empty States

Use illustrated messages when the following cases arise:

<a id="usage-no-file-share-found"></a>

#### No file share found

The default file share doesn’t load or there is no available file share.

Headline: *No File Share found*\
Description: *Try reloading the file browser. If that doesn’t help, contact your administrator.*\
Illustration: ErrorScreen

Disable *New Folder* and primary actions.\
Provide a *Reload* button that attempts to reconnect to the file share.

<a id="usage-folder-fails-to-load"></a>

#### Folder fails to load

Headline: *Unable to load the folder*\
Description: *Try reloading the file browser. If that doesn’t help, contact your administrator.*

Disable *New Folder* and primary actions.

<a id="usage-empty-folder"></a>

#### Empty folder

Headline: *There are no files yet*\
Description: *When there are, you’ll see them here.*\
Illustration: SearchFolder

<a id="usage-the-user-doesnt-have-permission-to-access-the-file-share"></a>

#### The user doesn’t have permission to access the file share

Headline: *Permission Denied*\
Description: *You cannot access this file share. To get access, contact your administrator.*

Disable *New Folder* and primary actions.

![Empty state \- No file share](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/cloud-file-browser/media_1d2b524aace5ab1eba7d4c8fef64dcc7628e45fbc.png?width=750&format=png&optimize=medium)

*Empty state \- No file share*

![Empty state \- Empty folder](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/cloud-file-browser/media_10e701a3e4a3960483e4e88c291649e4ccd14fc8c.png?width=750&format=png&optimize=medium)

*Empty state \- Empty folder*

<a id="usage-last-selected-location"></a>

### Last Selected Location

When leaving the cloud file browser, the last selected folder and file share are remembered so the user can access it directly when coming back to the cloud file browser.

If the last selected file share is unavailable, an illustrated message shows in the cloud file browser (more details in [Empty States](https://www.sap.com/design-system/fiori-design-web/ui-elements/cloud-file-browser/cloud-file-browser#empty-states)).

If that last selected folder is inaccessible, the user is taken to the default location without warning.

<a id="usage-column-sorting"></a>

#### Column sorting

The sorted column and the sort order is remembered when the user leaves the cloud file browser.

<a id="usage-responsiveness"></a>

## Responsiveness

The cloud file browser embedded components (responsive table, toolbar, form) respond to the browser size according to their individual specifications.

![Mobile (size S)](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/cloud-file-browser/media_10ddd070f61e7b6e96bb0c2c843d39cec10c088d0.png?width=750&format=png&optimize=medium)

*Mobile (size S)*

![Mobile (size S) with 200% zoom](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/cloud-file-browser/media_1a917268dd9e81be336966d4ce4ee3dfd2a576d84.png?width=750&format=png&optimize=medium)

*Mobile (size S) with 200% zoom*

<a id="usage-resources"></a>

## Resources

Want to dive deeper? Follow the links below to find out more about related controls, the SAPUI5 implementation, and the visual design.

<a id="usage-elements-and-controls"></a>

#### Elements and Controls

- [Export to Spreadsheet](export-to-spreadsheet.md#page-top)
- [Dialog](dialog.md#page-top)
- [Responsive Table](responsive-table.md#page-top)
- [Form Field Validation](form-field-validation.md#page-top)

<a id="usage-implementation"></a>

#### Implementation

- [Export to Spreadsheet](https://sapui5nightly.int.sap.eu2.hana.ondemand.com/#/entity/sap.ui.export.Spreadsheet) (SAPUI5 samples)
- [Export to Spreadsheet](https://sapui5nightly.int.sap.eu2.hana.ondemand.com/#/api/sap.ui.export.Spreadsheet) (SAPUI5 API reference)
- [Cloud File Browser (or Cloud File Picker)](https://sapui5nightly.int.sap.eu2.hana.ondemand.com/#/entity/sap.suite.ui.commons.CloudFilePicker) (SAPUI5 samples)

<a id="usage-visual-design"></a>

#### Visual Design

[Dialog](https://wiki.one.int.sap/wiki/pages/viewpage.action?pageId=2698913313)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/cloud-file-browser/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/cloud-file-browser": {"": "page-top", "cloud-file-browser": "page-top", "sapsuiteuicommonscloudfilepicker": "page-sapsuiteuicommonscloudfilepicker", "usage": "tab-usage", "intro": "usage-intro", "components": "usage-components", "iconography": "usage-iconography", "behavior-and-interaction": "usage-behavior-and-interaction", "export": "usage-export", "accessibility": "usage-accessibility", "update--overwrite-a-file": "usage-update--overwrite-a-file", "create-a-folder": "usage-create-a-folder", "locked-folders": "usage-locked-folders", "import": "usage-import", "accessibility-1": "usage-accessibility-1", "loading-data": "usage-loading-data", "empty-states": "usage-empty-states", "no-file-share-found": "usage-no-file-share-found", "folder-fails-to-load": "usage-folder-fails-to-load", "empty-folder": "usage-empty-folder", "the-user-doesnt-have-permission-to-access-the-file-share": "usage-the-user-doesnt-have-permission-to-access-the-file-share", "last-selected-location": "usage-last-selected-location", "column-sorting": "usage-column-sorting", "responsiveness": "usage-responsiveness", "resources": "usage-resources", "elements-and-controls": "usage-elements-and-controls", "implementation": "usage-implementation", "visual-design": "usage-visual-design"}, "/design-system/fiori-design-web/v1-154/ui-elements/cloud-file-browser/usage": {"": "tab-usage", "intro": "usage-intro", "components": "usage-components", "iconography": "usage-iconography", "behavior-and-interaction": "usage-behavior-and-interaction", "export": "usage-export", "accessibility": "usage-accessibility", "update--overwrite-a-file": "usage-update--overwrite-a-file", "create-a-folder": "usage-create-a-folder", "locked-folders": "usage-locked-folders", "import": "usage-import", "accessibility-1": "usage-accessibility-1", "loading-data": "usage-loading-data", "empty-states": "usage-empty-states", "no-file-share-found": "usage-no-file-share-found", "folder-fails-to-load": "usage-folder-fails-to-load", "empty-folder": "usage-empty-folder", "the-user-doesnt-have-permission-to-access-the-file-share": "usage-the-user-doesnt-have-permission-to-access-the-file-share", "last-selected-location": "usage-last-selected-location", "column-sorting": "usage-column-sorting", "responsiveness": "usage-responsiveness", "resources": "usage-resources", "elements-and-controls": "usage-elements-and-controls", "implementation": "usage-implementation", "visual-design": "usage-visual-design"}} -->
