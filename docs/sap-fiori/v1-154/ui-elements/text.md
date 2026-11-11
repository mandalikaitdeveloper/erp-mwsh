# Text

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/text)

The text control is used to display text. It generally contains the text that developers want apps to display (property: text).

<a id="page-sapmtext"></a>

#### sap.m.Text

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/text/usage)

<a id="usage-intro"></a>

## Intro

The text control is used to display text within an application. It can appear in forms, tables, and content areas to present information. Its properties include wrapping, truncation, and localization to ensure optimal display across devices.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/text/media_1b990fcb7d9cad7109c49b09952af9a0466f4cf23.png?width=750&format=png&optimize=medium)

*Text component*

<a id="usage-when-to-use"></a>

## When to Use

**Do**

Use the text component:

- If you want to display text inside a [form](form.md#page-top), [table](../foundations/best-practices/ui-elements/tables/table-overview.md#page-top), or other content area.

**Don't**

Don’t use the text component:

- If you want to label another component (such as an input field). Use the [label](label.md#page-top) instead.

<a id="usage-anatomy"></a>

## Anatomy

The text control consists of a single visual element: the text area. This area displays the defined text and adapts its size and formatting based on properties like wrapping and truncation.

1. **Text area**

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/text/media_11648eea8ab0a5d57367fb40e9676f0cb7478eaf9.png?width=750&format=png&optimize=medium)

Anatomy of the text control showing its main element

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

<a id="usage-wrapping-and-truncation"></a>

### Wrapping and Truncation

A text can wrap, truncate, or combine wrapping and truncation. In the combined variant, you define a maximum number of lines. The text wraps until the last line is reached and truncates at the end of the last line.

<a id="usage-text-wraps"></a>

#### Text wraps

Text wraps to the next line when it exceeds the available width and can span multiple lines.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/text/media_1d21ef552b20f4ecca031710e590302b9d5fced6a.png?width=750&format=png&optimize=medium)

Text wraps within the text control

<a id="usage-text-truncates"></a>

#### Text truncates

Text is truncated when it exceeds the available width, and an ellipsis (…) is displayed to indicate that content continues.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/text/media_18e1d381cf29965180a60aa78e73388cbcf8fa432.png?width=750&format=png&optimize=medium)

Text truncation with ellipsis

<a id="usage-combined-wrapping-and-truncation-with-2-lines"></a>

#### Combined wrapping and truncation with 2 lines

Text wraps to multiple lines and is truncated with an ellipsis (…) when it exceeds the defined line limit.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/text/media_19886bec2758580381739a6d66c18345dcdf7ccf8.png?width=750&format=png&optimize=medium)

Combined wrapping and truncation with a defined line limit

<a id="usage-wrapping-with-hyphenation"></a>

#### Wrapping with Hyphenation

When hyphenation is enabled, long words are split into syllables and wrapped to the next line with a hyphen at the breakpoint.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/text/media_166259dbb942d850dfcf43ec14a328e9b7fcf5b59.png?width=750&format=png&optimize=medium)

Text wrapping with hyphenation enabled

<a id="usage-preserve-white-space"></a>

### Preserve White Space

Some text formats include multiple spaces or tabs, such as ID numbers or codes. By default, extra spaces collapse into a single space, but the text component can be configured to preserve white space so it appears exactly as entered.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/text/media_1ea45ea87403b4a0ae852febf2f773f8a49955323.png?width=750&format=png&optimize=medium)

*Text with and without preserved white space*

<a id="usage-empty-indicator-mode"></a>

### Empty Indicator Mode

You can display an n-dash (“–”) to denote an empty text. This can make information easier for users to scan, such as empty values in forms. Depending on the user’s language, the symbol may vary.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/text/media_1845be140d119e3d254bbef287e075288522d78c8.png?width=750&format=png&optimize=medium)

*Empty text indicator in a form displayed as n-dash (“–”)*

<a id="usage-responsiveness"></a>

## Responsiveness

The text control adapts to all screen sizes. You can set a specific width to override the default behavior. Resizing behavior depends on the app settings applied to the text control.

<a id="usage-localization"></a>

## Localization

The Text control supports both left-to-right (LTR) and right-to-left (RTL) languages. All functionality is available in RTL mode.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/text/media_13cd52da5ad6656834bfed2092e41d4c429ceb704.png?width=750&format=png&optimize=medium)

Text component in left-to-right (LTR) mode

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/text/media_1b953fe0ecde2ec92346bc3e914159441c2df64a4.png?width=750&format=png&optimize=medium)

Text component in right-to-left (RTL) mode

<a id="usage-related-links"></a>

## Related Links

<a id="usage-elements-and-controls-1"></a>

#### Elements and Controls

- [Label](label.md#page-top) (guidelines)
- [Wrapping and Truncating Text](../foundations/writing-and-wording/ux-writing/wrapping-and-truncating-text.md#page-top) (guidelines)

<a id="usage-implementation-1"></a>

#### Implementation

- [Text](https://ui5.sap.com/#/entity/sap.m.Text) (SAPUI5 samples)
- [Text](https://ui5.sap.com/#/api/sap.m.Text) (SAPUI5 API reference)
- [Hyphenation for Text Controls](https://ui5.sap.com/#/topic/6322164936f047de941ec522b95d7b70) (SAPUI5 documentation)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/text/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/text": {"": "page-top", "text": "page-top", "sapmtext": "page-sapmtext", "usage": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "behavior-and-interaction": "usage-behavior-and-interaction", "wrapping-and-truncation": "usage-wrapping-and-truncation", "text-wraps": "usage-text-wraps", "text-truncates": "usage-text-truncates", "combined-wrapping-and-truncation-with-2-lines": "usage-combined-wrapping-and-truncation-with-2-lines", "wrapping-with-hyphenation": "usage-wrapping-with-hyphenation", "preserve-white-space": "usage-preserve-white-space", "empty-indicator-mode": "usage-empty-indicator-mode", "responsiveness": "usage-responsiveness", "localization": "usage-localization", "related-links": "usage-related-links", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/text/usage": {"": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "behavior-and-interaction": "usage-behavior-and-interaction", "wrapping-and-truncation": "usage-wrapping-and-truncation", "text-wraps": "usage-text-wraps", "text-truncates": "usage-text-truncates", "combined-wrapping-and-truncation-with-2-lines": "usage-combined-wrapping-and-truncation-with-2-lines", "wrapping-with-hyphenation": "usage-wrapping-with-hyphenation", "preserve-white-space": "usage-preserve-white-space", "empty-indicator-mode": "usage-empty-indicator-mode", "responsiveness": "usage-responsiveness", "localization": "usage-localization", "related-links": "usage-related-links", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}} -->
