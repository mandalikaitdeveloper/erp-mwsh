# Mask Input

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/generic-mask-input)

The mask input control (sap.m.MaskInput) governs what a user is permitted to enter in an input field.

<a id="page-sapmmaskinput"></a>

#### sap.m.MaskInput

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/generic-mask-input/usage)

<a id="usage-intro"></a>

## Intro

The mask input control (sap.m.MaskInput) governs what a user is permitted to enter in an input field. It allows users to easily enter data in a certain format and in a fixed-width input (such as a date, time, phone number, credit card number, currency, and IP address).

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/generic-mask-input/media_14388e3decc745639a06b5268156b5a1a162ed78e.png?width=750&format=png&optimize=medium)

*Mask input example*

<a id="usage-when-to-use"></a>

## When to Use

Do

Use mask input if:

- You have to govern what a user is allowed to enter in an input field.
- You have to enter data easily in a certain format and in a fixed-width input.
- You have to enter input such as a date, time, phone number, serial number, ISBN, or product activation key.
- You want to group multiple suboptions under a parent option, and require an intermediate selection state (tri-state). The tri-state indicates that some (but not all) suboptions are selected.

Don't

Don’t use mask input if:

- The mask prevents users from entering essential data.
- The users need to enter data in a format other than the one used by the mask (for example, if users have to enter a phone number with a format for a different region).

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/generic-mask-input/media_1e934d5f3c3cd49a5f619bc5d91be6d1c268956fd.png?width=750&format=png&optimize=medium)

*Use when the input needs to follow a specific format, such as a phone number.*

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/generic-mask-input/media_10794905fdad14f55992f72c1415915f5277064ac.png?width=750&format=png&optimize=medium)

*Avoid using a mask if it limits user entry – for example, when fixed-length placeholder format prevents users from entering longer values, such as email addresses.*

<a id="usage-anatomy"></a>

## Anatomy

The mask input has three parts:

1. **Label:** Describes the purpose of the input field.
2. **Input Field:** Editable area where users can type.
3. **Mask Pattern:** Defines the expected format and structure of the input.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/generic-mask-input/media_13c1b88288cd640e024399289ff41f393a9b28f00.png?width=750&format=png&optimize=medium)

*Mask input anatomy*

<a id="usage-components"></a>

## Components

The mask input control has a fixed length format to which the user’s input must conform. This can be particularly useful when the user needs to enter text or numbers with specific formatting, such as a phone number, postal code, or credit card number.

Mask input or a placeholder text are not substitutes for the input label. Using a label is mandatory. Placeholder texts in an input field are optional. Note that if there is no placeholder text, the input field will initially look empty. The mask formatting is revealed as soon as the focus is on the field.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/generic-mask-input/media_1c743666c4a449127d3a3cdba5f62ac18042caaee.png?width=750&format=png&optimize=medium)

*Mask input without placeholder text*

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/generic-mask-input/media_1924c35824fea61e790ab2f679ea71163f904aabc.png?width=750&format=png&optimize=medium)

*Mask input with placeholder text*

hint

Use the ariaDescribedBy association in the sap.m.InputBase control to provide additional descriptive text for screen readers. This improves accessibility by letting assistive technologies announce extra guidance (such as units of measurement or input instructions) when the user focuses on the input field.

<a id="usage-immutable-characters"></a>

### Immutable Characters

When defining the mask format, the developer can place immutable characters, such as brackets and dashes, in specific positions. The format also specifies the range of valid characters for each separate position, thus preventing the user from entering invalid input.

For example, when the user enters a product activation key, the vendor prefix and the dashes between input groups are already present.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/generic-mask-input/media_13764cff75691b7ef0b6bc0ae7bf098fbd90999b6.png?width=750&format=png&optimize=medium)

*Product activation key example with immutable characters*

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

<a id="usage-entering-text"></a>

### Entering Text

- The mask pattern appears in the input field when it receives focus.
- The default placeholder symbol is “\_” but can be customized.
- "When users start typing into a mask input, each character they enter replaces the placeholder symbol (like \_) in the positions defined by the mask."

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/generic-mask-input/media_1c13496b71c7ecb5c3b383b00f84d6a7ebc949de6.png?width=750&format=png&optimize=medium)

*Entering text into a mask input when a custom placeholder symbol is used (instead of the default underscore \_) to guide user input.*

<a id="usage-copying-and-pasting"></a>

### Copying and Pasting

<a id="usage-copying-to-a-mask-input-field"></a>

#### Copying to a mask input field:

Users can copy both formatted and unformatted strings into a mask input field. When the texts are pasted, they take on the format defined for the mask input field.

Example: Mask input field for a number with the format: (000) 000 000000

\<div\> \<div\>Copied source string\</div\> \<div\>Value in mask input field after pasting\</div\> \</div\> \<div\> \<div\>(555) 333 123456\</div\> \<div\>(555) 333 123456\</div\> \</div\> \<div\> \<div\>555-333-123456\</div\> \<div\>(555) 333 123456\</div\> \</div\> \<div\> \<div\>555 (333) 12 34 56\</div\> \<div\>(555) 333 123456\</div\> \</div\>

<a id="usage-copying-from-a-mask-input-field"></a>

#### Copying from a mask input field:

If you copy a string from a mask input field and paste it elsewhere, the format of the mask input field is copied as well.

information

For information on how to manage leading and trailing white space (blanks) when copying and pasting text into input controls, please see [removing leading and trailing white space](../foundations/best-practices/ui-elements/formatting/leading-trailing-blank-removal.md#page-top).

<a id="usage-deleting-content"></a>

### Deleting Content

Deleting characters from a masked input field replaces each removed character with a placeholder symbol (“\_”), while preserving the position of the remaining input. The mask structure stays fixed and does not shift.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/generic-mask-input/media_1703ce51bc756bc5352d7e24b9512651ec20bd755.png?width=750&format=png&optimize=medium)

*Deleting individual characters in mask input*

Selecting the entire string deletes all characters in the input, which are automatically replaced with placeholder symbols.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/generic-mask-input/media_16c56b6cec00992e97639fad819e7a14689a8fbdb.png?width=750&format=png&optimize=medium)

*Deleting all characters in mask input*

<a id="usage-responsiveness"></a>

## Responsiveness

Mask input extends the input control ([sap.m.Input](input-field.md#page-top)) and has all the normal properties of an input field.

<a id="usage-guidelines"></a>

## Guidelines

<a id="usage-validation-rules"></a>

### Validation Rules

Another option is to define new validation rules, such as allowing lowercase characters from “a” to “e” only. This is particularly flexible because these rules are defined with regular expression syntax.

The mask comes with two predefined validation rules: one for all characters in the English alphabet, and one for the numbers from zero to ten.

Therefore, when the mask format is being defined, the alphabetic rule is represented by the letter “a”, and the numeric rule by the number “9”. For example, a numeric mask format with a length of five characters would be specified as “99999”, a mask that accepts only alphabetical characters would be specified as “aaaaa”, and a mixed mask could be “aaa99”. In the mixed mask example, the user would not be able to enter numeric characters anywhere other than in the last two positions.

When you create the MaskInput instance, you can specify the following settings:

- Mask: The format specification, such as (123) 999-999.
- PlaceholderSymbol: A single character used to represent empty positions in a mask value, such as \_ \_ \_ \_ \_.
- Rules: A collection of sap.m.MaskInputRule instances.

<a id="usage-unit-of-measurement"></a>

### Unit of Measurement

You can use the layout options of the [form](form.md#page-top) to add the unit of measurement (UoM) after the mask input control. Apps can use the [label-field ratio](form.md) to show the UoM after the field. However, you must make sure that the UoM is properly visualized and doesn’t wrap to the next row.

hint

For accessibility purposes, you can use “ariaDescribedBy” from the input control.

<a id="usage-localization"></a>

## Localization

The mask input supports both Left-to-right and Right-to-left modes of writing. The label sits to the left of the input field in Left-to-right languages and to the right of the input field in Right-to-left languages.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/generic-mask-input/media_1893f36a1bbe704a1807cedf7e4dc7fa33a29e793.png?width=750&format=png&optimize=medium)

*Left-to-right mask input use*

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/generic-mask-input/media_1ba101dcd9f03b0ce46121eb6408879b0c325bb62.png?width=750&format=png&optimize=medium)

*Right-to-left mask input use*

<a id="usage-related-links"></a>

## Related Links

<a id="usage-elements-and-controls-1"></a>

#### Elements and Controls

- [Input Field](input-field.md#page-top) (guidelines)
- [Time Picker](time-picker.md#page-top) (guidelines)

<a id="usage-implementation-1"></a>

#### Implementation

- [Mask Input](https://ui5.sap.com/#/entity/sap.m.MaskInput) (SAPUI5 samples)
- [Mask Input](https://ui5.sap.com/#/api/sap.m.MaskInput) (SAPUI5 API reference)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/generic-mask-input/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/generic-mask-input": {"": "page-top", "mask-input": "page-top", "sapmmaskinput": "page-sapmmaskinput", "usage": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "components": "usage-components", "immutable-characters": "usage-immutable-characters", "behavior-and-interaction": "usage-behavior-and-interaction", "entering-text": "usage-entering-text", "copying-and-pasting": "usage-copying-and-pasting", "copying-to-a-mask-input-field": "usage-copying-to-a-mask-input-field", "copying-from-a-mask-input-field": "usage-copying-from-a-mask-input-field", "deleting-content": "usage-deleting-content", "responsiveness": "usage-responsiveness", "guidelines": "usage-guidelines", "validation-rules": "usage-validation-rules", "unit-of-measurement": "usage-unit-of-measurement", "localization": "usage-localization", "related-links": "usage-related-links", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/generic-mask-input/usage": {"": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "components": "usage-components", "immutable-characters": "usage-immutable-characters", "behavior-and-interaction": "usage-behavior-and-interaction", "entering-text": "usage-entering-text", "copying-and-pasting": "usage-copying-and-pasting", "copying-to-a-mask-input-field": "usage-copying-to-a-mask-input-field", "copying-from-a-mask-input-field": "usage-copying-from-a-mask-input-field", "deleting-content": "usage-deleting-content", "responsiveness": "usage-responsiveness", "guidelines": "usage-guidelines", "validation-rules": "usage-validation-rules", "unit-of-measurement": "usage-unit-of-measurement", "localization": "usage-localization", "related-links": "usage-related-links", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}} -->
