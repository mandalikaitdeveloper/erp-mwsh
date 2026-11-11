# Object List Item

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/object-list-item)

The object list item offers a quick overview of an object within a list.

<a id="page-sapmobjectlistitem--sapmlist"></a>

#### sap.m.ObjectListItem \| sap.m.List

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/object-list-item/usage)

<a id="usage-intro"></a>

## Intro

The object list item offers a quick overview of an object within a list. Typically, it is used in the list of a list-detail application using the [flexible column layout](../page-types/page-layouts/flexible-column-layout.md#page-top). The object list items usually allow the user to navigate to the details of an object. Therefore, the object list item should only contain essential information that is necessary for the user to identify which object to work on first.

![Object list item](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/object-list-item/media_1f45470c7866e6bf8083da18bf1c214a3a08ea800.png?width=750&format=png&optimize=medium)

*Object list item*

<a id="usage-responsiveness"></a>

## Responsiveness

The object list item’s text sizes are limited due to truncation. The title wraps once and truncates after two lines. The key attribute also truncates if it does not have enough space. Apps therefore need to use [formatters](../foundations/best-practices/ui-elements/formatting/formatting-numbers.md#page-top), for example, to transform *1,659,963,900.42* into *1.7 B*. (Note that this transformation is language-specific.)

Status texts (on the right) and object attributes (on the left) do not wrap, but only truncate. Status texts can have a semantic color (to reflect the state) and an optional icon. The object attributes are placed next to the status texts. If they do not have a neighboring status text, they use the full width available for the list item.

<a id="usage-components"></a>

## Components

The object list item provides the following optional data:

- Title of the object instance, which acts as the main identifier (title)
- Key attribute (number) \+ unit (numberUnit)
- [Object status](object-display-elements.md) (sap.m.ObjectStatus)
- List of object attributes (sap.m.ObjectAttribute)
- Introductory text indicating the origin of the object, such as *Forwarded by…* or *On Behalf of…* (intro)
- Icon that identifies the object (icon)

The first status line can contain indicator icons for locked items, favorites, or items that have been flagged for follow-up.

![Object list item examples (with attributes, status, locking, flag, and favorites)](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/object-list-item/media_169ba776d062b3304576189689dfbc856c7f4a90b.png?width=750&format=png&optimize=medium)

*Object list item examples (with attributes, status, locking, flag, and favorites)*

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

List item behavior and interaction is similar for all list item variants and is therefore described in the [list overview](list-overview.md#page-top) article.

<a id="usage-guidelines"></a>

## Guidelines

- An icon in front of the title requires a lot of space. Ensure there is sufficient space available if you are planning to use one.
- This control can only throw one event. Therefore, object list items cannot contain an additional link.
- Display the [date](../foundations/best-practices/ui-elements/formatting/formatting-dates.md#page-top) within the title in the long format and within the attributes in the medium format.
- Avoid long descriptive texts. They may not be displayed due to truncation.

<a id="usage-resources"></a>

## Resources

<a id="usage-elements-and-controls-1"></a>

#### Elements and Controls

- [List](list-overview.md#page-top) (guidelines)
- [Object Display Components](object-display-elements.md#page-top) (guidelines)

<a id="usage-implementation-1"></a>

#### Implementation

- [Object List Item](https://ui5.sap.com/#/entity/sap.m.ObjectListItem) (SAPUI5 samples)
- [List](https://ui5.sap.com/#/entity/sap.m.List) (SAPUI5 samples)
- [Object List Item](https://ui5.sap.com/#/api/sap.m.ObjectListItem) (SAPUI5 API reference)
- [List](https://ui5.sap.com/#/api/sap.m.List.html) (SAPUI5 API reference)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/object-list-item/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/object-list-item": {"": "page-top", "object-list-item": "page-top", "sapmobjectlistitem--sapmlist": "page-sapmobjectlistitem--sapmlist", "usage": "tab-usage", "intro": "usage-intro", "responsiveness": "usage-responsiveness", "components": "usage-components", "behavior-and-interaction": "usage-behavior-and-interaction", "guidelines": "usage-guidelines", "resources": "usage-resources", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/object-list-item/usage": {"": "tab-usage", "intro": "usage-intro", "responsiveness": "usage-responsiveness", "components": "usage-components", "behavior-and-interaction": "usage-behavior-and-interaction", "guidelines": "usage-guidelines", "resources": "usage-resources", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}} -->
