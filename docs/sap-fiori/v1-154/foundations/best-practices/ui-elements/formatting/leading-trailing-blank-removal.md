# Removing Leading and Trailing White Space

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/formatting/leading-trailing-blank-removal)

<a id="page-how-to-manage-blanks-when-copying-and-pasting-text-into-input-controls"></a>

#### How to manage blanks when copying and pasting text into input controls

<a id="page-intro"></a>

## Intro

This article explains how to manage leading and trailing white space (blanks) when copying and pasting text into input controls (such as [input fields](../../../../ui-elements/input-field.md), [text areas](../../../../ui-elements/text-area.md#page-top), and so on).

Typically, white spaces are not typed manually, but rather appear as a byproduct of copying and pasting content into the input control.

White space can have negative impact to further processing. For example:

- Fields might not be found in an exact search for the visible string.
- It could lead to cluttered text alignment.
- System(s) might distinguish objects “ABC” from “˽ABC” and “ABC˽”, which are visually equal to the user.
- Fields with a fixed string length could risk losing data. For example, an input field with a maximum string length of 10 might receive “˽1234567890” via copying and pasting, but only be able to save “˽123456789” due to length limitations.

In order to avoid such issues, leading and trailing blanks can be automatically removed or trimmed.

![Leading blanks within product IDs](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/formatting/media_1c3891164147b26d35d90c36cd06324f775f90cf3.png?width=750&format=png&optimize=medium)

*Leading blanks within product IDs*

<a id="page-usage"></a>

## Usage

<a id="page-use-field-trimming-if"></a>

### Use field trimming if:

- The leading or trailing white space is not needed for the business process.
- The input fields have uniquely identifying business objects.
- The input fields have a fixed field length.

<a id="page-do-not-use-field-trimming-if"></a>

### Do not use field trimming if:

- The use case explicitly requires leading/trailing white space. For example, for formatted text such as chats, comments, descriptions, source code, or for file names (according to the supported OS behavior).
- For text areas where users would expect leading white space as a formatting tool.

<a id="page-guidelines"></a>

## Guidelines

The system behavior for field trimming should be coherent in all editing applications of a field and in all external interfaces (for example, for importing, system integration, and so on).

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/formatting/leading-trailing-blank-removal": {"": "page-top", "removing-leading-and-trailing-white-space": "page-top", "how-to-manage-blanks-when-copying-and-pasting-text-into-input-controls": "page-how-to-manage-blanks-when-copying-and-pasting-text-into-input-controls", "intro": "page-intro", "usage": "page-usage", "use-field-trimming-if": "page-use-field-trimming-if", "do-not-use-field-trimming-if": "page-do-not-use-field-trimming-if", "guidelines": "page-guidelines"}} -->
