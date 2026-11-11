# Enterprise Search

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/integration-and-services/sap-fiori-launchpad/enterprise-search)

<a id="page-intro"></a>

## Intro

The SAP Fiori launchpad offers an enterprise search function that searches across all apps and business objects, such as materials, customers, and maintenance plans. The search icon is displayed in the [shell bar](../../../ui-elements/shell-bar.md#page-top) of the launchpad and is always readily available at the top of the screen.

![Search icon in the shell bar](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/integration-and-services/sap-fiori-launchpad/media_1c99516cb73d573ee3cd8b163bcfac119b8bf85a8.png?width=750&format=png&optimize=medium)

*Search icon in the shell bar*

When pressing the search icon in the shell bar, the search field and the type selector appear.

information

Some customers may not yet have business objects enabled for search. In this case, the UI adapts accordingly to search for apps only. In particular, the type selector is not visible and the filter functionality is more limited.

After entering a search term, users can trigger the search by pressing ENTER, by clicking the magnifier icon, or by selecting one of the suggestions. A search for *All* can be achieved by pressing ENTER in an empty search field or by using the \* query.

If the search field is left empty, clicking the search icon closes the search field.

![Search field in the shell bar](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/integration-and-services/sap-fiori-launchpad/media_16c32d2f1901842bc7b59515fd752d28f77daa891.png?width=750&format=png&optimize=medium)

*Search field in the shell bar*

<a id="page-type-selection"></a>

## Type Selection

The search can be restricted to objects of a particular type.

This can be done before the search is triggered, either by using the type selector or by typing the object type into the search field and selecting the respective suggestion.

To filter a result list by object type, users can select the type tabs or the respective section in the filter panel.

![Type selection using dropdown](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/integration-and-services/sap-fiori-launchpad/media_1bc3671aede71e44e0df224cad87c554d37240ab0.png?width=750&format=png&optimize=medium)

*Type selection using dropdown*

![Search in a specific object type (here:](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/integration-and-services/sap-fiori-launchpad/media_1aa6ba52c0a71413cacfe7fefa7f1b8dfd297b59e.png?width=750&format=png&optimize=medium)

*Search in a specific object type (here: "Sales Orders")*

<a id="page-suggestions"></a>

## Suggestions

When the user starts typing in the search field, suggestions appear. There are 3 main suggestion types:

- Type suggestions switch the type selector (for example, *Search In: Sales Orders*).
- App suggestions launch the app (for example, *App Create Leave Request*).
- Term suggestions execute a search with the respective terms (for example, *SAP Walldorf*)

![Search suggestions](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/integration-and-services/sap-fiori-launchpad/media_1f9502f3661b3c5224d3450f238e70a993dff3b33.png?width=750&format=png&optimize=medium)

*Search suggestions*

<a id="page-result-list"></a>

## Result List

The result list is a ranked list of all matching items. Different object types can have different representations.

Apps are shown as tiles and can be launched.

Business objects are summarized in a few lines. Pressing the title link of an object shows a full-screen representation of that object, such as an object page or a document viewer. If additional summary attributes area available, clicking the down arrow :icon-slim-arrow-down on the right will show them. This will also reveal navigation shortcuts to apps that can handle the business object.

The tabs at the top of the result list allow users to filter by object type. The tabs are sorted by the number of hits – categories with most hits appear first.

If the results have been limited to a certain object type, additional actions appear in the upper right-hand corner. Here, users can change the sort order, or switch to a table representation with the option to show or hide specific columns.

![Search results including apps represented as tiles](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/integration-and-services/sap-fiori-launchpad/media_10df352364383ed9075aa86ff2c737a52eb20012a.png?width=750&format=png&optimize=medium)

*Search results including apps represented as tiles*

![App search results only](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/integration-and-services/sap-fiori-launchpad/media_12d45d262ee77d2a994b6af318460e8210be46697.png?width=750&format=png&optimize=medium)

*App search results only*

![Search results represented as a table](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/integration-and-services/sap-fiori-launchpad/media_1ef3e940f9c6dc9754787d3e20d693bdc6d68e79b.png?width=750&format=png&optimize=medium)

*Search results represented as a table*

<a id="page-personalized-search"></a>

## Personalized Search

This feature allows the system to track the user’s search behavior in order to personalize and improve future rankings for search results. Algorithms analyze the user’s behaviors and interests, and adapt accordingly to support the user by focusing on context-relevant information.

Users can switch the personalized search on or off in the [User Menu](launchpad.md) under *Settings* -\> *[User Profiling](services.md#page-user-profiling-in-settings-dialog).* They can also delete collected data with the *Clear My History* button.

Some of these features might not be available to the user, depending on the system configuration.

![Personalized search in the](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/integration-and-services/sap-fiori-launchpad/media_18ff05f807cbe5cda604bb0e75255157b4e7a8722.png?width=750&format=png&optimize=medium)

*Personalized search in the "User Profiling" area of the "Settings" dialog*

<a id="page-filters"></a>

## Filters

A filter icon in the top left-hand corner offers additional options for filtering the search results. When the user clicks the icon, a filter panel appears on the left-hand side. In this panel the user can change the object type, which may also be depicted as a hierarchy (depending on the system configuration).

Once the results have been limited to a certain object type, thus ensuring a homogeneous result set, result-specific filters are offered. Only meaningful filters are included. For example, if all results are for the same country, the country filter is not shown.

Up to 5 one-click options are available for each filter. You can show the selection options in a list, or visualize them in a bar chart or pie chart. Multiple selection is supported for all visualizations.

Once the filter panel has been closed, the applied filters are visible in an [infobar](../../../ui-elements/infobar.md#page-top) above the result list. On the right of the infobar, all filters can be cleared without reopening the filter panel.

<a id="page-filter-panel"></a>

#### Filter Panel

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/integration-and-services/sap-fiori-launchpad/media_1fd50124eb0424835988f31b116cf6cf5682ddfe2.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/integration-and-services/sap-fiori-launchpad/media_11488821b16703d1f39f517b1e5ed8109481e9380.png?width=750&format=png&optimize=medium)

<a id="page-advanced-filters"></a>

## Advanced Filters

In addition to the the one-click filters, the user can set more filters by choosing *Show More* or *Show All Filters*. This opens a filter dialog with a list of all the available filters on the left. The details for the selected filter show on the right.

The available options depend on the data type of the filter (text-based, numeric, date) and the configuration. For most filters, a list of filter conditions is shown, similar to the filter panel. For texts, this list can be filtered and sorted. For numbers and dates, the user can add custom ranges. There is also an option to enter variable conditions: Instead of picking items from a list, the user can specify advanced conditions like *begins with*.

<a id="page-dialog-for-setting-all-available-filters"></a>

#### Dialog for setting all available filters

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/integration-and-services/sap-fiori-launchpad/media_1aaf6b659013adbf95f9f131e4dac94492d28a692.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/integration-and-services/sap-fiori-launchpad/media_11488821b16703d1f39f517b1e5ed8109481e9380.png?width=750&format=png&optimize=medium)

![Infobar for displaying filters defined by the user](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/integration-and-services/sap-fiori-launchpad/media_1bbdb16f42e50fa5dcfb65d97ec820d3fa0e80215.png?width=750&format=png&optimize=medium)

*Infobar for displaying filters defined by the user*

<a id="page-configuration"></a>

## Configuration

Users can switch the personalized search on or off, depending on the configuration.

information

Users can access their individual settings via *[User Menu](launchpad.md)* \> S *ettings* \> *[User Profiling](services.md#page-user-profiling-in-settings-dialog)* \> *Personalized Search*.

System-wide configuration for the personalized search is done in the [Configure Personalized Search](https://fioriappslibrary.hana.ondemand.com/sap/fix/externalViewer/#/detail/Apps('F2800')/S11) app.

Development teams can fine-tune the search for the business objects they are responsible for.

information

In **search models**, you can configure:

- Which attributes are searched in (including associations to other objects)
- Which attributes are displayed and in which order
- Which attributes are displayed as filters in the filter pane
- The importance of each attribute (for a proper search ranking)
- The semantics of each attribute (to select the proper matching/fuzzy algorithms)

Using **SAP Fiori launchpad intents** you can configure:

- What happens when the user clicks the title
- What actions are listed in expanded result list items

In the ***Define Synonyms*** **app**, you can configure the synonyms to be applied to each search.

In the ***Fine-Tune Ranking*** **app**, you can configure ranking factors and their influence.\
*Examples:*\
“products that are in stock are more important than others”\
“new documents are more important”\
“sales orders created by my team are more important”

<a id="page-creation-of-search-models"></a>

## Creation of Search Models

The display and behavior of the enterprise search is based on search models. Apply the following rules when creating search models.

- Implement the title of a search result as a **link to the [object page](../../../page-types/floorplans/object-page.md#page-top)** or an equivalent full screen representation of that particular business object.
- **Align** the title, subtitle, and object type with the corresponding object page. Displaying objects consistently makes them easier to scan.
- To help users recognize objects quickly, use **images** whenever they are available. However, don’t display indistinctive images or placeholder images.
- Include relevant **attributes** in the object preview. They can help users to distinguish between objects and answer common questions up front (such as a contact phone number).

  - Do not show unimportant attributes or attributes that aren’t shown on the corresponding object page.\
    Hint: When choosing attributes, focus on attributes that are important during productive use. These can differ from attributes that seem most important during development. For example, master data attributes like “Created On” and “Created By” would not normally be relevant for the preview.
  - Use consistent attribute labels that are either identical or aligned (for example, “Team Type” vs. “Type” in the “Team” section of the object page).
  - Align the attribute content, especially the display order of “text (ID)” attributes.
- Make **visible fields searchable** (note that this may not be possible for all fields due to technical constraints).
- Include **facets** only if they are meaningful as filter criteria. Otherwise, avoid them.\
  For example, a facet for an ID would not make sense – each ID would return a single result, rather than a set of results.

![Schematic layout of a result list item](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/integration-and-services/sap-fiori-launchpad/media_1e4ddb3a8411b9ec53f9269c0baaa73ef91135306.png?width=750&format=png&optimize=medium)

*Schematic layout of a result list item*

<a id="page-related-links"></a>

## Related Links

<a id="page-elements-and-controls"></a>

#### Elements and Controls

[Launchpad Shell Bar](../../../ui-elements/shell-bar.md#page-top) (guidelines)

<a id="page-implementation"></a>

#### Implementation

[Enterprise Search for SAP S/4HANA](https://help.sap.com/docs/SAP_S4HANA_ON-PREMISE/90b263323d0a4976bcda415e6bd20ea4/d93d53ef27074bbf9a4849c4a4c3e360.html?locale=en-US&version=LATEST) (SAP Help Portal)

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/foundations/integration-and-services/sap-fiori-launchpad/enterprise-search": {"": "page-top", "enterprise-search": "page-top", "intro": "page-intro", "type-selection": "page-type-selection", "suggestions": "page-suggestions", "result-list": "page-result-list", "personalized-search": "page-personalized-search", "filters": "page-filters", "filter-panel": "page-filter-panel", "advanced-filters": "page-advanced-filters", "dialog-for-setting-all-available-filters": "page-dialog-for-setting-all-available-filters", "configuration": "page-configuration", "creation-of-search-models": "page-creation-of-search-models", "related-links": "page-related-links", "elements-and-controls": "page-elements-and-controls", "implementation": "page-implementation"}} -->
