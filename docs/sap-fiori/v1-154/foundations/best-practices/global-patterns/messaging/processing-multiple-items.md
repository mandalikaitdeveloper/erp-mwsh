# Message Handling – Processing Multiple Items

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/messaging/processing-multiple-items)

<a id="page-intro"></a>

## Intro

When a user selects multiple items from a table, it might not be possible to process all of the items at once.

Users therefore need clear and user-friendly information on:

- The actions available for the selected items
- Any issues that prevent items from being processed
- Whether or not an action was successful for all items

<a id="page-scenarios-for-processing-results"></a>

##### Scenarios for Processing Results

This guideline outlines the message patterns and recommended message texts for the following scenarios:

- [Success](processing-multiple-items.md#page-success): All items were processed successfully
- [Failure](processing-multiple-items.md#page-failure-cases): No items can be processed / were processed
- [Partial Processing](../../../../ui-elements/message-toast.md): Only some items can be processed. Others can’t be processed or require manual validation.

<a id="page-enablingdisabling-actions"></a>

#### Enabling/Disabling Actions

guideline

Enable an action that:

- Always works, regardless of whether or not items are selected
- Can be applied to at least one of the selected items

Disable an action that:

- Can’t be applied to any of the selected items
- Doesn’t correspond to the number of selected items. For example, disable *Compare* if only one item is selected

For more details, see [UI Element States](../../ui-elements/ui-element-states.md#page-top).

After the action is applied, keep the items selected.

<a id="page-success"></a>

## Success

When all items were processed successfully, show a [message toast](../../../../ui-elements/message-toast.md#page-top).

\<div\> \<div\>Message Toast\</div\> \</div\> \<div\> \<div\>\<strong\>Text\</strong\>\</div\> \<div\>\<em\>\<number of items\> \<item name\> were \<action\>.\</em\>\</div\> \</div\>

![Message toast](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/messaging/media_1f814c060f04e00e414ce785987d3ef3a347b4c32.png?width=750&format=png&optimize=medium)

*Message toast*

<a id="page-failure-cases"></a>

## Failure Cases

<a id="page-no-items-can-be-processed"></a>

### No items can be processed

When no items can be processed, disable the action button.

For example, if all the selected items are locked, disable the *Edit* button.

To help users understand why the action button is disabled, use the [item states](../../ui-elements/ui-element-states.md).

![Disabled edit button](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/messaging/media_1c994665bf90666a579d91b92f6b56546b81b79f5.png?width=750&format=png&optimize=medium)

*Disabled edit button*

<a id="page-no-items-were-processed"></a>

### No items were processed

When no items were processed, show a [message view](../../../../ui-elements/message-view.md#page-top) in a dialog.

\<div\> \<div\>\<strong\>Message View\</strong\>\</div\> \</div\> \<div\> \<div\>\<strong\>Header\</strong\>\</div\> \<div\>\<strong\>\<em\>Summary\</em\>\</strong\>\</div\> \</div\> \<div\> \<div\>\<strong\>First List Item\</strong\>\</div\> \<div\>\<em\>No \<item names\> were \<action\>.\</em\>\</div\> \</div\> \<div\> \<div\>\<strong\>Next List Items\</strong\>\</div\> \<div\>Specific messages for each unprocessed item.\</div\> \</div\> \<div\> \<div\>\<strong\>Button\</strong\>\</div\> \<div\>\<em\>Close\</em\>\</div\> \</div\>

![Message view with errors only](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/messaging/media_111766c72a18a6fef2e5c5666670c6a0d6b34425d.png?width=750&format=png&optimize=medium)

*Message view with errors only*

<a id="page-partial-processing"></a>

## Partial Processing

<a id="page-backend-issues"></a>

### Backend issues

When one or more of the selected items were processed successfully and one or more were not, due to backend issues, show a message view in a dialog.

\<div\> \<div\>\<strong\>Message View\</strong\>\</div\> \</div\> \<div\> \<div\>\<strong\>Header\</strong\>\</div\> \<div\>\<strong\>\<em\>Summary\</em\>\</strong\>\</div\> \</div\> \<div\> \<div\>\<strong\>First List Item\</strong\>\</div\> \<div\>Success Message \<em\>\<number of successful items\> of \<total number of items\> \<item name\> were \<action\>.\</em\>\</div\> \</div\> \<div\> \<div\>\<strong\>Next List Items\</strong\>\</div\> \<div\> \<ul\> \<li\>Specific error messages for unprocessed items\</li\> \<li\>Specific warning messages for processed items\</li\> \</ul\> \</div\> \</div\> \<div\> \<div\>\<strong\>Button\</strong\>\</div\> \<div\>\<em\>Close\</em\>\</div\> \</div\>

![Message view with a mix of success, error, and warnings messages](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/messaging/media_1e65207b6ba3f1d3e4572301a9a6d8b9e70761c5a.png?width=750&format=png&optimize=medium)

*Message view with a mix of success, error, and warnings messages*

<a id="page-one-or-more-items-cant-be-processed"></a>

### One or more items can’t be processed

1. Before processing, a warning message asks users whether they want to apply the action to **remaining** items.
2. After user confirmation the resulting message depends on the processing results:

   - A [message toast](processing-multiple-items.md#page-success) for successful processing
   - A message view for when backend errors occurred during the processing

![Messaging sequence for items that can't be processed](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/messaging/media_1b110eaae4bda941b1a544696eff078c3e2e505f2.png?width=750&format=png&optimize=medium)

*Messaging sequence for items that can't be processed*

<a id="page-before-processing"></a>

#### Before Processing

If the action cannot be applied to one or more items, a warning message asks the users whether they want to apply the action to the other items.

\<div\> \<div\>\<strong\>Warning Message Box\</strong\>\</div\> \</div\> \<div\> \<div\>\<strong\>Message Text\</strong\>\</div\> \<div\> \<p\>\<em\>\<number of items ineligible for the action\> of \<total number of items\> \<item name\> can’t be \<action\>.\</em\>\</p\> \<p\>\<em\>Do you still want to \<action\> the remaining \<number of editable items\> \<item name\>?\</em\>\</p\> \</div\> \</div\> \<div\> \<div\>\<strong\>Message Details\</strong\>\</div\> \<div\> \<p\>\<strong\>\<em\>Possible Causes\</em\>\</strong\>\</p\> \<p\>Selected \<item names\> are excluded if:\</p\> \<ul\> \<li\>\<em\>Somebody is working on the \<item name\> (a draft exists, or changes haven’t been saved).\</em\>\</li\> \<li\>\<em\>\<action\> is not allowed on the \<item name\>.\</em\>\</li\> \</ul\> \</div\> \</div\> \<div\> \<div\>\<strong\>Buttons\</strong\>\</div\> \<div\>\<em\>\<Primary action\>, Cancel\</em\>\</div\> \</div\>

<a id="page-after-user-confirmation"></a>

#### After User Confirmation

After the users confirm the primary action for the remaining items the resulting message depends on the processing results:

- When all the **remaining** items were successfully processed, a [message toast](processing-multiple-items.md) is displayed.
- When one or more backend errors occurred during the processing, a *Summary* message view in a dialog is displayed. It includes:

  1. Successfully processed items
  2. The backend error or errors
  3. An information message for each item excluded from the processing

Information message text: *The \<item name\> can’t be \<action\>*

![Summary with backend errors and information messages for items excluded from processing](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/messaging/media_154c2f228572f9aa54801352ab1675a03d4c6badf.png?width=750&format=png&optimize=medium)

*Summary with backend errors and information messages for items excluded from processing*

<a id="page-processing-is-blocked-by-items-that-require-manual-validation"></a>

### Processing is blocked by items that require manual validation

Some warnings for individual items may require a user decision before processing can continue:

- Case 1: Just one warning. The user can ignore the warning and process the item, or skip the item.
- Case 2: More than one warning. The user can ignore the warnings and process all the items, or skip all the affected items. Processing is only interrupted once.

<a id="page-case-1-one-item"></a>

#### Case 1: One Item

When one item requires manual validation, show a warning message box with actions to:

- Validate and process the item
- Skip the item: When the users skip the item, in the message view in a dialog, show an information message for the skipped item in the message view.

\<div\> \<div\>Warning Message Box\</div\> \</div\> \<div\> \<div\>\<strong\>Body Text\</strong\>\</div\> \<div\> \<p\>\<em\>\<item name\> \<item ID\>: \<message description\>\</em\>\</p\> \<p\>\<em\>You can \<action\> this \<item name\> anyway, or skip it for now.\</em\>\</p\> \</div\> \</div\> \<div\> \<div\>\<strong\>Show Details\</strong\>\</div\> \<div\>Optional\</div\> \</div\> \<div\> \<div\>\<strong\>Buttons\</strong\>\</div\> \<div\>\<em\>\<Primary action\>, Skip\</em\>\</div\> \</div\>

For the skipped item, in the [*Summary* message view](processing-multiple-items.md#page-backend-issues), add an information message text below the other (success, error, and warning) items.

\<div\> \<div\>Message View\</div\> \</div\> \<div\> \<div\>\<strong\>Information Message Text\</strong\>\</div\> \<div\>\<em\>The \<item name\> was skipped and not \<action\>.\</em\>\</div\> \</div\>

![Manual validation flow for one item (message box)](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/messaging/media_1707bce2c968c07a0410073cda7c7af1982a99d5c.png?width=750&format=png&optimize=medium)

*Manual validation flow for one item (message box)*

<a id="page-case-2-more-than-one"></a>

#### Case 2: More than One

When more than one item requires manual validation, show a warning message box with actions to:

- Validate and process the items
- Skip the items: When the users skip the items, in the message view in a dialog, show an information message for each skipped item.

\<div\> \<div\>Warning Message View\</div\> \</div\> \<div\> \<div\>\<strong\>Header\</strong\>\</div\> \<div\>\<strong\>\<em\>Warning\</em\>\</strong\>\</div\> \</div\> \<div\> \<div\>\<strong\>Body Text\</strong\>\</div\> \<div\> \<p\>\<em\>Warnings exist for some of the selected \<item name, plural\>.\</em\>\</p\> \<p\>\<em\>You can choose “\<primary action\>” to ignore the warnings, or skip these \<item name, plural\> for now.\</em\>\</p\> \</div\> \</div\> \<div\> \<div\>\<strong\>Buttons\</strong\>\</div\> \<div\>\<em\>\<Primary action\>, Skip\</em\>\</div\> \</div\>

For each skipped item, in the [*Summary* message view](../../../../ui-elements/message-toast.md), add an information message text below the other (success, error, and warning) items.

\<div\> \<div\>Message View\</div\> \</div\> \<div\> \<div\>\<strong\>Information Message Text\</strong\>\</div\> \<div\>\<em\>The \<item name\> was skipped and not \<action\>.\</em\>\</div\> \</div\>

![Manual validation flow for several items (message view)](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/messaging/media_1e6c9f27b5753bc9a0f86bea756099354706a81b7.png?width=750&format=png&optimize=medium)

*Manual validation flow for several items (message view)*

<a id="page-action-on-multiple-items-with-field-issues-in-edit-mode"></a>

### Action on multiple items with field issues in edit mode

Triggering a mass action can reveal field issues because the mass action also triggers field validation.

List the field related messages among other messages in the summary message view dialog.

Once the dialog is closed, the message popover appears, with a list of only the field issues.

![Action on multiple items with field errors in edit mode](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/messaging/media_1b3ecc5e6ab8c0b1e5846225aed2ce5ce9a0ff36d.png?width=750&format=png&optimize=medium)

*Action on multiple items with field errors in edit mode*

<a id="page-related-links"></a>

## Related Links

<a id="page-elements-and-controls-1"></a>

#### Elements and Controls

- [Message Box](../../../../ui-elements/message-box.md#page-top) (guidelines)
- [Message Popover](../../../../ui-elements/message-popover.md#page-top) (guidelines)
- [Message view](../../../../ui-elements/message-view.md#page-top) (guidelines)
- [Message Toast](../../../../ui-elements/message-toast.md#page-top) (guidelines)

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/messaging/processing-multiple-items": {"": "page-top", "message-handling--processing-multiple-items": "page-top", "intro": "page-intro", "scenarios-for-processing-results": "page-scenarios-for-processing-results", "enablingdisabling-actions": "page-enablingdisabling-actions", "success": "page-success", "failure-cases": "page-failure-cases", "no-items-can-be-processed": "page-no-items-can-be-processed", "no-items-were-processed": "page-no-items-were-processed", "partial-processing": "page-partial-processing", "backend-issues": "page-backend-issues", "one-or-more-items-cant-be-processed": "page-one-or-more-items-cant-be-processed", "before-processing": "page-before-processing", "after-user-confirmation": "page-after-user-confirmation", "processing-is-blocked-by-items-that-require-manual-validation": "page-processing-is-blocked-by-items-that-require-manual-validation", "case-1-one-item": "page-case-1-one-item", "case-2-more-than-one": "page-case-2-more-than-one", "action-on-multiple-items-with-field-issues-in-edit-mode": "page-action-on-multiple-items-with-field-issues-in-edit-mode", "related-links": "page-related-links", "elements-and-controls-1": "page-elements-and-controls-1"}} -->
