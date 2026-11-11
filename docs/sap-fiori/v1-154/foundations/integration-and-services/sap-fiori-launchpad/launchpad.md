# SAP Fiori Launchpad

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/integration-and-services/sap-fiori-launchpad/launchpad)

<a id="page-intro"></a>

## Intro

The SAP Fiori launchpad is a shell that hosts SAP Fiori apps, and provides the apps with services such as navigation, personalization, embedded support, and application configuration.

The launchpad is the entry point to SAP Fiori apps on mobile and desktop devices. The launchpad displays a home page with tiles. Each tile represents a business application that the user can launch. Tiles can also display live status indicators, such as the number of open tasks. The launchpad is role-based. In other words, the user’s role determines which app tiles are shown.

This article provides an overview of the main elements of the SAP Fiori launchpad.

information

With SAP UI5 1.75, we introduced SAP Fiori launchpad spaces in parallel to the SAP Fiori launchpad home page. Users can switch between the two with the user actions menu.

<a id="page-home-page"></a>

### Home Page

The [home page](home-page.md#page-top) is the heart of the launchpad and the central access point for SAP Fiori apps.

The page contains tiles, which are used to launch apps and can also show additional application information. Users can personalize the home page by adding, removing, and grouping app tiles. Because the launchpad is role-based, only apps that are relevant for the user’s role profile are shown.

![SAP Fiori launchpad \- home page](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/integration-and-services/sap-fiori-launchpad/media_1a221d37841913562971ccd174f4d99325212bac1.png?width=750&format=png&optimize=medium)

*SAP Fiori launchpad \- home page*

<a id="page-spaces"></a>

### Spaces

A [space](sap-fiori-launchpad-spaces.md#page-top) and its pages structure the most relevant apps for users with a certain business role. We recommend including only information and apps that users need to begin their daily business.

Launchpad spaces display tiles that allow users to launch apps. They may also show additional application information. Users can personalize the home page by adding and removing apps, or bundling them in groups. As the launchpad is role-based, only apps that are relevant for the user’s role profile are shown.

![SAP Fiori launchpad \- spaces](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/integration-and-services/sap-fiori-launchpad/media_153f77eff06072cef783df71456d92d13520fa096.png?width=750&format=png&optimize=medium)

*SAP Fiori launchpad \- spaces*

<a id="page-user-actions-menu"></a>

### User Actions Menu

The [user actions menu](services.md) offers a range of user-specific services. It is accessed by clicking the icon or photo on the right-hand side of the shell bar. The user actions menu is available in all SAP Fiori screens.

The following options are always available, regardless of the current context:

- General settings and preferences
- A catalog of available apps (the [app finder](app-finder.md#page-top))
- Objects and apps recently visited by the user
- An *About* dialog, with details about the SAP Fiori launchpad or app version.
- A *Sign Out* option for logging off the SAP Fiori launchpad.

The following options depend on the current context:

- On the launchpad home page, the user actions menu contains an *Edit Home Page* feature for personalizing the content of the home page.
- For some apps, the user actions menu might also offer app-specific settings.

In addition, customers can activate additional options for contacting the support team or giving feedback.

![SAP Fiori launchpad \- User actions menu](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/integration-and-services/sap-fiori-launchpad/media_18dffdcb5937aeef399bfef025ef6e53d8f758783.png?width=750&format=png&optimize=medium)

*SAP Fiori launchpad \- User actions menu*

<a id="page-notifications"></a>

### Notifications

Users can access notifications by clicking the *Notifications* button on the right of the shell bar.

The notification list displays system-generated notifications from various sources, such as the workflow inbox or chat notifications. Notifications can be prioritized and organized into groups of similar items. From the notification message, users can navigate to the underlying app. Depending on the configuration, notifications can also offer buttons for taking immediate action.

![SAP Fiori launchpad \- Notifications](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/integration-and-services/sap-fiori-launchpad/media_1214803954eab895710a4304af8304ba2ebef6b55.png?width=750&format=png&optimize=medium)

*SAP Fiori launchpad \- Notifications*

<a id="page-components"></a>

## Components

<a id="page-tile"></a>

### Tile

A tile is a container that represents an app on the SAP Fiori launchpad home page. Tiles are used for launching apps and presenting them on the launchpad.

For more information, see [Tile](../../../ui-elements/tile.md#page-top).

<a id="page-app-finder"></a>

### App Finder

The app finder is an “app store”-like interface that lists all the apps that a user might potentially use. The app finder replaces the tile catalog.

For more information, see [App Finder](app-finder.md#page-top).

<a id="page-shell-bar"></a>

### Shell Bar

The launchpad shell bar is always visible at the top of the screen. It offers access to cross-application functions, such as the enterprise search, SAP CoPilot, the user actions menu, and notifications. It also contains the page title with further app navigation options, as well as a branding area. Once the user opens an app, a *Back* button appears on the left of the shell bar.

For more information, see [Shell Bar](../../../ui-elements/shell-bar.md#page-top).

<a id="page-enterprise-search"></a>

### Enterprise Search

The SAP Fiori launchpad offers an enterprise search function that searches across all apps and business objects.

For more information, see [Enterprise Search](enterprise-search.md#page-top).

<a id="page-services"></a>

### Services

The SAP Fiori launchpad provides a range of central services that can be used by application development teams. For example, the launchpad handles all navigation between apps, and offers controls for gathering user feedback and contacting the support team.

For more information, see [Services](services.md#page-top).

<a id="page-system-information-bar-sap-s4hana-only"></a>

### System Information Bar (SAP S/4HANA Only)

With SAP S/4HANA Cloud, customers and partners receive a three-system landscape: a development system, a test system, and a production system.

The system information bar in the development and test systems allows users to quickly recognize the system they are using. The system information bar is located above the shell bar. By default, the system information bar is turned on in all non-production systems.

For more information, see [System Information Bar](../../../discover/sap-products/sap-s4hana-only/system-information-bar.md#page-top).

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/foundations/integration-and-services/sap-fiori-launchpad/launchpad": {"": "page-top", "sap-fiori-launchpad": "page-top", "intro": "page-intro", "home-page": "page-home-page", "spaces": "page-spaces", "user-actions-menu": "page-user-actions-menu", "notifications": "page-notifications", "components": "page-components", "tile": "page-tile", "app-finder": "page-app-finder", "shell-bar": "page-shell-bar", "enterprise-search": "page-enterprise-search", "services": "page-services", "system-information-bar-sap-s4hana-only": "page-system-information-bar-sap-s4hana-only"}} -->
