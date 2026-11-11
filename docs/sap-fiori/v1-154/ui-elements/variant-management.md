# Views (Variant Management)

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/variant-management)

Variants store view settings, such as filter settings or control parameters.

<a id="page-sapuicompvariantsvariantmanagement"></a>

#### sap.ui.comp.variants.VariantManagement

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/variant-management/usage)

information

**Note on terminology:**

On the user interface, we now call variants “views”, which is better understood by end users. To describe the SAPUI5 controls, however, we still speak of “variants” and “variant management”.

<a id="usage-intro"></a>

## Intro

Variants store view settings, such as filter settings or control parameters.

The filter settings consist of filter parameters, selection fields, and the layout of filters. They are set within the [filter bar](filter-bar.md#page-top).

Control parameters are the sort order, filter and group settings, column visibility, and the layout of a table or chart. They are set within the [toolbar](toolbar-overview.md#page-top) of the control.

The variant management control enables the user to load, save, change, and maintain variants.

<a id="usage-usage"></a>

## Usage

<a id="usage-use-the-variant-management-control-if"></a>

### Use the variant management control if:

- The user needs to save and load different filter settings to find the relevant data.
- The user needs to save and load different layouts (for example, a table) to display data in different views.
- The user needs to save the settings for the whole page, including the filter settings and table layout.

<a id="usage-responsiveness"></a>

## Responsiveness

<a id="usage-size-s-smartphone"></a>

### Size S (Smartphone)

On phones, the *My Views* dialog for selecting variants, the *Manage Views* dialog, and the *Save View* dialog open in full screen mode.

![My Views](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/variant-management/media_16e7eb31b3d9c6b01aa2f8f3e07f13e4a7f492129.png?width=750&format=png&optimize=medium)

*My Views*

![Manage Views](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/variant-management/media_16cb0a9f1f9c8e61ef996835c31905895b4c2ab13.png?width=750&format=png&optimize=medium)

*Manage Views*

![Save View](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/variant-management/media_19df59f50f78a3a02999a5b8231d4d545fe3baf24.png?width=750&format=png&optimize=medium)

*Save View*

<a id="usage-size-m-tablet"></a>

### Size M (Tablet)

![My Views](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/variant-management/media_17a18ec080da352187c2f0a5b39f82b83fa01e7f3.png?width=750&format=png&optimize=medium)

*My Views*

![Manage Views](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/variant-management/media_122ef84f06dbca182b2c2fe53dcce967de31e08a6.png?width=750&format=png&optimize=medium)

*Manage Views*

![Save View](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/variant-management/media_1e24e6b6c6902a00ed18abed58cbc7c31f5b345c3.png?width=750&format=png&optimize=medium)

*Save View*

<a id="usage-size-l-desktop"></a>

### Size L (Desktop)

![My Views](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/variant-management/media_132e6efd8ebb9800aafa8bfabf41e8be94be29798.png?width=750&format=png&optimize=medium)

*My Views*

![Manage Views](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/variant-management/media_1a18083093784ea6ecc269985723695207c71f26e.png?width=750&format=png&optimize=medium)

*Manage Views*

![Save View](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/variant-management/media_1a69fd08ef45ea2485499d094218fe962a0a93592.png?width=750&format=png&optimize=medium)

*Save View*

<a id="usage-components"></a>

## Components

Variant management come with several components:

- A clickable title with an icon
- The *My Views* dialog for selecting variants
- The *Manage Views* dialog for setting view parameters and deleting views
- The *Save View* dialog for creating a new view

<a id="usage-name-of-view"></a>

### Name of View

The view name is the entry point for opening the *My Views*, *Manage Views*, and *Save View* dialogs.

If the user has made changes to the user interface that affect the saved view, the view is marked with an asterisk (\*) to indicate the unsaved changes. This happens when the user deletes or adds a filter to the filter bar, for example.

![Selecting a view](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/variant-management/media_12aa131b1050d59675d368670caf4ebd57790202f.png?width=750&format=png&optimize=medium)

*Selecting a view*

<a id="usage-my-views-dialog"></a>

### *My Views* Dialog

The *My Views* dialog contains all favorite views, including the default view, the pre-shipped standard views, and the views marked as favorites by the user. The default view and the pre-shipped standard views are marked as favorites automatically.

<a id="usage-default-view"></a>

#### Default View

There can only be one default view, which the user can change in the *Manage Views* dialog. If the user sets a new default view, the last view remains as a favorite. The user can explicitly unfavorite the last view in the *Manage Views* dialog.

<a id="usage-pre-shipped-standard-views"></a>

#### Pre-Shipped Standard Views

The standard view is the minimum set of filters delivered by SAP, and cannot be modified or deleted. It is flagged as a favorite and cannot be removed. There can be several pre-shipped standard views, depending on the use case.

<a id="usage-favorite-views"></a>

#### Favorite Views

Users can mark views as favorites (or unfavorite them) in the *Manage Views* dialog. If more than 10 favorite views exist, a search option is displayed.

The views created by users themselves are favorited automatically, while views created by other users are unfavorited by default. This prevents the *My Views* popover from becoming overcrowded with public variants that are not relevant for the user.

The user can also mark public views as favourites.

<a id="usage-public-views"></a>

#### Public Views

Public views are visible to all users who have access to the app. A view can be set to *Public* by individual users, key users, SAP (default delivery), or partners. All views that are set to *Public* are available within the *Manage Views* dialog.

A public view can be edited by the user who created it and by key users. All other users can only display the public view.

<a id="usage-actions-in-the-my-views-dialog"></a>

#### Actions in the *My Views* Dialog

Users can open the *Manage Views* dialog using the *Manage* button in the footer bar of the *My Views* dialog. From this dialog, users can *Save* changes to the current view, or choose *Save As* to create a new view, which opens the *Save View* dialog.

!['My Views' dialog with a few views](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/variant-management/media_1cb4e939c1eed917c382313c1f5eba4b26c0406d7.png?width=750&format=png&optimize=medium)

*'My Views' dialog with a few views*

!['My Views' dialog with more than 10 views and a search option](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/variant-management/media_149eb612304c56ef2e6f0ab836711664d31020ee5.png?width=750&format=png&optimize=medium)

*'My Views' dialog with more than 10 views and a search option*

<a id="usage-manage-views-dialog"></a>

### *Manage Views* Dialog

In the *Manage Views* dialog, users can make the following changes:

- Mark a view as a favorite
- Change the name of a self-created view
- Set a view as the default
- Apply the view automatically
- View the *Sharing* and *Created By* information of each view
- Delete a self-created view

In addition to the personal views users create for themselves, they can also see the pre-shipped and public views. A user can only modify his or her own views, and not public, pre-shipped, or third-party views created by other users.Exception: Key users can also change and delete views created by others.

!['Manage Views' dialog](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/variant-management/media_1203628a502ebba5ff69e673316e81e83b0da9083.png?width=750&format=png&optimize=medium)

*'Manage Views' dialog*

<a id="usage-apply-view-automatically"></a>

#### Apply View Automatically

Users can select or deselect this option. The control allows app teams to add an optional text next to the checkbox. This can be useful if you apply filter exceptions that overwrite the standard behavior.

!['Manage Views' dialog with additional text in](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/variant-management/media_1fbb89a76a15e8e71357997ebfced0e15adaf6e9b.png?width=750&format=png&optimize=medium)

*'Manage Views' dialog with additional text in "Apply Automatically" set*

<a id="usage-save-view-dialog"></a>

### *Save View* Dialog

The *Save View* dialog is for creating a new view. For each view, you can make the following settings:

- *View*: Name of the new view (required field)
- *Set as Default*: If checked, the new view is the new default view.
- *Public*: If checked, the new view is available to everyone who has access to the app.
- *Apply Automatically*: If checked, the view is applied immediately whenever it is selected. The user does not need to click the *Go* button in the filter bar.\
  We do not recommend checking this option if the selection is likely to cause long loading times.

!['Save View' dialog](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/variant-management/media_11b8a6a3089642233cf156071c09ffa36a6639ed8.png?width=750&format=png&optimize=medium)

*'Save View' dialog*

<a id="usage-layout"></a>

## Layout

The variant management control is merged with the page title (or next to or merged with title of the respective control, such as a table).

<a id="usage-filter-bar-page-title"></a>

### Filter Bar (Page Title)

The variant management control is merged with the page title within the page header container, and saves the stored filter settings or both the filter and control settings.

![Variant management within the filter bar, merged with the page title](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/variant-management/media_18aecbb706abc8ce8fceae6c834917e0d7a0af240.png?width=750&format=png&optimize=medium)

*Variant management within the filter bar, merged with the page title*

<a id="usage-table"></a>

### Table

The variant management control can also store control settings like layout, table column visibility, sorting, or grouping independently of the filter settings.

It is either merged with the control title or placed next to it.

If you place the title or variant management control inside a toolbar, apply the following styles:

- Set the toolbar height to 3 rem.
- Use a transparent toolbar.
- Use the title class “sapMH4Fontsize”.

![Variant management within the table toolbar](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/variant-management/media_1c3e0ed555dfbfb413977fd865776b2267c37e59b.png?width=750&format=png&optimize=medium)

*Variant management within the table toolbar*

If the table has a separate title, place the title first.

![Variant management with table title](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/variant-management/media_15d6016ef9b7ba852ed12f730234197028c18e1ad.png?width=750&format=png&optimize=medium)

*Variant management with table title*

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

This control allows the user to select, create, update, and delete variants for filter settings and control parameters such as layout, table column visibility, sorting and grouping.

<a id="usage-my-views-dialog-selecting-a-view"></a>

### *My Views* dialog: Selecting a View

The page title displays the active variant. Clicking the title dropdown opens a popover that displays all available variants. The currently active variant is highlighted. To load another variant, the user simply selects one from the list.

<a id="usage-save"></a>

#### Save

*Save* can only be applied to variants that the user is allowed to save. Otherwise, this button is disabled. *Save* overwrites the active variant.

<a id="usage-save-as"></a>

#### Save As

*Save As* enables the user to save the current filter settings as a new view. The *Save As* function can also be used to duplicate existing variants for later modification.

<a id="usage-manage"></a>

#### Manage

*Manage* opens the *Manage Views* dialog that allows the user to update, delete or favorite/unfavorite existing variants.

![Selecting a view](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/variant-management/media_17ace9e8ee1a362d2a2d0c7f2f89a34653454d602.png?width=750&format=png&optimize=medium)

*Selecting a view*

<a id="usage-save-view-dialog-1"></a>

### *Save View* dialog

The *Save View* dialog is for creating new views. Providing a name for the new view is mandatory. Clicking *OK* saves the new view.

![Save View](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/variant-management/media_11b8a6a3089642233cf156071c09ffa36a6639ed8.png?width=750&format=png&optimize=medium)

*Save View*

<a id="usage-manage-views-dialog-1"></a>

### *Manage Views* dialog

In the *Manage Views* dialog, the user can rename, delete, and change properties of existing views.

Users can only modify or delete entries if they have the necessary permissions. By default, variants that a user has created can also be modified and deleted.

![Manage Views](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/variant-management/media_1203628a502ebba5ff69e673316e81e83b0da9083.png?width=750&format=png&optimize=medium)

*Manage Views*

<a id="usage-save-as-tile"></a>

### Save as Tile

The user can save the currently selected variant as a tile on the launchpad using the *Save as Tile* action in the *Share* menu.

In the *Save as Tile* dialog, the user can define the tile title and subtitle, a description, and the launchpad group in which the tile should appear.

![Save as tile via 'Share' button](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/variant-management/media_10677b8b7a1d71f2bfff74c7e9857ee00a7c80ccf.png?width=750&format=png&optimize=medium)

*Save as tile via 'Share' button*

!['Save as Tile' dialog](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/variant-management/media_1d23dc186b90140a79cd8256b84af46501ce8e4c3.png?width=750&format=png&optimize=medium)

*'Save as Tile' dialog*

<a id="usage-guidelines"></a>

## Guidelines

<a id="usage-save-as-tile-1"></a>

### Save as Tile

Use the name of a variant as the title of the application tile. Map this as a preset title that cannot be edited by the user. In this case, whenever the variant is updated, the tile is updated accordingly.

*Exception:* If the variant cannot be referenced directly due to technical limitations, offer the standard tile creation option where filter parameters and settings are only saved within the URL.

<a id="usage-resources"></a>

## Resources

<a id="usage-elements-and-controls-1"></a>

#### Elements and Controls

- [Responsive Table](responsive-table.md#page-top) (guidelines)
- [Table Toolbar](table-bar.md#page-top) (guidelines)
- [Filter Bar](filter-bar.md#page-top) (guidelines)

<a id="usage-implementation-1"></a>

#### Implementation

- [Variant Management](https://ui5.sap.com/#/api/sap.ui.comp.variants.VariantManagement) (SAPUI5 API reference)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/variant-management/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/variant-management": {"": "page-top", "views-variant-management": "page-top", "sapuicompvariantsvariantmanagement": "page-sapuicompvariantsvariantmanagement", "usage": "tab-usage", "intro": "usage-intro", "use-the-variant-management-control-if": "usage-use-the-variant-management-control-if", "responsiveness": "usage-responsiveness", "size-s-smartphone": "usage-size-s-smartphone", "size-m-tablet": "usage-size-m-tablet", "size-l-desktop": "usage-size-l-desktop", "components": "usage-components", "name-of-view": "usage-name-of-view", "my-views-dialog": "usage-my-views-dialog", "default-view": "usage-default-view", "pre-shipped-standard-views": "usage-pre-shipped-standard-views", "favorite-views": "usage-favorite-views", "public-views": "usage-public-views", "actions-in-the-my-views-dialog": "usage-actions-in-the-my-views-dialog", "manage-views-dialog": "usage-manage-views-dialog", "apply-view-automatically": "usage-apply-view-automatically", "save-view-dialog": "usage-save-view-dialog", "layout": "usage-layout", "filter-bar-page-title": "usage-filter-bar-page-title", "table": "usage-table", "behavior-and-interaction": "usage-behavior-and-interaction", "my-views-dialog-selecting-a-view": "usage-my-views-dialog-selecting-a-view", "save": "usage-save", "save-as": "usage-save-as", "manage": "usage-manage", "save-view-dialog-1": "usage-save-view-dialog-1", "manage-views-dialog-1": "usage-manage-views-dialog-1", "save-as-tile": "usage-save-as-tile", "guidelines": "usage-guidelines", "save-as-tile-1": "usage-save-as-tile-1", "resources": "usage-resources", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/variant-management/usage": {"": "tab-usage", "intro": "usage-intro", "usage": "usage-usage", "use-the-variant-management-control-if": "usage-use-the-variant-management-control-if", "responsiveness": "usage-responsiveness", "size-s-smartphone": "usage-size-s-smartphone", "size-m-tablet": "usage-size-m-tablet", "size-l-desktop": "usage-size-l-desktop", "components": "usage-components", "name-of-view": "usage-name-of-view", "my-views-dialog": "usage-my-views-dialog", "default-view": "usage-default-view", "pre-shipped-standard-views": "usage-pre-shipped-standard-views", "favorite-views": "usage-favorite-views", "public-views": "usage-public-views", "actions-in-the-my-views-dialog": "usage-actions-in-the-my-views-dialog", "manage-views-dialog": "usage-manage-views-dialog", "apply-view-automatically": "usage-apply-view-automatically", "save-view-dialog": "usage-save-view-dialog", "layout": "usage-layout", "filter-bar-page-title": "usage-filter-bar-page-title", "table": "usage-table", "behavior-and-interaction": "usage-behavior-and-interaction", "my-views-dialog-selecting-a-view": "usage-my-views-dialog-selecting-a-view", "save": "usage-save", "save-as": "usage-save-as", "manage": "usage-manage", "save-view-dialog-1": "usage-save-view-dialog-1", "manage-views-dialog-1": "usage-manage-views-dialog-1", "save-as-tile": "usage-save-as-tile", "guidelines": "usage-guidelines", "save-as-tile-1": "usage-save-as-tile-1", "resources": "usage-resources", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}} -->
