# Smart Form

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/smart-form)

The smart form control creates a form. If used with smart fields, the smart form provides both read-only and editable views, and OData annotations for the smart fields are taken into account.

<a id="page-sapuicompsmartformsmartform"></a>

#### sap.ui.comp.smartform.SmartForm

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/smart-form/usage)

<a id="usage-intro"></a>

## Intro

The smart form control creates a [form](form.md#page-top). If used with [smart fields](smart-field.md#page-top), the smart form provides both read-only and editable views, and OData annotations for the smart fields are taken into account. The smart form also provides a [toolbar](toolbar-overview.md#page-top) with a [title](title.md#page-top).

<a id="usage-when-to-use"></a>

## When to Use

<a id="usage-use-the-smart-form-if"></a>

### Use the smart form if:

- You use an OData service for your app (OData version 2 only).
- You are using only (or primarily) [smart fields](smart-field.md#page-top) inside your [form](form.md#page-top). In this case, the smart form is faster to implement.

<a id="usage-do-not-use-the-smart-form-if"></a>

### Do not use the smart form if:

- You use a different technology to OData version 2\. Use the [form or simple form](form.md#page-top).
- You need several other controls in your form that are not provided by the [smart field](smart-field.md#page-top), such as [buttons](button.md#page-top), [progress indicators](progress-indicator.md#page-top), or [sliders](slider.md#page-top). In this case, use the form or simple form.
- You just want to display a few fields within a very strict layout (such as in the [object page header facets](../page-types/floorplans/object-page.md#usage-dynamic-page-header-mandatory)). In this case, use layout containers for placing the controls.
- You want to place several [input fields](input-field.md#page-top) in one column of the [responsive table](responsive-table.md#page-top). In this case, use layout containers for placing the controls.

<a id="usage-components"></a>

## Components

The smart form consists of a [toolbar](toolbar-overview.md#page-top) and a [form](form.md#page-top).

<a id="usage-toolbar"></a>

### Toolbar

The following options are provided:

1. Expand/collapse button
2. Title
3. App-specific actions

<a id="usage-expandcollapse-button"></a>

#### Expand/Collapse Button

The expand/collapse [button](button.md#page-top) is optional (properties: expandable,\
expanded). It shows or hides the [form](form.md#page-top).

![Expanded smart form](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/smart-form/media_148f43ae8402e44ccb124c8141019c1cb70ae4d9c.png?width=750&format=png&optimize=medium)

*Expanded smart form*

![Collapsed smart form](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/smart-form/media_11128af92bd02bcee6d0dac433330fe4fa6261d51.png?width=750&format=png&optimize=medium)

*Collapsed smart form*

guideline

- Do not use the expand/collapse button in object pages.
- Even in other places, it is not usually recommended.

<a id="usage-title"></a>

#### Title

The [title](title.md#page-top) is optional (property: title).

<a id="usage-app-specific-actions"></a>

#### App-Specific Actions

App-specific actions can only be added using a custom [toolbar](form.md#page-top) (aggregation: customToolbar).

guideline

For custom actions, follow the guidelines for [object handling](../foundations/best-practices/global-patterns/object-handling/manage-objects.md#page-top).

hint

The smart form can add its [title](title.md#page-top) to the custom toolbar.

<a id="usage-form"></a>

### Form

The form consists of form groups (sap.ui.comp.smartform.Group) and a [layout](form.md#usage-column-layout).

<a id="usage-form-groups"></a>

#### Form Groups

Each form group comes with:

- A [title](title.md#page-top)
- One or several form elements and/or semantic form elements

Form elements (sap.ui.comp.smartform.GroupElement) consist of a [label](label.md#page-top) and one or several UI elements. If [smart fields](smart-field.md#page-top) are used, the label is automatically provided by the corresponding metadata. If more than one smart field is used, define which label to display (GroupElement, property: elementForLabel).

The semantic form element (sap.ui.comp.smartform.SemanticGroupSlement) provides additional support when more than one control is attached to a single label. In display mode, the corresponding [texts](text.md#page-top) are displayed as a single value and therefore use less space. You can define a delimiter, which is shown between the fields.

![A semantic form element in edit mode](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/smart-form/media_12b4b41ab2bccf5dba5b577ed98f2a19098bdabca.png?width=750&format=png&optimize=medium)

*A semantic form element in edit mode*

![The same semantic form element in display mode](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/smart-form/media_1726001e5b00f76134d26025d830fc4fd1f84cc76.png?width=750&format=png&optimize=medium)

*The same semantic form element in display mode*

guideline

When using more than one control in a form element, consider the semantic form element. In most cases, it will be the better choice.

hint

- Ideally, use only [smart fields](smart-field.md#page-top).
- If this is not possible, use [only controls](form.md#usage-components) that implement the IFormContent interface. Other controls could damage the visual layout, keyboard support, and screen reader support.

<a id="usage-layout"></a>

#### Layout

The layout defines how the form groups and form elements are placed on the screen, depending on the available width (aggregation: layout). There are two layout options: [column layout](form.md#usage-column-layout) and [responsive grid layout](form.md#usage-responsive-grid-layout).

guideline

- Always use the [column layout](form.md#usage-column-layout).
- If using a smart form on an object page, [additional guidelines](../page-types/floorplans/object-page.md#usage-forms-within-the-object-page) apply.

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

<a id="usage-display-and-edit-mode"></a>

### Display and Edit Mode

In display mode, the line height for each row is reduced (property: editable). This results in less white space between two lines of text. This setting is passed to all [smart fields](smart-field.md#page-top) inside the smart form, which then also switch automatically.

hint

Controls other than the smart field need to be adapted manually.

<a id="usage-validation"></a>

### Validation

The smart form offers two validation modes: standard and asynchronous (property: validationMode). The standard validation mode works only for [smart fields](smart-field.md#page-top) and only with synchronous validation.

hint

Always use the asynchronous mode: it works for all form elements, not only for [smart fields](smart-field.md#page-top).

<a id="usage-responsiveness"></a>

## Responsiveness

The smart form acts exactly like the embedded controls. For details, see:

- [Overflow Toolbar](label.md)
- [Form / Simple Form](form.md#page-top)
- [Smart Field](smart-field.md#page-top)

![Size S](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/smart-form/media_1e81a49127481d19d827aaef4f92649b7cb610829.png?width=750&format=png&optimize=medium)

*Size S*

![Size M](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/smart-form/media_173a14db9fa3fe3efa2f2826436044b84acbd89af.png?width=750&format=png&optimize=medium)

*Size M*

![Size L](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/smart-form/media_11eaa1df9158f8551576c84b3addb259dcb74cf36.png?width=750&format=png&optimize=medium)

*Size L*

![Size XL](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/smart-form/media_178c5185b925e0ad66d4d684a4e9b979bffa9d8a8.png?width=750&format=png&optimize=medium)

*Size XL*

<a id="usage-example"></a>

## Example

![Smart form in edit mode](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/smart-form/media_194c4342ffe09193a4fb87a435085a05790fccb30.png?width=750&format=png&optimize=medium)

*Smart form in edit mode*

![The same smart form in display mode](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/smart-form/media_1c2d79bb76b3613a78edabe1f30c12e0f0860baa7.png?width=750&format=png&optimize=medium)

*The same smart form in display mode*

<a id="usage-top-tips"></a>

## Top Tips

- Use [smart fields](smart-field.md#page-top) wherever it makes sense.
- Use the [column layout](form.md#usage-column-layout).
- When using one [label](label.md#page-top) for several controls, consider the semantic form element.

<a id="usage-properties"></a>

## Properties

The following properties are available for sap.ui.comp.smartform.SmartForm:

- The property: checkButton adds a button labeled *Check* to the toolbar. The button triggers front-end validation on available smart fields. Do not use it. Follow the guidelines for form field validation instead.
- The property: editToggable adds an icon-only button to the toolbar, which switches the editable property. Do not use it. Follow the guidelines for object handling instead.
- The property: entityType is used for key user adaptations.
- The property: flexEnabled is used for key user adaptations.
- The property: horizontalLayoutGroupElementMinWidth only works with the horizontal layout, which is deprecated. Do not use it. Use the column layout instead.
- The property: ignoredFields is used for key user adaptations.
- The property: importance hides all smart fields with lower importance. Do not use it.
- The property: useHorizontalLayout only works with the horizontal layout, which is deprecated. Use the column layout instead.

The following properties are available for sap.ui.comp.smartform.Group:

- The property: horizontalLayoutGroupElementMinWidth only works with the horizontal layout, which is deprecated. Use the column layout instead.
- The property: label is deprecated. Use the aggregation: title instead.
- The property: useHorizontalLayout only works with the horizontal layout, which is deprecated. Use the column layout instead.
- The aggregation: layout is deprecated. Use the aggregation: layoutData instead.

<a id="usage-related-links"></a>

## Related Links

<a id="usage-elements-and-controls-1"></a>

#### Elements and Controls

- [Form / Simple Form](form.md#page-top) (guidelines)
- [Smart Field](smart-field.md#page-top) (guidelines)
- [Toolbar Overview](toolbar-overview.md#page-top) (guidelines)
- [Object Handling](../foundations/best-practices/global-patterns/object-handling/manage-objects.md#page-top) (guidelines)
- [Object Page Floorplan](../page-types/floorplans/object-page.md#page-top) (guidelines)

<a id="usage-implementation-1"></a>

#### Implementation

- [Smart Form](https://ui5.sap.com/#/entity/sap.ui.comp.smartform.SmartForm) (SAPUI5 samples)
- [Smart Form](https://ui5.sap.com/#/api/sap.ui.comp.smartform.SmartForm) (SAPUI5 API reference)
- [Smart Form](https://ui5.sap.com/#/topic/99e33bdfde074bb48d2e603fa5ecd2d0) (Developer Guide)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/smart-form/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/smart-form": {"": "page-top", "smart-form": "page-top", "sapuicompsmartformsmartform": "page-sapuicompsmartformsmartform", "usage": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "use-the-smart-form-if": "usage-use-the-smart-form-if", "do-not-use-the-smart-form-if": "usage-do-not-use-the-smart-form-if", "components": "usage-components", "toolbar": "usage-toolbar", "expandcollapse-button": "usage-expandcollapse-button", "title": "usage-title", "app-specific-actions": "usage-app-specific-actions", "form": "usage-form", "form-groups": "usage-form-groups", "layout": "usage-layout", "behavior-and-interaction": "usage-behavior-and-interaction", "display-and-edit-mode": "usage-display-and-edit-mode", "validation": "usage-validation", "responsiveness": "usage-responsiveness", "example": "usage-example", "top-tips": "usage-top-tips", "properties": "usage-properties", "related-links": "usage-related-links", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/smart-form/usage": {"": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "use-the-smart-form-if": "usage-use-the-smart-form-if", "do-not-use-the-smart-form-if": "usage-do-not-use-the-smart-form-if", "components": "usage-components", "toolbar": "usage-toolbar", "expandcollapse-button": "usage-expandcollapse-button", "title": "usage-title", "app-specific-actions": "usage-app-specific-actions", "form": "usage-form", "form-groups": "usage-form-groups", "layout": "usage-layout", "behavior-and-interaction": "usage-behavior-and-interaction", "display-and-edit-mode": "usage-display-and-edit-mode", "validation": "usage-validation", "responsiveness": "usage-responsiveness", "example": "usage-example", "top-tips": "usage-top-tips", "properties": "usage-properties", "related-links": "usage-related-links", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}} -->
