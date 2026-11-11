# Object Handling – Create with Reference

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/create-with-reference)

<a id="page-intro"></a>

## Intro

Use the create with reference pattern if you want to create a new object and reference it to an existing object.

<a id="page-usage"></a>

## Usage

This pattern shows the relationship between two objects only, and does not copy the content from one object to another. If you would like to copy an object and edit it, have a look at the article on [copying](copy.md#page-top) instead.

<a id="page-layout"></a>

## Layout

**There are several ways to trigger the *create with reference* function:**

- Clicking the transparent *Create* button in the toolbar (for example, above a form or table control).
- Clicking the *Create* ( ) icon in the toolbar of a worklist or a list report (for example, in a list-detail-detail pattern using the [flexible column layout](../../../../page-types/page-layouts/flexible-column-layout.md#page-top)).

**There are two ways to create an object with reference to support different use cases:**

- Using the dialog to create objects with no more than 8 editable fields.
- Using the details page to display large amounts of data that cannot be displayed in a dialog, such as long forms.

<a id="page-behavior-and-interaction"></a>

## Behavior and Interaction

This section describes the interaction flow of the **create with reference** pattern.

information

Note that, for technical reasons, an SAP Fiori message box **cannot be displayed with a JavaScript UI5 implementation**. Instead, only a native browser popup can be displayed.

Typically, this applies to:

- Navigation away from a page with unsaved data with browser controls, for example, when the user clicks the browser back button to leave an object page in an application without draft handling
- Closing a browser page or tab with unsaved data
- Refreshing a browser page with the browser controls

However, the message box **can be displayed** for the following the actions, as described in the SAP Fiori guidelines:

- Navigation between applications
- Navigation away from pages in full or partial edit mode

<a id="page-create-with-reference-using-a-dialog"></a>

### Create with Reference Using a Dialog

Clicking the *Create* button takes the user to a dialog. This dialog opens with an unchecked checkbox and several editable fields for creating the new object, such as a line item.

If the user wants to reference another object, such as a sales order, he or she must select the checkbox and then select the *Reference Type* and the *Reference ID*. We recommend offering the value help dialog for selecting the reference ID. However, the choice of control will also depend on the type of content being referenced.

Clicking the *Create* button saves the entries and adds the object (line item) to the current table. If the user chooses *Cancel*, a data loss warning appears.

!['Create with Reference' using a dialog](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_18613303bfe2a1150661fb1e7e7277403519fcba6.png?width=750&format=png&optimize=medium)

*'Create with Reference' using a dialog*

<a id="page-create-with-reference-on-details-page"></a>

### Create with Reference on Details Page

Clicking the *Create* button takes the user to the details page. This page contains an unchecked checkbox and a large form with editable fields for creating the new object, such as a line item.

If the user wants to reference another object, such as a sales order, he or she must select the checkbox and then select the *Reference Type* and the *Reference ID*. We recommend offering the value help dialog for selecting the reference ID. However, the choice of control will also depend on the type of content being referenced.

Clicking the *Create* button in the footer toolbar saves the entries. The create page then switches into display mode. The *Back* button takes the user to the previous page. If the user chooses *Cancel*, a data loss warning appears.

!['Create with Reference' on details page](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_1c9d2c8b6e105740aab55833fc2b471f8e7042cf4.png?width=750&format=png&optimize=medium)

*'Create with Reference' on details page*

<a id="page-responsiveness"></a>

## Responsiveness

The responsiveness of this page depends on the responsive behavior of the controls being used.

![Create with reference pattern adapted to desktop](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_1e2c0521cbfcb0e36f26b3eb565f02515338cecfa.png?width=750&format=png&optimize=medium)

*Create with reference pattern adapted to desktop*

![Create with reference pattern adapted to tablet](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_1a2680bb443890983ca6c10d181eda49637529e79.png?width=750&format=png&optimize=medium)

*Create with reference pattern adapted to tablet*

![Create with reference pattern adapted to smartphone](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_1c4f7f2da910a6541a7136c3ffd72463f0a04b1c6.png?width=750&format=png&optimize=medium)

*Create with reference pattern adapted to smartphone*

<a id="page-resources"></a>

## Resources

Want to dive deeper? Follow the links below to find out more about related controls, the SAPUI5 implementation, and the visual design.

<a id="page-elements-and-controls-1"></a>

#### Elements and Controls

- [Dialog](../../../../ui-elements/dialog.md#page-top) (guidelines)
- [Value Help](../../../../ui-elements/value-help-dialog.md#page-top) (guidelines)
- [Flexible Column Layout](../../../../page-types/page-layouts/flexible-column-layout.md#page-top) (guidelines)

<a id="page-implementation-1"></a>

#### Implementation

- [Dialog](https://ui5.sap.com/#/sample/sap.m.sample.Dialog) (SAPUI5 samples)
- [Value Help](https://ui5.sap.com/#/entity/sap.ui.comp.valuehelpdialog.ValueHelpDialog) (SAPUI5 samples)

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/create-with-reference": {"": "page-top", "object-handling--create-with-reference": "page-top", "intro": "page-intro", "usage": "page-usage", "layout": "page-layout", "behavior-and-interaction": "page-behavior-and-interaction", "create-with-reference-using-a-dialog": "page-create-with-reference-using-a-dialog", "create-with-reference-on-details-page": "page-create-with-reference-on-details-page", "responsiveness": "page-responsiveness", "resources": "page-resources", "elements-and-controls-1": "page-elements-and-controls-1", "implementation-1": "page-implementation-1"}} -->
