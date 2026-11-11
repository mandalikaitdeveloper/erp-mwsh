# Object Page – Footer Bar

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/frameworks/sap-fiori-elements/object-page/object-page-footer-bar-sap-fiori-elements)

information

No longer maintained, this article reflects the SAPUI5 version 1.136 release of SAP Fiori Elements for OData V2 and SAP Fiori Elements for OData V4.

To explore the design capabilities of SAP Fiori elements for OData V4 and the various options for the building blocks, and to experiment with their behavior – both standalone and when used in standard floorplans or custom pages, see: the [SAP Fiori Development Portal](https://sapui5.hana.ondemand.com/test-resources/sap/fe/core/fpmExplorer/index.html#/topic/introduction).



<a id="page-intro"></a>

## Intro

The SAP Fiori elements object page template supports the features and settings for the object page footer detailed below.

For design information, see the [Object Page Floorplan](../../../../page-types/floorplans/object-page.md#page-top) guidelines and the links below.

warning

**Always** build the object page using the [dynamic page header](../../../../page-types/floorplans/object-page.md#usage-dynamic-page-header-mandatory).

Set the [shellbar page title](../../../../ui-elements/shell-bar.md) to the name of the business object shown in the object page to indicate the user’s position in the system.

**Do not** use the current implementation of the “page view management” feature in SAP Fiori elements. This feature is technically available for object pages, but we are still working on the final design.

<a id="page-feature-availability"></a>

## Feature Availability

\<div\> \<div\> \<h4 id\="footer-bar-actions"\>Footer Bar Actions\</h4\> \</div\> \<div\> \<h4 id\="availability"\>Availability\</h4\> \</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fv1-124%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Fobject-page%2Fobject-page-footer-bar-sap-fiori-elements%23finalizing-actions"\>Finalizing Actions\</a\>\</div\> \<div\>Available\</div\> \</div\> \<div\> \<div\>Create\</div\> \<div\>Default in create mode\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fv1-124%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Fobject-page%2Fobject-page-footer-bar-sap-fiori-elements%23save"\>Save\</a\>\</div\> \<div\>Default in edit mode\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fv1-124%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Fobject-page%2Fobject-page-footer-bar-sap-fiori-elements%23save"\>Close on Save\</a\>\</div\> \<div\>Available with SAP Fiori elements for OData V2 only\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fv1-124%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Fobject-page%2Fobject-page-footer-bar-sap-fiori-elements%23save-and-edit"\>Save and Edit\</a\>\</div\> \<div\>Available, for non-draft applications with SAP Fiori elements for OData V2 only\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fv1-124%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Fobject-page%2Fobject-page-footer-bar-sap-fiori-elements%23save-and-next"\>Save and Next\</a\>\</div\> \<div\>Available, with SAP Fiori elements for OData V2 only\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fv1-124%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Fobject-page%2Fobject-page-footer-bar-sap-fiori-elements%23apply"\>Apply\</a\>\</div\> \<div\>Available, for the subobject page in draft-enabled applications only\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fv1-124%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Fobject-page%2Fobject-page-footer-bar-sap-fiori-elements%23message-popover-button"\>Message Popover Button\</a\>\</div\> \<div\>Default, visible only when messages are present.\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fv1-124%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Fobject-page%2Fobject-page-footer-bar-sap-fiori-elements%23discard-draft"\>Discard Draft\</a\>\</div\> \<div\>Default in edit mode for draft-enabled applications\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fv1-124%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Fobject-page%2Fobject-page-footer-bar-sap-fiori-elements%23cancel"\>Cancel\</a\>\</div\> \<div\>Default in edit mode for applications without draft handling\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fv1-124%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Fobject-page%2Fobject-page-footer-bar-sap-fiori-elements%23enabling-disabling-of-actions"\>Enabling / Disabling of Actions\</a\>\</div\> \<div\>Available\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fv1-124%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Fobject-page%2Fobject-page-footer-bar-sap-fiori-elements%23keyboard-shortcuts-for-actions"\>Keyboard Shortcuts for Actions\</a\>\</div\> \<div\>Available\</div\> \</div\>

<a id="page-footer-bar-actions"></a>

## Footer Bar Actions

In create and edit modes, the footer bar appears at the bottom of the screen.

<a id="page-finalizing-actions"></a>

### Finalizing Actions

You can add finalizing actions to the footer bar.

A message toast is displayed when an operation is successful.

Finalizing actions complete the work on the current screen, by permanently changing the object state. You can also set them to navigate away from the object page.

Note that developers may call these actions determining actions.

guideline

Replace the generic placeholder text in the message toast with text that’s meaningful to the user.

For more information, see:

- [Footer Toolbar](https://www.sap.com/internal/fiori-design-web/footer-toolbar)
- [Action Placement: Guidelines for the Footer Toolbar](../../../../foundations/best-practices/global-patterns/action-placement.md#page-guidelines-for-the-footer-toolbar)
- [Footer Toolbar Examples of Action Placement](../../../../foundations/best-practices/global-patterns/action-placement.md)

<a id="page-save"></a>

### Save

The action is displayed by default in edit mode.

After saving, the user stays on the object page for applications both with and without draft handling enabled.

You can enable users to automatically navigate back to the list report when they save with SAP Fiori elements for OData V2. To do this, ask your development team to add close logic to the *Save* action.

<a id="page-save-and-edit"></a>

### Save and Edit

You can enable this action in non-draft applications with SAP Fiori elements for OData V2.

With the *Save and Edit* action, users save current changes and stay on the object page to continue editing.

<a id="page-save-and-next"></a>

### Save and Next

This action is enabled with SAP Fiori elements for OData V2 when the [direct edit](../tables-and-lists/table-rows-sap-fiori-elements-2.md#page-direct-edit) feature is enabled in the corresponding list report.

With the *Save and Next* action, users save current changes and navigate to the next editable object in the list report.

After they click *Save and Next* for the last editable object in the list report, they return to the list report.

<a id="page-apply"></a>

### Apply

You can enable this action in the footer bar of a **subobject** page in draft-enabled applications.

With the *Apply* action, users conclude the create or edit activity, save the draft, and navigate one step up in the object hierarchy to the object page.

Similarly, when the subobject page is open in flexible column layout with three column layout, clicking *Apply* now closes the column where the subobject is displayed and returns the user to the object page.

<a id="page-message-popover-button"></a>

### Message Popover Button

Turned on by default, the button is only visible when messages are present and allows the user to open the message popover. The color of the message button reflects the most crtical message level.

The message popover displays the count of error messages.

Messages without a criticality level are treated as information messages.

With SAP Fiori elements for OData V2, the messages in the message popover are grouped by section and table so users can easily locate where they need to take action.

For more information, see:

- [Message Popover Button](../../../../ui-elements/message-popover.md#usage-message-button)
- [Message Popover](https://www.sap.com/internal/fiori-design-web/message-popover)

<a id="page-discard-draft"></a>

### Discard Draft

Displayed by default in edit mode for applications **with** draft-handling, this action button lets the users leave the object page without saving the changes they’ve made in a draft version of the object.

<a id="page-cancel"></a>

### Cancel

Displayed by default in edit mode for applications **without** draft-handling this action button lets users leave the object page without saving changes they’ve made to the object.

<a id="page-enabling--disabling-of-actions"></a>

### Enabling / Disabling of Actions

You can enable or disable footer bar actions according to certain conditions. For example, to prevent users from archiving a sales order that is still being processed, you can enable the *Archive* action only for sales orders with the status Delivered or Cancelled.

Note that even if you disable all footer bar actions, the footer bar still appears onscreen for the display of the [message popover](object-page-footer-bar-sap-fiori-elements.md#page-message-popover-button), described above.

<a id="page-keyboard-shortcuts-for-actions"></a>

### Keyboard Shortcuts for Actions

Keyboard shortcuts are available for basic operations.

You can also enable custom shortcuts for application-defined actions.

hint

For more information, refer application developers to [Keyboard Shortcuts](https://ui5.sap.com/#/topic/0cd318c83ec5473d9a091c1782d03c21).

<a id="page-related-links"></a>

## Related Links

<a id="page-elements-and-controls"></a>

#### Elements and Controls

- [Object Page Floorplan](../../../../page-types/floorplans/object-page.md#page-top) (guidelines)
- [Object Handling (Create, Edit, Delete)](../../../../foundations/best-practices/global-patterns/object-handling/manage-objects.md#page-top) (guidelines)
- [Action Placement](../../../../foundations/best-practices/global-patterns/action-placement.md#page-top) (guidelines)
- [Message Popover](../../../../ui-elements/message-popover.md#page-top) (guidelines)

<a id="page-implementation"></a>

#### Implementation

- [Configuring Object Page Features](https://ui5.sap.com/#/topic/d26d3dd85f43441192e9c8b210746bf1)
- [Hiding Features Using the UI.Hidden Annotation](https://ui5.sap.com/#/topic/ca00ee45fe344a73998f482cb2e669bb)
- [Adapting the UI: List Report and Object Page](https://ui5.sap.com/#/topic/0d2f1a9ebd2d4a4c906216ded1d33783)

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/discover/frameworks/sap-fiori-elements/object-page/object-page-footer-bar-sap-fiori-elements": {"": "page-top", "object-page--footer-bar": "page-top", "intro": "page-intro", "feature-availability": "page-feature-availability", "footer-bar-actions": "page-footer-bar-actions", "finalizing-actions": "page-finalizing-actions", "save": "page-save", "save-and-edit": "page-save-and-edit", "save-and-next": "page-save-and-next", "apply": "page-apply", "message-popover-button": "page-message-popover-button", "discard-draft": "page-discard-draft", "cancel": "page-cancel", "enabling--disabling-of-actions": "page-enabling--disabling-of-actions", "keyboard-shortcuts-for-actions": "page-keyboard-shortcuts-for-actions", "related-links": "page-related-links", "elements-and-controls": "page-elements-and-controls", "implementation": "page-implementation"}} -->
