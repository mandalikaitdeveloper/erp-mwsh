# Invisible Message

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/invisible-message)

The invisible message control provides a hidden message that can be used by assistive technologies, such as screen readers.

<a id="page-sapuicoreinvisiblemessage"></a>

#### sap.ui.core.InvisibleMessage

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/invisible-message/usage)

<a id="usage-intro"></a>

## Intro

The invisible message control provides a hidden message that can be used by assistive technologies, such as screen readers. Invisible messages provide information to users when the visible screen content changes dynamically (for example, when a page is refreshed).

<a id="usage-when-to-use"></a>

## When to Use

<a id="usage-use-the-invisible-message-if"></a>

### Use the invisible message if:

- You need to offer accessibility support to communicate dynamic changes on the interface that are visually perceptible.
- You need to provide a message for screen reader users independently of the focus position.

<a id="usage-do-not-use-the-invisible-message-if"></a>

### Do not use the invisible message if:

- You want to provide static and visible, but non-focusable information for users of assistive technologies. Use the [invisible text](invisible-text.md#page-top) instead.
- You want to provide additional information for users of assistive technologies that is not available for sighted users. While you should not discriminate users of assistive technologies, you should also not give them “privileges” .
- You want to hide information. It might still be available for users of assistive technologies.
- You want to hide long texts. The information is probably important enough to be shown! Furthermore, short texts are far more convenient, even for users of assistive technologies.

<a id="usage-examples"></a>

## Examples

The examples below show typical use cases for invisible messages.

information

Invisible messages may also be provided by the framework as an intrinsic part of the control. If no message is provided out of the box, you must create one.

<a id="usage-search"></a>

#### Search

- Indicate when a results list is rendered following a [search](search.md#page-top).
- Indicate the number of hits found.
- Provide a short hint on how to get to the result list.

<a id="usage-navigation-within-dialogs"></a>

#### Navigation within Dialogs

Indicate when the entire content of a dialog changes. Provide accessibility support for [navigation in a dialog](dialog.md#usage-navigation-in-a-dialog).

![Dialog navigation \- List](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/invisible-message/media_18eac0c5b4fddcdd03feeccd307d69481b64d77d3.png?width=750&format=png&optimize=medium)

*Dialog navigation \- List*

![Dialog navigation \- Details](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/invisible-message/media_17ec7c1849fe66c630ae91ae677ba3d21e41b4ae2.png?width=750&format=png&optimize=medium)

*Dialog navigation \- Details*

<a id="usage-saving"></a>

#### Saving

Indicate when the page or a form has been saved in apps with or without [draft handling](../foundations/best-practices/global-patterns/object-handling/draft-handling.md#page-top).

!['Draft saved' indicator](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/invisible-message/media_111d5119f12e268c628845352c2958347f4b063c2.png?width=750&format=png&optimize=medium)

*'Draft saved' indicator*

**Auto-Update**

Use an invisible message to indicate:

- When a page has been refreshed
- When data on the page has been updated automatically
- When an entry in an [input field](input-field.md#page-top) has been corrected automatically

<a id="usage-deletion"></a>

#### Deletion

Provide a success message when an item has been deleted. Refer to the [UI text guidelines for message toasts](message-toast.md).

<a id="usage-dynamic-messaging"></a>

#### Dynamic Messaging

Indicate when a [message strip](message-strip.md#page-top) has appeared automatically and provide its content.

![Information message strip](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/invisible-message/media_152d58ef1258a49da74b75cd59b2ca1c27fbd0c9d.png?width=750&format=png&optimize=medium)

*Information message strip*

<a id="usage-dynamic-change-in-a-control"></a>

#### Dynamic Change in a Control

Indicate when a user action has changed the appearance of a control (for example, if pressing a [button](button.md#page-top) changes the button text or icon tooltip).

![Toggle button with label change](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/invisible-message/media_131ff41548f1b797bb732eb109e622ef72971183d.png?width=750&format=png&optimize=medium)

*Toggle button with label change*

<a id="usage-top-tips"></a>

## Top Tips

- Provide short and meaningful texts.
- Avoid mentioning system or configuration details.

<a id="usage-related-links"></a>

## Related Links

<a id="usage-elements-and-controls"></a>

#### Elements and Controls

- [Invisible Text](invisible-text.md#page-top) (Guidelines)
- [Draft Handling](../foundations/best-practices/global-patterns/object-handling/draft-handling.md#page-top) (guidelines)
- [Message Toast](message-toast.md#page-top) (guidelines)
- [Message Strip](message-strip.md#page-top) (guidelines)

<a id="usage-implementation"></a>

#### Implementation

- [Invisible Message](https://ui5.sap.com/#/entity/sap.ui.core.InvisibleMessage) (SAPUI5 samples)
- [Invisible Message](https://ui5.sap.com/#/api/sap.ui.core.InvisibleMessage) (SAPUI5 API reference)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/invisible-message/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/invisible-message": {"": "page-top", "invisible-message": "page-top", "sapuicoreinvisiblemessage": "page-sapuicoreinvisiblemessage", "usage": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "use-the-invisible-message-if": "usage-use-the-invisible-message-if", "do-not-use-the-invisible-message-if": "usage-do-not-use-the-invisible-message-if", "examples": "usage-examples", "search": "usage-search", "navigation-within-dialogs": "usage-navigation-within-dialogs", "saving": "usage-saving", "deletion": "usage-deletion", "dynamic-messaging": "usage-dynamic-messaging", "dynamic-change-in-a-control": "usage-dynamic-change-in-a-control", "top-tips": "usage-top-tips", "related-links": "usage-related-links", "elements-and-controls": "usage-elements-and-controls", "implementation": "usage-implementation"}, "/design-system/fiori-design-web/v1-154/ui-elements/invisible-message/usage": {"": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "use-the-invisible-message-if": "usage-use-the-invisible-message-if", "do-not-use-the-invisible-message-if": "usage-do-not-use-the-invisible-message-if", "examples": "usage-examples", "search": "usage-search", "navigation-within-dialogs": "usage-navigation-within-dialogs", "saving": "usage-saving", "deletion": "usage-deletion", "dynamic-messaging": "usage-dynamic-messaging", "dynamic-change-in-a-control": "usage-dynamic-change-in-a-control", "top-tips": "usage-top-tips", "related-links": "usage-related-links", "elements-and-controls": "usage-elements-and-controls", "implementation": "usage-implementation"}} -->
