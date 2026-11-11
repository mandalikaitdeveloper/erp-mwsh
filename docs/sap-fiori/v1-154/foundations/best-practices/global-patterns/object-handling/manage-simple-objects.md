# Simple Objects (Create, Edit)

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/manage-simple-objects)

<a id="page-intro"></a>

## Intro

Use the flows described below to **create** and **edit** [simple objects](manage-objects.md#page-simple-vs-complex-objects). All the information for a simple object appears on a single page. The flows use standard message and draft handling. For the **delete** flow, see [Delete Objects](delete-objects.md#page-top).

<a id="page-create"></a>

## Create

<a id="page-full-screen-layout"></a>

### Full Screen Layout

If your app runs in **full screen** mode, meaning that one page is shown at a time, the standard create flow is as follows:

![Create a simple object (full screen layout)](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_1a1cc118fe7262666a86d6ce90117d257b1581cc7.png?width=750&format=png&optimize=medium)

*Create a simple object (full screen layout)*

1. In a list report, the user chooses *Create*.\
   An empty object page appears with the title named for the object type (here: *New Leave Request*). The footer toolbar contains the finalizing *Create* and *Discard Draft* actions.
2. After entering all the data, the user chooses the finalizing action:\
   ***Create***\
   The flow depends on your use case:\
   \- The standard flow shows the object in display mode and a message toast. or, you can keep the object in edit mode.\
   \- For a use case that involves creating several objects in succession, the flow can navigate back to the list report. The message toast is shown on the list report and an indicator highlights the new item.\
   ***Discard Draft***\
   This opens a [confirmation popover](draft-handling.md) where the user can opt to discard the draft. In this case, the system navigates back to the list report.

<a id="page-flexible-column-layout"></a>

### Flexible Column Layout

If your app runs in the [flexible column layout](../../../../page-types/page-layouts/flexible-column-layout.md#page-top) and the user chooses *Create* on the object page, the display is as follows:

- The first column shows the updated list report with the focus on the newly created item (as for 2b).
- The second column shows the object page in display mode plus the message toast (as for 2a).

If the user confirms *Discard Draft*, the second column is closed.

<a id="page-edit"></a>

## Edit

information

If only a few sections are editable, set only these sections to edit mode, or open a dialog for editing. For more information, see [Partial Edit](manage-parts-of-an-object.md#page-top).

<a id="page-full-screen-layout-1"></a>

### Full Screen Layout

You can choose between the following edit flows for the entire page:

- The standard flow is to navigate from a list report to the object details. The object is shown in display mode. Choosing *Edit* in the header toolbar of the object page opens the object in edit mode.\
  See also: [Start editing from object page](manage-simple-objects.md#page-start-editing-from-object-page)\
  As an alternative, you can open the object directly in edit mode.
- In a list report, the user selects an object and chooses *Edit* in the list report toolbar. This opens the selected object in edit mode.\
  See also: [Start editing from list report](manage-simple-objects.md#page-start-editing-from-list-report)

<a id="page-start-editing-from-object-page"></a>

#### Start editing from object page

![Edit a simple object starting from the object page (full screen layout)](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_1beb0488486567b45e6c68c677edd55572e7131e3.png?width=750&format=png&optimize=medium)

*Edit a simple object starting from the object page (full screen layout)*

1. From the list report, the user navigates to the details of an object.\
   The object page features a header toolbar with an *Edit* button. The title of the page is named for the object type (here: *Leave Request*).
2. The user chooses *Edit*.\
   The object page changes to edit mode, showing a footer toolbar with the finalizing *Save* and *Discard Draft* actions*.* The title does not change.
3. After updating the data, the user chooses a finalizing action:\
   ***Save***\
   The flow depends on your use case:\
   \- The standard flow shows the object in display mode and a message toast.\
   \- For a use case that involves editing several objects in succession, the flow can navigate back to the list report. The message toast is shown on the list report and an indicator highlights the updated item.\
   ***Discard Draft***\
   This opens a [confirmation popover](draft-handling.md) where the user can opt to discard the draft. In this case, the system navigates back to the list report.

<a id="page-start-editing-from-list-report"></a>

#### Start editing from list report

![Edit a simple object starting from a list report (full screen layout)](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_13742a48e06c1a60e14abc7953dc1c401cb40f29c.png?width=750&format=png&optimize=medium)

*Edit a simple object starting from a list report (full screen layout)*

1. In a list report, the user selects an object and chooses *Edit*.\
   The object page features a footer toolbar containing the finalizing *Save* and *Discard Draft* actions*.* The title of the page is named for the object type (here: *Leave Request*).
2. After updating the data, the user chooses a finalizing action:\
   ***Save***\
   The flow depends on your use case:\
   \- The standard flow shows the object in display mode and a message toast.\
   \- For a use case that involves editing several objects in succession, the flow can navigate back to the list report. The message toast is shown on the list report and an indicator highlights the updated item.\
   ***Discard Draft***\
   This opens a [confirmation popover](draft-handling.md) where the user can opt to discard the changes. The object then switches to display mode. If required by the use case, the system can also navigate back to the list report.

<a id="page-flexible-column-layout-1"></a>

### Flexible Column Layout

If your app runs in the [flexible column layout](../../../../page-types/page-layouts/flexible-column-layout.md#page-top), and the user chooses *Save* on the object page, the display is as follows:

- The first column shows the list report with the focus on the updated object.
- The second column shows the object page in display mode plus the message toast.

If the user confirms *Discard Draft*, the second column shows the object in display mode.

<a id="page-related-links"></a>

## Related Links

<a id="page-elements-and-controls-1"></a>

#### Elements and Controls

- When to enable / disable / hide buttons:\
  [UI Element States](../../ui-elements/ui-element-states.md#page-top) (guidelines)
- [Naming Guidelines for Create/Edit](manage-objects.md#page-naming-guidelines) (guidelines)
- Standard action labels:\
  [Terminology for Common Actions](https://www.sap.com/internal/fiori-design-web/terminology-for-common-actions/) (guidelines)
- [Button](../../../../ui-elements/button.md#page-top) (guidelines)
- [Draft Handling](draft-handling.md#page-top) (guidelines)
- [Message Handling](../messaging/messaging.md#page-top) (guidelines)
- [Mass Edit](mass-editing.md#page-top) (guidelines)

<a id="page-implementation-1"></a>

#### Implementation

- [Form](https://ui5.sap.com/#/entity/sap.ui.layout.form.Form) (SAPUI5 samples)
- [Simple Form](https://ui5.sap.com/#/entity/sap.ui.layout.form.SimpleForm) (SAPUI5 samples)

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/manage-simple-objects": {"": "page-top", "simple-objects-create-edit": "page-top", "intro": "page-intro", "create": "page-create", "full-screen-layout": "page-full-screen-layout", "flexible-column-layout": "page-flexible-column-layout", "edit": "page-edit", "full-screen-layout-1": "page-full-screen-layout-1", "start-editing-from-object-page": "page-start-editing-from-object-page", "start-editing-from-list-report": "page-start-editing-from-list-report", "flexible-column-layout-1": "page-flexible-column-layout-1", "related-links": "page-related-links", "elements-and-controls-1": "page-elements-and-controls-1", "implementation-1": "page-implementation-1"}} -->
