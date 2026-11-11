# App Finder

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/integration-and-services/sap-fiori-launchpad/app-finder)

<a id="page-intro"></a>

## Intro

The app finder allows you to browse all SAP Fiori, SAP GUI, and Web Dynpro ABAP apps in one place. It is available in the edit mode of the SAP Fiori launchpad or in the [SAP Fiori user actions menu](launchpad.md).

The app finder serves two purposes:

- Discover apps and add them to the home page
- Launch less frequently-used apps directly

Depending on the launchpad implementation, the app finder may be divided into three content areas: *Catalog*, *User Menu,* and *SAP Menu*:

- The *Catalog* area contains all the SAP Fiori apps.
- The *User Menu* and *SAP Menu* areas give users access to the SAP GUI and Web Dynpro ABAP applications that appear in the corresponding menus in the back end. Together, the two back-end menus are also known as the “SAP Easy Access menu”.

![App finder](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/integration-and-services/sap-fiori-launchpad/media_13ba1291ffd940838846eceac47655f24ccc9df23.png?width=750&format=png&optimize=medium)

*App finder*

**The app finder is provided by the SAP Fiori launchpad**. **Apps use this app finder and do not have their own individual designs.**

<a id="page-responsiveness"></a>

## Responsiveness

The app finder is fully responsive and adaptive.

On size S, the width of the app box adapts to fit the screen size.

The SAP Easy Access menu (*User Menu* and *SAP Menu*) is not available on smartphones and tablets.

![App finder \- Smartphone](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/integration-and-services/sap-fiori-launchpad/media_1894a74a601a537b68e5467201c1ec10bd76d921b.png?width=750&format=png&optimize=medium)

*App finder \- Smartphone*

![App finder \- Tablet](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/integration-and-services/sap-fiori-launchpad/media_1473d3e7f363d3bd3cd98027a4cb8004f1f20b6b5.png?width=750&format=png&optimize=medium)

*App finder \- Tablet*

![App finder \- Desktop](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/integration-and-services/sap-fiori-launchpad/media_1586ba3a9dd1e98acc341d29ecdf2b222bb5c47b8.png?width=750&format=png&optimize=medium)

*App finder \- Desktop*

On smaller screens, the left panel disappears and a menu icon appears instead. Clicking the menu icon brings back the panel and provides access to the catalogs and menu folders.

![App finder \- Responsiveness](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/integration-and-services/sap-fiori-launchpad/media_1cde5d06d5fd989a5e7ee22ef82a636344fa6b4c9.png?width=750&format=png&optimize=medium)

*App finder \- Responsiveness*

<a id="page-components"></a>

## Components

<a id="page-catalog"></a>

### Catalog

The content is organized into catalog groups.

<a id="page-user-menu--sap-menu"></a>

### User Menu / SAP Menu

The content is organized into hierarchical menu folders.

<a id="page-side-panel"></a>

### Side Panel

The side panel helps the user to see all the apps for a given catalog or menu folder.

<a id="page-app-boxes"></a>

### App Boxes

The app finder contains all the apps the user is allowed to see. These are shown as app boxes. In addition, the *SAP Menu* provides access to all the functions offered by an SAP system. The content of the *SAP Menu* is independent of the user role, and is therefore the same for all users.

The interaction for adding apps from the app finder to the [home page](home-page.md#page-top) or [page](sap-fiori-launchpad-spaces.md#page-pages) depends on the source of the app (*Catalog*, *User Menu*, or *SAP Menu*).

<a id="page-behavior-and-interaction"></a>

## Behavior and Interaction

Each tile offers two actions:

1\) Clicking the tile takes the user to the app or page connected to this tile, as on the [home page](home-page.md#page-top).

2\) The pin icon button :icon-pushpin-off allows the user to add a tile to a group on the [home page](home-page.md#page-top). In the catalog, users can also remove tiles from the [home page](home-page.md#page-top) via the pin icon button.

<a id="page-adding-apps-to-the-home-page"></a>

### Adding Apps to the Home Page

information

The info in this section applies only if you use the SAP Fiori launchpad home page. If you use SAP Fiori launchpad spaces, see [Adding Apps to a Page](app-finder.md#page-adding-apps-to-a-page) below.

Each app box offers two actions:

1\) Clicking the tile takes the user to the app or page connected to this tile, as on the [home page](home-page.md#page-top).

2\) The pin icon button :icon-pushpin-off allows the user to add an app to one or several groups on the [home page](home-page.md#page-top). In the catalog, users can also remove apps from the [home page](home-page.md#page-top) using the pin icon button.

<a id="page-catalog-1"></a>

#### Catalog

Clicking the pin icon [button](../../../ui-elements/button.md#page-top) opens the *Add to Groups* [popover](../../../ui-elements/popover.md#page-top), where the user can select one or more home page groups. The user can also remove the app from the [home page](home-page.md#page-top) by unchecking it in the popover, or add the app to a new group.

When the user selects or deselects a checkbox, the app is added to or removed from the respective group. When the user clicks *Close* or anywhere outside the popover, a toast message summarizes the changes. The pin behaves like a toggle: if the app is assigned to the [home page](home-page.md#page-top), the pin is emphasized.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/integration-and-services/sap-fiori-launchpad/media_113720fe7f1345deba8f416c277aafbf2970d7580.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/integration-and-services/sap-fiori-launchpad/media_1c7bd560ab228d0f410aef0319399361e67fe6863.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/integration-and-services/sap-fiori-launchpad/media_152f2d6cfd0e65ff75b27cbf048a8d1a2a06d1efa.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/integration-and-services/sap-fiori-launchpad/media_1fb0b73b5a2882da2983784c1fd96c97f3f7264d6.png?width=750&format=png&optimize=medium)

<a id="page-user-menu--sap-menu-1"></a>

#### User Menu / SAP Menu

Clicking the pin icon [button](../../../ui-elements/button.md#page-top) :icon-pushpin-off opens the *Add to Groups* [popover](../../../ui-elements/popover.md#page-top), where the user can select one home page group and add the app. The user can repeat this process several times. However, for technical reasons, the app finder **cannot** be used to remove apps from the home page. Apps can only be removed by switching the home page itself to [edit mode](sap-fiori-launchpad-spaces.md#page-open-and-close-edit-mode).

<a id="page-adding-apps-to-a-page"></a>

### Adding Apps to a Page

information

The info in this section applies only if you use SAP Fiori launchpad spaces. If you use the SAP Fiori launchpad home page, see [Adding Apps to the Home Page](app-finder.md#page-adding-apps-to-the-home-page) above.

Each app box offers two actions:

1\) Clicking the tile takes the user to the app or page connected to this tile, as on a [page](sap-fiori-launchpad-spaces.md#page-pages).

2\) The plus icon button :icon-add allows the user to add an app to one or several [pages](sap-fiori-launchpad-spaces.md#page-pages). In the catalog, users can also remove apps from a [page](sap-fiori-launchpad-spaces.md#page-pages) using the checkmark icon button :icon-accept.

<a id="page-from-the-catalog"></a>

#### From the Catalog

Clicking the plus icon [button](../../../ui-elements/button.md#page-top) opens the *Add to…* [popover](../../../ui-elements/popover.md#page-top), where the user can select one or more pages. An app can be removed from a [page](sap-fiori-launchpad-spaces.md#page-pages) again by unchecking it in the popover.

When the user selects a checkbox, the app is added to that page and appears at the top of the page in a dedicated *[Recently Added Apps](sap-fiori-launchpad-spaces.md#page-sections)* section. When the user deselects a checkbox, the app is removed from the respective [page](sap-fiori-launchpad-spaces.md#page-pages). When the user clicks *OK*, a toast message summarizes the changes. The icon button behaves like a toggle: if the app is assigned to a page, the plus turns into a checkmark.

<a id="page-from-the-user-menu--sap-menu"></a>

#### From the User Menu / SAP Menu

Clicking the plus icon [button](../../../ui-elements/button.md#page-top) opens the *Add to…* [popover](../../../ui-elements/popover.md#page-top), where the user can select a page and add the app. The user can repeat this process several times. However, for technical reasons, the app finder cannot be used to remove apps from a page. Apps can only be removed by switching the page itself to [edit mode](sap-fiori-launchpad-spaces.md#page-open-and-close-edit-mode).

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/integration-and-services/sap-fiori-launchpad/media_1449a08280cd606ad89c346f9ded5810eb7ef13e6.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/integration-and-services/sap-fiori-launchpad/media_16e27943cb24d89ce248a5f749faca97d2b6b47a8.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/integration-and-services/sap-fiori-launchpad/media_144f9539d2bf779afc5dc2fcbd3a630ee4642f3cb.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/integration-and-services/sap-fiori-launchpad/media_1b4a1aed75eea6c5d5e2537b6df8711fd1ca17181.png?width=750&format=png&optimize=medium)

<a id="page-related-links"></a>

## Related Links

<a id="page-elements-and-controls"></a>

#### Elements and Controls

- [SAP Fiori Launchpad Overview](launchpad.md#page-top) (guidelines)

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/foundations/integration-and-services/sap-fiori-launchpad/app-finder": {"": "page-top", "app-finder": "page-top", "intro": "page-intro", "responsiveness": "page-responsiveness", "components": "page-components", "catalog": "page-catalog", "user-menu--sap-menu": "page-user-menu--sap-menu", "side-panel": "page-side-panel", "app-boxes": "page-app-boxes", "behavior-and-interaction": "page-behavior-and-interaction", "adding-apps-to-the-home-page": "page-adding-apps-to-the-home-page", "catalog-1": "page-catalog-1", "user-menu--sap-menu-1": "page-user-menu--sap-menu-1", "adding-apps-to-a-page": "page-adding-apps-to-a-page", "from-the-catalog": "page-from-the-catalog", "from-the-user-menu--sap-menu": "page-from-the-user-menu--sap-menu", "related-links": "page-related-links", "elements-and-controls": "page-elements-and-controls"}} -->
