# Object Handling – Partial Edit

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/manage-parts-of-an-object)

<a id="page-intro"></a>

## Intro

Use this interaction flow if you want to make only part of an object editable (single sections or items).

![Partial flow (compact mode) \- Size M/L](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_151176540ca66a2118dae22b47e68ef45b94f4f55.png?width=750&format=png&optimize=medium)

*Partial flow (compact mode) \- Size M/L*

There are two variants for editing part of an object:

- Partial edit **in place** (preferred)
- Partial edit **with dialog**

You can use both variants in split screen and full screen layouts.

<a id="page-partial-edit-in-place"></a>

## Partial Edit in Place

With this flow, the user edits a **specific section** of an object **in place** by clicking a transparent *Edit* button in the section header. The section then switches to edit mode, and the *Edit* button is replaced by *Save* and *Cancel* buttons.

In-place editing is the preferred method for changing part of an existing object into edit mode.

![Partial edit in place](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_1334658db1ffc4324877621d8ca2f12ccf268d2d5.png?width=750&format=png&optimize=medium)

*Partial edit in place*

<a id="page-data-loss-message"></a>

### Data Loss Message

If the user has made changes in edit mode, show a data loss message whenever the user navigates away from the page being edited, or clicks *Cancel*. The data loss message is required for both split screen and full screen layouts.

If you want to keep unsaved changes, you need to implement [draft handling](draft-handling.md#page-top).

<a id="page-partial-edit-with-dialog"></a>

## Partial Edit with Dialog

With this flow, the user **selects one or several existing objects** for editing. The values are then **edited in a separate dialog**. For more information, see [Mass Edit](mass-editing.md#page-top).

When the user clicks *Save*, the dialog closes, and the line items in the table are updated.

![Partial edit with dialog](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_108696c4fdf2f12ab1180b924dc8e2dad874a4b8d.png?width=750&format=png&optimize=medium)

*Partial edit with dialog*

Use the partial edit flow with a dialog if the switch from display to edit mode involves an **extensive change of layout**, such as mass editing. If the dialog contains more than 8 editable fields, consider navigating to a details page instead.

<a id="page-data-loss-message-1"></a>

### Data Loss Message

No data loss message is required for the partial edit flow with a dialog. The user can leave the edit dialog by clicking *Cancel*. Any changes are discarded.

<a id="page-resources"></a>

## Resources

Want to dive deeper? Follow the links below to find out more about related controls, the SAPUI5 implementation, and the visual design.

<a id="page-elements-and-controls-1"></a>

#### Elements and Controls

- [Form](../../../../ui-elements/form.md#page-top) (guidelines)

<a id="page-implementation-1"></a>

#### Implementation

- [Form](https://ui5.sap.com/#/entity/sap.ui.layout.form.Form) (SAPUI5 samples)
- [Simple Form](https://ui5.sap.com/#/entity/sap.ui.layout.form.SimpleForm) (SAPUI5 samples)

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/manage-parts-of-an-object": {"": "page-top", "object-handling--partial-edit": "page-top", "intro": "page-intro", "partial-edit-in-place": "page-partial-edit-in-place", "data-loss-message": "page-data-loss-message", "partial-edit-with-dialog": "page-partial-edit-with-dialog", "data-loss-message-1": "page-data-loss-message-1", "resources": "page-resources", "elements-and-controls-1": "page-elements-and-controls-1", "implementation-1": "page-implementation-1"}} -->
