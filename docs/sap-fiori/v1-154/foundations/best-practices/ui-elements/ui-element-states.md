# UI Element States

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/ui-element-states)

<a id="page-overview"></a>

## Overview

Using the correct state or combination of states for a UI element helps users to recognize possible options and see where they need to take action.

Depending on the UI element, different types of state are supported:

- Control states
- Value states
- Visual states
- Additional states

The table shows the possible states for each type.

\<div\> \<div\>Control States\</div\> \<div\>Value States\</div\> \<div\>Visual States\</div\> \<div\>Additional States\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fv1-124%2Ffoundations%2Fbest-practices%2Fui-elements%2Fui-element-states%23enabled"\>Enabled\</a\>\<br\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fv1-124%2Ffoundations%2Fbest-practices%2Fui-elements%2Fui-element-states%23disabled"\>Disabled\</a\>\<br\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fv1-124%2Ffoundations%2Fbest-practices%2Fui-elements%2Fui-element-states%23hidden"\>Hidden\</a\>\<br\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fv1-124%2Ffoundations%2Fbest-practices%2Fui-elements%2Fui-element-states%23read-only"\>Read only\</a\>\<br\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fv1-124%2Ffoundations%2Fbest-practices%2Fui-elements%2Fui-element-states%23display-only"\>Display only\</a\>\<br\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fv1-124%2Ffoundations%2Fbest-practices%2Fui-elements%2Fui-element-states%23value-help-only"\>Value help only\</a\>\</div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fv1-124%2Ffoundations%2Fbest-practices%2Fui-elements%2Fui-element-states%23none"\>None\</a\>\<br\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fv1-124%2Ffoundations%2Fbest-practices%2Fui-elements%2Fui-element-states%23error"\>Error\</a\>\<br\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fv1-124%2Ffoundations%2Fbest-practices%2Fui-elements%2Fui-element-states%23warning"\>Warning\</a\>\<br\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fv1-124%2Ffoundations%2Fbest-practices%2Fui-elements%2Fui-element-states%23success"\>Success\</a\>\<br\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fv1-124%2Ffoundations%2Fbest-practices%2Fui-elements%2Fui-element-states%23information"\>Information\</a\>\</div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fv1-124%2Ffoundations%2Fbest-practices%2Fui-elements%2Fui-element-states%23regular"\>Regular\</a\>\<br\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fv1-124%2Ffoundations%2Fbest-practices%2Fui-elements%2Fui-element-states%23hovered"\>Hovered\</a\>\<br\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fv1-124%2Ffoundations%2Fbest-practices%2Fui-elements%2Fui-element-states%23pressed"\>Pressed\</a\>\</div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fv1-124%2Ffoundations%2Fbest-practices%2Fui-elements%2Fui-element-states%23focused"\>Focused\</a\>\<br\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fv1-124%2Ffoundations%2Fbest-practices%2Fui-elements%2Fui-element-states%23selected"\>Selected\</a\>\<br\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fv1-124%2Ffoundations%2Fbest-practices%2Fui-elements%2Fui-element-states%23required"\>Required\</a\>\</div\> \</div\>

*Overview of UI element states*

<a id="page-control-states"></a>

## Control States

A UI element can have only one control state at any given time.

<a id="page-enabled"></a>

### Enabled

“Enabled” is the default state for all UI elements. The UI element is focusable, visible, and – if applicable – editable. The value of the UI element is easy to recognize.

hint

To achieve the enabled state for input controls, set the “editable” property to “true”.

![Enabled button](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/media_1380d05378bd5264023e6fc84e6076138ccf9a380.png?width=750&format=png&optimize=medium)

*Enabled button*

![Enabled checkbox](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/media_1710586a74d0591747f163e4bcffc37a87c0ba8c1.png?width=750&format=png&optimize=medium)

*Enabled checkbox*

![Enabled input field](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/media_19364edcbaff111ac8ce5a5278ad540236452b9d4.png?width=750&format=png&optimize=medium)

*Enabled input field*

<a id="page-use-the-enabled-state-if"></a>

#### Use the “enabled” state if:

- A UI element can currently be used.
- A UI element cannot currently be used, but disabling it is not an option because users might not know how to enable it. In this case, keep the UI element enabled and provide a message if it is used incorrectly.\
  *Example*: Enable a [button](../../../ui-elements/button.md#page-top) even if the corresponding action can only be performed if a setting is made on another [page](../../../page-types/page-layouts/dynamic-page-layout.md#page-top) or in a completely different subsection on the same [page](../../../page-types/floorplans/object-page.md#page-top).
- A UI element is a [finalizing action](../global-patterns/action-placement.md#page-top), such as *Save*, *Accept*, *OK*, or *Cancel*. Finalizing actions are placed on the [footer toolbar](../../../ui-elements/footer-toolbar.md#page-top) of a [page](../../../page-types/page-layouts/dynamic-page-layout.md#page-top) or [dialog](../../../ui-elements/dialog.md#page-top).
- A [button](../../../ui-elements/button.md#page-top) on a [table toolbar](../../../ui-elements/table-bar.md#page-top) does not depend on items in the table being selected.\
  *Examples: Column Settings*, *Sort*, *Filter*, *Full Screen*, *Add*
- A [button](../../../ui-elements/button.md#page-top) on a [table toolbar](../../../ui-elements/table-bar.md#page-top) depends on items in the table being selected, and one or more of the items currently selected fulfills the requirements for enabling the [button](../../../ui-elements/button.md#page-top).\
  *Example:* Enable *Delete* on a table toolbar even if the user can delete only some of the items in the current selection.
- An action is [global](../global-patterns/action-placement.md), such as *Share* or *Print*.

<a id="page-do-not-use-the-enabled-state-if"></a>

#### Do not use the “enabled” state if:

- A UI element cannot currently be used and it would be obvious how enable it. Disable it instead.
- A UI element cannot be used at all. Hide it instead.
- A [button](../../../ui-elements/button.md#page-top) on a [table toolbar](../../../ui-elements/table-bar.md#page-top) depends on items in the table being selected, and none of the items currently selected fulfills the requirements for enabling the [button](../../../ui-elements/button.md#page-top). Disable the button instead.

For more information on enabling actions in a table toolbar, see: [Enabling/Disabling Actions](../global-patterns/messaging/processing-multiple-items.md#page-enablingdisabling-actions).

<a id="page-disabled"></a>

### Disabled

Disabled UI elements are visible, but not focusable or editable. Depending on the theme, the value of the UI element might not be recognizable.

![Disabled button](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/media_150d297d1ee76cdc4009d47379c805a8af4a9be75.png?width=750&format=png&optimize=medium)

*Disabled button*

![Disabled checkbox](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/media_17d3cd8a58d1857debd684dc31a6e615898120441.png?width=750&format=png&optimize=medium)

*Disabled checkbox*

![Disabled input field](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/media_120fef07d2c787e919dc9f5c4b6cf2c5ea795fd94.png?width=750&format=png&optimize=medium)

*Disabled input field*

<a id="page-use-the-disabled-state-if"></a>

#### Use the “disabled” state if:

- A UI element cannot currently be used, and it is obvious how enable it.\
  *Example:*\
  The user must click a checkbox to add a value in an input field. The input field is placed directly next to or directly below the corresponding checkbox. Disable the input field if the checkbox is not selected, and enable it as soon as the checkbox is selected.
- A [button](../../../ui-elements/button.md#page-top) on a [table toolbar](../../../ui-elements/table-bar.md#page-top) depends on items in the table being selected, and the current selection does not include suitable items.\
  *Examples:*
- Disable *Copy* if nothing is selected.
- Disable *Compare* if fewer than two suitable items are selected.
- Disable *Delete* if nothing is selected or if the current selection contains only items that cannot be deleted, such as locked items.

<a id="page-do-not-use-the-disabled-state-if"></a>

#### Do not use the “disabled” state if:

- The user can never enable the UI element. Hide it instead.
- It would not be clear why a UI element is disabled. In this case, keep the UI element enabled and provide a message if it is used incorrectly.
- The input value of a UI element is relevant, and taken into account if a [finalizing action](../global-patterns/action-placement.md#page-top) is triggered. In this case, users must also be able to read the value. Use the read-only state instead.

Never disable the checkboxes that are used to select items in a table or list. If an action can’t be executed for some of the selected items, keep the checkbox enabled and display an appropriate message when the action is triggered.

For more information on disabling actions in a table toolbar, see: [Enabling/Disabling Actions](../global-patterns/messaging/processing-multiple-items.md#page-enablingdisabling-actions).

<a id="page-hidden"></a>

### Hidden

Hidden UI elements are not visible, not focusable, and not editable. The UI element doesn’t take up any space. If a UI element is hidden at runtime, the freed space is used by subsequent UI elements.

<a id="page-use-the-hidden-state-if"></a>

#### Use the “hidden” state if:

- A UI element can never be used (for example, because the role or group assigned to the user doesn’t include the necessary authorization).
- Hiding the UI element is a meaningful form of responsive behavior.\
  *Example:* A column of a [table](../../../ui-elements/responsive-table.md#page-top) is not needed on phones.
- A UI element is not available in the current mode.\
  *Example:* [Buttons](../../../ui-elements/button.md#page-top) that are only available in [edit mode](../global-patterns/object-handling/manage-objects.md#page-top) should be hidden in display mode.
- A UI element is not available for the current state.\
  *Examples:*
- Hide *Delete* on a [page](../../../page-types/page-layouts/dynamic-page-layout.md#page-top) in an undeletable state, such as “sent”.
- Hide *Delete* as a [line-item action](../../../ui-elements/responsive-table.md#page-top) for an undeletable item.
- Parts of the UI are changed based on a setting.\
  *Example:* When changing the setting, hide UI elements that are not available for the new setting.

**Do not use the “hidden” state if:**

- A UI element cannot currently be used, but can be enabled by user actions.\
  *Examples:*

  - A selection does not contain deletable items. In this case, disable *Delete*.
  - A [table](tables/table-overview.md#page-top) was filtered down and currently doesn’t contain deletable items. In this case, disable *Delete*.

information

Actions can also be hidden by key users (for example, through runtime authoring).

<a id="page-read-only"></a>

### Read Only

Read-only UI elements are displayed in [edit mode](../global-patterns/object-handling/manage-objects.md#page-top), but are currently not editable. The UI element is visible and focusable. The value can be recognized and selected, but not changed.

![Read-only checkbox](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/media_1ce98f43c72aaf8ec52b14e08d98e7dfa6e93ce44.png?width=750&format=png&optimize=medium)

*Read-only checkbox*

![Read-only input field](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/media_11efd9cc2ceae3c8d7b31801157914a3642509e79.png?width=750&format=png&optimize=medium)

*Read-only input field*

<a id="page-use-the-read-only-state-if"></a>

#### Use the “read only” state if:

- A [page](../../../page-types/page-layouts/dynamic-page-layout.md#page-top) or a part of it is in [edit mode](../global-patterns/object-handling/manage-objects.md#page-top), and

  - a UI element is currently not editable or changeable.
  - an input value is relevant and needs to be taken into account when triggering a [finalizing action](../global-patterns/action-placement.md#page-top).
  - an input value must be readable.

<a id="page-do-not-use-the-read-only-state-if"></a>

#### Do not use the “read only” state if:

- A UI element can never become editable. Use alternatives instead (such as [text](../../../ui-elements/text.md#page-top) or display only).
- A [page](../../../page-types/page-layouts/dynamic-page-layout.md#page-top) or part of it is in display mode. Use alternatives instead (such as [text](../../../ui-elements/text.md#page-top) or display only).

<a id="page-display-only"></a>

### Display Only

The display-only state is used for two cases:

- A UI element is used in [display mode](../global-patterns/object-handling/manage-objects.md#page-top).
- A UI element is displayed in [edit mode](../global-patterns/object-handling/manage-objects.md#page-top), but is never editable.

The visualization of display-only UI elements is optimized for reading. The type of UI element does not necessarily need to be recognized. The UI element is not focusable (exception: [links](../../../ui-elements/link.md#page-top)), and not editable. Its value is recognizable and shown in full (not truncated). The UI element might also be displayed in a “compressed” format, where the information is displayed differently to the read-only or editable state.

hint

The display-only state is available for only a few UI elements. For most UI elements, you can achieve the same result by replacing them with display elements, such as text.

![Display-only checkbox](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/media_1c069b4e2f029b60831040b9231aea5072a676da5.png?width=750&format=png&optimize=medium)

*Display-only checkbox*

<a id="page-use-the-display-only-state-if"></a>

#### Use the “display only” state if:

- A page or part of it is in [display mode](../global-patterns/object-handling/manage-objects.md#page-top).
- An input value is relevant and needs to be taken into account (for example, it is sent on *Submit*)
- A [page](../../../page-types/page-layouts/dynamic-page-layout.md#page-top) or part of it is in [edit mode](../global-patterns/object-handling/manage-objects.md#page-top), and a UI element is never editable (for example, a UI element displaying a generated ID).
- A link cannot be accessed by the user but the link text contains valuable information.\
  *Example:* A link to a sales order object page shows the sales order number as link text. If the user doesn’t have access to the object page, show the sales order number as plain text.

<a id="page-do-not-use-the-display-only-state-if"></a>

#### Do not use the “display only” state if:

- A [page](../../../page-types/page-layouts/dynamic-page-layout.md#page-top) or part of it is [editable](../global-patterns/object-handling/manage-objects.md#page-top) and a UI element is currently not editable. Use the read-only state instead.
- A link cannot be accessed by the user and the link text doesn’t contain valuable information. Hide the link instead.\
  *Example:* A link to a fact sheet shows the link text *Fact Sheet* (or *Details*). If the user is not authorized to open the fact sheet, do not show the link at all.

<a id="page-value-help-only"></a>

### Value Help Only

If the control state is “value help only”, the UI element is displayed in [edit mode](../global-patterns/object-handling/manage-objects.md#page-top), and is visible and focusable. The value of the UI element is recognizable. The value can be changed, but only with a [value help dialog](../../../ui-elements/value-help-dialog.md#page-top).

This state is only available for certain user input elements.

![Value-help-only input field](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/media_1ff620abdaeb9f50f6e793713a6626813ac036bcb.png?width=750&format=png&optimize=medium)

*Value-help-only input field*

<a id="page-use-the-value-help-only-state-if"></a>

#### Use the “value help only” state if:

- A UI element can currently be used.
- User input is limited to specific values, and you don’t want to let users type in values directly.

<a id="page-do-not-use-the-value-help-only-state-if"></a>

#### Do not use the “value help only” state if:

- You want to allow free text entry.
- User input should be limited to specific values, but typing them is faster and more efficient. In this case, work with [selects](../../../ui-elements/select.md#page-top), [combo boxes](../../../ui-elements/combo-box.md#page-top), or [input fields](../../../ui-elements/input-field.md#page-top) with suggestions and validation to limit the user input to the permitted values.
- The surrounding page (or part of it) is in display mode.

<a id="page-value-states"></a>

## Value States

Value states are only available for user input elements. A UI element can have only one value state at any given time. The value states make use of the semantic colors. For more information, see [How to Use Semantic Colors](https://www.sap.com/design-system/fiori-design-web/foundations/visual/how-to-use-semantic-colors).

<a id="page-none"></a>

### None

“None” (same as “Regular”) is the default state. It means that no value state is applied. Do not change the value state unless you have a reason to do so.

![Input field without value state](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/media_19364edcbaff111ac8ce5a5278ad540236452b9d4.png?width=750&format=png&optimize=medium)

*Input field without value state*

<a id="page-use-the-none-state-if"></a>

#### Use the “none” state if:

- There is no reason to use another value state.
- The user input has not yet been validated.
- Validation of the user input was successful, without any issues.
- A [message](../global-patterns/messaging/messaging.md#page-top) contains non-critical, additional information for users.

<a id="page-do-not-use-the-none-state-if"></a>

#### Do not use the “none” state if:

- User input was validated and a problem occurred. Depending on the severity, use the warning or error state instead.
- A [message](../global-patterns/messaging/messaging.md#page-top) contains information about a warning or error.

<a id="page-error"></a>

### Error

The error state marks a UI element if a validation fails with an error. Errors prevent users from continuing their work.

![Checkbox with error](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/media_15dc2bd67dcce690968cc8f1903fc0f9593d708cd.png?width=750&format=png&optimize=medium)

*Checkbox with error*

![Input field with error](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/media_142d17bb5600a831e6aeeb1809c12fee5dd429af9.png?width=750&format=png&optimize=medium)

*Input field with error*

<a id="page-use-the-error-state-if"></a>

#### Use the “error state” if:

- Users need to be prevented from finalizing the current [mode](../global-patterns/object-handling/manage-parts-of-an-object.md#page-top) or [page](../../../page-types/page-layouts/dynamic-page-layout.md#page-top).
- User input failed a validation, and the problem must be fixed before the user can continue.
- A [message](../global-patterns/messaging/messaging.md#page-top) contains information about an error.

<a id="page-do-not-use-the-error-state-if"></a>

#### Do not use the “error” state if:

- User input was validated successfully. Do not apply a value state at all.
- User input was validated and only minor problems occurred. Users can still finalize the current [mode](../global-patterns/object-handling/manage-simple-objects.md#page-top) or [page](../../../page-types/page-layouts/dynamic-page-layout.md#page-top). Use the warning state instead.
- The surrounding page (or part of it) is in display mode.

<a id="page-warning"></a>

### Warning

The warning state marks a UI element if a validation identifies a minor problem. Users can carry on working, but might run into an error later on.

hint

In UI5, the warning state is called “Critical”.

![Checkbox with warning](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/media_1b039501ea1d51cf80ad14852ec71538f4df61853.png?width=750&format=png&optimize=medium)

*Checkbox with warning*

![Input field with warning](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/media_1714579a719a1eaa8a9b7bb4a04797e7de10abb28.png?width=750&format=png&optimize=medium)

*Input field with warning*

<a id="page-use-the-warning-state-if"></a>

#### Use the “warning” state if:

- The current [mode](../global-patterns/object-handling/manage-objects.md#page-top) or [page](../../../page-types/page-layouts/dynamic-page-layout.md#page-top) can be finalized, but doing so might lead to an error later on.
- User input was validated and a minor problem occurred. It is possible to continue without fixing the problem, but doing so might lead to an error later on.
- A message contains information about a warning.

<a id="page-do-not-use-the-warning-state-if"></a>

#### Do not use the “warning” state if:

- User input was validated successfully. Do not apply a value state at all.
- User input was validated and a major problem occurred. Users must fix the problem before finalizing the current [mode](../global-patterns/object-handling/manage-objects.md#page-top) or [page](../../../page-types/page-layouts/dynamic-page-layout.md#page-top). Use the error state instead.
- The surrounding page (or part of it) is in display mode.

<a id="page-success"></a>

### Success

The success state marks a UI element if a validation succeeded without errors or warnings.

![Input field \- Success state](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/media_174728915add9f0ea42a7f2597b86282e058b97cb.png?width=750&format=png&optimize=medium)

*Input field \- Success state*

<a id="page-use-the-success-state-if"></a>

#### Use the “success” state if:

- A [message](../global-patterns/messaging/messaging.md#page-top) contains information about a process that was finalized without any issues. Users will need this information later on (for example, values that need to be copied to another app).

<a id="page-do-not-use-the-success-state-if"></a>

#### Do not use the “success” state if:

- A process was finalized successfully and a short notification is enough. In this case, use a message toast instead.
- The surrounding page (or part of it) is in display mode.

<a id="page-information"></a>

### Information

The information state marks a UI element to draw attention to the information it provides.

![Input field \- Information state](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/media_1e7e40704a3dae63032d66fde630c84618dd7cb2e.png?width=750&format=png&optimize=medium)

*Input field \- Information state*

<a id="page-use-the-information-state-if"></a>

#### Use the “information” state if:

- You want to draw attention to a control, such as highlighting [intelligent](../../ai-and-joule-design/overview/designing-intelligent-systems.md#page-top) [recommendations](../../ai-and-joule-design/guidelines/recommendations.md#page-top).

<a id="page-do-not-use-the-information-state-if"></a>

#### Do not use the “information” state if:

- The surrounding page (or part of it) is in display mode.
- User input was validated successfully. Do not apply a value state at all.
- User input was validated and a major problem occurred. Users must fix the problem before finalizing the current [mode](../global-patterns/object-handling/manage-objects.md#page-top) or [page](../../../page-types/page-layouts/dynamic-page-layout.md#page-top). Use the error state instead.

<a id="page-visual-states"></a>

## Visual States

Visual states are handled by the corresponding UI element directly. A UI element can have only one visual state at any given time.

<a id="page-regular"></a>

### Regular

A UI element is shown in the regular visual state if the user is not interacting with it.

![Regular button](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/media_1380d05378bd5264023e6fc84e6076138ccf9a380.png?width=750&format=png&optimize=medium)

*Regular button*

![Regular checkbox](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/media_1710586a74d0591747f163e4bcffc37a87c0ba8c1.png?width=750&format=png&optimize=medium)

*Regular checkbox*

![Regular input field](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/media_19364edcbaff111ac8ce5a5278ad540236452b9d4.png?width=750&format=png&optimize=medium)

*Regular input field*

<a id="page-hovered"></a>

### Hovered

The hovered state shows that the cursor of a pointing device (such as a mouse or pen) is currently placed on a UI element that is in an enabled, read-only, or value-help-only state.

The hovered state is not available if the UI element is used with keyboard and touch devices.

![Button in hovered state](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/media_15dd9bedcbf2ec67f1466b637e45af80ab68471fd.png?width=750&format=png&optimize=medium)

*Button in hovered state*

![Checkbox in hovered state](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/media_1d70762c1e0377d67d77fbcc4cd9b5b7abe1eef75.png?width=750&format=png&optimize=medium)

*Checkbox in hovered state*

<a id="page-do-not-use-the-hovered-state-if"></a>

#### Do not use the “hovered” state if:

- You need to provide additional information for a UI element. The hovered state is only available for some interaction devices. When using other devices, the information gets lost.

<a id="page-pressed"></a>

### Pressed

The pressed state is displayed when a UI element is activated or remains in an activated state (“toggled”). A UI element is activated if a user clicks it.

![Pressed button](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/media_16cb573a724ab0796bbb7ab657e90390cc5d6adf0.png?width=750&format=png&optimize=medium)

*Pressed button*

<a id="page-additional-states"></a>

## Additional States

<a id="page-focused"></a>

### Focused

The focus determines which UI element receives the user input when the user input itself does not supply positioning information (for example, keyboard input).

Only one UI element can have the focus at any given time.

The focus is changed by activating another UI element with an input device that provides positioning information (mouse, pen, touch). Clicking an area without a focusable UI element removes the focus until another UI element gets the focus through a user interaction.

With a keyboard, the focus is changed as follows:

\<div\> \<div\>Key(s)\</div\> \<div\>Change in Focus\</div\> \</div\> \<div\> \<div\>\<strong\>Tab\</strong\>\</div\> \<div\>Move forward\</div\> \</div\> \<div\> \<div\>\<strong\>Shift\+Tab\</strong\>\</div\> \<div\>Move backward\</div\> \</div\> \<div\> \<div\>\<strong\>F6\</strong\>\</div\> \<div\>Move the focus forward to the first element of the next group.\</div\> \</div\> \<div\> \<div\>\<strong\>Shift\+F6\</strong\>\</div\> \<div\>Move the focus backward to the first element of the previous group.\</div\> \</div\> \<div\> \<div\>\<strong\>Arrow keys\</strong\>\</div\> \<div\>Move the focus between items (for example, within \<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Flist-overview%2F"\>lists\</a\>, \<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Ffoundations%2Fbest-practices%2Fui-elements%2Ftables%2Ftable-overview"\>tables\</a\>, \<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Fplanning-calendar%2F"\>calendars\</a\>, or \<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Fchart%2F"\>charts\</a\>).\</div\> \</div\>

When you move the focus using the keyboard, the newly-focused element does not get activated (“pressed”).

<a id="page-initial-focus-position"></a>

#### Initial Focus Position

When opening a new page, dialog or similar element, make sure that the focus is initially placed at a meaningful element. For example:

- At the first focusable element below the [launchpad shell bar](../../../ui-elements/shell-bar.md#page-top)
- The first editable field
- The first editable field that requires user input

Or in general: The element that is likely to be the first one used.

![Focused button](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/media_111433fdcff60a0049d729025312ce75304103d0f.png?width=750&format=png&optimize=medium)

*Focused button*

![Focused checkbox](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/media_1d0862142b7bf0c447596989fcaf9da4ffa98710a.png?width=750&format=png&optimize=medium)

*Focused checkbox*

![Focused input field](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/media_187b5b8423a4faa61a472a4b6b98e1793eb48f154.png?width=750&format=png&optimize=medium)

*Focused input field*

<a id="page-selected"></a>

### Selected

The “selected” state shows that the UI element is currently selected. This state is only available for selectable controls, such as [checkboxes](../../../ui-elements/checkbox.md#page-top), [radio buttons](../../../ui-elements/radio-button.md#page-top), or [items](tables/table-overview.md#page-top).

hint

Depending on the UI element, the “selected” state could also be named differently (for example, “Checked”).

![Selected checkbox](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/media_1710586a74d0591747f163e4bcffc37a87c0ba8c1.png?width=750&format=png&optimize=medium)

*Selected checkbox*

![Unselected check box](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/media_151630d9720d59bb9a9c2afd3cc084fccec1d4c2c.png?width=750&format=png&optimize=medium)

*Unselected check box*

<a id="page-required"></a>

### Required

The “required” state for a user input element shows that users have to provide an input value. If no value is provided, validation fails.

![Required input field](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/media_11edb6b7914f9e2992a16dbf4b9d1b25a9401dec2.png?width=750&format=png&optimize=medium)

*Required input field*

<a id="page-use-the-required-state-if"></a>

#### Use the “required” state if:

- A UI element must contain user input.

<a id="page-do-not-use-the-required-state-if"></a>

#### Do not use the “required” state if:

- User input is not mandatory.
- The UI element is not intended for user input, such as a [title](../../../ui-elements/title.md#page-top).
- The surrounding page (or part of it) is in [display mode](../global-patterns/object-handling/manage-objects.md#page-top).

<a id="page-guidelines"></a>

## Guidelines

<a id="page-combining-states"></a>

### Combining States

<a id="page-control-states-1"></a>

#### Control States

Use only one control state at any given time. If several control states need to be combined, use the most restrictive state.

List of control states in [edit mode](../global-patterns/object-handling/manage-objects.md#page-top), from the most restrictive to the least restrictive:

- Hidden
- Disabled
- Display only
- Read only
- Value help only
- Enabled

In [display mode](../global-patterns/object-handling/manage-objects.md#page-top), use only the following control states:

- Hidden
- Display only
- Enabled (for display controls only)

<a id="page-visual-states-1"></a>

#### Visual States

Use only one visual state at any given time. If several visual states need to be combined, use the one that requires the most user interaction.

List of visual states, from the most to least user interaction:

- Pressed
- Hovered
- Toggled
- Regular

<a id="page-value-states-1"></a>

#### Value States

Use only one value state at any given time. If several value states need to be combined, use the most severe state.

List of value states, from the most severe to the least severe:

- Error
- Warning
- Success
- Information
- None

<a id="page-combining-different-types-of-state"></a>

### Combining Different Types of State

- Hidden and disabled UI elements cannot be combined with any other state.
- Display-only UI elements can be combined with the pressed state (toggle only) and the selected state.
- Read-only UI elements can be combined with pressed state (toggle only) and with the selected state. In addition, read-only elements can be focused.
- Value-help-only UI elements can be combined with any visual states. In addition, they can be required and focused.
- Enabled UI elements can be combined with any visual state, any value state, and any additional state.

<a id="page-related-links"></a>

## Related Links

<a id="page-elements-and-controls"></a>

#### Elements and Controls

- [How to Use Semantic Colors](https://www.sap.com/design-system/fiori-design-web/foundations/visual/how-to-use-semantic-colors) (guidelines)
- [Input Field](../../../ui-elements/input-field.md#page-top) (guidelines)
- [Message Handling](../global-patterns/messaging/messaging.md#page-top) (guidelines)

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/ui-element-states": {"": "page-top", "ui-element-states": "page-top", "overview": "page-overview", "control-states": "page-control-states", "enabled": "page-enabled", "use-the-enabled-state-if": "page-use-the-enabled-state-if", "do-not-use-the-enabled-state-if": "page-do-not-use-the-enabled-state-if", "disabled": "page-disabled", "use-the-disabled-state-if": "page-use-the-disabled-state-if", "do-not-use-the-disabled-state-if": "page-do-not-use-the-disabled-state-if", "hidden": "page-hidden", "use-the-hidden-state-if": "page-use-the-hidden-state-if", "read-only": "page-read-only", "use-the-read-only-state-if": "page-use-the-read-only-state-if", "do-not-use-the-read-only-state-if": "page-do-not-use-the-read-only-state-if", "display-only": "page-display-only", "use-the-display-only-state-if": "page-use-the-display-only-state-if", "do-not-use-the-display-only-state-if": "page-do-not-use-the-display-only-state-if", "value-help-only": "page-value-help-only", "use-the-value-help-only-state-if": "page-use-the-value-help-only-state-if", "do-not-use-the-value-help-only-state-if": "page-do-not-use-the-value-help-only-state-if", "value-states": "page-value-states", "none": "page-none", "use-the-none-state-if": "page-use-the-none-state-if", "do-not-use-the-none-state-if": "page-do-not-use-the-none-state-if", "error": "page-error", "use-the-error-state-if": "page-use-the-error-state-if", "do-not-use-the-error-state-if": "page-do-not-use-the-error-state-if", "warning": "page-warning", "use-the-warning-state-if": "page-use-the-warning-state-if", "do-not-use-the-warning-state-if": "page-do-not-use-the-warning-state-if", "success": "page-success", "use-the-success-state-if": "page-use-the-success-state-if", "do-not-use-the-success-state-if": "page-do-not-use-the-success-state-if", "information": "page-information", "use-the-information-state-if": "page-use-the-information-state-if", "do-not-use-the-information-state-if": "page-do-not-use-the-information-state-if", "visual-states": "page-visual-states", "regular": "page-regular", "hovered": "page-hovered", "do-not-use-the-hovered-state-if": "page-do-not-use-the-hovered-state-if", "pressed": "page-pressed", "additional-states": "page-additional-states", "focused": "page-focused", "initial-focus-position": "page-initial-focus-position", "selected": "page-selected", "required": "page-required", "use-the-required-state-if": "page-use-the-required-state-if", "do-not-use-the-required-state-if": "page-do-not-use-the-required-state-if", "guidelines": "page-guidelines", "combining-states": "page-combining-states", "control-states-1": "page-control-states-1", "visual-states-1": "page-visual-states-1", "value-states-1": "page-value-states-1", "combining-different-types-of-state": "page-combining-different-types-of-state", "related-links": "page-related-links", "elements-and-controls": "page-elements-and-controls"}} -->
