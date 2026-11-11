# SAP Fiori Launchpad Services

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/integration-and-services/sap-fiori-launchpad/services)

<a id="page-intro"></a>

## Intro

SAP Fiori launchpad services are standard functions and features that are provided at launchpad level. They include:

- Recent Activities
- Frequently Used
- App Finder
- Settings
- Edit Home Page
- Contact Support
- Give Feedback
- App Settings
- About
- Sign Out
- Save as Tile

Most of the services are accessed via the [user actions menu](launchpad.md).

<a id="page-behavior-and-interaction"></a>

## Behavior and Interaction

<a id="page-user-actions-menu-on-the-home-page"></a>

### User Actions Menu on the Home Page

Clicking the user icon or photo on the very right of the SAP Fiori launchpad shell bar opens the user actions menu with the standard services.

![User actions menu on the SAP Fiori home page](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/integration-and-services/sap-fiori-launchpad/media_130348e70d783a65fed4991372085a7fd06ba1142.png?width=750&format=png&optimize=medium)

*User actions menu on the SAP Fiori home page*

<a id="page-user-actions-menu-in-applications"></a>

### User Actions Menu in Applications

In the application shell bar, the *Edit Home Page* option disappears from the user actions menu. Instead, the following additional services could be shown (depending on their availability):

- App Settings
- About (for Apps)

<a id="page-overview-of-services"></a>

## Overview of Services

<a id="page-recent-activities"></a>

### Recent Activities

This service displays a list of the most recent user activities in reverse chronological order (most recent first). Recent activities are apps the user has been working with, or recent search queries, for example. The *Recent Activities* list can contain up to 30 items.

A single list item is represented by its title, the type of object, and a time stamp. For generic functions, such as search, an icon appears next to the list item. Each item can be listed only once. The last usage updates the timestamp and moves the item to the top of the list.

The whole list item triggers navigation to the corresponding URL target. However, there are no separate interactive elements within a list item. Apps start in the last state that is technically recoverable, enabling users to carry on where they left off.

<a id="page-frequently-used"></a>

### Frequently Used

This service lists the items used most often during the last 30 working days (most frequently used first).

A single list item is represented by its title and the type of object. For generic functions, such as search, an icon appears next to the list item. Each item can be listed only once.

The whole list item triggers navigation to the corresponding URL target. However, there are no separate interactive elements within a list item. In contrast to the *Recent Activities* app list, apps opened via the *Frequently Used* tab start in their initial state, enabling users to start afresh.

information

In native packaged apps, the *Recent Activities* and *Frequently Used* lists only display apps that are part of the specific app package. Currently, no links to apps outside the package are planned.

<a id="page-app-finder"></a>

### App Finder

The app finder is an “app store”-like interface listing the apps that a user might potentially use. Apps in the app finder are sorted as follows:

1. **Front-end server catalog:** All the apps an administrator has added to the catalog in the front-end server. These are the apps that typically appear for the user in the SAP Fiori launchpad.
2. **User actions menu (SAP logon):** All apps that have been assigned to a user in a specific back-end system. These are the apps a user would find in the user actions menu when signed into that system.
3. **SAP menu (SAP logon):** All apps in a specific back-end system, regardless of whether or not they were assigned to the user, or whether the user can access them. These are the apps that a user would find in the SAP menu of the back-end system.

![User actions menu \- App finder](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/integration-and-services/sap-fiori-launchpad/media_1bebdb9567435b5312d660bb072e6db5aa6d69adb.png?width=750&format=png&optimize=medium)

*User actions menu \- App finder*

![User actions menu \- App finder](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/integration-and-services/sap-fiori-launchpad/media_18884a848d45218fd1b778eb37990cdbce91bca55.png?width=750&format=png&optimize=medium)

*User actions menu \- App finder*

<a id="page-settings"></a>

### Settings

The *Settings* dialog contains the following attributes:

- User Account
- Appearance
- Home Page
- Language \& Region
- User Activities
- User Profiling (if implemented)
- Notifications
- Default Values

![User actions menu \- settings](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/integration-and-services/sap-fiori-launchpad/media_1b088e222e31e98a2a2c57b0a0a640633f4bd823c.png?width=750&format=png&optimize=medium)

*User actions menu \- settings*

!['Settings' dialog](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/integration-and-services/sap-fiori-launchpad/media_172525ce72bdf5e6639465338875fba5e6c83ae25.png?width=750&format=png&optimize=medium)

*'Settings' dialog*

<a id="page-user-profiling-in-settings-dialog"></a>

#### User Profiling in Settings Dialog

User profiling is an optional entry in the settings dialog. The user can turn *User Profiling* on or off using the [switch](../../../ui-elements/switch.md#page-top).

If this feature is turned on, some of the user activities are recorded. This data is used to provide individual, personalized results for future searches.

!['User Profiling' dialog](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/integration-and-services/sap-fiori-launchpad/media_18ff05f807cbe5cda604bb0e75255157b4e7a8722.png?width=750&format=png&optimize=medium)

*'User Profiling' dialog*

<a id="page-home-page-in-settings-dialog"></a>

#### Home Page in Settings Dialog

In the *Home Page* settings dialog, the user can decide how content is shown in the launchpad. The default setting is that all [tiles](../../../ui-elements/tile.md#page-top) and links are shown on a single page, with an **anchor bar** at the top.

App tiles are usually shown in groups. Single groups can be accessed via the **tab bar**.

For more information on the anchor and tab bar, see [SAP Fiori launchpad home page](home-page.md#page-top).

!['Home Page' dialog](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/integration-and-services/sap-fiori-launchpad/media_107915febfcf2318d558156e66acc95acd5f3aef2.png?width=750&format=png&optimize=medium)

*'Home Page' dialog*

<a id="page-user-activities-in-settings-dialog"></a>

#### User Activities in Settings Dialog

In the *User Activities* dialog, users can decide whether or not launched apps are tracked. Tracked apps are listed under *Recent Activities* and *Frequently Used*.

If tracking is switched off, the *Recent Activities* and *Frequently Used* options are not shown in the user actions menu.

!['Settings' Dialog \- 'User Activities'](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/integration-and-services/sap-fiori-launchpad/media_1218b8d33a2808fcfa5cc932e139bc925116bf2d6.png?width=750&format=png&optimize=medium)

*'Settings' Dialog \- 'User Activities'*

<a id="page-edit-home-page"></a>

### Edit Home Page

*Edit Home Page* offers additional functions for controlling the visibility and placement of apps and groups on the home page: tiles can be added, re-arranged, or removed from the launchpad. Groups can be created, re-arranged, deleted, or temporarily hidden.

To add new applications to the home page, users can also open the app finder in edit mode.

![User actions menu \- Edit home page](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/integration-and-services/sap-fiori-launchpad/media_1a930f52d40df90916b4241b9a14b05e880354696.png?width=750&format=png&optimize=medium)

*User actions menu \- Edit home page*

![Launchpad \- Edit mode](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/integration-and-services/sap-fiori-launchpad/media_19d787afaf36b6d88d49d2443b193680e6709925b.png?width=750&format=png&optimize=medium)

*Launchpad \- Edit mode*

<a id="page-contact-support"></a>

### Contact Support

The *Contact Support* dialog offers a description field for entering a problem. Users can also display the technical data that will be sent to the support team. The *Send* button is activated if there is an entry in the description field.

The *Contact Support* feature is only available if the customer activates it.

<a id="page-give-feedback"></a>

### Give Feedback

The *Give Feedback* dialog gives users an opportunity to rate their experience and give written feedback. Users can also display the technical data that will be sent to the support team.

The *Give Feedback* feature is only available if the customer activates it.

![FLP shell bar \- 'Give Feedback'](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/integration-and-services/sap-fiori-launchpad/media_1fe058d79c3c6038b321033c158b31c6b4266d7c4.png?width=750&format=png&optimize=medium)

*FLP shell bar \- 'Give Feedback'*

!['Give Feedback' dialog](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/integration-and-services/sap-fiori-launchpad/media_11a9bfbe9070fb12871afa2facde9bbb8fbbd4d6f.png?width=750&format=png&optimize=medium)

*'Give Feedback' dialog*

<a id="page-app-settings"></a>

### App Settings

You can offer app-specific settings for each app in the launchpad. If you implement the API for the settings service, an *App Settings* entry appears in the options menu.

You’ll need to design the settings dialog for your app yourself. Make sure that you only have one *App Settings* entry in the *User Actions Menu* to give the user access to the app settings for all apps.

<a id="page-about"></a>

### About

The *About* dialog for the launchpad displays the following information:

- Official SAP Fiori name or a specific launchpad name
- Launchpad version
- SAPUI5 version
- User agent details

!['About' dialog for the launchpad](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/integration-and-services/sap-fiori-launchpad/media_119e6aab8c3f8bf6b49f89e3caa8307d1f7561606.png?width=750&format=png&optimize=medium)

*'About' dialog for the launchpad*

The *About* dialog for apps displays the following information:

- App icon (as specified in the component)
- Official app name, as specified in the component (config titleResource)
- Full technical app name
- App version
- SAPUI5 version
- User agent details
- App ID
- Application component

!['About' dialog for apps](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/integration-and-services/sap-fiori-launchpad/media_1ad33b70e6a21c5a0f688533af974ad5b1882a14d.png?width=750&format=png&optimize=medium)

*'About' dialog for apps*

<a id="page-sign-out"></a>

### Sign Out

To sign out of SAP Fiori, users choose *Sign Out* in the user actions menu. This opens the *Sign Out* confirmation dialog.

![User actions menu \- 'Sign Out'](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/integration-and-services/sap-fiori-launchpad/media_177dcb9daa7a15e663eb62d23a3f1b6834c3b16d7.png?width=750&format=png&optimize=medium)

*User actions menu \- 'Sign Out'*

!['Sign Out' confirmation dialog](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/integration-and-services/sap-fiori-launchpad/media_1763ed802be93865b4e63f167b38dcad31ed54375.png?width=750&format=png&optimize=medium)

*'Sign Out' confirmation dialog*

<a id="page-save-as-tile"></a>

### Save as Tile

The *Save as Tile* option lets the user save a snapshot of the app in its current state. In the *Save as Tile* dialog, the user can enter a title, a subtitle, and a description of the new tile.

This option is offered in the *Share* menu in the [header toolbar](../../../ui-elements/header-toolbar.md) of an app.

When the user chooses *OK*, a new tile is added to the My *Home* group of the home page. It displays the title, subtitle, and description entered by the user, and triggers navigation to the app snapshot.

All the app settings that were part of the URL are reflected, such as a selected list item in a list-detail layout.

!['Save as Tile' in the page header toolbar](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/integration-and-services/sap-fiori-launchpad/media_169c614ad8f235cdf9d8893870269cbce240a0cfe.png?width=750&format=png&optimize=medium)

*'Save as Tile' in the page header toolbar*

!['Save as Tile' dialog](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/integration-and-services/sap-fiori-launchpad/media_1450660983ecf86d0fb2b14794e01c9c468b7edae.png?width=750&format=png&optimize=medium)

*'Save as Tile' dialog*

<a id="page-resources"></a>

## Resources

Want to dive deeper? Follow the links below to find out more about related controls, the SAPUI5 implementation, and the visual design.

<a id="page-elements-and-controls"></a>

#### Elements and Controls

- [SAP Fiori launchpad](launchpad.md#page-top) (guidelines)

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/foundations/integration-and-services/sap-fiori-launchpad/services": {"": "page-top", "sap-fiori-launchpad-services": "page-top", "intro": "page-intro", "behavior-and-interaction": "page-behavior-and-interaction", "user-actions-menu-on-the-home-page": "page-user-actions-menu-on-the-home-page", "user-actions-menu-in-applications": "page-user-actions-menu-in-applications", "overview-of-services": "page-overview-of-services", "recent-activities": "page-recent-activities", "frequently-used": "page-frequently-used", "app-finder": "page-app-finder", "settings": "page-settings", "user-profiling-in-settings-dialog": "page-user-profiling-in-settings-dialog", "home-page-in-settings-dialog": "page-home-page-in-settings-dialog", "user-activities-in-settings-dialog": "page-user-activities-in-settings-dialog", "edit-home-page": "page-edit-home-page", "contact-support": "page-contact-support", "give-feedback": "page-give-feedback", "app-settings": "page-app-settings", "about": "page-about", "sign-out": "page-sign-out", "save-as-tile": "page-save-as-tile", "resources": "page-resources", "elements-and-controls": "page-elements-and-controls"}} -->
