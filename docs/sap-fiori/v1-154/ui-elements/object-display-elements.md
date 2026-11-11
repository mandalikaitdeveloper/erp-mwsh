# Object Display Components

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/object-display-elements)

There are four types of object display component: object status, object identifier, object number, and object marker. Each one is                     connected to an object and displays a certain type of                     information (status, identifier, number, marker).                     Object status: a short text that represents the semantic status of an object                     Object identifier: a short text that represents the key identifier of an object                     Object number: a short text that represents the numeric                     (key) attribute of an object and its unit                     Object marker: indicates the technical status of an object

<a id="page-sapmobjectstatus--sapmobjectidentifier--sapmobjectnumber--sapmobjectmarker-since-138"></a>

#### sap.m.ObjectStatus \| sap.m.ObjectIdentifier \| sap.m.ObjectNumber \| sap.m.ObjectMarker (since 1.38)

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/object-display-elements/usage)

<a id="usage-intro"></a>

## Intro

There are four types of object display component: object status, object identifier, object number, and object marker. Each one is connected to an object and displays a certain type of information (status, identifier, number, marker).

- **Object status**: a short text that represents the semantic status of an object
- **Object identifier**: a short text that represents the key identifier of an object
- **Object number**: a short text that represents the numeric (key) attribute of an object and its unit
- **Object marker**: indicates the technical status of an object

![From top to bottom: Examples for the object status, object identifier, object number, and object marker](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/object-display-elements/media_1d5e293aa90a85990cd3e79fbc23bdae9e037287e.png?width=750&format=png&optimize=medium)

*From top to bottom: Examples for the object status, object identifier, object number, and object marker*

<a id="usage-usage"></a>

## Usage

<a id="usage-use-the-object-display-components-if"></a>

### Use the object display components if:

- You need to display the semantic status of an object: negative, critical, positive, or neutral. Use the object status for this.
- You want to display the key number of an object. In this case, use the object number and keep the default emphasized setting.
- You need to display one or more numeric attributes of an object (for example, for objects you want to compare). Use the object number for this.
- You want to indicate the key identifier of the object. Use the object identifier for this.
- You want to display the technical state of an object (draft, unsaved changes, locked, favorite, flagged). Use the object marker for this, unless you want to display the status of the object in the business life cycle. In the latter case, consider using the object status instead.
- You need to show that the current object instance is locked by another user. Use the object marker for this.

<a id="usage-do-not-use-the-object-display-components-if"></a>

### Do not use the object display components if:

- You want to display system messages.
- They are for decoration purposes only.

<a id="usage-responsiveness"></a>

## Responsiveness

- The **object status** wraps if it is longer than the available screen width.
- The **object identifier** text wraps if the size of the screen becomes too small to display the entire text on one line.
- The **object number** does not wrap or truncate. For large numbers, use appropriate formatting.
- The **object marker** does not wrap or truncate. It comes with different display options: IconAndText, IconOnly, and Text. On size S, the display option IconAndText displays only the icon. The other options are displayed as normal.

For more information about the responsive behavior of text in general, see [Wrapping and Truncating Text](../foundations/writing-and-wording/ux-writing/wrapping-and-truncating-text.md#page-top).

![From top to bottom: Wrapping examples for the object status, object identifier, formatted object number, and two versions of the object marker](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/object-display-elements/media_10de8977a7e2199bc0845d58fed615a97e06e0dbe.png?width=750&format=png&optimize=medium)

*From top to bottom: Wrapping examples for the object status, object identifier, formatted object number, and two versions of the object marker*

<a id="usage-components"></a>

## Components

<a id="usage-object-status"></a>

### Object Status

The object status is a short text that represents the semantic status of an object.

It consists of the following:

- A semantically colored text indicating its status (property: text). We recommend using this **semantically colored text-only** option on its own. Check out the [How to Use Semantic Colors / Industry-Specific Colors](https://www.sap.com/design-system/fiori-design-web/foundations/visual/how-to-use-semantic-colors) article for color options.
- An optional icon (property: icon). If you use an icon, ensure it’s well understood in the context. You can also use the following icon set for your use case:\
  :icon-status-positive-colored positive/success\
  :icon-status-critical-colored critical/warning\
  :icon-status-negative-colored negative/error\
  Note that there is no generic icon for “neutral” across industries. If you have a neutral object status, use the text-only version, or a blank icon. Only use an icon to denote “neutral” in the app-specific business context in exceptional cases.

![Text-only object status and icon with text object status](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/object-display-elements/media_154449dfb1da66ea9edb4d075c44471724ba176bd.png?width=750&format=png&optimize=medium)

*Text-only object status and icon with text object status*

- An optional inverted visualization. Use the inverted object status if the information is crucial for the user’s actions and needs to stand out visually (for example, in [table list items](responsive-table.md#usage-highlight-items)).
- An optional link (property: active). If the object status is used as a link, a hover effect is shown on non-touch devices. Use this feature if the user needs additional information about the status (for example, in a [popover](popover.md#page-top)). Note that if you use the object status as a combination of icon and text, there is no hover effect for the icon.

![Inverted object status (left) and object status in hover state (right)](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/object-display-elements/media_1ec3d1d61253cfa89c74a47bac6647c4e118a88e3.png?width=750&format=png&optimize=medium)

*Inverted object status (left) and object status in hover state (right)*

- An optional larger font (CSS class: sapMObjectStatusLarge). Use this feature if the object status is important in the business context and needs to stand out visually in the page header (for example, [key value facets](../page-types/floorplans/object-page.md#usage-key-value-facet) in an object page).

![Larger object status in the header facet for an object page](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/object-display-elements/media_17d243cd44808af1fd451fc153330c36542dce03b.png?width=750&format=png&optimize=medium)

*Larger object status in the header facet for an object page*

guideline

- - Ensure that the context for the object status is properly described. The semantic meaning must also be understandable for color-blind people. Use the object status in combination with a label, icon, unit, or attribute to make the value state clear.
  - In rare cases, an object can have two statuses at the same time. In this case, use the inverted text-only version for the most important status, and the normal text-only version (with an optional icon) for the less important status.
  - If you use the object status in a table, follow the corresponding [sorting](responsive-table.md#usage-sort) guidelines.
  - To prevent the text being read as a link, don’t use the blue “[information state](https://www.sap.com/design-system/fiori-design-web/foundations/visual/how-to-use-semantic-colors#information)” for the object status.
  - If the object status is interactive, **add sufficient spacing to ensure that the area occupied by the object status on the screen is at least 24 x 24 px. This area must not overlap or intersect with any other components.** The minimum target size is required to comply with the [WCAG 2.2](https://www.w3.org/TR/WCAG22/#target-size-enhanced) accessibility standard.

<a id="usage-object-identifier"></a>

### Object Identifier

The object identifier is a short text that represents the key identifier of an object.

It has the following characteristics:

- A title text (property: title)
- An optional link (property: titleActive). In this case, the event can open the [quick view](quickview.md#page-top) of the object or a [popover](popover.md#page-top) for example.
- An optional additional descriptive text (property: text)

guideline

- The object identifier should be easily readable (preferably the display text and not the ID).
- If the object’s ID is necessary to distinguish between items that use the same title, it should appear as descriptive text below the title (property: text).
- If the object identifier is interactive, **add sufficient spacing to ensure that the area occupied by the object identifier on the screen is at least 24 x 24 px. This area must not overlap or intersect with any other components.** The minimum target size is required to comply with the [WCAG 2.2](https://www.w3.org/TR/WCAG22/#target-size-enhanced) accessibility standard.

![Normal object identifier, object identifier with link, and object identifier with descriptive text](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/object-display-elements/media_1b03d696d70dd6b8bd90b36bc569d62d27bfa253b.png?width=750&format=png&optimize=medium)

*Normal object identifier, object identifier with link, and object identifier with descriptive text*

<a id="usage-object-number"></a>

### Object Number

The object number is a short text that represents the numeric (key) attribute of an object and its unit.

It consists of the following:

- A colored text (property: number) based on the semantic color palette. Check out the [How to Use Semantic Colors / Industry-Specific Colors](https://www.sap.com/design-system/fiori-design-web/foundations/visual/how-to-use-semantic-colors) article for more details.
- An optional unit (property: unit).

![Emphasized and non-emphasized object numbers](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/object-display-elements/media_17d8728588d5ddc96a5ccb655fdad5e387996ef5b.png?width=750&format=png&optimize=medium)

*Emphasized and non-emphasized object numbers*

- An emphasized text which you can set to non-emphasized when you use it in the content area (property: emphasized).

![Object number used as a semantic attribute (weight)](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/object-display-elements/media_1e148cbe58beea903c716a91055d0d385460f9e30.png?width=750&format=png&optimize=medium)

*Object number used as a semantic attribute (weight)*

- An optional inverted visualization of a crucial number, which needs to visually stand out and attract the user’s attention (property: inverted). Use this visualization sparely and not more than two of them on one page.

![Inverted object numbers and normal object number in comparison](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/object-display-elements/media_162e31bb083e2ee39d541a2771dbd7db76fc937da.png?width=750&format=png&optimize=medium)

*Inverted object numbers and normal object number in comparison*

- An optional larger font (CSS class: sapMObjectNumberLarge). Use this feature if the object number is important in the business context and needs to stand out visually in the page header (for example, [key value facets](../page-types/floorplans/object-page.md#usage-key-value-facet) in an object page). Once the large font is applied, the object number can no longer be emphasized.

guideline

- Don’t use a semantic color alone to indicate a value state. Ensure that the context for the object number is properly described. The semantic meaning must also be understandable for color-blind people. Use the object number in combination with a label, icon, unit, or attribute to make the specific context of the value state in your application clear.
- The object number can also be used to visualize other semantic numeric attributes. In this case, they are not emphasized unless they are the key attribute, such as a sum.
- Emphasize the object number if it is used as a line item status in a table.

![Emphasized and non-emphasized object numbers in the header facet for an object page](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/object-display-elements/media_13ed8adb777b51cda0432d8be5954c9f7c3a9d401.png?width=750&format=png&optimize=medium)

*Emphasized and non-emphasized object numbers in the header facet for an object page*

<a id="usage-object-marker"></a>

### Object Marker

The object marker indicates the technical status of an object and can be interactive. It is enabled for the [dynamic page layout](../page-types/page-layouts/dynamic-page-layout.md#page-top), the [snapping header](https://www.sap.com/internal/fiori-design-web/snapping-header/), the object page header, the [upload set](upload-set.md#page-top) control, and the [object list item](object-list-item.md#page-top). You can represent the technical status as an icon, with an icon and text, or as text only, depending on the screen size.

Currently, the following technical statuses can be visualized by the object marker:

- Editing Status: *Draft*, *Unsaved Changes, Locked.* The editing status is part of the [draft handling](../foundations/best-practices/global-patterns/object-handling/draft-handling.md#page-top) concept.
- Favorite
- Flag

*Flag* and *Favorite* are usually displayed as icons on all screen sizes. For more information, see [Flag and Favorite](flag-and-favorite.md#page-top).

An object can have multiple technical statuses at the same time. However, because the editing statuses are mutually exclusive, users will see a maximum of 3 technical statuses for an object: *Flag*, *Favorite,* and one *Editing Status.*

hint

The app developer is responsible for the technical statuses. Every technical status has a default visualization that can be changed by the app developer depending on the usage context. For details regarding draft handling, see [How to Display the Editing Status](../foundations/best-practices/global-patterns/object-handling/draft-handling.md#page-how-to-display-the-editing-status) in the *Draft Handling* article.

If the object marker is interactive, **add sufficient spacing to ensure that the area occupied by the object marker on the screen is at least 24 x 24 px. This area must not overlap or intersect with any other components.** The minimum target size is required to comply with the [WCAG 2.2](https://www.w3.org/TR/WCAG22/#target-size-enhanced) accessibility standard.

![Icons for draft, unsaved changes, locked, favorite, and flag (from left to right)](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/object-display-elements/media_18be08e757abc9b96166b2a64971d9cb651873505.png?width=750&format=png&optimize=medium)

*Icons for draft, unsaved changes, locked, favorite, and flag (from left to right)*

![Editing status examples](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/object-display-elements/media_1e859a15ac0720482328bc3b3e2e0c348b00dbbcb.png?width=750&format=png&optimize=medium)

*Editing status examples*

<a id="usage-resources"></a>

## Resources

<a id="usage-elements-and-controls-1"></a>

#### Elements and Controls

- [How to Use Semantic Colors](https://www.sap.com/design-system/fiori-design-web/foundations/visual/how-to-use-semantic-colors) (guidelines)
- [Wrapping and Truncating Text](../foundations/writing-and-wording/ux-writing/wrapping-and-truncating-text.md#page-top) (guidelines)
- [Draft Handling](../foundations/best-practices/global-patterns/object-handling/draft-handling.md#page-top) (guidelines)
- [Flag and Favorite](flag-and-favorite.md#page-top) (guidelines)
- [Responsive Table](responsive-table.md#page-top) (guidelines)

<a id="usage-implementation-1"></a>

#### Implementation

- [Object Status](https://ui5.sap.com/#/entity/sap.m.ObjectStatus) (SAPUI5 samples)
- [Object Status](https://ui5.sap.com/#/api/sap.m.ObjectStatus) (SAPUI5 API reference)
- [Object Identifier](https://ui5.sap.com/#/entity/sap.m.ObjectIdentifier) (SAPUI5 samples)
- [Object Identifier](https://ui5.sap.com/#/api/sap.m.ObjectIdentifier) (SAPUI5 API reference)
- [Object Number](https://ui5.sap.com/#/entity/sap.m.ObjectNumber) (SAPUI5 samples)
- [Object Number](https://ui5.sap.com/#/api/sap.m.ObjectNumber) (SAPUI5 API reference)
- [Object Marker](https://ui5.sap.com/#/entity/sap.m.ObjectMarker) (SAPUI5 samples)
- [Object Marker](https://ui5.sap.com/#/api/sap.m.ObjectMarker) (SAPUI5 API reference)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/object-display-elements/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/object-display-elements": {"": "page-top", "object-display-components": "page-top", "sapmobjectstatus--sapmobjectidentifier--sapmobjectnumber--sapmobjectmarker-since-138": "page-sapmobjectstatus--sapmobjectidentifier--sapmobjectnumber--sapmobjectmarker-since-138", "usage": "tab-usage", "intro": "usage-intro", "use-the-object-display-components-if": "usage-use-the-object-display-components-if", "do-not-use-the-object-display-components-if": "usage-do-not-use-the-object-display-components-if", "responsiveness": "usage-responsiveness", "components": "usage-components", "object-status": "usage-object-status", "object-identifier": "usage-object-identifier", "object-number": "usage-object-number", "object-marker": "usage-object-marker", "resources": "usage-resources", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/object-display-elements/usage": {"": "tab-usage", "intro": "usage-intro", "usage": "usage-usage", "use-the-object-display-components-if": "usage-use-the-object-display-components-if", "do-not-use-the-object-display-components-if": "usage-do-not-use-the-object-display-components-if", "responsiveness": "usage-responsiveness", "components": "usage-components", "object-status": "usage-object-status", "object-identifier": "usage-object-identifier", "object-number": "usage-object-number", "object-marker": "usage-object-marker", "resources": "usage-resources", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}} -->
