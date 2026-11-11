# SAP Fiori Launchpad Home Page

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/integration-and-services/sap-fiori-launchpad/home-page)

<a id="page-intro"></a>

## Intro

information

With SAPUI5 1.75, we introduced [SAP Fiori launchpad spaces](sap-fiori-launchpad-spaces.md#page-top) in parallel to the launchpad home page. You can now use the launchpad with either a home page or a space.

The **SAP Fiori launchpad home page** is the first page that users see after they have signed in. It is the main entry point to SAP Fiori apps on mobile and desktop devices.

The launchpad home page displays tiles and links that allow the user to launch apps, and may also show additional information. The page can be personalized and apps can be added, removed, or bundled in groups.

**The SAP Fiori launchpad home page must be used for all SAP Fiori apps.**

<a id="page-responsiveness"></a>

## Responsiveness

The SAP Fiori launchpad home page is fully responsive. For smaller screens, the tiles are smaller so that at least two tiles can be always be shown side by side.

![Launchpad home page \- Size S](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/integration-and-services/sap-fiori-launchpad/media_1f2981ddaf70261c89e9be9e125786fbbea0eac2b.png?width=750&format=png&optimize=medium)

*Launchpad home page \- Size S*

![Launchpad home page \- Size L / XL](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/integration-and-services/sap-fiori-launchpad/media_16dc3be2f9443e29d0ed0116bec26f5abcfe32481.png?width=750&format=png&optimize=medium)

*Launchpad home page \- Size L / XL*

<a id="page-components"></a>

## Components

<a id="page-tiles"></a>

### Tiles

The tiles provide direct access to apps or content. They are similar to large icons and have a rectangular shape.

The launchpad home page comes with a predefined set of groups and tiles. However, the user can also personalize the launchpad home page to reflect their individual roles by choosing from a wide range of ready-to-use tiles from the [app finder](app-finder.md#page-top).

Tiles differ in the content they display. They can contain an icon, a title, some informative text, numbers, and charts. The information that is shown depends on the function of the tile or app.

The number of tiles visible on a page depends on the screen resolution. The tiles are placed below each other and are resized for smaller screens.

![Different types of tiles](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/integration-and-services/sap-fiori-launchpad/media_1e1b0e8c1c3bb27be11c84080b6aeb95259ecede3.png?width=750&format=png&optimize=medium)

*Different types of tiles*

<a id="page-links"></a>

### Links

Links are a different visual representation of a tile and always look the same: they consist of a title and an optional subtitle.

Links are collected in a dedicated area below the tiles area within each group. As with tiles, the user can modify the order of the links at any time.

Links are displayed inline, one after the other. It there is not enough space for the full link at the end of a row, the entire link moves to the next row. Links never break between rows.

![Links](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/integration-and-services/sap-fiori-launchpad/media_17ba91b4a9c50aebbeace20094de6f7878c1d5461.png?width=750&format=png&optimize=medium)

*Links*

<a id="page-anchor-bar-and-tab-bar"></a>

### Anchor Bar and Tab Bar

In the launchpad home page, tiles are usually clustered in groups. These groups are listed in an anchor bar or in a tab bar at the top of the page.

The anchor bar is the default setting. Optionally, users can choose the tab bar instead. Note: Both types are only shown when users have more than one group.

If you want to modify groups and tiles, select *Edit Home Page* from the [user actions menu](services.md).

<a id="page-anchor-bar"></a>

#### Anchor Bar

By default, all groups are displayed in the launchpad home page. These groups are listed in the anchor bar at the top of the page. When users select a group name, the page scrolls down to the selected group.

![Launchpad home page with anchor bar \- All groups at a glance](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/integration-and-services/sap-fiori-launchpad/media_15d1fef985f15960621ee05057caff98bba236693.png?width=750&format=png&optimize=medium)

*Launchpad home page with anchor bar \- All groups at a glance*

<a id="page-tab-bar"></a>

#### Tab Bar

When the tab bar is selected, the groups are separated into tabs. Only one group is displayed at a time.

While this functionality reduces the overview of all groups, it allows the user to focus on a selection of tiles and improves the performance for users with a large number groups.

![Launchpad home page with tab bar \- First group selected](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/integration-and-services/sap-fiori-launchpad/media_14cec6e7d668761d77b557cd4febf2fc4186cc201.png?width=750&format=png&optimize=medium)

*Launchpad home page with tab bar \- First group selected*

<a id="page-modifying-the-home-page-in-tab-bar-mode"></a>

#### Modifying the Home Page in Tab Bar Mode

Users can personalize the home page in tab bar mode by choosing *Edit Home Page* in the [user actions menu](services.md).

In addition, they can use *Short Drop* and *Long Drop* functions to move apps from one tab to another.

<a id="page-short-drop"></a>

#### Short Drop

Drag and quickly drop any app onto another tab. It disappears from your current tab and is added as the last app on the new tab.

Note: The current tab stays in focus. The operation is invisible, but a message toast confirms that the app was moved.

![SAP Fiori Launchpad Home\_Short Drop 1\_1.90](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/integration-and-services/sap-fiori-launchpad/media_16bec6af8eb2bb5d5fd6010f845d5a07963bdda00.png?width=750&format=png&optimize=medium)

![SAP Fiori Launchpad Home\_Short Drop 2\_1.90](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/integration-and-services/sap-fiori-launchpad/media_10d1d3f8dd237ac999425dc1c909aafec0d9a2ebe.png?width=750&format=png&optimize=medium)

![SAP Fiori Launchpad Home\_Short Drop 3\_1.90](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/integration-and-services/sap-fiori-launchpad/media_1e4666e5d6cff2ffe6cf2292b165468f8cd480128.png?width=750&format=png&optimize=medium)

![SAP Fiori Launchpad Home\_Short Drop 4\_1.90](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/integration-and-services/sap-fiori-launchpad/media_13d940f424d09b54cdf5da7be00febcf846eb221b.png?width=750&format=png&optimize=medium)

![SAP Fiori Launchpad Home\_Short Drop 5\_1.90](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/integration-and-services/sap-fiori-launchpad/media_1f3861577318a1a0d0711a60763a2500f31f27c2c.png?width=750&format=png&optimize=medium)

<a id="page-long-drop"></a>

#### Long Drop

Drag any app onto another tab and keep it there for a short while. The selected tab opens, and you can position the app where you want it.

Note: The focus switches from the current tab to the selected tab. A message toast confirms that the app was moved.

![SAP Fiori Launchpad Home\_Short Drop 1\_1.90](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/integration-and-services/sap-fiori-launchpad/media_16bec6af8eb2bb5d5fd6010f845d5a07963bdda00.png?width=750&format=png&optimize=medium)

![SAP Fiori Launchpad Home\_Short Drop 2\_1.90](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/integration-and-services/sap-fiori-launchpad/media_10d1d3f8dd237ac999425dc1c909aafec0d9a2ebe.png?width=750&format=png&optimize=medium)

![SAP Fiori Launchpad Home\_Long Drop 3\_1.90](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/integration-and-services/sap-fiori-launchpad/media_1b51c938aa2fc1ea3f37ef824ef5444aa5e8bca46.png?width=750&format=png&optimize=medium)

![SAP Fiori Launchpad Home\_Long Drop 4\_1.90](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/integration-and-services/sap-fiori-launchpad/media_1994d29a7808cb49f71ebc6e0cb6dba5300da031d.png?width=750&format=png&optimize=medium)

![SAP Fiori Launchpad Home\_Long Drop 5\_1.90](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/integration-and-services/sap-fiori-launchpad/media_1e4666e5d6cff2ffe6cf2292b165468f8cd480128.png?width=750&format=png&optimize=medium)

![SAP Fiori Launchpad Home\_Long Drop 6\_1.90](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/integration-and-services/sap-fiori-launchpad/media_13d940f424d09b54cdf5da7be00febcf846eb221b.png?width=750&format=png&optimize=medium)

![SAP Fiori Launchpad Home\_Long Drop 7\_1.90](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/integration-and-services/sap-fiori-launchpad/media_1f3861577318a1a0d0711a60763a2500f31f27c2c.png?width=750&format=png&optimize=medium)

<a id="page-behavior-and-interaction"></a>

## Behavior and Interaction

Users can personalize their home page in a variety of ways. Tiles can be rearranged directly, but most actions require the user to activate the edit mode. For example, edit mode needs to be active to rearrange groups or customize tiles.

To enable more enhanced personalization functions, the user needs to open the [user actions menu](services.md)*,* and then select *Edit Home Page.*

To quit personalization, the user selects *Done* in the footer toolbar.

![User actions menu](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/integration-and-services/sap-fiori-launchpad/media_1c42fc7206a84915b03ad30cb1d045c7c07ec4ae7.png?width=750&format=png&optimize=medium)

*User actions menu*

![Home page in edit mode](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/integration-and-services/sap-fiori-launchpad/media_19e810e00ae6e2eeec574828585256c207883b9f5.png?width=750&format=png&optimize=medium)

*Home page in edit mode*

<a id="page-tile-and-link-actions"></a>

### Tile and Link Actions

<a id="page-converting-tiles-and-links"></a>

#### Converting Tiles and Links

Unless the group is locked, users can rearrange apps at any time, and transform a tile to a link and vice versa.

This is possible in both normal mode and edit mode using a simple drag and drop action. In edit mode, users can also make use of the action sheet (see below).

![SAP Fiori Launchpad Homepage\_Tile and Link Actions 1\_1.90](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/integration-and-services/sap-fiori-launchpad/media_11ff6e00cbc89d0767e81a090128976d0ed1dd9b2.png?width=750&format=png&optimize=medium)

![SAP Fiori Launchpad Homepage\_Tile and Link Actions 2\_1.90](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/integration-and-services/sap-fiori-launchpad/media_1d106d0306c9896f72b04fcebe054559926bb1c1b.png?width=750&format=png&optimize=medium)

![SAP Fiori Launchpad Homepage\_Tile and Link Actions 3\_1.90](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/integration-and-services/sap-fiori-launchpad/media_121cffc94c93c92ea73604b0c02c90362b165a8a7.png?width=750&format=png&optimize=medium)

![SAP Fiori Launchpad Homepage\_Tile and Link Actions 4\_1.90](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/integration-and-services/sap-fiori-launchpad/media_1cef552761638373b5ebf493ec28a671d557a697a.png?width=750&format=png&optimize=medium)

<a id="page-generic-actions"></a>

#### Generic Actions

(via *Edit Home Page* only)

When *Edit Home Page* is activated and the user clicks a tile, an action sheet appears showing a list of generic actions:

- *Settings* opens a dialog in which the user can change the information that is displayed on a tile, such as the title or description.
- *Move* opens a dialog in which the user can move the selected tile to a different group.
- *Convert to Link* transforms a tile into a link, while *Convert to Tile* transforms a link into a tile.

Tile designers can also add further generic actions.

<a id="page-remove"></a>

#### Remove

(via *Edit Home Page* only)

Users can remove tiles and links with the *Remove* icon :icon-sys-cancel.

<a id="page-add"></a>

#### Add

Users can add apps with the *Add* icon (:icon-add ), either from an empty group in edit mode, or by selecting *App Finder* in the [user actions menu](services.md).

<a id="page-move"></a>

#### Move

Users can rearrange tiles and links by dragging them to a new location in the same group, or by dragging them to a different group.

<a id="page-open"></a>

#### Open

Clicking a tile or link opens the underlying app or content item.

<a id="page-group-actions"></a>

### Group Actions

Via *Edit Home Page*, users can customize groups to their needs:

<a id="page-adding-groups"></a>

#### Adding Groups

Users can add a new group by clicking the *\+ Add Group* button. The user will be prompted to enter a new group name. If the user doesn’t immediately enter a name, the placeholder text *Enter group name* will appear as the default name. Once the group is created, it will appear below *\+ Add Group* on the launchpad home page.

<a id="page-moving-groups"></a>

#### Moving Groups

The user can rearrange a group by dragging it to a new location in the group panel.

<a id="page-renaming-groups"></a>

#### Renaming Groups

Users can rename groups by clicking a group name. A text box appears in which the user can enter the new name, which is then saved automatically. To discard a change while the text box is visible, the user must press Escape.

<a id="page-deleting-groups"></a>

#### Deleting Groups

Users can delete groups they have created (including all the tiles they contain) by pressing *Delete*. Note that predefined groups, such as *My Home*, or locked groups (as defined by customers) cannot be deleted.

<a id="page-resetting-groups"></a>

#### Resetting Groups

By clicking *Reset*, a user can reset a predefined group to its initial state as defined by an administrator.

<a id="page-hiding-groups"></a>

#### Hiding Groups

Users can temporarily hide one or more groups on the launchpad home page. Note: The *My Home* group and locked groups cannot be hidden.

To hide a group, users go to *Edit Home Page* and select *Hide* on the top right corner of each group. The background of the hidden group is now shown with a darker transparency. To unhide a group, users select *Show*.

![Hiding and showing groups on the launchpad home page](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/integration-and-services/sap-fiori-launchpad/media_141e2217a37e336f4d0c8ac722227b47a95365d9c.png?width=750&format=png&optimize=medium)

*Hiding and showing groups on the launchpad home page*

<a id="page-resources"></a>

## Resources

Want to dive deeper? Follow the links below to find out more about related controls, the SAPUI5 implementation, and the visual design.

<a id="page-elements-and-controls-1"></a>

#### Elements and Controls

- [SAP Fiori Launchpad Overview](launchpad.md#page-top) (guidelines)

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/foundations/integration-and-services/sap-fiori-launchpad/home-page": {"": "page-top", "sap-fiori-launchpad-home-page": "page-top", "intro": "page-intro", "responsiveness": "page-responsiveness", "components": "page-components", "tiles": "page-tiles", "links": "page-links", "anchor-bar-and-tab-bar": "page-anchor-bar-and-tab-bar", "anchor-bar": "page-anchor-bar", "tab-bar": "page-tab-bar", "modifying-the-home-page-in-tab-bar-mode": "page-modifying-the-home-page-in-tab-bar-mode", "short-drop": "page-short-drop", "long-drop": "page-long-drop", "behavior-and-interaction": "page-behavior-and-interaction", "tile-and-link-actions": "page-tile-and-link-actions", "converting-tiles-and-links": "page-converting-tiles-and-links", "generic-actions": "page-generic-actions", "remove": "page-remove", "add": "page-add", "move": "page-move", "open": "page-open", "group-actions": "page-group-actions", "adding-groups": "page-adding-groups", "moving-groups": "page-moving-groups", "renaming-groups": "page-renaming-groups", "deleting-groups": "page-deleting-groups", "resetting-groups": "page-resetting-groups", "hiding-groups": "page-hiding-groups", "resources": "page-resources", "elements-and-controls-1": "page-elements-and-controls-1"}} -->
