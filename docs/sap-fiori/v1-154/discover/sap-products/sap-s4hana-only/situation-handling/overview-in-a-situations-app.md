# Overview in a Situations App

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/sap-products/sap-s4hana-only/situation-handling/overview-in-a-situations-app)

<a id="page-intro"></a>

## Intro

The Situations app displays all situations in a user’s area of responsibility.

There are two versions of the app:

- [My Situations – Extended](https://help.sap.com/docs/SAP_S4HANA_CLOUD/a630d57fc5004c6383e7a81efee7a8bb/5137227e8fce4240830d20a875b99704.html?locale=en-US) comes with the [extended framework for Situation Handling](https://help.sap.com/docs/SAP_S4HANA_CLOUD/a630d57fc5004c6383e7a81efee7a8bb/92a58a164a4c4320bd6bf563d745baca.html) and is the reference app for UX design.
- [My Situations](https://help.sap.com/docs/SAP_S4HANA_CLOUD/a630d57fc5004c6383e7a81efee7a8bb/67439c313b834f7ca2048da985824faa.html) comes with the [standard framework for Situation Handling](https://help.sap.com/docs/SAP_S4HANA_CLOUD/a630d57fc5004c6383e7a81efee7a8bb/19460b5cabb746b0b5198fc82f14335a.html?locale=en-US) and is a simplified version that contains only a work list.

<a id="page-situations-tile"></a>

## Situations Tile

The situations tile on SAP Fiori launchpad features the number of situations.

The tile includes the following components:

- App title
- Situation indicator
- Number of situations

<a id="page-control"></a>

### Control

The control is based on a standard [SAP Fiori launchpad tile](../../../../ui-elements/tile.md#page-top).

<a id="page-interaction-and-behavior"></a>

### Interaction and Behavior

Selecting the tile opens the Situations app.

![Situations tile](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/sap-products/sap-s4hana-only/situation-handling/media_1958721767ce48195c91982bbba32ffae3ead4544.png?width=750&format=png&optimize=medium)

*Situations tile*

<a id="page-list-view-of-situations-app"></a>

## List View of Situations App

When users open the Situations app, they can see all the situations in their area of responsibility.

![List view of Situations app](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/sap-products/sap-s4hana-only/situation-handling/media_1e1af08ca17bded8d5c31716a8890a19400b2edd2.png?width=750&format=png&optimize=medium)

*List view of Situations app*

The list view is based on a flexible column layout and contains the following components:

- Scenario pane **(6)**

  - Search field **(1)** for situation scenarios
  - Navigation pane that lets you select all situation scenarios **(2)** or a specific [situation scenario](https://help.sap.com/docs/SAP_S4HANA_CLOUD/a630d57fc5004c6383e7a81efee7a8bb/f9aa0506e594401a8202cad1302850e5.html) **(3)**
- Situation pane **(7)**

  - Smart filter bar **(4)** with a *Search* field for situation instances
  - List view of the situations **(5)**, including their statuses and contextual information

<a id="page-interaction-and-behavior-1"></a>

### Interaction and Behavior

The layout differs depending on the scenario selected in the navigation pane:

- When the user opens the app, all situation scenarios are selected and all situations in their area of responsibility are displayed. The smart filter bar contains standard filters.
- When the user selects a specific scenario, the layout changes and only situations related to this scenario are displayed. Additionally, the smart filter bar and the contextual information change, depending on the configuration.

All [custom layouts for the My Situations – Extended](https://help.sap.com/docs/SAP_S4HANA_CLOUD/a630d57fc5004c6383e7a81efee7a8bb/71557c869a5643c48492d10c2a1cff56.html?locale=en-US) app are configured in the *Manage Situation Scenarios* app.

<a id="page-no-situation-exists"></a>

#### No Situation Exists

If there are no situations in the user’s area of responsibility, the generic view is displayed with zero situations and the generic information, “*You don’t have any situations that match your search criteria.*“

![Empty situation list](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/sap-products/sap-s4hana-only/situation-handling/media_1b2667b92741f1a4f822fb638377b78f724573d2a.png?width=750&format=png&optimize=medium)

*Empty situation list*

<a id="page-situations-in-aggregated-notification"></a>

#### Situations in Aggregated Notification

![Situations in an aggregated notification](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/sap-products/sap-s4hana-only/situation-handling/media_1995d0ca8bf3236da927be78d471a588ca1219585.png?width=750&format=png&optimize=medium)

*Situations in an aggregated notification*

When users navigate from an aggregated notification that refers to multiple situations, they go to a dedicated page that lists these situations.

The title of the page is *Open Situations in Notification.* The list view is the same as the scenario-specific view. It filters for the situations mentioned in the notification. The page does not contain search and filter options.

<a id="page-interaction-and-behavior-2"></a>

##### Interaction and Behavior

Users can open this page only if they click an aggregated notification. The list view is a subset of all situations referring to a scenario, filtered by the items that are mentioned in the notification. The list view supports the same interaction as the scenario-specific list view, but without search or filter options.

The header also contains breadcrumb navigation to the generic list view of the [My Situations – Extended](https://help.sap.com/docs/SAP_S4HANA_CLOUD/a630d57fc5004c6383e7a81efee7a8bb/5137227e8fce4240830d20a875b99704.html?locale=en-US) app or the scenario-specific view relating to the situations in the list.

<a id="page-scenario-pane"></a>

## Scenario Pane

The scenario pane consists of a search field and a navigation pane.

<a id="page-search"></a>

### Search

The search field applies to the scenarios in the navigation pane. Users can search for scenarios by entering text in the search field.

<a id="page-navigation-pane"></a>

### Navigation Pane

The navigation pane displays all the situation scenarios for which situations exist. It shows the scenario name and the number of situations that relate to the scenario.

<a id="page-interaction-and-behavior-3"></a>

#### Interaction and Behavior

Selecting a scenario in the navigation pane displays only the situations in the list pane that relate to the scenario.

If the last situation related to a scenario is closed, the scenario disappears from the navigation pane. If no situation exists, the navigation pane is empty.

![Scenario pane](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/sap-products/sap-s4hana-only/situation-handling/media_1c526fc86e504f35fd666dd4b8a98b6990b876fff.png?width=750&format=png&optimize=medium)

*Scenario pane*

<a id="page-situation-pane"></a>

## Situation Pane

The situation pane consists of a smart filter bar and a list view that shows the situations.

<a id="page-smart-filter-bar"></a>

### Smart Filter Bar

When users open the app, the smart filter bar contains a search field and standard filters:

- Status: The status of a situation is either *open* or in *progress*.
- Created At: With a [Dynamic Date Range](../../../../ui-elements/dynamic-date-range-2.md#page-top) dialogue, users select a specific date or period
- Scenario: With the dropdown, users select one or more scenarios

The filter bar also contains the standard actions *Go* and *Adapt Filters*.

![Smart filter bar](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/sap-products/sap-s4hana-only/situation-handling/media_14bba42d7cd082b82d61f6d605baf87b4f351feae.png?width=750&format=png&optimize=medium)

*Smart filter bar*

<a id="page-interaction-and-behavior-4"></a>

#### Interaction and Behavior

When you select a specific scenario, the content of the smart filter bar changes. The filter bar shows the search field, a standard filter *Status*, and [custom filters](https://help.sap.com/docs/SAP_S4HANA_CLOUD/a630d57fc5004c6383e7a81efee7a8bb/71557c869a5643c48492d10c2a1cff56.html?locale=en-US) that are defined in the *Manage Situation Scenarios* app.

<a id="page-list-view"></a>

### List View

The list view consists of the list header and list items.

<a id="page-header"></a>

##### Header

The list view header has the default title *Situations* followed by the number of situations in parentheses. In addition to the standard actions *Refresh*, *Group*, and *Settings* the action *Close Situation* is shown.

<a id="page-line-items"></a>

##### Line Items

The line items in the list view have multiple columns:

- [Situation description](situation-handling-controls.md#page-situation-description-s): summary of the situation
- Status: situation status
- Processor: name of the processor if the situation status is *in progress*
- Scenario: name of the scenario to which the situation belongs
- Key Information: a dynamic column with [custom data](https://help.sap.com/docs/SAP_S4HANA_CLOUD/a630d57fc5004c6383e7a81efee7a8bb/71557c869a5643c48492d10c2a1cff56.html?locale=en-US) providing contextual information that is configured in the *Manage Situation Scenarios*
- Forward navigation: opens the [situation detail view](situation-handling-controls.md#page-situation-detail-view-l)

**Interaction and Behavior**

When the Situations app is opened, the initial focus is on the first line item in both the navigation pane and in the list view.

When the user selects a specific scenario in the navigation pane, the *Key Information* column is replaced with [custom columns](https://help.sap.com/docs/SAP_S4HANA_CLOUD/a630d57fc5004c6383e7a81efee7a8bb/5137227e8fce4240830d20a875b99704.html?locale=en-US).

Selecting a situation item takes the user to the [situation detail view](situation-handling-controls.md#page-situation-detail-view-l).

- The [My Situations – Extended](https://help.sap.com/docs/SAP_S4HANA_CLOUD/a630d57fc5004c6383e7a81efee7a8bb/5137227e8fce4240830d20a875b99704.html?locale=en-US) app opens the situation page
- The [My Situations](https://help.sap.com/docs/SAP_S4HANA_CLOUD/a630d57fc5004c6383e7a81efee7a8bb/67439c313b834f7ca2048da985824faa.html?locale=en-US) app opens an object page with a situation section in the corresponding business app.

![List view](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/sap-products/sap-s4hana-only/situation-handling/media_1dacf32126e69d569ce56aecc53370e6c98da1698.png?width=750&format=png&optimize=medium)

*List view*

<a id="page-related-links"></a>

## Related Links

<a id="page-guidelines"></a>

#### Guidelines

- [Situation Handling](../situation-handling.md#page-top)
- [Situation Handling Controls](situation-handling-controls.md#page-top)
- [Situation Detail View](situation-detail-view.md#page-top)
- [Situation Handling Framework – UI Text Guidelines](../../../../foundations/writing-and-wording/ux-writing/situation-handling-framework-ui-text-guidelines.md#page-top)
- [Situation Handling in SAP Community with Best Practices](https://community.sap.com/topics/intelligent-situation-handling?lng=en)

<a id="page-implementation"></a>

#### Implementation

- [Situation Handling in SAP S/4HANA](https://help.sap.com/docs/SAP_S4HANA_ON-PREMISE/8308e6d301d54584a33cd04a9861bc52/516c8ecb7462453ca430a42481cc33ec.html?locale=en-US)
- [Situation Handling in SAP S/4HANA Cloud](https://help.sap.com/docs/SAP_S4HANA_CLOUD/a630d57fc5004c6383e7a81efee7a8bb/516c8ecb7462453ca430a42481cc33ec.html)
- [Intelligent Situation Handling on SAP Business Technology Platform](https://help.sap.com/docs/intelligent-situation-automation)

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/discover/sap-products/sap-s4hana-only/situation-handling/overview-in-a-situations-app": {"": "page-top", "overview-in-a-situations-app": "page-top", "intro": "page-intro", "situations-tile": "page-situations-tile", "control": "page-control", "interaction-and-behavior": "page-interaction-and-behavior", "list-view-of-situations-app": "page-list-view-of-situations-app", "interaction-and-behavior-1": "page-interaction-and-behavior-1", "no-situation-exists": "page-no-situation-exists", "situations-in-aggregated-notification": "page-situations-in-aggregated-notification", "interaction-and-behavior-2": "page-interaction-and-behavior-2", "scenario-pane": "page-scenario-pane", "search": "page-search", "navigation-pane": "page-navigation-pane", "interaction-and-behavior-3": "page-interaction-and-behavior-3", "situation-pane": "page-situation-pane", "smart-filter-bar": "page-smart-filter-bar", "interaction-and-behavior-4": "page-interaction-and-behavior-4", "list-view": "page-list-view", "header": "page-header", "line-items": "page-line-items", "related-links": "page-related-links", "guidelines": "page-guidelines", "implementation": "page-implementation"}} -->
