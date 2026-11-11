# Smart Field

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/smart-field)

The smart field creates different user input controls and their read-only equivalents based on an OData (Open Data Protocol) service and its annotations.

<a id="page-sapuicompsmartfieldsmartfield"></a>

#### sap.ui.comp.smartfield.Smartfield

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/smart-field/usage)

<a id="usage-intro"></a>

## Intro

The smart field creates different user input controls and their read-only equivalents based on an OData (Open Data Protocol) service and its annotations. It comes with additional built-in features, such as [autocomplete and suggestions](input-field.md), [value help dialog](value-help-dialog.md#page-top), [recently used and recommended values](input-field.md), [validation](form-field-validation.md#page-top), and [message handling](../foundations/best-practices/global-patterns/messaging/messaging.md#page-top).

information

The smart field is only available for OData version 2\.

<a id="usage-when-to-use"></a>

## When to Use

<a id="usage-use-the-smart-field-if"></a>

### Use the smart field if:

- You use an OData service for your app (OData version 2 only).
- The feature set of the smart field fits your app. In this case, the smart field is faster to implement.
- You use the [smart table](smart-table.md#page-top) and your app is not performance-critical. The smart field offers more flexibility than the controls provided directly by the [smart table](smart-table.md#page-top), especially for editing.
- You use a smart form.

<a id="usage-do-not-use-the-smart-field-if"></a>

### Do not use the smart field if:

- You use a different technology to OData version 2\. Use the corresponding controls directly.
- You need a different control for entering or displaying data, such as [multi input](multiinput.md#page-top), a [multi combo box](multi-combobox.md#page-top), [step input](step-input.md#page-top), a [radio button](radio-button.md#page-top), or a [title](title.md#page-top). In this case, use the corresponding control directly.
- You need a different dialog for offering value help, such as the [select dialog](select-dialog.md#page-top) or [table select dialog](table-select-dialog.md#page-top).
- You use the [smart table](smart-table.md#page-top) and your app is performance-critical. In this case, the controls offered directly by the [smart table](smart-table.md#page-top) offer less flexibility but better performance.

<a id="usage-components"></a>

## Components

The smart field consists of a basic UI element and an optional label. The following UI elements are available:

Edit mode:

- One or two [input fields](input-field.md#page-top) (with or without a [value help dialog](value-help-dialog.md#page-top))
- [Select](select.md#page-top)
- [Combo box](combo-box.md#page-top)
- [Text area](text-area.md#page-top)
- [Checkbox](checkbox.md#page-top)
- [Date picker](date-picker.md#page-top)
- [Date/time picker](datetime-picker.md#page-top)
- [Time picker](time-picker.md#page-top)

Display mode:

- [Text](text.md#page-top)
- [Object identifier](https://www.sap.com/internal/fiori-design-web/object-identifier-2/)
- [Object number](https://www.sap.com/internal/fiori-design-web/object-number/)
- [Object status](https://www.sap.com/internal/fiori-design-web/object-status/)
- [Link](link.md#page-top)
- [Smart link](smart-link.md#page-top)

For details, see the corresponding guideline topics.

<a id="usage-user-input-control"></a>

### User Input Control

The smart field chooses the control automatically based on the data type (Edm type) and annotations of the OData service and additional properties. The following controls are used:

\<div\> \<div\>\</div\> \<div\>Read-Only\</div\> \<div\>Edit\</div\> \<div\>Edm Types / Annotations / Properties\</div\> \<div\>Comment\</div\> \</div\> \<div\> \<div\>Single-line text\</div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Ftext%2F"\>Text\</a\>\</div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Finput-field%2F"\>Input field\</a\>\</div\> \<div\> \<p\>Edm.String\</p\> \<p\>Configuration: controlType, value: input\</p\> \</div\> \<div\>\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Fcombo-box%2F"\>Combo box\</a\>\</div\> \<div\> \<p\>Edm.String\</p\> \<p\>Configuration: controlType, value: dropDownList\</p\> \</div\> \<div\>\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Fselect%2F"\>Select\</a\>\</div\> \<div\> \<p\>Edm.String\</p\> \<p\>Configuration: controlType, value: selection\</p\> \</div\> \<div\>\</div\> \</div\> \<div\> \<div\>Multi-line text\</div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Ftext%2F"\>Text\</a\>\</div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Ftext-area%2F"\>Text area\</a\>\</div\> \<div\> \<p\>Edm.String\</p\> \<p\>MultiLineText\</p\> \</div\> \<div\>\</div\> \</div\> \<div\> \<div\>Decimal numbers\</div\> \<div\> \<p\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Ftext%2F"\>Text\</a\>\</p\> \<p\>\<a href\="https%3A%2F%2Fwww.sap.com%2Finternal%2Ffiori-design-web%2Fobject-number%2F"\>Object number\</a\>\</p\> \</div\> \<div\>One or two \<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Finput-field%2F"\>input fields\</a\>\<br\>(for number and unit)\</div\> \<div\>Edm.Int16, Edm.Int32, Edm.Int64,\<br\>Edm.SByte, Edm.Byte,\<br\>Edm.Single, Edm.Float, Edm.Double,\<br\>Edm.Decimal\<br\>Precision, Scale\</div\> \<div\>\</div\> \</div\> \<div\> \<div\>Status information\</div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Fobject-display-elements%2F%23object-status"\>Object status\</a\>\</div\> \<div\>\</div\> \<div\> \<p\>Edm.String\</p\> \<p\>criticality, criticalityRepresentationType\</p\> \</div\> \<div\>\</div\> \</div\> \<div\> \<div\>Text and ID\</div\> \<div\> \<p\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Ftext%2F"\>Text\</a\>\</p\> \<p\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Fobject-display-elements%2F%23object-identifier"\>Object identifier\</a\>\</p\> \<p\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Fobject-display-elements%2F"\>Object status\</a\>\</p\> \</div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Finput-field%2F"\>Input field\</a\>\</div\> \<div\> \<p\>TextArrangement\</p\> \<p\>controlProposal\</p\> \<p\>displayBehavior\</p\> \<p\>textInEditModeSource, sap:text,\<br\>fetchValueListReadOnly\</p\> \</div\> \<div\> \<p\>The following patterns can be selected via displayBehavior:\</p\> \<ul\> \<li\>Text (ID)\</li\> \<li\>ID (Text)\</li\> \<li\>Text\</li\> \<li\>ID\</li\> \</ul\> \</div\> \</div\> \<div\> \<div\>Links\<br\>(with/without quick view)\</div\> \<div\> \<p\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Flink%2F"\>Link\</a\>\</p\> \<p\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Fsmart-link%2F"\>Smart link\</a\>\</p\> \</div\> \<div\>\</div\> \<div\> \<p\>Edm.String\</p\> \<p\>IsURL, url\</p\> \<p\>semanticObjectController\</p\> \</div\> \<div\>\</div\> \</div\> \<div\> \<div\>Dates\</div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Ftext%2F"\>Text\</a\>\</div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Fdate-picker%2F"\>Date picker\</a\>\</div\> \<div\> \<p\>Edm.DateTime\</p\> \<p\>sap:display-format\=”Date”\</p\> \<p\>IsCalendarDate\</p\> \<p\>Configuration: controlType\</p\> \</div\> \<div\>\</div\> \</div\> \<div\> \<div\>Dates and times\</div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Ftext%2F"\>Text\</a\>\</div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Fdatetime-picker%2F"\>Date/time picker\</a\>\</div\> \<div\> \<p\>Edm.DateTime\</p\> \<p\>Edm.DateTimeOffset\</p\> \</div\> \<div\>\</div\> \</div\> \<div\> \<div\>Times\</div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Ftext%2F"\>Text\</a\>\</div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Ftime-picker%2F"\>Time picker\</a\>\</div\> \<div\>Edm.Time\</div\> \<div\>\</div\> \</div\> \<div\> \<div\>Fiscal periods\</div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Ftext%2F"\>Text\</a\>\</div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Finput-field%2F"\>Input field\</a\>\</div\> \<div\>IsFiscalYear, IsFiscalPeriod,\<br\>IsFiscalYearPeriod,\<br\>IsFiscalQuarter, IsFiscalYearQuarter,\<br\>IsFiscalWeek, IsFiscalYearWeek,\<br\>IsDayOfFiscalYear\</div\> \<div\>\</div\> \</div\> \<div\> \<div\>Amounts with currencies\</div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Ftext%2F"\>Text\</a\>\</div\> \<div\>One or two \<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Finput-field%2F"\>input fields\</a\>\</div\> \<div\>ISOCurrency or sap:unit with sap:semantics\=”currency-code”\</div\> \<div\>\</div\> \</div\> \<div\> \<div\>Phone numbers\</div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Ftext%2F"\>Text\</a\>\</div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Finput-field%2F"\>Input field\</a\>\</div\> \<div\>IsPhoneNumber\</div\> \<div\>\</div\> \</div\> \<div\> \<div\>Email\</div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Ftext%2F"\>Text\</a\>\</div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Finput-field%2F"\>Input field\</a\>\</div\> \<div\>IsEmailAddress\</div\> \<div\>\</div\> \</div\> \<div\> \<div\>Boolean\</div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Fcheckbox%2F"\>Checkbox\</a\>\</div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Fcheckbox%2F"\>Checkbox\</a\>\</div\> \<div\>Edm.Boolean\</div\> \<div\>\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Ftext%2F"\>Text\</a\>\</div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Fcombo-box%2F"\>Combo box\</a\>\</div\> \<div\> \<p\>Edm.Boolean\</p\> \<p\>valueList\</p\> \<p\>displayBehavior\</p\> \</div\> \<div\> \<p\>The text in display mode can be influenced via displayBehavior:\</p\> \<ul\> \<li\>Yes/No\</li\> \<li\>True/False\</li\> \<li\>On/Off\</li\> \</ul\> \</div\> \</div\>

guideline

- Set a default value whenever appropriate (annotation: text, property: value).
- To show a static unit of measurement, use a description (annotation: text).
- To display a text and ID in the same place, use the format *Text (ID)* wherever possible. Use another format only if displaying the text doesn’t make any sense. Be careful when using the text arrangement options in [tables](../foundations/best-practices/ui-elements/tables/table-overview.md#page-top): end users will only be able to sort, group, or filter based on the ID, even if the ID isn’t visible.
- If you are not using the smart field within a smart form or [smart table](smart-table.md#page-top), label the smart field with a smart label (annotation: label, properties: textLabel, showLabel). The standard [label](label.md#page-top) doesn’t know the inner structure of a smart field.
- You can set a [tooltip](../foundations/best-practices/ui-elements/using-tooltips.md#page-top) (annotation: QuickInfo), but this should usually be avoided. See [Using Tooltips](../foundations/best-practices/ui-elements/using-tooltips.md#page-top).
- If data entry is expected in a specific format, set a [placeholder](input-field.md#usage-placeholder) (property: Placeholder).

hint

Performance: Using the TextArrangement annotation to display both the text and ID (in any order) triggers two requests to the back end.

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

<a id="usage-context"></a>

### Context

You can use the smart field in different contexts\
(property: controlContext):

- Standalone
- Within a [form](form.md#page-top) (depending on the form layout)
- Within a [table](../foundations/best-practices/ui-elements/tables/table-overview.md#page-top) (depending on the table type)

The context influences:

- Labels: In most cases, forms provide the label automatically.
- Empty values in display mode: In [forms](form.md#page-top), empty values are shown as a dash. In [tables](../foundations/best-practices/ui-elements/tables/table-overview.md#page-top), the field remains blank. In popins, empty values are shown as a dash because the popin is similar to a form in a table.
- How units of measurement are displayed

guideline

- If the width is not handled by the context, set a meaningful width for the smart field, based on the expected data (property: Width).
- If you use a “standalone” smart field in a form-like arrangement, use a dash to show an empty value in display mode.

<a id="usage-switching-between-edit-and-display-mode"></a>

### Switching Between Edit and Display Mode

Switching between edit and display mode can be controlled manually (annotation: FieldControl, property: editable) or automatically by the containing smart form or [smart table](smart-table.md#page-top) (property: contextEditable).

![Smart field as a select with 'required' indicator in edit mode](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/smart-field/media_13982ddaf16d568b28f5fbf53dd98b2079035ecbe.png?width=750&format=png&optimize=medium)

*Smart field as a select with 'required' indicator in edit mode*

![The same smart field in display mode](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/smart-field/media_1b3a932092daadd14f35734df67785e22b3d06338.png?width=750&format=png&optimize=medium)

*The same smart field in display mode*

guideline

- Define which fields should be editable (annotations: updateable, creatable, updateable-path, InsertRestrictions, UpdateRestrictions, computed, immutable, fieldControl, fieldControlType).
- For fields with a unit of measurement, define whether the unit of measurement is editable or static (annotation: FieldControl, property: uomEditable).
- Make sure that the full text is shown in display mode (property: wrapping), unless this is handled differently for the corresponding context (for example, see guidelines for content in the [grid table](grid-table.md#usage-truncation)).
- When you display the text and ID, the smart field automatically displays both values in display mode, but only the ID in edit mode (annotation: TextArrangement). In most cases, it makes sense to also display both values in edit mode (annotation: sap:text, property: textInEditModeSource, aggregation: Configuration with property: displayBehavior).

<a id="usage-suggestions-and-value-help"></a>

### Suggestions and Value Help

You can enable [suggestions](input-field.md) for controls that offer this feature (property: showSuggestions). The list of suggestible values must be provided (annotation: ValueList or ValueListWithFixedValues only for Edm.String, property: entitySet). This list can contain several attributes and is also used for the [value help dialog](value-help-dialog.md#page-top). You can restrict the number of attributes from this list to be shown as [suggestions](input-field.md), while all attributes are shown within the [value help dialog](value-help-dialog.md#page-top).

[Autocomplete](input-field.md) is enabled automatically.

For input fields, the [value help dialog](value-help-dialog.md#page-top) is also created automatically. Hide it if it is not needed (property: showValueHelp). The [table](../foundations/best-practices/ui-elements/tables/table-overview.md#page-top) in the [value help dialog](value-help-dialog.md#page-top) can be filled with initial content (annotation: ValueList, property: fetchValues, sap.ui.comp.smartfield.Configuration, property: preventInitialDataFetchInValueHelpDialog)

Both the [value help dialog](value-help-dialog.md#page-top) and the [suggestion](input-field.md) list can be prefiltered (annotation: ValueList, property: valueListParameterIn). The selected items can be used to prefilter other fields (annotation: ValueList, property: ValueListParameterOut). The corresponding filter settings are visible. “Invisible” prefiltering is also supported. To use this option, provide the exact matching filter value (Common.ValueListParameterConstant).

If a value has been entered in the smart field, this value is transferred to the search field of the value help dialog automatically. In the value help dialog, individual values can be valid, deprecated, or revoked. Revoked values are hidden from the value help (annotation: IsConfigurationDeprecationCode).

The following controls are used to offer suggestions or value help:

- A fixed value list leads to a [combo box](combo-box.md#page-top) or [select](select.md#page-top), depending on the control configuration.
- A non-fixed value list leads to an [input field](input-field.md#page-top) with a [value help dialog](value-help-dialog.md#page-top).

![Smart field as a combo box](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/smart-field/media_1ecef5d63eb32917cd643d9eb31dc5189bf78da78.png?width=750&format=png&optimize=medium)

*Smart field as a combo box*

![Smart field as an input field with suggestions, auto complete, and a value help button](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/smart-field/media_1a8004c0813c632f1a08574883c4a5f02acacafdd.png?width=750&format=png&optimize=medium)

*Smart field as an input field with suggestions, auto complete, and a value help button*

![The automatically generated value help dialog for the same smart field](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/smart-field/media_18a847ec9e56c41f4195de474ebefdddca8a86b4f.png?width=750&format=png&optimize=medium)

*The automatically generated value help dialog for the same smart field*

<a id="usage-recently-used-values"></a>

### Recently Used Values

[Input fields](input-field.md#page-top), [combo boxes](combo-box.md#page-top), and [selects](select.md#page-top) can provide up to five [recently used values](input-field.md) automatically on focus if suggestions or value help are available. This can be turned on or off per field (property: historyEnabled). Recently used values are shown by default for [input fields](input-field.md#page-top), but not for [combo boxes](combo-box.md#page-top) and [selects](select.md#page-top).

guideline

Do not show recently used values for a field if:

- There are only a small number of options.
- The field contains personal sensitive data (annotation: IsPotentiallySensitive).
- It is unlikely that the same values will be selected again and again.

<a id="usage-recommended-values"></a>

### Recommended Values

In addition to recently used values, a smart field can show [recommended values](../foundations/ai-and-joule-design/guidelines/recommendations.md) (annotation: RecommendationState).

The corresponding smart field is highlighted and/or prefilled:

- If no recommendation is available or the current user input matches the recommendation, the smart field is shown in the default state.
- If a recommendation is available and there is no user input, the smart field is shown in the information state.
- If a recommendation is available and it differs from the current user input, the smart field is displayed in the warning state.

The [recommended values](../foundations/ai-and-joule-design/guidelines/recommendations.md) are shown as soon as the user focuses on the smart field.

<a id="usage-validation"></a>

### Validation

The smart field offers the following validations automatically:

- Validation for [required](../foundations/best-practices/ui-elements/ui-element-states.md#page-required) fields: This can be done on the client or server side (property: clientSideMandatoryCheck, annotation: Nullable).
- Validation for a group of fields: Validation is triggered when the focus moves outside a **group** of fields, rather than when a single field loses the focus. A group is defined by all smart fields that share the same field group ID (property: fieldGroupIds).
- Validation for the maximum length of user input: Validation is triggered when a field loses the focus or the ENTER key is pressed (property: maxLength).
- Validation for [combo boxes](combo-box.md#page-top): Checks if the value entered is available in the dropdown list (property: fixedValueListValidationEnabled).

The validation result is indicated by a [value state](../foundations/best-practices/ui-elements/ui-element-states.md#page-value-states) (property: showValueStateMessage).

When the user edits a smart field showing a text and ID, you can allow any kind of input to avoid unnecessary validation issues (annotation: ValueListNoValidation).

Examples:

- Allowing the user to enter additional values (which are not in the suggestion list)
- Typing a text instead of an ID to filter down the suggestion list
- Using the smart field in a [draft](../foundations/best-practices/global-patterns/object-handling/draft-handling.md#page-top)

![Automatic validation](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/smart-field/media_1d51e815195b5bd17e840bb797755cd3273faae4b.png?width=750&format=png&optimize=medium)

*Automatic validation*

<a id="usage-ids"></a>

### IDs

The smart field offers automatic validation for number-only ID fields (annotations: IsDigitSequence or sap:display-format\="NonNegative"):

- It checks for non-negative numbers.
- It shows values containing only “0” digits as empty.
- It does not show leading zeros.

<a id="usage-units"></a>

### Units

For decimal number fields and for fields that show an amount with a currency, you can add a unit of measure (annotations: unit, sap-unit with sap:semantics\="unit-of-measure" or sap:semantics\="currency-code", property: uomVisible). In display mode, the unit is added to the corresponding number. In edit mode, the unit is shown either as text or, if editable, as a second input field (properties: uomEditable, uomEnabled).

![Smart field showing an amount with a currency in display mode](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/smart-field/media_1fecc0cb27134e230263d1292b926ce2388515927.png?width=750&format=png&optimize=medium)

*Smart field showing an amount with a currency in display mode*

![The same smart field in display mode](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/smart-field/media_12f00aa83285ee5a875273f85937443765fa86328.png?width=750&format=png&optimize=medium)

*The same smart field in display mode*

<a id="usage-sensitive-data"></a>

### Sensitive Data

Sensitive data, such as passwords, can be masked. The text is then replaced with asterisks (annotations: IsPotentiallySensitive, masked).

<a id="usage-capitalizing-text-input"></a>

### Capitalizing Text Input

Text input can be capitalized automatically (property: IsUpperCase).

<a id="usage-states"></a>

### States

Smart fields support the following states (annotation: fieldControl):

- Editable or [display only](../foundations/best-practices/ui-elements/ui-element-states.md#page-display-only) (additional annotations: updateable, creatable, updatable-path, InsertRestrictions, UpdateRestrictions, property: editable)
- [Enabled](../foundations/best-practices/ui-elements/ui-element-states.md#page-enabled) or [disabled](../foundations/best-practices/ui-elements/ui-element-states.md#page-disabled)
- Visible or [hidden](../foundations/best-practices/ui-elements/ui-element-states.md#page-hidden) (additional annotations: property: visible, annotation: sap:visible)
- [Required](../foundations/best-practices/ui-elements/ui-element-states.md#page-required): If set, the smart field must contain a value when validated. This is indicated by an asterisk next to the corresponding label (additional annotation: Nullable, property: mandatory).

The following states for a unit of measurement can be set independently of the corresponding field:

- If editable, a unit of measurement can be [enabled](../foundations/best-practices/ui-elements/ui-element-states.md#page-enabled) or [disabled](../foundations/best-practices/ui-elements/ui-element-states.md#page-disabled) (property: uomEnabled)
- The unit of measurement can be visible or [hidden](../foundations/best-practices/ui-elements/ui-element-states.md#page-hidden) (property: uomVisible)

hint

In the SAPUI5 SDK API Reference for the smart field, the [display only](../foundations/best-practices/ui-elements/ui-element-states.md#page-display-only) state is referred to as [read only](../foundations/best-practices/ui-elements/ui-element-states.md#page-read-only).

<a id="usage-dependencies-between-smart-fields"></a>

### Dependencies between Smart Fields

If the content of a smart field is changed, you can trigger additional changes to other fields on the UI (annotation: SideEffects).

<a id="usage-content-alignment"></a>

### Content Alignment

You can change the horizontal alignment of the text within any kind of input field (property: textAlign).

guideline

Follow the alignment rules for the respective context ([responsive table](responsive-table.md#usage-horizontal-content-alignment), other [tables](grid-table.md#usage-content-alignment), [form](form.md#usage-guidelines)). If you are using the standalone option for the smart field (without a context), apply the rules for the corresponding input fields.

<a id="usage-responsiveness"></a>

## Responsiveness

The smart field acts exactly like the embedded controls. For details see:

- [Text](text.md#usage-responsiveness)
- [Object display components](object-display-elements.md#usage-responsiveness)
- [Link](link.md#usage-responsiveness)
- [Smart link](smart-link.md#usage-responsiveness)
- [Input field](input-field.md#usage-responsiveness)
- [Select](select.md#usage-responsiveness)
- [Combo box](combo-box.md#usage-responsiveness)
- [Date picker](date-picker.md#usage-responsiveness)
- [Date/time picker](datetime-picker.md#usage-responsiveness)
- [Text area](text-area.md)
- [Checkbox](checkbox.md#usage-responsiveness)

<a id="usage-top-tips"></a>

## Top Tips

- Always label a smart field if it is not inside a [table](smart-table.md#page-top) context.
- Use [suggestions with autocomplete](input-field.md) whenever possible and meaningful.

  - Do not show suggestions if there are only a few choices.
  - Use recently used values as appropriate.
  - Reduce the number of attributes shown in the [suggestion](input-field.md) list to a maximum of 4 or 5\.
- Make use of [validation](form-field-validation.md#page-top) features.

<a id="usage-properties"></a>

## Properties

The following properties, aggregations, and associations are available for sap.ui.comp.smartfield.SmartField:

- The property: expandNavigationProperties is deprecated. Do not use it.
- The property: importance hides the field if the smart field is placed in a smart form, depending on the importance setting of the smart form. End users have no possibility to show the corresponding fields again. Do not use this property.
- The property: jsontype is deprecated. Do not use it.
- The property: name is used in HTML forms that send data to the server via “Submit”.
- The property: uomEditState is for internal use only. Do not use it.
- The property: proposedControl is deprecated. Do not use it.
- The property: textDirection provides support for reading directions in different locales.
- The aggregation: controlProposal is deprecated. Do not use it.
- The association: ariaLabelledBy can be used for linking additional labels to the smart field.

<a id="usage-related-links"></a>

## Related Links

<a id="usage-elements-and-controls-1"></a>

#### Elements and Controls

- [Text](text.md#page-top) (guidelines)
- [Object Display Components](object-display-elements.md#page-top) (guidelines)
- [Link](link.md#page-top) (guidelines)
- [Input Field](input-field.md#page-top) (guidelines)
- [Select](select.md#page-top) (guidelines)
- [Combo Box](combo-box.md#page-top) (guidelines)
- [Date Picker](date-picker.md#page-top) (guidelines)
- [Date/Time Picker](datetime-picker.md#page-top) (guidelines)
- [Time Picker](time-picker.md#page-top) (guidelines)
- [Text Area](text-area.md#page-top) (guidelines)
- [Checkbox](checkbox.md#page-top) (guidelines)
- [Smart Link](smart-link.md#page-top) (guidelines)

<a id="usage-implementation-1"></a>

#### Implementation

- [Smart Field](https://ui5.sap.com/#/api/sap.ui.comp.smartfield.SmartField) (SAPUI5 API reference)
- [Smart Field](https://ui5.sap.com/#/topic/4864403f08c64ca08a2b0ee1fa9cb5e2) (Developer Guide)
- [Smart Field](https://ui5.sap.com/#/entity/sap.ui.comp.smartfield.SmartField) (SAPUI5 samples)
- [Smart Controls](https://ui5.sap.com/#/entity/sap.ui.comp.tutorial.smartControls) (SAPUI5 samples)
- [Side Effects](https://ui5.sap.com/#/topic/18b17bdd49d1436fa9172cbb01e26544) (Developer Guide)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/smart-field/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/smart-field": {"": "page-top", "smart-field": "page-top", "sapuicompsmartfieldsmartfield": "page-sapuicompsmartfieldsmartfield", "usage": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "use-the-smart-field-if": "usage-use-the-smart-field-if", "do-not-use-the-smart-field-if": "usage-do-not-use-the-smart-field-if", "components": "usage-components", "user-input-control": "usage-user-input-control", "behavior-and-interaction": "usage-behavior-and-interaction", "context": "usage-context", "switching-between-edit-and-display-mode": "usage-switching-between-edit-and-display-mode", "suggestions-and-value-help": "usage-suggestions-and-value-help", "recently-used-values": "usage-recently-used-values", "recommended-values": "usage-recommended-values", "validation": "usage-validation", "ids": "usage-ids", "units": "usage-units", "sensitive-data": "usage-sensitive-data", "capitalizing-text-input": "usage-capitalizing-text-input", "states": "usage-states", "dependencies-between-smart-fields": "usage-dependencies-between-smart-fields", "content-alignment": "usage-content-alignment", "responsiveness": "usage-responsiveness", "top-tips": "usage-top-tips", "properties": "usage-properties", "related-links": "usage-related-links", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/smart-field/usage": {"": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "use-the-smart-field-if": "usage-use-the-smart-field-if", "do-not-use-the-smart-field-if": "usage-do-not-use-the-smart-field-if", "components": "usage-components", "user-input-control": "usage-user-input-control", "behavior-and-interaction": "usage-behavior-and-interaction", "context": "usage-context", "switching-between-edit-and-display-mode": "usage-switching-between-edit-and-display-mode", "suggestions-and-value-help": "usage-suggestions-and-value-help", "recently-used-values": "usage-recently-used-values", "recommended-values": "usage-recommended-values", "validation": "usage-validation", "ids": "usage-ids", "units": "usage-units", "sensitive-data": "usage-sensitive-data", "capitalizing-text-input": "usage-capitalizing-text-input", "states": "usage-states", "dependencies-between-smart-fields": "usage-dependencies-between-smart-fields", "content-alignment": "usage-content-alignment", "responsiveness": "usage-responsiveness", "top-tips": "usage-top-tips", "properties": "usage-properties", "related-links": "usage-related-links", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}} -->
