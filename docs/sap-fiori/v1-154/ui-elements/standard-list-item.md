# Standard List Item

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/standard-list-item)

The standard list item is a type of list item used in simple lists.

<a id="page-sapmstandardlistitem"></a>

#### sap.m.StandardListItem

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/standard-list-item/usage)

<a id="usage-intro"></a>

## Intro

The standard list item is used in simple lists to display a single data point (title) or dataset, such as a product name with a few attributes.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/standard-list-item/media_1963eab28add4a5b354d4f2cd0f73a01277669909.png?width=750&format=png&optimize=medium)

*Standard list item*

<a id="usage-when-to-use"></a>

## When to Use

Do

Use the standard list item if:

- You want to display a simple set of data in a [list](list-overview.md#page-top).
- You want to display a simple set of data as part of a list within the [select dialog](select-dialog.md#page-top).

Don't

Do not use the standard list item if:

- You want to display a business object. Use the [object list item](object-list-item.md#page-top) instead.

<a id="usage-anatomy"></a>

## Anatomy

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/standard-list-item/media_1f52b46bea0d1d0d4381f386e443b1e7f63ecb530.png?width=750&format=png&optimize=medium)

*Single list and byline list \- anatomy*

1. **Icon or image (optional):** Either displayed in the form of an icon from the SAP icon font or as an image.
2. **Title:** By default, the title font is larger if there’s no description. If you have list items with and without a description, this results in differently sized titles that are harder to read. In this case, switch off the title size adaptation (property: AdaptTitleSize).
3. **Supported elements (optional):** Status, counter, trailing icon, and buttons.
4. **Navigation indicator (optional):** Navigation indicators provide visual cues to the user about their current location and the overall process.
5. **Description area (optional):** The description area is part of the byline list components.
6. **Selector (optional):** The selector element uses a [checkbox](checkbox.md#page-top) or a [radio button](radio-button.md#page-top) to select one or more rows from a [list](list-overview.md#page-top) component.

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

The list item behavior is identical for all list item types. For more information, see the interaction details in the [list overview](list-overview.md#usage-behavior-and-interaction) article.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/standard-list-item/media_14f636a930d27ee7b837a3e973a0f7af0872a10b8.png?width=750&format=png&optimize=medium)

Standard list item hovered

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/standard-list-item/media_1aa6816190454ef2293e23ba91ad87fc089405e1b.png?width=750&format=png&optimize=medium)

Standard list item selected and in focus

**Hover**

When the user hovers over a list item, the background highlights to show it is interactive, and the cursor changes to a pointer (hand icon).

**Select and Focus**

When a list item is selected, a blue focus border appears around it, and the background remains highlighted.

<a id="usage-types"></a>

## Types

The standard list item is used for less complex entries, such as when the user selects an item in a dialog. This list item contains an optional image, a title, description, and a single info text (which can contain semantic information).

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/standard-list-item/media_13260336d2eefcec8c4a40d886eb8f5620b59ea03.png?width=750&format=png&optimize=medium)

Standard list items

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/standard-list-item/media_1b9039f0cee34d451802c3effd1dad48aca096839.png?width=750&format=png&optimize=medium)

Standard list items, each with a status

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/standard-list-item/media_12e458e00c34246f8fdfadfd16481e5d65ff7abc1.png?width=750&format=png&optimize=medium)

Standard list items, each with a counter in list selection

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/standard-list-item/media_164ee0ea1634439e2fb76c73f5080af22039ea7e2.png?width=750&format=png&optimize=medium)

Standard list items, each with a title and short description

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/standard-list-item/media_1d2ab5ecbc24ddd0861859c6d84765ee8b8b462f3.png?width=750&format=png&optimize=medium)

Standard list items, each with an icon, title, and short description

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/standard-list-item/media_17b8f218fdbc23231939afea0b8c9dea4f3b9fcf9.png?width=750&format=png&optimize=medium)

Standard list items, each with an icon, title, short description, and checkbox for selection

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/standard-list-item/media_1689989d94ed6bcaf71611b4af83b9b9e29d74293.png?width=750&format=png&optimize=medium)

Borderless byline standard list items

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/standard-list-item/media_1eb8f286c0502be9bc5faee6b35eb4290f685154d.png?width=750&format=png&optimize=medium)

Standard list items, each with an image, title, short description, checkbox for selection, and trailing icon

<a id="usage-responsiveness"></a>

## Responsiveness

The title and short description can wrap and truncate. However, we recommend keeping the text as short as possible. The semantic information text is always displayed in full.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/standard-list-item/media_1fd7d9c067de232b7dc56ba2a07ed9c696cfb0792.png?width=750&format=png&optimize=medium)

Standard list item with a truncated title

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/standard-list-item/media_1044bd29a94ee4b0b5ee981df7e7a89a4ac1ba2cb.png?width=750&format=png&optimize=medium)

Byline list item with a wrapped and truncated title and description

<a id="usage-localization"></a>

## Localization

The standard list item supports both left-to-right (LTR) and right-to-left (RTL) languages. The layout automatically adapts to match the reading direction of the language in use.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/standard-list-item/media_184073275fe354fd7b93b3c8e6c459008feb345dd.png?width=750&format=png&optimize=medium)

Standard list item displayed in left-to-right (LTR) mode

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/standard-list-item/media_1effe459e5f6868c3dd6816cb24d316c48ac9b4df.png?width=750&format=png&optimize=medium)

Standard list item displayed in right-to-left (RTL) mode

<a id="usage-related-links"></a>

## Related Links

<a id="usage-elements-and-controls-1"></a>

#### Elements and Controls

- [List](list-overview.md#page-top) (guidelines)

<a id="usage-implementation-1"></a>

#### Implementation

- [Standard List Item](https://ui5.sap.com/#/entity/sap.m.StandardListItem) (SAPUI5 samples)
- [Standard List Item](https://ui5.sap.com/#/api/sap.m.StandardListItem) (SAPUI5 API reference)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/standard-list-item/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/standard-list-item": {"": "page-top", "standard-list-item": "page-top", "sapmstandardlistitem": "page-sapmstandardlistitem", "usage": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "behavior-and-interaction": "usage-behavior-and-interaction", "types": "usage-types", "responsiveness": "usage-responsiveness", "localization": "usage-localization", "related-links": "usage-related-links", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/standard-list-item/usage": {"": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "behavior-and-interaction": "usage-behavior-and-interaction", "types": "usage-types", "responsiveness": "usage-responsiveness", "localization": "usage-localization", "related-links": "usage-related-links", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}} -->
