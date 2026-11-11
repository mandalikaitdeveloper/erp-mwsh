# Form Field Validation

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form-field-validation)

This article describes data validation for fields in SAP Fiori apps.

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form-field-validation/usage)

<a id="usage-intro"></a>

## Intro

This article describes data validation for fields in SAP Fiori apps. This includes information about the validation points and the choreography associated with messaging.

For more information on the messaging concept for SAP Fiori apps, see the article on [message handling](generic-mask-input.md#page-top).

information

For S/4HANA applications, use the [On Enter](form-field-validation.md#usage-on-enter) and [On Save or Create](form-field-validation.md#usage-on-create-or-save) validation choreography. See the design decision.

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

The [message popover](https://sapui5nightly.int.sap.eu2.hana.ondemand.com/) is only used to display field-related messages.

<a id="usage-validation-choreography"></a>

### Validation Choreography

<a id="usage-focus-out"></a>

#### Focus Out

- Validation occurs when the value in the input field has changed and the focus leaves the field.
- The mandatory fields get value states.
- A message button appears in the toolbar (semantic button, icon: alert, counter).
- If the message popover is open and already contains one or more messages, the list is updated.

warning

Focusing out of a field or switching from one field to another manually or using the “Tab” key doesn’t validate the entire form. It only validates the field that was previously in focus.

![Form](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form-field-validation/media_1a60823b6e3a8d75aaaf96487420c63fce7955bf1.png?width=750&format=png&optimize=medium)

*Form*

![Form with field validation](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form-field-validation/media_164e59b8d98ecc84c39fc7305aec3d2cdaab5ce4e.png?width=750&format=png&optimize=medium)

*Form with field validation*

<a id="usage-when-to-use"></a>

##### When to Use

Do

Use the “focus out” validation when a draft has few fields to validate.

Don't

Don’t use the “focus out” validation when:

- A draft has many fields to validate.
- Users want to enter data quickly, uninterrupted by repeated validation.
- They navigate with the keyboard for faster data entry.
- They regularly enter data in a draft for some, but not all fields.

<a id="usage-on-enter"></a>

#### On “Enter”

L / XL Screens

- The entire form is validated, or the whole object including all the forms it contains.
- If the user selects a value by pressing *Enter*, the value is selected without triggering validation (for example, when adopting a suggestion or entering a value in a combo box). The user must then press *Enter* a second time to trigger the full form validation process.
- Any errors or warnings are displayed in a message popover.

S / M Screens

- On phones and tablet devices, there is no *Enter* shortcut. Instead, a *Validate* button is available in the footer. The *Validate* button is combined with *Save* in a split menu button.

![Loading animation on enter](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form-field-validation/media_180511850c1f50b2c7b79f28f2c408905b6244ab9.png?width=750&format=png&optimize=medium)

*Loading animation on enter*

!['Save' / 'Validate' split menu button](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form-field-validation/media_1aa01d8e3e37cc5f56654ff3d2aef95a85c33d527.png?width=750&format=png&optimize=medium)

*'Save' / 'Validate' split menu button*

![Validation completed](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form-field-validation/media_1768478c52df6d8311157a56197f05b1aa03df05b.png?width=750&format=png&optimize=medium)

*Validation completed*

<a id="usage-when-to-use-1"></a>

##### When to Use

Do

Use the “on Enter” validation (or the *Validate* button on a phone or tablet device) when:

- The object should stay in draft mode until the final *Save* or *Create* action.
- A draft has many fields to validate.
- Users want to control when the validation happens.

<a id="usage-on-create-or-save"></a>

#### On “Create” or “Save”

- The entire form is validated.
- A message popover displays any errors or warnings.

![Form with at least one input](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form-field-validation/media_1a8d162753b39e370c272f9ca6e08dea38c8271c6.png?width=750&format=png&optimize=medium)

*Form with at least one input*

![Validation completed](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form-field-validation/media_1768478c52df6d8311157a56197f05b1aa03df05b.png?width=750&format=png&optimize=medium)

*Validation completed*

Do

Always use this option, even if you use “focus out” or “on Enter” validation.

Don't

Don’t use the “on *Create* or *Save*” validation as the only validation option.

<a id="usage-validation"></a>

#### Validation

- Highlight the specific field and include a useful message.
- Display a button on the left side of the footer toolbar.
- The button displays the sap.m.MessagePopover. For more information, see [message popover](message-popover.md#page-top).
- If the issues have been resolved, and the user is able to proceed, remove the corresponding messages.

![Useful message in value state](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form-field-validation/media_1e23987bfc064f3411c5e04a8d2583e9b2896f713.png?width=750&format=png&optimize=medium)

*Useful message in value state*

<a id="usage-connected-fields"></a>

### Connected Fields

Some fields are connected because the coherence of their values depend on each other. At the time of validation, one or several of those connected fields are highlighted according to the case. In every case, the value state message is the same for every field.

Some examples of connected fields are: value/unit of measure, price/currency, or zip-code/city.

<a id="usage-empty-fields"></a>

#### Empty Fields

If the entered values are incoherent, all connected fields get the value state after the focus has left the connected fields.

![Connected fields \- Form starting with empty fields](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form-field-validation/media_1d40d132a24acb39a3f8ad9c824959c2eff0539c0.png?width=750&format=png&optimize=medium)

*Connected fields \- Form starting with empty fields*

<a id="usage-mandatory-fields"></a>

#### Mandatory Fields

If the focus has left the connected fields, only the missing field gets the error state.

If the connected fields are not mandatory, validation occurs only when both fields contain data.

![Connected mandatory fields](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form-field-validation/media_1f61684a52994aa6f4fa373e0f3508d4fbb964ffc.png?width=750&format=png&optimize=medium)

*Connected mandatory fields*

<a id="usage-read-only"></a>

#### Read Only

Read-only fields don’t get value states.

![Connected Fields With Read-Only States](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form-field-validation/media_109be762f36e4976a6823408448ed1ef3d44cbd3a.png?width=750&format=png&optimize=medium)

*Connected Fields With Read-Only States*

<a id="usage-error-prevention"></a>

### Error Prevention

Help the user to avoid errors by using [input types](message-popover.md) (sap.m.InputTypes) and [mask input](https://wiki.one.int.sap/wiki/pages/viewpage.action) (sap.m.MaskInput). The input fields automatically get a specific format, which helps prevent the user from making invalid entries.

Always start with the least complex control (for example, use select instead of value help if the user needs to select only one item from a short list). Only use more intricate controls if the use case really requires it.

<a id="usage-guidelines"></a>

## Guidelines

Depending on the floorplan, certain validation guidelines need to be applied.

<a id="usage-global-edit-flow"></a>

### Global Edit Flow

This floorplan is significant in that the actions are only displayed in the footer toolbar on the main page of the object. The subpages do not provide action buttons. Therefore, the message popover includes all messages for the whole object (the main object page and all subpages).

The validation can be triggered by the following:

- Focus Out: Current field, or current field and dependent fields.
- On Enter: The form with the latest focus and possible dependent fields in other sections on a page
- Action Button: Complete object validation including subpages.

information

Messages that occur on subpages should include the name of the line item so that the user at least knows where to find the field to resolve the issue.

For more information, see [Complex Objects – Global Flow](../foundations/best-practices/global-patterns/object-handling/manage-objects-with-the-global-flow.md#page-top).

<a id="usage-partial-editing"></a>

### Partial Editing

When the user clicks *Save*, the whole form remains in a busy state until the action has been completed:

- If there are no messages: switch to display mode.
- If there are messages that relate to a field: highlight the respective field with its value state and **do not use the message popover.**
- If there are messages that do not relate to a field, show a dialog with the message(s).

For more information, see [Partial Edit](message-toast.md#page-top).

<a id="usage-message-popover-control"></a>

### Message Popover Control

Do **not** show the [message button](message-popover.md#usage-message-button) and message popover:

- In a [popover](../foundations/best-practices/global-patterns/object-handling/manage-parts-of-an-object.md#page-top)
- In a partial editing area. If you offer partial editing, never show a message popover for the part of the screen being edited. The message popover always belongs to the footer toolbar for the whole page.

Instead, just highlight the fields that contain errors to make it easier for the user to understand the issue(s).

![Highlighted form fields in a dialog](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form-field-validation/media_10f07aaa0ec1c8b41797ba909d40b1073ffdf7a9d.png?width=750&format=png&optimize=medium)

*Highlighted form fields in a dialog*

<a id="usage-resources"></a>

## Resources

<a id="usage-elements-and-controls-1"></a>

#### Elements and Controls

- [Message Popover](message-popover.md#page-top) (guidelines)
- [Message Box](input-field.md#page-top) (guidelines)
- [Message Toast](https://wiki.wdf.sap.corp/wiki/display/fioritech/Message+Handling) (guidelines)

<a id="usage-implementation-1"></a>

#### Implementation

- [Message Manager](https://ui5.sap.com/#/api/sap.ui.core.message.MessageManager) (SAPUI5 API reference)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/form-field-validation/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/form-field-validation": {"": "page-top", "form-field-validation": "page-top", "usage": "tab-usage", "intro": "usage-intro", "behavior-and-interaction": "usage-behavior-and-interaction", "validation-choreography": "usage-validation-choreography", "focus-out": "usage-focus-out", "when-to-use": "usage-when-to-use", "on-enter": "usage-on-enter", "when-to-use-1": "usage-when-to-use-1", "on-create-or-save": "usage-on-create-or-save", "validation": "usage-validation", "connected-fields": "usage-connected-fields", "empty-fields": "usage-empty-fields", "mandatory-fields": "usage-mandatory-fields", "read-only": "usage-read-only", "error-prevention": "usage-error-prevention", "guidelines": "usage-guidelines", "global-edit-flow": "usage-global-edit-flow", "partial-editing": "usage-partial-editing", "message-popover-control": "usage-message-popover-control", "resources": "usage-resources", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/form-field-validation/usage": {"": "tab-usage", "intro": "usage-intro", "behavior-and-interaction": "usage-behavior-and-interaction", "validation-choreography": "usage-validation-choreography", "focus-out": "usage-focus-out", "when-to-use": "usage-when-to-use", "on-enter": "usage-on-enter", "when-to-use-1": "usage-when-to-use-1", "on-create-or-save": "usage-on-create-or-save", "validation": "usage-validation", "connected-fields": "usage-connected-fields", "empty-fields": "usage-empty-fields", "mandatory-fields": "usage-mandatory-fields", "read-only": "usage-read-only", "error-prevention": "usage-error-prevention", "guidelines": "usage-guidelines", "global-edit-flow": "usage-global-edit-flow", "partial-editing": "usage-partial-editing", "message-popover-control": "usage-message-popover-control", "resources": "usage-resources", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}} -->
