# Text Area

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/text-area)

The text area is an input control that allows the user to enter several lines of text.

<a id="page-sapmtextarea"></a>

#### sap.m.TextArea

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/text-area/usage)

<a id="usage-intro"></a>

## Intro

The text area is an input control that lets users enter multiple lines of text in a single field.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/text-area/media_133713cda04d6f67236b714ba0124b961f28ae445.png?width=750&format=png&optimize=medium)

Text area default

<a id="usage-when-to-use"></a>

## When to Use

Do

Use the text area:

- Use the text area when users need to enter multiple lines of text.

Don't

Don’t use the text area:

- If only a single line of input is required, use the [input field](input-field.md#page-top) instead.

<a id="usage-anatomy"></a>

## Anatomy

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/text-area/media_18d692d607fcb153196694f25252deb2fc018ac0a.png?width=750&format=png&optimize=medium)

Anatomy of text area

1. **Input field:** Container where users enter multi-line text.
2. **Text:** Placeholder or typed text. The placeholder is an optional prompt text that is displayed when the input field is empty.
3. **Scrollbar (optional)**: Appears when the text exceeds the visible area, allowing users to scroll vertically.
4. **Counter (optional):** Displays how many characters remain or exceed the limit, if a character limit is set. The counter updates dynamically as the user types.

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

The text area allows the user to enter multiple lines of text.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/text-area/media_15947b5ba13b493c4b2607f3fa838a55689a4c742.png?width=750&format=png&optimize=medium)

Text area \- default

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/text-area/media_188b6ec5982407a2123dfea971821258b299b4187.png?width=750&format=png&optimize=medium)

Text area \- while editing

You can also set a placeholder (input prompt), which is inherited from sap.m.InputBase (property: placeholder).

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/text-area/media_103a17e7f3d5f1895c214d7f4aaf04c515750204e.png?width=750&format=png&optimize=medium)

Text area \- with placeholder (input prompt), active text area, edit in text area.

**A:** The placeholder appears when the field is empty.

**B:** As soon as the user starts typing, the placeholder disappears. It appears again when the user removes all the content from the text area.

**C:** The user can also select and edit the written text.

information

For information on how to manage leading and trailing white space (blanks) when copying and pasting text into input controls, see [removing leading and trailing white space](../foundations/best-practices/ui-elements/formatting/leading-trailing-blank-removal.md#page-top).

<a id="usage-entering-and-removing-text"></a>

### Entering and Removing Text

You can also limit the number of characters a user can enter. In this case, the text area prevents the user from adding more characters than the maximum value defined (property: maxLength). For more information, see [Text Area Counter](text-area.md#usage-text-area-counter).

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/text-area/media_151e9130af06f5ce9c8ea88b5a262447c5b3c8f81.png?width=750&format=png&optimize=medium)

Text area – limited

<a id="usage-making-text-non-editable"></a>

### Making Text Non-Editable

You can set the text area to non-editable (property: editable). This mode still allows the user to scroll to the text that is currently hidden.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/text-area/media_11c33294b868b0992d9b610cee01f891883355c54.png?width=750&format=png&optimize=medium)

Text area – read-only

<a id="usage-disabling-text"></a>

### Disabling Text

You can also set the text area to “disabled”. In this case, the user cannot edit or scroll (property: enabled).

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/text-area/media_10e72336c7a9a200d68b5497b7b7044b5a6241e15.png?width=750&format=png&optimize=medium)

Text area – disabled

<a id="usage-growing-behavior"></a>

### Growing Behavior

The growing property lets the text area expand or shrink dynamically while the user types. You can define a maximum height to fit the layout space.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/text-area/media_1fa2300703b6b78201623e2ad4c3333d2e133f31f.png?width=750&format=png&optimize=medium)

The text is aligned to the top of the text area.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/text-area/media_130e5dbe6058c9ed57af38e35ea405a5c5c47fde9.png?width=750&format=png&optimize=medium)

As the user continues to type, a new line is added to the bottom of the text area.

<a id="usage-text-area-counter"></a>

### Text Area Counter

If you have set a character limit for the text box (property: maxLength), you can use the text area counter to show a character count (remaining characters, characters over the limit).

To turn on the counter, set the property showExceededText to true. The user can then see all inserted characters, including those that are over the limit.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/text-area/media_1e3a580db5786215159babf1de5bbc8c2848a39e4.png?width=750&format=png&optimize=medium)

Text area counter – default state (counter is within the limit)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/text-area/media_19002fbcdd63f53a08826c5af56df1d6ffbef7a11.png?width=750&format=png&optimize=medium)

Text area counter – counter over the limit

The number of characters allowed is displayed below the text area, aligned to the right. A label below the field indicates how many characters are remain.

**When the characters used are over the limit:**

- Тhe user can continue typing.
- The counter updates as the user types.
- We recommend changing the text area to a warning state.

When the user pastes copied text, characters that are over the limit are selected automatically. The user can delete any excess characters by pressing *Delete* or *Back* on the keyboard (or virtual keyboard for phones and tablets).

hint

If the text area already has a value state and the text length exceeds the limit, the value states are displayed in the following order (highest to lowest priority):

- **Additional error state available:** This results in a higher priority (error \+ warning \= error). If an error state is set, the text area is shown in an error state. When the error is fixed, the text area returns to the warning state until the character count is within the limit.
- **Additional warning state available:** An additional warning state has the same priority as the counter warning state (warning \+ warning \= warning). The text area stays in the warning state until all of the issues are fixed. The warning state set by the developer has the higher priority.
- **Additional success state available:** In this case, the warning state has higher priority (success \+ warning \= warning). Once the text count is within the limit, the text area shows the success state.

<a id="usage-styles"></a>

## Styles

As with any other input control, you can validate the fields and show the result as a value state of the control (property: valueState). Possible value states are warning, error, success, information, or neutral (none).\
\
For more information, see [Semantic and Industry-Specific Colors](../foundations/best-practices/ui-elements/how-to-use-semantic-colors.md#page-top) and [Form Field Validation](form-field-validation.md#page-top).

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/text-area/media_157681bac504d766b360be80f99e4bd6d6e22656a.png?width=750&format=png&optimize=medium)

Text area – warning state

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/text-area/media_1f7af506af6918294a9811740c31f42cf5cb9fac1.png?width=750&format=png&optimize=medium)

Text area – error state

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/text-area/media_11838c82e01f78da028b39273ba675f5e50a912ff.png?width=750&format=png&optimize=medium)

Text area \- success state

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/text-area/media_1492756636b6682e101909ece31013d5de1079d8d.png?width=750&format=png&optimize=medium)

Text area \- information state

<a id="usage-guidelines"></a>

## Guidelines

- As with other [input fields](input-field.md#page-top), use a label. For exceptions regarding label usage, see the [Guidelines section of the Label article](label.md#usage-guidelines).
- The placeholder does not substitute a label. It can be used to give an additional hint, but should not repeat the label in long format.
- If you want to use the text area with a **fixed text length** (property: maxLength), for example, inside a form, use text beside the text area to count down the number of remaining characters while the user is typing.
- If you are applying the growing behavior of the text area, bear in mind that its maximum height should not exceed the height of the screen.
- As a display mode equivalent, consider using an [expandable text](expandable-text.md#page-top).

<a id="usage-saving-forms-with-a-text-area-counter"></a>

#### Saving Forms with a Text Area Counter

If a text exceeds the limit for the text area, there are two options for saving the form:

- The form can be saved, but only contains the text within the character limit. If you follow this approach, inform the user that only part of the text will be saved. **In this case, we strongly recommend setting the text area state to “warning” to indicate that there is a problem with the text.**
- The form cannot be saved until the user edits the text and the character count is within the limit. **In this case, we strongly recommend setting the text area state to “error”.**

<a id="usage-properties"></a>

## Properties

- You can provide a width by specifying the average character width (property: cols).
- You can define the height of the text area by specifying the number of lines of text (property: rows). You can also set the height of the text area (property: height), which overrides the rows property.
- You can define the type of wrapping for the text area (property: wrapping) as soft, hard, or off.
- sap.m.TextArea has a growing property that enables the height of the text area to change dynamically while the user is typing.
- sap.m.TextArea can show a count for the number of permitted characters, and allow users to type/paste text over the limit (property: showExceededText). This property determines whether characters that exceed the character limit are visible.

  - If this property is set to false, the user is not allowed to exceed the number of characters set in the maxLength property.
  - If this property is set to true, characters exceeding the maxLength value are selected on paste, and the counter below the input field displays the number of characters that are over the limit.
- To provide additional information for assistive technologies like screen readers, use ariaDescribedBy and ariaLabelledBy.

<a id="usage-localization"></a>

## Localization

The text area supports both left-to-right (LTR) and right-to-left (RTL) reading directions. In LTR mode, the text is left-aligned while the character counter is right-aligned. In RTL mode, they are mirrored – the text is right-aligned, while the character counter is left-aligned.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/text-area/media_1e1ec6ced123bf317ed1c30edf80b98841562dee9.png?width=750&format=png&optimize=medium)

Text area – left-to-right

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/text-area/media_1d8130025475446ab7f1fc072c3253e57166dc36a.png?width=750&format=png&optimize=medium)

Text area – right-to-left

<a id="usage-related-links"></a>

## Related Links

<a id="usage-elements-and-controls-1"></a>

#### Elements and Controls

- [Text](text.md#page-top) (guidelines)
- [Label](label.md#page-top) (guidelines)
- [Form](form.md#page-top) (guidelines)
- [Semantic and Industry-Specific Colors](https://www.sap.com/design-system/fiori-design-web/foundations/visual/colors/how-to-use-semantic-colors) (guidelines)
- [Form Field Validation](form-field-validation.md#page-top) (guidelines)

<a id="usage-implementation-1"></a>

#### Implementation

- [Text Area](https://ui5.sap.com/#/entity/sap.m.TextArea) (sample)
- [Text](https://ui5.sap.com/#/entity/sap.m.Text) (sample)
- [Label](https://ui5.sap.com/#/entity/sap.m.Label) (sample)
- [Form](https://ui5.sap.com/#/entity/sap.ui.layout.form.SimpleForm) (sample)
- [Text Area](https://ui5.sap.com/#/api/sap.m.TextArea) (SAPUI5 API reference)
- [Text](https://ui5.sap.com/#/api/sap.m.Text) (SAPUI5 API reference)
- [Label](https://ui5.sap.com/#/api/sap.m.Label) (SAPUI5 API reference)
- [Form](https://ui5.sap.com/#/api/sap.ui.layout.form.SimpleForm) (SAPUI5 API reference)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/text-area/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/text-area": {"": "page-top", "text-area": "page-top", "sapmtextarea": "page-sapmtextarea", "usage": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "behavior-and-interaction": "usage-behavior-and-interaction", "entering-and-removing-text": "usage-entering-and-removing-text", "making-text-non-editable": "usage-making-text-non-editable", "disabling-text": "usage-disabling-text", "growing-behavior": "usage-growing-behavior", "text-area-counter": "usage-text-area-counter", "styles": "usage-styles", "guidelines": "usage-guidelines", "saving-forms-with-a-text-area-counter": "usage-saving-forms-with-a-text-area-counter", "properties": "usage-properties", "localization": "usage-localization", "related-links": "usage-related-links", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/text-area/usage": {"": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "behavior-and-interaction": "usage-behavior-and-interaction", "entering-and-removing-text": "usage-entering-and-removing-text", "making-text-non-editable": "usage-making-text-non-editable", "disabling-text": "usage-disabling-text", "growing-behavior": "usage-growing-behavior", "text-area-counter": "usage-text-area-counter", "styles": "usage-styles", "guidelines": "usage-guidelines", "saving-forms-with-a-text-area-counter": "usage-saving-forms-with-a-text-area-counter", "properties": "usage-properties", "localization": "usage-localization", "related-links": "usage-related-links", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}} -->
