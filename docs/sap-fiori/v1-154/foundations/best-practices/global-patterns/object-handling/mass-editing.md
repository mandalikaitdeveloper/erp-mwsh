# Object Handling – Mass Edit

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/mass-editing)

information

For mass edit in SAP S/4HANA, use the [Smart Multi Edit Container](https://sapui5nightly.int.sap.eu2.hana.ondemand.com/#/entity/sap.ui.comp.smartmultiedit.Container) (SAPUI5 samples). See the [design decision](https://www.sap.com/design-system/fiori-design-web/discover/sap-products/sap-s/4hana-only/sap-s-4hana-design-decisions).

<a id="page-intro"></a>

## Intro

Mass editing allows users to **simultaneously** change multiple objects that share the same editable properties.

<a id="page-usage"></a>

## Usage

<a id="page-use-mass-editing-if"></a>

### Use mass editing if:

- Users need to change one or more values for multiple objects.
- The objects share the same editable properties, such as *Product Category* and *Status*.

<a id="page-do-not-use-mass-editing-if"></a>

### Do not use mass editing if:

- The objects do not share any of the same editable properties.

<a id="page-components"></a>

## Components

Mass editing is done in a [dialog](../../../../ui-elements/dialog.md#page-top) containing [combo boxes](../../../../ui-elements/combo-box.md#page-top) and [select controls](../../../../ui-elements/select.md#page-top).

The select control restricts the user to a predefined set of values. Additionally, the combo box allows the user to enter a custom value.

<a id="page-behavior-and-interaction"></a>

## Behavior and Interaction

Users will typically select multiple objects from a list or table and press the *Edit* button. This triggers a modal view dialog containing a select control or combo box for each visible column in the table.

All the existing values are listed alphabetically in the dropdown menu without duplicates. Selecting a value or entering a new one overwrites *all* the existing values.

In the example below, the user’s task is to make everyone’s salary the same.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_186fa93495d3f4146973df58742e7efe8995daee0.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_12b4dddc0a26d8990a614ce53e4255f717178ca25.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_1ed6e0feec19771535d2da1e9a1013bf3157ccd49.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_1febf484262a3b02ea6f82ec53e4c06b7b0c4e6f5.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_14762e7b80017f38ed34b803007517cae521fea05.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_1025c0969e7d97cf0be41a7d1aa4fdefc012e255b.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_15057bed8d309bbdb1f13f7d6055a234e5000b9e0.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_15470ff26f7082bd40f94fbbfc6df0ca849b5bf41.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_1d94f77965b93fb5c7105873473d6ad6f0b00b305.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_1dc7625bbcdd77992bee23db8788355d2a8db3d15.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_10cf2db4f597688a05fad3ff663a2a2b8fc4555a1.png?width=750&format=png&optimize=medium)

The preselected option in the select control or combo field depends on the existing values in the table column:

- If the values are different, \< *Keep Values* \>.
- If the values are all identical, that specific value is preselected.
- If a column contains no existing values, the option *\< Leave Blank \>* is preselected.

If it’s technically possible, the option *\< Clear Values \>* is available in the dropdown list to remove all the values in a column.

If a dialog can be used to enter a new value, the option *\< Use Value Help \>* or \< *Use Select Dialog* \> will be displayed in the dropdown list.

information

We are currently working on a detailed end-to-end flow for mass editing, which will include message handling for any items that can’t be processed. The guidelines will be updated in due course.

<a id="page-guidelines"></a>

## Guidelines

The examples below illustrate how to “translate” controls into their mass editing equivalent.

<a id="page-checkbox"></a>

### Checkbox

![Checkboxes](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_17d26b33df108e9a23aba9028faf5c0295ae23fc4.png?width=750&format=png&optimize=medium)

*Checkboxes*

![Checkboxes – Editing](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_10076fa47f8d4554b3690a9ded460340bb9ab4900.png?width=750&format=png&optimize=medium)

*Checkboxes – Editing*

<a id="page-control"></a>

#### Control

Select

<a id="page-preset-entries"></a>

#### Preset Entries

Mixed choices: *\< Keep Values \>*

All checked: *Yes*

All unchecked: *No*

<a id="page-composite-fields"></a>

### Composite Fields

![Composite fields](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_138a33b1ae2bc0a4b103ee2828190391cc17a12e0.png?width=750&format=png&optimize=medium)

*Composite fields*

![Composite fields – Editing](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_1cde1aede65bd0c954c2bbc29573097a50a7e2d89.png?width=750&format=png&optimize=medium)

*Composite fields – Editing*

<a id="page-control-1"></a>

#### Control

Combo box/Select (depending on use case)

<a id="page-preset-entries-1"></a>

#### Preset Entries

See respective control in the list above.

<a id="page-date-picker"></a>

### Date Picker

![Date picker](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_1d8c1e75e28d1c614a5eaf014faa497cabe7ecbdb.png?width=750&format=png&optimize=medium)

*Date picker*

![Date picker – Editing (1)](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_1c9ba2b8efe7f253814331e058953c51b7b79ae26.png?width=750&format=png&optimize=medium)

*Date picker – Editing (1)*

![Date picker – Editing (2)](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_146701ce14587f6fb65170472b6ff8f9a8a998325.png?width=750&format=png&optimize=medium)

*Date picker – Editing (2)*

<a id="page-control-2"></a>

#### Control

1. A) Select (if users are only allowed to pick a date from a predefined list)\
   List all allowed dates beneath the standard actions.
2. B) Combo box (if users are allowed to pick any date)\
   Right above the list of dates from the object, offer another selection\
   *\< Select New Date \>*.
3. Dialog with calendar control inside\
   Selecting a date and clicking OK closes the dialog and populates the combo box with that date.

<a id="page-preset-entries-2"></a>

#### Preset Entries

Mixed choices: *\< Keep Values \>*

Identical choices: Use this choice as preset.

No values: *\< Leave Blank \>*

<a id="page-input-any-characters-allowed"></a>

### Input (any characters allowed)

![Input (all characters)](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_16f8486ccc8837038f714ed5e8f709b42b6a09c8e.png?width=750&format=png&optimize=medium)

*Input (all characters)*

![Input (all characters) – Editing](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_184e7cb407a26874b9678e790a72bfbe3765bb5b3.png?width=750&format=png&optimize=medium)

*Input (all characters) – Editing*

<a id="page-control-3"></a>

#### Control

Combo box

<a id="page-preset-entries-3"></a>

#### Preset Entries

Mixed choices: *\< Keep Values \>*

Identical choices: Use this choice as preset.

No values: *\< Leave Blank \>*

<a id="page-input-restricted-to-specific-characters-such-as-numbers"></a>

### Input (restricted to specific characters, such as numbers)

![Input (restricted characters)](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_1891c95d9e5a77ce468b375dbcc476c179e9a8b64.png?width=750&format=png&optimize=medium)

*Input (restricted characters)*

![Input (restricted characters) – Editing](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_1e3224c4c5dd408cb002c4fa67b6809a9d42f701f.png?width=750&format=png&optimize=medium)

*Input (restricted characters) – Editing*

<a id="page-control-4"></a>

#### Control

Combo box

<a id="page-preset-entries-4"></a>

#### Preset Entries

Mixed choices: *\< Keep Values \>*

Identical choices: Use this choice as preset.

No values: *\< Leave Blank \>*

hint

In this case, use a combo box even though only certain characters are allowed. This is necessary to make the topmost entries *\< Keep Existing Values \>* and *\< Leave Blank \>* work and allow the user to select them via text input.

:icon-message-warning Be sure to validate the entry when the field loses focus or the user presses the ENTER key.

<a id="page-input-with-value-help-or-select-dialog"></a>

### Input (with value help or select dialog)

![Input (value help)](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_16b3b72d3df1342d2c7b7642e30dc608d94e1a7be.png?width=750&format=png&optimize=medium)

*Input (value help)*

![Input (value help) – Editing](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_1bab9de0ec8edd9317a24e7dffc02f459809d3056.png?width=750&format=png&optimize=medium)

*Input (value help) – Editing*

<a id="page-control-5"></a>

#### Control

Combo box (Add *\< Use Value Help \>* or *\< Use Select Dialog \>* entry to trigger the respective dialog.)

<a id="page-preset-entries-5"></a>

#### Preset Entries

Mixed choices: *\< Keep Values \>*

Identical choices: Use this choice as preset.

No values: *\< Leave Blank \>*

![Input (multi input)](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_1ee5b4f0388f2dde8d58ac7994d18a5f3b5c24075.png?width=750&format=png&optimize=medium)

*Input (multi input)*

![Input (multi input) – Editing](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_17adc25c0586b9fc4af7f6b8d0c2ed781089d586b.png?width=750&format=png&optimize=medium)

*Input (multi input) – Editing*

<a id="page-radio-buttons"></a>

### Radio Buttons

![Radio buttons](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_1ee43b0adc18c7ef006b26ba5a0b74410154dc802.png?width=750&format=png&optimize=medium)

*Radio buttons*

![Radio buttons – Editing](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_109854b57eae63e429a2155f9335f5ff7234801e4.png?width=750&format=png&optimize=medium)

*Radio buttons – Editing*

<a id="page-control-6"></a>

#### Control

Select

<a id="page-preset-entries-6"></a>

#### Preset Entries

Mixed choices: *\< Keep Values \>*

Identical choices: Use this choice as preset.

No values: *\< Leave Blank \>*

<a id="page-rating-indicator"></a>

### Rating Indicator

![Rating indicator](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_127fcbb91acc9eea1274733915e06e4d4f592a337.png?width=750&format=png&optimize=medium)

*Rating indicator*

![Rating indicator – Editing](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_1b407a629db607f53376fba873782255f586e6acd.png?width=750&format=png&optimize=medium)

*Rating indicator – Editing*

<a id="page-control-7"></a>

#### Control

Select

<a id="page-preset-entries-7"></a>

#### Preset Entries

Mixed choices: *\< Keep Values \>*

Identical choices: Use this choice as preset.

No values: *\< Leave Blank \>*

<a id="page-segmented-button"></a>

### Segmented Button

![Segmented buttons](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_15350e1931d2021c42249f6c8fb0340f63a448639.png?width=750&format=png&optimize=medium)

*Segmented buttons*

![Segmented buttons – Editing](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_1499bde89969fe6c59b16a549d62da376b2e048c8.png?width=750&format=png&optimize=medium)

*Segmented buttons – Editing*

<a id="page-control-8"></a>

#### Control

Select

<a id="page-preset-entries-8"></a>

#### Preset Entries

Mixed choices: *\< Keep Values \>*

Identical choices: Use this choice as preset.

<a id="page-slider"></a>

### Slider

![Slider](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_161489c5c8e88e46607130574e26296347aa48e95.png?width=750&format=png&optimize=medium)

*Slider*

![Slider – Editing](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_1afecd50a2f47a01dad7c11da26a7912fdbf6666c.png?width=750&format=png&optimize=medium)

*Slider – Editing*

<a id="page-control-9"></a>

#### Control

Combo box / Select

<a id="page-preset-entries-9"></a>

#### Preset Entries

Mixed choices: *\< Keep Values \>*

Identical choices: Use this choice as preset.

information

Sliders potentially offer hundreds of values. These should not all be represented in the dropdown. Use a combo box and try to offer some appropriate presets as shown above and allow the user to enter other values (the user’s input needs to be validated).\
If your slider only has up to 10 steps, you can also use a select control and offer all possible values in the dropdown.

<a id="page-switch"></a>

### Switch

![Switch](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_1aa3c4e74c52843fe7099d8dc77d7b3171c8d7ac1.png?width=750&format=png&optimize=medium)

*Switch*

![Switch – Editing](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_181abbd2e85ea5ef6922be86be06899160b445afe.png?width=750&format=png&optimize=medium)

*Switch – Editing*

<a id="page-control-10"></a>

#### Control

Select

<a id="page-preset-entries-10"></a>

#### Preset Entries

Mixed choices: *\< Keep Values \>*

Identical choices: Use this choice as preset.

If you use the semantic switch, make sure you provide suitably worded options for mass editing, like *On/Off* or *Yes/No*.

<a id="page-toggle-buttons"></a>

### Toggle Buttons

![Toggle buttons](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_11ec77f9b57da3dde5ab26b52fc765f43b223a9fd.png?width=750&format=png&optimize=medium)

*Toggle buttons*

![Toggle buttons – Editing](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_1499bde89969fe6c59b16a549d62da376b2e048c8.png?width=750&format=png&optimize=medium)

*Toggle buttons – Editing*

<a id="page-control-11"></a>

#### Control

Select

<a id="page-preset-entries-11"></a>

#### Preset Entries

Mixed choices: *\< Keep Values \>*

Identical choices: Use this choice as preset.

No values: *\< Leave Blank \>*

warning

Currently, mass editing is not supported for time selection, since the respective control has not yet been adapted.

<a id="page-general-guidelines"></a>

### General Guidelines

- Provide mass editing in a dialog after the user selects multiple items from a list or table and presses the *Edit* button.
- Ensure that the option *\< Keep Values \>* is listed before the existing values in the dropdown menu.
- Ensure that the option *\< Leave Blank \>* is preselected if a column doesn’t contain any values.
- If it’s technically possible, you can provide the *\< Clear Values \>* option in the dropdown list to clear all the values in a column. However, do not make this option available if entering a value is mandatory.
- Include the option *\< Use Value Help \>* or *\< Use Select Dialog \>* if a [dialog](../../../../ui-elements/select-dialog.md#tab-usage) or [value help](../../../../ui-elements/value-help-dialog.md#tab-usage) can be used to pick a new value – just ensure that the previously selected value (or choice) is **restored** to the input field if the user presses *Cancel* in the value help dialog.
- If your application also allows the creation of objects, try to structure the create and mass edit screens similarly. This reduces the cognitive load for the end users. The same rule applies if your users have an additional SAP Fiori application for creating the object.
- If certain fields belong together semantically (such as *First Name/Last Name* or *City/ZIP Code*), arrange them in such a way that the user can recognize the connection.

<a id="page-special-characters--and-"></a>

### Special Characters (“\<” and “\>”)

Always use the entries *\< Keep Values \>* and *\< Leave Blank \>* as described in this guideline: They must start with “\<” followed by a blank space, and end with a blank space followed by “\>”.

These two characters have been chosen because they are not usually used in text form in objects.

In the unlikely event that these characters are already used by a customer, replace them with another set of unlikely special characters that are not used by this customer. However, you must still ensure that *\< Keep Values \>* and *\< Leave Blank \>* stay at the top as the first two entries.

<a id="page-related-links"></a>

## Related Links

<a id="page-elements-and-controls"></a>

#### Elements and Controls

- [Combo Box](../../../../ui-elements/combo-box.md#page-top) (guidelines)
- [Select](../../../../ui-elements/select.md#page-top) (guidelines)

<a id="page-implementation"></a>

#### Implementation

- [Combo Box](https://ui5.sap.com/#/sample/sap.m.sample.ComboBox) (SAPUI5 samples)
- [Select](https://ui5.sap.com/#/sample/sap.m.sample.Select) (SAPUI5 samples)
- [Smart Multi Edit Container](https://ui5.sap.com/#/entity/sap.ui.comp.smartmultiedit.Container) (SAPUI5 samples)
- [Smart Multi Input](https://ui5.sap.com/#/entity/sap.ui.comp.smartmultiinput.SmartMultiInput) (SAPUI5 samples)

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/mass-editing": {"": "page-top", "object-handling--mass-edit": "page-top", "intro": "page-intro", "usage": "page-usage", "use-mass-editing-if": "page-use-mass-editing-if", "do-not-use-mass-editing-if": "page-do-not-use-mass-editing-if", "components": "page-components", "behavior-and-interaction": "page-behavior-and-interaction", "guidelines": "page-guidelines", "checkbox": "page-checkbox", "control": "page-control", "preset-entries": "page-preset-entries", "composite-fields": "page-composite-fields", "control-1": "page-control-1", "preset-entries-1": "page-preset-entries-1", "date-picker": "page-date-picker", "control-2": "page-control-2", "preset-entries-2": "page-preset-entries-2", "input-any-characters-allowed": "page-input-any-characters-allowed", "control-3": "page-control-3", "preset-entries-3": "page-preset-entries-3", "input-restricted-to-specific-characters-such-as-numbers": "page-input-restricted-to-specific-characters-such-as-numbers", "control-4": "page-control-4", "preset-entries-4": "page-preset-entries-4", "input-with-value-help-or-select-dialog": "page-input-with-value-help-or-select-dialog", "control-5": "page-control-5", "preset-entries-5": "page-preset-entries-5", "radio-buttons": "page-radio-buttons", "control-6": "page-control-6", "preset-entries-6": "page-preset-entries-6", "rating-indicator": "page-rating-indicator", "control-7": "page-control-7", "preset-entries-7": "page-preset-entries-7", "segmented-button": "page-segmented-button", "control-8": "page-control-8", "preset-entries-8": "page-preset-entries-8", "slider": "page-slider", "control-9": "page-control-9", "preset-entries-9": "page-preset-entries-9", "switch": "page-switch", "control-10": "page-control-10", "preset-entries-10": "page-preset-entries-10", "toggle-buttons": "page-toggle-buttons", "control-11": "page-control-11", "preset-entries-11": "page-preset-entries-11", "general-guidelines": "page-general-guidelines", "special-characters--and-": "page-special-characters--and-", "related-links": "page-related-links", "elements-and-controls": "page-elements-and-controls", "implementation": "page-implementation"}} -->
