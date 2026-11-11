# Form

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form-web-component)

A form is used to present data to the user and to allow users to enter data in a structured way.

<a id="page-ui5-form"></a>

#### ui5-form

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form-web-component/usage)

<a id="usage-intro"></a>

## Intro

A form is used to present data to the user and to allow users to enter data in a structured way.

The form acts as a container for other components (such as labels, input fields, checkboxes, and sliders), which are structured in a specific layout.

![Form \- display and edit views](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form-web-component/media_1c45a296e899647574badbae920e0efaee31bdd23.png?width=750&format=png&optimize=medium)

Form \- display and edit views

<a id="usage-when-to-use"></a>

## When to Use

Do

Use the form:

- When you require data input from the user to collect information (for example, in a survey or application form).
- When the user can edit or enhance data that is already available.

Don't

Don’t use the form:

- For presenting and editing a set of repeating data. Use a [table](table-web-component.md#page-top) instead.

<a id="usage-top-tips"></a>

## Top Tips

- Order the form logically from a user’s perspective. For example, ask for a user’s name before asking them for their address.
- Group related information by using form and group titles.
- Try to arrange form groups (especially in size L and XL) in a way that the form:

  - Is easy to read and understand.
  - Does not contain too much white space (split groups if necessary).
- If an input element is in an error or warning state, provide a meaningful message for the user.
- If you display the unit of measurement after the input field, make sure that it’s properly visualized and doesn’t wrap to the next row.
- When the form is in edit view, right-align amounts to avoid gaps between the amount and the unit of measurement.
- When a form is in display view, left-align amounts to avoid large gaps between the labels and values.
- If the expected input isn’t obvious from the label alone, provide a brief placeholder (word or phrase) as a hint to help the user with data entry.

<a id="usage-anatomy"></a>

## Anatomy

<a id="usage-structure"></a>

### Structure

A form is structured into form containers. Each form container consists of form elements.

1. **Container**: The form is the top-level container component. It controls the content layout and the responsiveness.
2. **Group**: The form group enables grouping of the form content.
3. **Form item**: A pair of label and form field.

![Structure of a single form container](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form-web-component/media_118eb468ec9add9b592f12180bab1212ab0d9eefb.png?width=750&format=png&optimize=medium)

Structure of a single form container

<a id="usage-parts-of-a-form"></a>

### Parts of a Form

A simple form consists of a header area and a content area with pairs of label and form field.

1. **Header area**: The header area is on top and displays a header text.
2. **Label**: The label of a single form item. It serves as the name of the input field.
3. **Value**: In display mode, the value is read only. In edit mode, a value can be added or edited.

![Anatomy of a simple form](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form-web-component/media_19143d833ad92b671f48e11805b5a325cc3e7af4a.png?width=750&format=png&optimize=medium)

Anatomy of a simple form

<a id="usage-commonly-used-components"></a>

## Commonly Used Components

The following components are typically placed in the form container:

- [Button](button-web-component.md#page-top) and [segmented button](segmented-button-web-component.md#page-top)
- [Checkbox](checkbox-web-component.md#page-top)
- File uploader
- [Icon](icon-web-component.md#page-top)
- Input components, such as the [combobox](combo-box-web-component.md#page-top), [multi-combobox](multi-combo-box-web-component.md#page-top), [date picker](date-picker-web-component.md#page-top), [date range picker](date-range-picker-web-component.md#page-top), [date/time picker](date-time-picker-web-component.md#page-top), [time picker](time-picker-web-component.md#page-top), [input](input-web-component.md#page-top), and [multi input](multi-input-web-component.md#page-top)
- [Progress indicator](progress-indicator-web-component.md#page-top)
- [Radio button](radio-button-web-component.md#page-top)
- [Rating indicator](rating-indicator-web-component.md#page-top)
- [Select](select-web-component.md#page-top)
- [Slider](slider-web-component.md#page-top)
- [Step input](step-input-web-component.md#page-top)
- [Switch](switch-web-component.md#page-top)
- [Text](text-web-component.md#page-top) and [text area](text-area-web-component.md#page-top)

<a id="usage-types-and-layouts"></a>

## Types and Layouts

<a id="usage-form-variants"></a>

### Form Variants

<a id="usage-form-with-custom-header"></a>

#### Form with Custom Header

You can use a custom form header (for example, with additional buttons).

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form-web-component/media_11da4de173e37da2baa9eb0809243b75f49b330f3.png?width=750&format=png&optimize=medium)

Simple form with custom header

<a id="usage-freestyle-form"></a>

#### Freestyle Form

The freestyle form gives you full control of the form and its elements.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form-web-component/media_1f9d02bf229c9ec2f607dae520fc59a45173623ff.png?width=750&format=png&optimize=medium)

Example of a freestyle form

<a id="usage-layout-variants"></a>

### Layout Variants

<a id="usage-single-form-on-a-page"></a>

#### Single Form on a Page

A single form can contain one or more groups.

![Form with only one group and a header title](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form-web-component/media_1d843eef3fcafa8ac933d4923d1e779b42e9024ee.png?width=750&format=png&optimize=medium)

Form with only one group and a header title

![Form with two groups and no header title](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form-web-component/media_1c2e706e27ac883187dcb593ee9bea0b81636bfbc.png?width=750&format=png&optimize=medium)

Form with two groups and no header title

guideline

- If a form contains only one group, don’t use a group title. Instead, use the form title.
- If the form is the only element on the page and if it has more than one group, you can use the group titles to capture the groups.

<a id="usage-multiple-forms-on-a-page"></a>

#### Multiple Forms on a Page

You can also use multiple forms on one page. Separate forms are more distinct visually than groups within a form.

![Two forms on one page](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form-web-component/media_196ac576cb5bc1ad8c7c1d3ad6db36b0016c8975a.png?width=750&format=png&optimize=medium)

Two forms on one page

![Two forms on one page, with form groups](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form-web-component/media_19ba0ec1cc53fc53723b56e424cc900fb9f7b6f99.png?width=750&format=png&optimize=medium)

Two forms on one page, with form groups

guideline

- For clearer group separation, use several forms on a page instead of a single form with multiple groups.
- Provide a meaningful title for each form.
- If needed, also use group titles within each form.

<a id="usage-default-layouts-per-size"></a>

#### Default Layouts Per Size

Size S – 1 column by default.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form-web-component/media_1971f53242d1b9c4fcfee0bf99a961b23eb60d369.png?width=750&format=png&optimize=medium)

Form in size S with 1 column

Size M – 1 column by default.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form-web-component/media_1dc237315d0432d3f98efb5b97c7242c7dae211df.png?width=750&format=png&optimize=medium)

Form in size M with 1 column

Size L – 2 columns by default.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form-web-component/media_17b4cf3333c7116ce9f266255c0c38a891065110a.png?width=750&format=png&optimize=medium)

Form in size L with 2 columns

Size XL – 3 columns by default.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form-web-component/media_14ccc0f1e9da31815e0b55c3a1ef67e7c3a79891e.png?width=750&format=png&optimize=medium)

Form in size XL with 3 columns

<a id="usage-label-value-alignment"></a>

#### Label-Value Alignment

You can align labels vertically or horizontally.

**Vertical alignment**: The vertically-aligned form best supports the reading flow and avoids unnecessary eye movements.

**Horizontal alignment**: If there is enough space, the label can be right-aligned next to the value.

![Form \- vertical alignment](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form-web-component/media_1de6ae358378777696b895e09e4edb4a71e0e3fe3.png?width=750&format=png&optimize=medium)

Form \- vertical alignment

![Form \- horizontal alignment](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form-web-component/media_1f763440ef41886e13ceed3c98a19d3c8d1aaf31c.png?width=750&format=png&optimize=medium)

Form \- horizontal alignment

<a id="usage-form-group-span"></a>

#### Form Group Span

Form groups can be distributed into one or more columns.

**Example:**\
Group *More Information* spans two columns.

![Form group split into two columns](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form-web-component/media_1cc9157903adb6450d3cd7a4d3837cdb73b4c3f77.png?width=750&format=png&optimize=medium)

Form group split into two columns

<a id="usage-form-item-span"></a>

#### Form Item Span

A form item can span several columns.

**Example:**\
Form item “Full Name” spans in two columns.

![Form item spanning two columns](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form-web-component/media_1c4b228167a7f5e78ad259c74dbeb5c2f0a7c28bb.png?width=750&format=png&optimize=medium)

Form item spanning two columns

<a id="usage-features"></a>

## Features

<a id="usage-label-for-required-fields"></a>

### Label for Required Fields

The label of a required field is marked with an asterisk (\*).

The asterisk is visible in edit view only.

![Required field marked with an asterisk (\*)](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form-web-component/media_16ab4c9d8bc47652f4e48e55ed3dafdd2b1e9403c.png?width=750&format=png&optimize=medium)

Required field marked with an asterisk (\*)

<a id="usage-empty-state-indicator"></a>

### Empty State Indicator

If a form field doesn’t have a value, an empty state indicator is shown by default in read-only mode.

The indicator helps the user to better scan the form and perceive the field label and empty content as one unit.

If a field is empty in the edit view, there is no empty state indicator. The field is either empty or displays a placeholder text, if defined.

![Empty state indicator in a form (display view)](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form-web-component/media_1760160d65e120042a6ff498ee527045f3878e4af.png?width=750&format=png&optimize=medium)

Empty state indicator in a form (display view)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form-web-component/media_1d7f49999938ae87a0219754329a524f234bbcf6b.png?width=750&format=png&optimize=medium)

Empty state indicator is not visible in edit view

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

The visual appearance of the form depends on the [component state](../foundations/interaction/states/interaction-foundations-component-states.md#page-top) of the form fields. As a result, three form views are possible: display, edit, and edit with read-only fields.

<a id="usage-display-view"></a>

### Display View

The data is presented as label-value field pairs, without editable fields.

![Form in display view](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form-web-component/media_1c73325ffc367949bf392dfd4c883163c3101911d.png?width=750&format=png&optimize=medium)

Form in display view

<a id="usage-edit-view"></a>

### Edit View

The data is presented as label-input fields pairs, so users can enter or edit data.

![Form in edit view](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form-web-component/media_17a45aa022a32311c24a20c60feeedf0a3eec55bd.png?width=750&format=png&optimize=medium)

Form in edit view

<a id="usage-edit-view-with-read-only-fields"></a>

### Edit View with Read-Only Fields

Some fields are editable, and some are not (shown in read-only state).

![Form in edit view with read-only fields](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form-web-component/media_1c769a9623cf4b6b1bfb1341872eb81d126806e8a.png?width=750&format=png&optimize=medium)

Form in edit view with read-only fields

<a id="usage-responsive-behavior"></a>

## Responsive Behavior

<a id="usage-breakpoints"></a>

### Breakpoints

The form component reacts and changes its layout on [predefined breakpoints](https://wiki.one.int.sap/wiki/pages/viewpage.action?pageId=2697902588). Depending on its size, the form content gets divided into one or more columns.

<a id="usage-distribution-of-columns-per-layout-size"></a>

#### Distribution of Columns per Layout Size

\<div\> \<div\>Size\</div\> \<div\>Recommended\</div\> \<div\>Default\</div\> \<div\>\</div\> \<div\>\</div\> \</div\> \<div\> \<div\>S\</div\> \<div\>1 column\</div\> \<div\>1 column\</div\> \<div\>\</div\> \<div\>\</div\> \</div\> \<div\> \<div\>M\</div\> \<div\>Up to 3 columns\</div\> \<div\>1 column\</div\> \<div\>\</div\> \<div\>\</div\> \</div\> \<div\> \<div\>L\</div\> \<div\>Up to 3 columns\</div\> \<div\>2 columns\</div\> \<div\>\</div\> \<div\>\</div\> \</div\> \<div\> \<div\>XL\</div\> \<div\>Up to 6 columns\</div\> \<div\>3 columns\</div\> \<div\>\</div\> \<div\>\</div\> \</div\>

<a id="usage-content-columns"></a>

### Content Columns

A single form group consists of 12 columns. These invisible columns help to distribute the content within a form group regardless of the number of columns that a form is using per layout.

For example, the content-columns help to define form item span and form item empty space.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form-web-component/media_1a75383e86d06e4936d218fede9453c9344f5275b.png?width=750&format=png&optimize=medium)

Visual example of content columns per form group

<a id="usage-example"></a>

#### Example

S1 M2 L3 XL6: 1 column for S, 2 columns for M, 3 columns for L, and 6 columns for XL.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form-web-component/media_12fdfc25b78d2f6ae9dddc8e59ccebbe44c6d471f.png?width=750&format=png&optimize=medium)

Form with breakpoint – Size S

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form-web-component/media_12c2d2f6337f2c892dd464c449db74bc3fffd978f.png?width=750&format=png&optimize=medium)

Form with breakpoint – Size M

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form-web-component/media_17c7f18162c891048e00fca0470d6a16ab9814c90.png?width=750&format=png&optimize=medium)

Form with breakpoint – Size L

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form-web-component/media_16577e35490db7b99244c7e49bd93323be4048df9.png?width=750&format=png&optimize=medium)

Form with breakpoint – Size XL

<a id="usage-group-spreading"></a>

### Group Spreading

If a form contains more than one group, the group with the most items is wrapped with priority by default. In the XL example below, the *Contact* and *Address* groups each span two columns.

![Form in size XL with 6 columns and groups that span 2 and 3 columns.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form-web-component/media_1e54ac400958d3822f427782ae8c7e938e90cbc55.png?width=750&format=png&optimize=medium)

Form in size XL with 6 columns and groups that span 2 and 3 columns

<a id="usage-wrapping"></a>

### Wrapping

To avoid text truncation, all values and labels within a form wrap by default.

![Wrapped labels and texts in a form](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form-web-component/media_1ed8951c6fd9ae1b52fb7987e4f131544b3a0b597.png?width=750&format=png&optimize=medium)

Wrapped labels and texts in a form

By default, form titles wrap.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form-web-component/media_104fbb98cfd4abdfeb335feae4890ac22b9972c5d.png?width=750&format=png&optimize=medium)

Form titles wrap by default

<a id="usage-alignment"></a>

### Alignment

If there isn’t enough space to show a horizontally-aligned form, the display switches to vertical alignment.

<a id="usage-form-label-span"></a>

### Form Label Span

By default, the labels take 4/12 columns, leaving 8/12 parts for associated fields/values.

**Example:**\
The label takes 4 columns of the form, leaving 8 columns for the field.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form-web-component/media_15fde354df9bd3d10458ee717d0bc3e83ac402246.png?width=750&format=png&optimize=medium)

Label-field distribution in a form

<a id="usage-empty-span"></a>

### Empty Span

Additional empty space can be defined for a form item. By default, empty space is visible.

**Example:**\
The proportion between the label, field/value, and the empty space is 4:7:1.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form-web-component/media_11164b0345c19e09b5fbc8fbe6d7e6c6e882b7214.png?width=750&format=png&optimize=medium)

Proportion between label, field/value, and the empty space

<a id="usage-globalization-and-localization"></a>

## Globalization and Localization

The form can be rendered in left-to-right (LTR) or right-to-left (RTL) reading directions.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form-web-component/media_13f106374c0bcda56f86eb9615b319c7f905337e0.png?width=750&format=png&optimize=medium)

Form in LTR mode

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form-web-component/media_166659a0788ab460bed51ec378f3902dd29e98ad4.png?width=750&format=png&optimize=medium)

Form in RTL mode

<a id="usage-guidelines"></a>

## Guidelines

<a id="usage-optional-label"></a>

### Optional Label

All fields that are not marked with the required label by default are considered optional in a form.\
\
In some cases, you might need to make such optional fields more distinguished than the required ones. To achieve that we recommend adding ‘(optional)’ at the end of the label. An item with ‘(optional)’ mark stands out more and indicates that the field is not required and does not need to be filled in by the user.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form-web-component/media_13c8827d472f5c6ebcce64672b2c58682679811f3.png?width=750&format=png&optimize=medium)

An item marked with ‘(optional)’ label

<a id="usage-unit-of-measurement"></a>

### Unit of Measurement

You can add the unit of measurement after certain input components. Examples of supported input controls include multi input, select, combobox, multi-combobox.

If you display the unit of measurement after the input component, make sure that it’s properly visualized and doesn’t wrap to the next row.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form-web-component/media_1e8d7425362d97723a1062cefc28269581b64816b.png?width=750&format=png&optimize=medium)

Example of a form with different units of measurement

<a id="usage-related-links"></a>

## Related Links

<a id="usage-components-1"></a>

#### Components

- [Checkbox](checkbox-web-component.md#page-top)
- [Input](input-web-component.md#page-top)
- [Label](label-web-component.md#page-top)
- [Radio Button](radio-button-web-component.md#page-top)
- [Text](text-web-component.md#page-top)
- [Text Area](text-area-web-component.md#page-top)

<a id="usage-implementation-1"></a>

#### Implementation

- [Form](https://sap.github.io/ui5-webcomponents/components/Form/)\
  (UI5 Web Components documentation)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/form-web-component/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/form-web-component": {"": "page-top", "form": "page-top", "ui5-form": "page-ui5-form", "usage": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "top-tips": "usage-top-tips", "anatomy": "usage-anatomy", "structure": "usage-structure", "parts-of-a-form": "usage-parts-of-a-form", "commonly-used-components": "usage-commonly-used-components", "types-and-layouts": "usage-types-and-layouts", "form-variants": "usage-form-variants", "form-with-custom-header": "usage-form-with-custom-header", "freestyle-form": "usage-freestyle-form", "layout-variants": "usage-layout-variants", "single-form-on-a-page": "usage-single-form-on-a-page", "multiple-forms-on-a-page": "usage-multiple-forms-on-a-page", "default-layouts-per-size": "usage-default-layouts-per-size", "label-value-alignment": "usage-label-value-alignment", "form-group-span": "usage-form-group-span", "form-item-span": "usage-form-item-span", "features": "usage-features", "label-for-required-fields": "usage-label-for-required-fields", "empty-state-indicator": "usage-empty-state-indicator", "behavior-and-interaction": "usage-behavior-and-interaction", "display-view": "usage-display-view", "edit-view": "usage-edit-view", "edit-view-with-read-only-fields": "usage-edit-view-with-read-only-fields", "responsive-behavior": "usage-responsive-behavior", "breakpoints": "usage-breakpoints", "distribution-of-columns-per-layout-size": "usage-distribution-of-columns-per-layout-size", "content-columns": "usage-content-columns", "example": "usage-example", "group-spreading": "usage-group-spreading", "wrapping": "usage-wrapping", "alignment": "usage-alignment", "form-label-span": "usage-form-label-span", "empty-span": "usage-empty-span", "globalization-and-localization": "usage-globalization-and-localization", "guidelines": "usage-guidelines", "optional-label": "usage-optional-label", "unit-of-measurement": "usage-unit-of-measurement", "related-links": "usage-related-links", "components-1": "usage-components-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/form-web-component/usage": {"": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "top-tips": "usage-top-tips", "anatomy": "usage-anatomy", "structure": "usage-structure", "parts-of-a-form": "usage-parts-of-a-form", "commonly-used-components": "usage-commonly-used-components", "types-and-layouts": "usage-types-and-layouts", "form-variants": "usage-form-variants", "form-with-custom-header": "usage-form-with-custom-header", "freestyle-form": "usage-freestyle-form", "layout-variants": "usage-layout-variants", "single-form-on-a-page": "usage-single-form-on-a-page", "multiple-forms-on-a-page": "usage-multiple-forms-on-a-page", "default-layouts-per-size": "usage-default-layouts-per-size", "label-value-alignment": "usage-label-value-alignment", "form-group-span": "usage-form-group-span", "form-item-span": "usage-form-item-span", "features": "usage-features", "label-for-required-fields": "usage-label-for-required-fields", "empty-state-indicator": "usage-empty-state-indicator", "behavior-and-interaction": "usage-behavior-and-interaction", "display-view": "usage-display-view", "edit-view": "usage-edit-view", "edit-view-with-read-only-fields": "usage-edit-view-with-read-only-fields", "responsive-behavior": "usage-responsive-behavior", "breakpoints": "usage-breakpoints", "distribution-of-columns-per-layout-size": "usage-distribution-of-columns-per-layout-size", "content-columns": "usage-content-columns", "example": "usage-example", "group-spreading": "usage-group-spreading", "wrapping": "usage-wrapping", "alignment": "usage-alignment", "form-label-span": "usage-form-label-span", "empty-span": "usage-empty-span", "globalization-and-localization": "usage-globalization-and-localization", "guidelines": "usage-guidelines", "optional-label": "usage-optional-label", "unit-of-measurement": "usage-unit-of-measurement", "related-links": "usage-related-links", "components-1": "usage-components-1", "implementation-1": "usage-implementation-1"}} -->
