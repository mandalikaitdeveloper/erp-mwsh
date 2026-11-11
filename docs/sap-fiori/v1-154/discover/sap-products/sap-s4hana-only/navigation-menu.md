# Navigation Menu

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/sap-products/sap-s4hana-only/navigation-menu)

<a id="page-intro"></a>

## Intro

The navigation menu is always a click away and provides users with quick access from one work area to another. To optimize their navigation flows, users can personalize the menu with their most used spaces and their favorite S/4HANA Public Cloud apps.

information

All references to “My Home” in this article relate to the [SAP S/4HANA product home page](s4hana-product-home-page-my-home.md#page-top), which displays *My Home* on its interface.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/sap-products/sap-s4hana-only/media_1e481f5c50b31ee9c5f6d35308ba5529b1a4d1a86.png?width=750&format=png&optimize=medium)

*Navigation menu*

<a id="page-when-to-use"></a>

## When to Use

Do

Use the navigation menu:

- To give users direct access to all S/4HANA Cloud spaces and apps
- To let users organize and access apps with favorites, folder creation, and pinned spaces

Don't

Don’t use the navigation menu:

- To display elements that are different from the mandatory ones (My Home, apps and spaces)

<a id="page-anatomy"></a>

## Anatomy

![](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/sap-products/sap-s4hana-only/media_16441c85f25f6742a316bc26cfea5a9df4255e560.png?width=750&format=png&optimize=medium)

Anatomy of the navigation menu

All items below are mandatory and cannot be replaced:

1. **The hamburger toggle button:** Located in the shell bar and available from every space, it opens and closes the navigation menu.
2. **My Home:** Navigates to the SAP S/4HANA product home page.
3. **Favorite Apps section:** Users can add their favorite apps to this section and create folders in it for better organization. The *Add Apps* item navigates to the *App Finder*.
4. **My Spaces section:** Provides access to authorized spaces. Users can pin their favorite spaces in this section.
5. **All Spaces:** Opens *All Spaces* where users can pin specific spaces.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/sap-products/sap-s4hana-only/media_102ac07fcca643760c1f4295ae400087c6891ac43.png?width=750&format=png&optimize=medium)

Adding favorite apps from the App Finder

![](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/sap-products/sap-s4hana-only/media_1c94113bf96324db04728f5e2281c492c73a22f4a.png?width=750&format=png&optimize=medium)

Pinning and unpinning spaces from the All Spaces menu

<a id="page-behavior--interaction"></a>

## Behavior \& Interaction

<a id="page-openclose-the-navigation-menu"></a>

### Open/Close the Navigation Menu

Clicking the hamburger menu, alternately:

- Opens the navigation menu as a popover
- Closes the menu

Selecting a menu item or clicking outside the menu also closes the navigation menu.

<a id="page-expandcollapse-menu-sections"></a>

### Expand/Collapse Menu Sections

Clicking a submenu indicator alternately expands and collapses the section.

<a id="page-navigation-interactions"></a>

### Navigation Interactions

- Right clicking an item opens the corresponding app or space in a new tab.
- Clicking a space item navigates to the space.
- Clicking a space submenu indicator expands the menu of subspaces.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/sap-products/sap-s4hana-only/media_1b7fa2e207d92d363a3df1fdf26730c298d86e615.png?width=750&format=png&optimize=medium)

*Right clicking an app or space shows the menu item for opening it in a new tab*

<a id="page-related-links"></a>

## Related Links

<a id="page-components-1"></a>

#### Components

- [SAP S/4HANA Product Home page – My Home](s4hana-product-home-page-my-home.md#page-top) (guidelines)

<a id="page-implementation-1"></a>

#### Implementation

- [Side Navigation](https://sapui5.hana.ondemand.com/#/api/sap.tnt.SideNavigation)

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/discover/sap-products/sap-s4hana-only/navigation-menu": {"": "page-top", "navigation-menu": "page-top", "intro": "page-intro", "when-to-use": "page-when-to-use", "anatomy": "page-anatomy", "behavior--interaction": "page-behavior--interaction", "openclose-the-navigation-menu": "page-openclose-the-navigation-menu", "expandcollapse-menu-sections": "page-expandcollapse-menu-sections", "navigation-interactions": "page-navigation-interactions", "related-links": "page-related-links", "components-1": "page-components-1", "implementation-1": "page-implementation-1"}} -->
