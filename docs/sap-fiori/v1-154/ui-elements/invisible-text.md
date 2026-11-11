# Invisible Text

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/invisible-text)

The invisible text control provides a simple hidden text that can be used by assistive technologies such as screen readers to provide contextual information.

<a id="page-sapuicoreinvisibletext"></a>

#### sap.ui.core.InvisibleText

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/invisible-text/usage)

<a id="usage-intro"></a>

## Intro

The invisible text control provides a simple hidden text that can be used by assistive technologies such as screen readers to provide contextual information.

<a id="usage-when-to-use"></a>

## When to Use

<a id="usage-use-invisible-text-if"></a>

### Use invisible text if:

- You need to make contextual information that is visible for sighted users available to users of assistive technologies, such as screen readers.
- You need to provide contextual information specifically for users of assistive technologies (not required by sighted users).

<a id="usage-do-not-use-invisible-text-if"></a>

### Do not use invisible text if:

- You want to provide additional information for users of assistive technologies that is not available for sighted users. While you should not discriminate users of assistive technologies, you should also not give them “privileges” .
- You want to hide information. It might still be available for users of assistive technologies.
- You want to hide long texts. The information is probably important enough to be shown! Furthermore, short texts are far more convenient, even for users of assistive technologies.

<a id="usage-examples"></a>

## Examples

Here are some examples of use cases that require invisible texts:

- A title that sighted users don’t need (for example, a title for a [form](form.md#page-top) or [table](../foundations/best-practices/ui-elements/tables/table-overview.md#page-top)).

- A [form](form.md#page-top) row with more than one form element: Use the concatenated [label](label.md#page-top) for sighted users and single invisible texts for users of assistive technologies.

![A form with two fields in one row](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/invisible-text/media_1bb653aeb0da45903951b29fa321db56586b9f21c.png?width=750&format=png&optimize=medium)

*A form with two fields in one row*

- A [label](label.md#page-top) that sighted users don’t need (for example, for a group of [radio buttons](radio-button.md#page-top)).

![A group of radio buttons without a visible label](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/invisible-text/media_182a9e724878678ad5f5c4fb2a56b24eb70c9901b.png?width=750&format=png&optimize=medium)

*A group of radio buttons without a visible label*

- A visual element without any kind of label, such as a [busy indicator](busy-indicator.md#page-top) animation.

![Animation for loading](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/invisible-text/media_15e64b5a30cf1577bc2580b6bbf3c52d6c617e144.png?width=750&format=png&optimize=medium)

*Animation for loading*

- Information about uncommon states or properties, such as semantic states.

![Buttons use the invisible text control to announce their type](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/invisible-text/media_199117529240702601823ef947e0c86b7aecfd01e.png?width=750&format=png&optimize=medium)

*Buttons use the invisible text control to announce their type*

<a id="usage-properties"></a>

## Properties

The properties busy, busyIndicatorDelay, and visible have no effect. Do not use them.

<a id="usage-top-tips"></a>

## Top Tips

- Provide short and meaningful texts. Adhere to the text guidelines for [labels](label.md#page-top).
- Do not use an invisible text as a replacement for a label (property: text).

hint

It is not sufficient to just add the invisible text control. You must also assign it to the corresponding control. Unlike labels, invisible texts are not assigned automatically in [forms](form.md#page-top).

To assign the invisible text to a control, add the ID of the invisible text to the ariaLabelledBy association of the corresponding control.

<a id="usage-related-links"></a>

## Related Links

<a id="usage-elements-and-controls"></a>

#### Elements and Controls

- [Label](label.md#page-top) (guidelines)
- [Form](form.md#page-top) (guidelines)

<a id="usage-implementation"></a>

#### Implementation

- [Invisible Text](https://ui5.sap.com/#/entity/sap.ui.core.InvisibleText) (SAPUI5 samples)
- [Invisible Text](https://ui5.sap.com/#/api/sap.ui.core.InvisibleText) (SAPUI5 API reference)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/invisible-text/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/invisible-text": {"": "page-top", "invisible-text": "page-top", "sapuicoreinvisibletext": "page-sapuicoreinvisibletext", "usage": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "use-invisible-text-if": "usage-use-invisible-text-if", "do-not-use-invisible-text-if": "usage-do-not-use-invisible-text-if", "examples": "usage-examples", "properties": "usage-properties", "top-tips": "usage-top-tips", "related-links": "usage-related-links", "elements-and-controls": "usage-elements-and-controls", "implementation": "usage-implementation"}, "/design-system/fiori-design-web/v1-154/ui-elements/invisible-text/usage": {"": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "use-invisible-text-if": "usage-use-invisible-text-if", "do-not-use-invisible-text-if": "usage-do-not-use-invisible-text-if", "examples": "usage-examples", "properties": "usage-properties", "top-tips": "usage-top-tips", "related-links": "usage-related-links", "elements-and-controls": "usage-elements-and-controls", "implementation": "usage-implementation"}} -->
