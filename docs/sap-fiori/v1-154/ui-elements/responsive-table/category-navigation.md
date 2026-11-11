# Category Navigation

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/responsive-table/category-navigation)

You can use the category navigation pattern to replace tree-like structures with only a few levels in a responsive environment. In this pattern, the breadcrumb control replaces the title control. The category navigation pattern is used only in rare cases.

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/responsive-table/category-navigation/usage)

<a id="usage-intro"></a>

## Intro

You can use the category navigation pattern to replace tree-like structures with only a few levels in a responsive environment. In this pattern, the breadcrumb control replaces the title control. The category navigation pattern is used only in rare cases.

<a id="usage-usage"></a>

## Usage

<a id="usage-use-category-navigation-if"></a>

### Use category navigation if:

- You need to show categorized data in a responsive environment.
- You need to replace a [tree table](../tree-table.md#page-top) on tablets and smartphones, and the tree table has a maximum of five levels.
- You need to show hierarchical data with different details at each level, which cannot be represented in a tree table.

<a id="usage-do-not-use-category-navigation-if"></a>

### Do not use category navigation if:

- You need only two levels, and the upper level identifies the category. In this case, use a grouped responsive table instead.
- You need more than five levels. In this case, use a tree table.\
  On a smartphone or tablet device, try to display the data on just five levels. You can do this in one of two ways:

  - Remove unnecessary root levels.
  - Offer the same items in different branches.

<a id="usage-responsiveness"></a>

## Responsiveness

The pattern is based on a [responsive table](../responsive-table.md#page-top). In contrast to the standard responsive table, the title is used to display a breadcrumb showing the current level.

The breadcrumb control determines the text of the current/last element in the breadcrumb path. It only consists of text (string element).

The responsiveness is handled by the control: As soon as the breadcrumb is truncated, it provides a dropdown menu to access further navigation levels.

![Category navigation \- Size S](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/responsive-table/category-navigation/media_16ea748199d8c402123173db74045f3537b3b5388.png?width=750&format=png&optimize=medium)

*Category navigation \- Size S*

![Category navigation \- Size M](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/responsive-table/category-navigation/media_1b76c70a15ab6c8d90cf79301f014e369cfafbe70.png?width=750&format=png&optimize=medium)

*Category navigation \- Size M*

![Category navigation \- Size L](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/responsive-table/category-navigation/media_1b9778ca51e0547f92926ebfa7b2d38ee98c18901.png?width=750&format=png&optimize=medium)

*Category navigation \- Size L*

<a id="usage-layout"></a>

## Layout

The breadcrumb appears in the [toolbar](../table-bar.md#page-top), and replaces the table title.

At any given level, the responsive table contains the individual line items, including their column header, as well as the categories available for further drilldown.

![Category navigation \- Layout](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/responsive-table/category-navigation/media_172ed12b496100cf6abefdb35e60959f29bd22571.png?width=750&format=png&optimize=medium)

*Category navigation \- Layout*

<a id="usage-components"></a>

## Components

Use the breadcrumb control to implement the category navigation pattern. Display the navigation levels as text. Use [links](../link.md#page-top) for the titles of all levels above the current level to enable fast navigation across the levels.

![A breadcrumb showing three levels](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/responsive-table/category-navigation/media_1d0efbbba4ed4e54a55f8d84383c8f64ce45e0adb.png?width=750&format=png&optimize=medium)

*A breadcrumb showing three levels*

If only the root level is displayed, there is no link.

![A breadcrumb showing the root level only](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/responsive-table/category-navigation/media_1688471abcf88d5acafa512b77abddc4cf342d188.png?width=750&format=png&optimize=medium)

*A breadcrumb showing the root level only*

When the breadcrumb is truncated, breadcrumb control provides a dropdown menu with the hidden navigation levels. The breadcrumb shows the title of the currently selected level.

![Breadcrumb changes to a dropdown menu if there is insufficient space](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/responsive-table/category-navigation/media_1d9d9727295629547168c3cc665ea1754629c7f07.png?width=750&format=png&optimize=medium)

*Breadcrumb changes to a dropdown menu if there is insufficient space*

Use one or several responsive tables to list the items for the different levels, depending on the columns shown on each level.

![Responsive table](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/responsive-table/category-navigation/media_1ce37bc974ad3dcc82c1f96d2df44a4d29bcbb7e6.png?width=750&format=png&optimize=medium)

*Responsive table*

Within the responsive table, use the item navigation mode for container items.

![Container item with navigation indicator](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/responsive-table/category-navigation/media_1e5ee546efff8a53dc8094850e857396c114cf474.png?width=750&format=png&optimize=medium)

*Container item with navigation indicator*

Do not use the navigation mode for leaf items.

![Leaf item without navigation indicator](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/responsive-table/category-navigation/media_17259f28c3294ec58b91ea9b8813bcf4181b53506.png?width=750&format=png&optimize=medium)

*Leaf item without navigation indicator*

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

<a id="usage-initial-state"></a>

### Initial State

Initially, this pattern looks like a standard responsive table with control items.

<a id="usage-navigation-to-second-level-drill-in"></a>

### Navigation to Second Level (Drill-In)

Clicking an item drills into it in one of the following ways:

- The content of the responsive table is changed (if all columns are the same on the second level).
- The entire responsive table is changed (if there are different columns on the second level).

<a id="usage-navigation-to-third-level"></a>

### Navigation to Third Level

You can offer further navigation at item level. The breadcrumb adapts accordingly.

Leaves at the second level do not offer further navigation.

![Initial state](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/responsive-table/category-navigation/media_1792be8cbd616f7dab01f9a975065d48a27d54c0d.png?width=750&format=png&optimize=medium)

*Initial state*

![State after navigating to the second level](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/responsive-table/category-navigation/media_135ce8c6709df26354aaf06340fa563928ac064b2.png?width=750&format=png&optimize=medium)

*State after navigating to the second level*

![State after navigating to the third level](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/responsive-table/category-navigation/media_19717f62a125df8e929eedf9ea7ffff7de9fc1467.png?width=750&format=png&optimize=medium)

*State after navigating to the third level*

<a id="usage-guidelines"></a>

## Guidelines

<a id="usage-navigation-to-second-level-drill-in-1"></a>

### Navigation to Second Level (Drill-In)

Change the title to a breadcrumb.

Show navigation indicators if there are more levels.

![State after navigating to the second level](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/responsive-table/category-navigation/media_135ce8c6709df26354aaf06340fa563928ac064b2.png?width=750&format=png&optimize=medium)

*State after navigating to the second level*

<a id="usage-navigation-to-third-level-1"></a>

### Navigation to Third Level

Use control items to enable further navigation.

Make sure that the breadcrumb adapts accordingly. Don’t show a navigation indicator for leaves.

![State after navigating to the third level](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/responsive-table/category-navigation/media_19717f62a125df8e929eedf9ea7ffff7de9fc1467.png?width=750&format=png&optimize=medium)

*State after navigating to the third level*

Enable backward navigation via the breadcrumb links. When the user navigates back to a higher level, show exactly the same state as before.

![If navigating back, show the former state](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/responsive-table/category-navigation/media_1792be8cbd616f7dab01f9a975065d48a27d54c0d.png?width=750&format=png&optimize=medium)

*If navigating back, show the former state*

If there is not enough space to show the entire breadcrumb, use the dropdown menu provided by the control to show the hidden navigation levels.

![Show a dropdown menu within the breadcrumb control on small screens](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/responsive-table/category-navigation/media_17abbc70811089c60fac9bc6927f90593e5f209fa.png?width=750&format=png&optimize=medium)

*Show a dropdown menu within the breadcrumb control on small screens*

Within the dropdown menu, show all parent nodes below the current node.

![Show the levels of the breadcrumb inside the dropdown menu (select)](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/responsive-table/category-navigation/media_1bcc1236bf4ca442822094caf52ff19930baf02a5.png?width=750&format=png&optimize=medium)

*Show the levels of the breadcrumb inside the dropdown menu (select)*

When the user navigates between the different levels, change only the responsive table and the breadcrumb. Do not change anything else or navigate to another page.

<a id="usage-example-drilldown-with-breadcrumb-display"></a>

#### Example: Drilldown with Breadcrumb Display

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/responsive-table/category-navigation/media_189aa479eecbba38f738a7653ea9a9f4e56d16eeb.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/responsive-table/category-navigation/media_15a124436ffdd1bc13a3de3137a2b5896743e4539.png?width=750&format=png&optimize=medium)

<a id="usage-placement"></a>

### Placement

Place the breadcrumb control in a way that makes sense to the user.

- If you are using the breadcrumb in combination with segmented buttons, place the breadcrumb above the toolbar and display the segmented buttons on the very left. That way, the page navigation is on a higher level than the view switch.

![Breadcrumb with segmented buttons in hierarchy](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/responsive-table/category-navigation/media_154341896ba53f16c20d946507d0b74686e901df1.png?width=750&format=png&optimize=medium)

*Breadcrumb with segmented buttons in hierarchy*

- If you are using the breadcrumb with a tab pattern, replace the table title with the breadcrumb and display it under the tabs.

![Breadcrumb with tabs](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/responsive-table/category-navigation/media_1b1cf5016530b63bc71942446278441f0c006610d.png?width=750&format=png&optimize=medium)

*Breadcrumb with tabs*

<a id="usage-related-links"></a>

## Related Links

<a id="usage-elements-and-controls-1"></a>

#### Elements and Controls

- [Responsive table](../responsive-table.md#page-top) (guidelines)
- [Link](../link.md#page-top) (guidelines)
- [Text](../text.md#page-top) (guidelines)
- [Select](../select.md#page-top) (guidelines)

<a id="usage-implementation-1"></a>

#### Implementation

- [Responsive table](https://ui5.sap.com/#/entity/sap.m.Table/samples) (SAPUI5 samples)
- [Responsive table](https://ui5.sap.com/#/api/sap.m.Table.html) (SAPUI5 API reference)
- [Link](https://ui5.sap.com/#/entity/sap.m.Link/samples) (SAPUI5 samples)
- [Link](https://ui5.sap.com#/api/sap.m.Link.html) (SAPUI5 API reference)
- [Text](https://ui5.sap.com/#/entity/sap.m.Text/samples) (SAPUI5 samples)
- [Text](https://ui5.sap.com/#/api/sap.m.Text.html) (SAPUI5 API reference)
- [Select](https://ui5.sap.com/#/entity/sap.m.Select/samples) (SAPUI5 samples)
- [Select](https://ui5.sap.com/#/api/sap.m.Select.html) (SAPUI5 API reference)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/responsive-table/category-navigation/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/responsive-table/category-navigation": {"": "page-top", "category-navigation": "page-top", "usage": "tab-usage", "intro": "usage-intro", "use-category-navigation-if": "usage-use-category-navigation-if", "do-not-use-category-navigation-if": "usage-do-not-use-category-navigation-if", "responsiveness": "usage-responsiveness", "layout": "usage-layout", "components": "usage-components", "behavior-and-interaction": "usage-behavior-and-interaction", "initial-state": "usage-initial-state", "navigation-to-second-level-drill-in": "usage-navigation-to-second-level-drill-in", "navigation-to-third-level": "usage-navigation-to-third-level", "guidelines": "usage-guidelines", "navigation-to-second-level-drill-in-1": "usage-navigation-to-second-level-drill-in-1", "navigation-to-third-level-1": "usage-navigation-to-third-level-1", "example-drilldown-with-breadcrumb-display": "usage-example-drilldown-with-breadcrumb-display", "placement": "usage-placement", "related-links": "usage-related-links", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/responsive-table/category-navigation/usage": {"": "tab-usage", "intro": "usage-intro", "usage": "usage-usage", "use-category-navigation-if": "usage-use-category-navigation-if", "do-not-use-category-navigation-if": "usage-do-not-use-category-navigation-if", "responsiveness": "usage-responsiveness", "layout": "usage-layout", "components": "usage-components", "behavior-and-interaction": "usage-behavior-and-interaction", "initial-state": "usage-initial-state", "navigation-to-second-level-drill-in": "usage-navigation-to-second-level-drill-in", "navigation-to-third-level": "usage-navigation-to-third-level", "guidelines": "usage-guidelines", "navigation-to-second-level-drill-in-1": "usage-navigation-to-second-level-drill-in-1", "navigation-to-third-level-1": "usage-navigation-to-third-level-1", "example-drilldown-with-breadcrumb-display": "usage-example-drilldown-with-breadcrumb-display", "placement": "usage-placement", "related-links": "usage-related-links", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}} -->
