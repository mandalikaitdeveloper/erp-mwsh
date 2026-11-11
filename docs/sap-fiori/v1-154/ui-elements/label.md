# Label

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/label)

A label is the name or title of a control or group of related controls.

<a id="page-sapmlabel"></a>

#### sap.m.Label

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/label/usage)

<a id="usage-intro"></a>

## Intro

A label is the name or title of a control or group of related controls.

Every field needs a label. If you use one label for a group of fields, use a [combined label](form.md#usage-guidelines) and [invisible text](invisible-text.md#page-top) to label the single fields.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/label/media_12f37a1f0727c0a66a68e60accfa41338cb80493b.png?width=750&format=png&optimize=medium)

*Label 'Name'*

<a id="usage-when-to-use"></a>

## When to Use

**Do**

Use the label control if:

- You need a label for a control.
- Always use labels for form controls.

**Don't**

Don’t use the label control if:

- You want to insert a heading in the column header of a table.
- You want to use it as an alternative for the [text control](text.md#page-top). Do not use the label control to display the data (for example, in display-only forms).

<a id="usage-anatomy"></a>

## Anatomy

1. **Text:** Describes the data displayed or expected in the corresponding component or group of components.
2. **Asterisk (optional):** The asterisk (\*) indicates that user input is required.
3. **Colon:** The colon (:) follows the label text.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/label/media_1b7faf84d25e32e5c88d060490c294bccb602405f.png?width=750&format=png&optimize=medium)

*Anatomy of the label control*

<a id="usage-types"></a>

## Types

The default label does not include the optional "Required" indicator, allowing the user to proceed without providing input in the corresponding field or fields.

<a id="usage-optional-fields"></a>

### Optional Fields

The label indicates whether an entry is optional or mandatory (“required”) in edit mode.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/label/media_132d0ed7a623460e19ba0a1670365892242ec12c9.png?width=750&format=png&optimize=medium)

*Label for optional fields in edit and view mode*

<a id="usage-required-fields"></a>

### Required Fields

If a field is required, an asterisk is shown after the label text. The asterisk is only visible in edit mode, and not in display mode.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/label/media_108d2bcb853fe1bb88ac31072807c962fdc689031.png?width=750&format=png&optimize=medium)

*Label for required fields in edit and view mode*

hint

To indicate that a field is required, set the required property to true.

<a id="usage-label-placement"></a>

## Label Placement

In forms, you can place the label above the field value (recommended), or right-align the label next to the field value. For more information, see [Label Alignment](form.md#usage-label-alignment).

The position of a label can depend on the screen size. For example, the labels in a form can appear next to the input fields on larger screens, but move above the input fields when the screen size is reduced.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/label/media_18fcbce1dbb23685462a5569aeaf3a9e8a8d1e460.png?width=750&format=png&optimize=medium)

*Labels next to the field and labels above the field (recommended)*

<a id="usage-styles"></a>

## Styles

For better differentiation of labels and values, labels are displayed differently in a display-only environment than in an editable environment.

<a id="usage-wrapping"></a>

### Wrapping

Automatic wrap only applies to labels within [forms](form.md#page-top) to avoid truncation.

Do not use wrapping to enable long labels. Instead, keep your labels short: a label is **not** a help text. It must be meaningful, succinct, short, and descriptive. For more information about the responsive behavior of text, see [Wrapping and Truncating Text](../foundations/writing-and-wording/ux-writing/wrapping-and-truncating-text.md#page-top).

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/label/media_14de57bb23d471d1eec8dcf2e40c6c15ded40c2b6.png?width=750&format=png&optimize=medium)

*Labels in a form (horizontal alignment)*

hint

The boolean wrapping property for the sap.m.Label control determines whether or not the text wraps.

**Note:** Only use this property in forms.

<a id="usage-hyphenation"></a>

### Hyphenation

The label control also supports hyphenation for wrapped texts (property: wrappingtype \= Hyphenated). Switching on hyphenation activates it for all languages that have hyphenation support.

<a id="usage-guidelines"></a>

## Guidelines

- Always use a label for form controls.
- Always set the vertical alignment for labels that display outside a form and flex box (property: VAlign). You can set the vertical alignment in [tables](../foundations/best-practices/ui-elements/tables/table-overview.md#page-top) and object page header facets, for example.
- Use title case for labels.
- Do not use a placeholder (input prompt) instead of a label. In certain cases, you can use a placeholder instead of a label to simplify the layout, such as in search fields. For more information, see [Search](search.md#page-top).
- You can display labels in bold text, but we recommend using the regular font weight.
- A label is not a help text: it must be meaningful, succinct, short, and descriptive.

Reserve space for translation. For more information, see [UI Text Space Calculator](https://www.sap.com/design-system/fiori-design-web/foundations/writing-and-wording/ux-writing/ui-text-space-matrix).

<a id="usage-localization"></a>

## Localization

The label control supports left-to-right (LTR) and right-to-left (RTL) reading directions.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/label/media_14fcc0f0441cffb07b019e0334258fa981f1e28c2.png?width=750&format=png&optimize=medium)

*Label – left-to-right*

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/label/media_1ef055e4b22dac5f134bf3fd903c636569c6810e4.png?width=750&format=png&optimize=medium)

*Label – right-to-left*

<a id="usage-related-links"></a>

## Related Links

<a id="usage-elements-and-controls-1"></a>

#### Elements and Controls

- [Form](form.md#page-top) (guidelines)
- [Text](text.md#page-top) (guidelines)
- [Wrapping and Truncating Text](../foundations/writing-and-wording/ux-writing/wrapping-and-truncating-text.md#page-top) (guidelines)
- [UI Text Guidelines for SAP Fiori Apps](../foundations/writing-and-wording/ux-writing/ui-text-guidelines-for-sap-fiori.md#page-top) (guidelines)
- [UI Text Space Calculator](https://www.sap.com/design-system/fiori-design-web/foundations/writing-and-wording/ux-writing/ui-text-space-matrix) (guidelines)

<a id="usage-implementation-1"></a>

#### Implementation

- [Label](https://ui5.sap.com/#/entity/sap.m.Label) (SAPUI5 samples)
- [Label](https://ui5.sap.com/#/api/sap.m.Label) (SAPUI5 API reference)
- [Hyphenation for Text Controls](https://ui5.sap.com/#/topic/6322164936f047de941ec522b95d7b70) (SAPUI5 documentation)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/label/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/label": {"": "page-top", "label": "page-top", "sapmlabel": "page-sapmlabel", "usage": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "optional-fields": "usage-optional-fields", "required-fields": "usage-required-fields", "label-placement": "usage-label-placement", "styles": "usage-styles", "wrapping": "usage-wrapping", "hyphenation": "usage-hyphenation", "guidelines": "usage-guidelines", "localization": "usage-localization", "related-links": "usage-related-links", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/label/usage": {"": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "optional-fields": "usage-optional-fields", "required-fields": "usage-required-fields", "label-placement": "usage-label-placement", "styles": "usage-styles", "wrapping": "usage-wrapping", "hyphenation": "usage-hyphenation", "guidelines": "usage-guidelines", "localization": "usage-localization", "related-links": "usage-related-links", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}} -->
