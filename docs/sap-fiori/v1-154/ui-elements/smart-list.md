# Smart List

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/smart-list)

You can use the smart list control to create lists or trees.

<a id="page-sapuicompsmartlistsmartlist"></a>

#### sap.ui.comp.smartlist.SmartList

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/smart-list/usage)

<a id="usage-intro"></a>

## Intro

You can use the smart list control to create lists or trees.

![Smart list as list](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/smart-list/media_1b94ab65835677a74e9c0e573b679b916946adf82.png?width=750&format=png&optimize=medium)

*Smart list as list*

![Smart list as tree](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/smart-list/media_155ba59d62e1bc392813c1a49129c1bb6d1ad4d1b.png?width=750&format=png&optimize=medium)

*Smart list as tree*

information

Unlike most smart controls, the smart list does not use annotations to create the content automatically.

<a id="usage-when-to-use"></a>

## When to Use

You can use the smart list if you use an OData service for your app (OData version 2 only).

For detailed recommendations on when to use a list or a tree, see the corresponding guideline articles:

- [When to use a list](list-overview.md#tab-usage)
- [When to use a tree](tree.md#tab-usage)

<a id="usage-components"></a>

## Components

The smart list control consists of an [overflow toolbar](toolbar-overview.md#page-top) (1) in combination with either the [list control](list-overview.md#page-top) (2) or the [tree control](tree.md#page-top) (3).

Smart list used as a **list**:

(1) An overflow toolbar on the top\
(2) List control below

![List components](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/smart-list/media_1ae1d3ba98a064b7cc28132d19affddc1a15d78a7.png?width=750&format=png&optimize=medium)

*List components*

Smart list used as a **tree**:

(1) An overflow toolbar on the top\
(3) Tree control below

![Tree components](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/smart-list/media_1b7b115099c5156e41ccbcd3b3d63f038ced868b2.png?width=750&format=png&optimize=medium)

*Tree components*

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

The individual controls mentioned in the *Components* section behave exactly as they would on their own.

For more information, see the respective guidelines:

- [**Overflow Toolbar**: Behavior and Interaction](toolbar-overview.md#usage-behavior-and-interaction)
- [**List Control**: Behavior and Interaction](list-overview.md#usage-behavior-and-interaction)
- [**Tree Control**: Behavior and Interaction](tree.md#usage-behavior-and-interaction-incl-gestures)

<a id="usage-responsiveness"></a>

## Responsiveness

Both smart list variants are responsive. Each embedded control behaves as specified.

The following schematic examples show how list and tree use cases appear on different devices.

![Responsive list \- Size S](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/smart-list/media_18262598e5af1eb56ed91b5bc5e42e74cb61518d0.png?width=750&format=png&optimize=medium)

*Responsive list \- Size S*

![Responsive list \- Size M](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/smart-list/media_1e857b3bbced4e7cbc03b015c0bdf0572376c7ca5.png?width=750&format=png&optimize=medium)

*Responsive list \- Size M*

![Responsive list \- Size L](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/smart-list/media_1738f9326a5d28bbfdb214c39b0840431d38ac01c.png?width=750&format=png&optimize=medium)

*Responsive list \- Size L*

![Responsive tree \- Size S](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/smart-list/media_17526f22c198bc72521caad88b2f8cdff994e0db5.png?width=750&format=png&optimize=medium)

*Responsive tree \- Size S*

![Responsive tree \- Size M](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/smart-list/media_1035dbc0e2f536022f3c705c2147c2e422b051d7a.png?width=750&format=png&optimize=medium)

*Responsive tree \- Size M*

![Responsive tree \- Size L](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/smart-list/media_1738f9326a5d28bbfdb214c39b0840431d38ac01c.png?width=750&format=png&optimize=medium)

*Responsive tree \- Size L*

For more information, see the respective guidelines:

- [**Overflow Toolbar**: Responsiveness](toolbar-overview.md#usage-responsiveness)
- [**List Control**: Responsiveness](list-overview.md#usage-responsiveness)
- [**Tree Control**: Responsiveness](tree.md#usage-responsiveness)

<a id="usage-top-tips"></a>

## Top Tips

<a id="usage-list-or-tree-what-you-should-consider"></a>

#### List or tree? What you should consider

Due to their one-dimensional layout, lists are much easier for users to grasp than trees. First consider if you can use a list to present your data. Only use a tree if your data requires a hierarchy. Make sure that the nodes are clearly labeled and that information is not nested too deeply.

hint

The listType property controls whether the smart list presents itself as a list or tree. It must be appended by either List or Tree to work.

<a id="usage-more-guidelines-and-tips-for-each-component-of-the-smart-list"></a>

#### More guidelines and tips for each component of the smart list

- Guidelines and tips for **[toolbars](toolbar-overview.md#usage-guidelines)**
- Guidelines and tips for **[lists](list-overview.md#usage-guidelines)**
- Guidelines and tips for **[trees](tree.md#usage-guidelines)**

<a id="usage-related-links"></a>

## Related Links

<a id="usage-elements-and-controls-1"></a>

#### Elements and Controls

- [Overflow Toolbar](toolbar-overview.md#page-top) (Guideline)
- [List](list-overview.md#page-top) (Guideline)
- [Tree](tree.md#page-top) (Guideline)

<a id="usage-implementation-1"></a>

#### Implementation

- [Smart List](https://ui5.sap.com/#/entity/sap.ui.comp.smartlist.SmartList) (SAPUI5 samples)
- [Smart List](https://ui5.sap.com/#/api/sap.ui.comp.smartlist.SmartList) (SAPUI5 API reference)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/smart-list/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/smart-list": {"": "page-top", "smart-list": "page-top", "sapuicompsmartlistsmartlist": "page-sapuicompsmartlistsmartlist", "usage": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "components": "usage-components", "behavior-and-interaction": "usage-behavior-and-interaction", "responsiveness": "usage-responsiveness", "top-tips": "usage-top-tips", "list-or-tree-what-you-should-consider": "usage-list-or-tree-what-you-should-consider", "more-guidelines-and-tips-for-each-component-of-the-smart-list": "usage-more-guidelines-and-tips-for-each-component-of-the-smart-list", "related-links": "usage-related-links", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/smart-list/usage": {"": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "components": "usage-components", "behavior-and-interaction": "usage-behavior-and-interaction", "responsiveness": "usage-responsiveness", "top-tips": "usage-top-tips", "list-or-tree-what-you-should-consider": "usage-list-or-tree-what-you-should-consider", "more-guidelines-and-tips-for-each-component-of-the-smart-list": "usage-more-guidelines-and-tips-for-each-component-of-the-smart-list", "related-links": "usage-related-links", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}} -->
