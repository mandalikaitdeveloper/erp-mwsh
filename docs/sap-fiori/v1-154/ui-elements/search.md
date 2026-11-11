# Search

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/search)

A search is a means of accessing information quickly.

<a id="page-sapmsearchfield"></a>

#### sap.m.SearchField

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/search/usage)

<a id="usage-intro"></a>

## Intro

A search is a means of accessing information quickly. If an amount of data is too large for users to find something just by scanning through it, you should consider providing a search function.

![Search field](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/search/media_173c464bcffb8da1ceed059355bddeceb7346eae8.png?width=750&format=png&optimize=medium)

*Search field*

<a id="usage-usage"></a>

## Usage

Use a search field (sap.m.SearchField) if you want to enable users to enter text to search for information. The search field is also the control of choice for filtering down a given amount of information.

<a id="usage-responsiveness"></a>

## Responsiveness

When suggestions are turned on, the suggestion list displays differently depending on the device type.

<a id="usage-size-s-smart-phones"></a>

### Size S (Smart Phones)

Clicking the search field opens a new full screen dialog in which items can be selected from a list of suggestions.

![Size S](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/search/media_19ed84923e2b85a4b493c3d0c64d755df22982dab.png?width=750&format=png&optimize=medium)

*Size S*

<a id="usage-size-m-tablets"></a>

### Size M (Tablets)

Suggestions are shown below the search field.

![Size M](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/search/media_199ddd266507a7180c880ad2e7861747f8a40939f.png?width=750&format=png&optimize=medium)

*Size M*

<a id="usage-size-l-desktops"></a>

### Size L (Desktops)

Suggestions are shown below the search field.

![Size L](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/search/media_19173e52c4ccc30ed51ea0e43567c06cc2aa1c55e.png?width=750&format=png&optimize=medium)

*Size L*

<a id="usage-types"></a>

## Types

SAP Fiori comes with two different search types.

1. The **manual search** is triggered explicitly after the user enters text in the search field and clicks the *Search* button or presses the *Enter* key.
2. The **live search** (also known as “incremental search” or “search-as-you-type”) is triggered by each character that the user enters or deletes. There is a default delay of 400 ms before sending the search data to the back end. This ensures better performance and optimizes user experience.

Queries that are entered are used to search the back-end data for term matches (not case-sensitive). While a live search uses a “contains” approach, a manual search uses a “starts with” approach. “Contains” means that the result needs to match the query only partly to be a valid result. “Starts with” means that full terms of the result need to start with the entered query to be visualized.

<a id="usage-layout"></a>

## Layout

The **search input field** (or search box) consists of two parts:

1. The text input, which is left-aligned. Initially, the field shows a placeholder (*Search*). As soon as the user enters a character, this prompt text disappears. It appears again if the user deletes the entry.
2. If a manual search is to be implemented, a search button with a magnifier icon is placed on the right side of this input control. The user clicks this button to trigger the search. In live searches, the magnifier icon is also placed here, but it functions more like an additional indicator to signify that this is a search input field. It also functions as an explicit search button if the user wants to search again for a query that has already been entered.

All item attributes defined by the app development team are searched. When the results are displayed, the **items found** do not necessarily have to show the attribute through which the item was found. The results are displayed in the same list that contained the original item set. Initial grouping and the order of the list are not affected by the search.

When the [flexible column layout](../page-types/page-layouts/flexible-column-layout.md#page-top) is used to show a list-detail relationship, the search field appears at the top of the list. In [full screen](https://www.sap.com/internal/fiori-design-web/full-screen/) mode, the search field is placed at the top of the page.

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

<a id="usage-entering-a-search-term"></a>

### Entering a Search Term

Search terms can be entered easily into the input field. The search box then displays all full-text search terms. There is no line break and no truncation if the query is longer than the input field. Results might also be displayed that do not match the query in their title or subtitle. This might be because details can also be searched for. The user can see the matching terms in the specific details section.

<a id="usage-deleting-a-search-term"></a>

### Deleting a Search Term

The user can click the “X” icon ( :icon-decline) button to remove the text from the field. In the case of the live search, this also resets the search. In a manual search, deleting the search term and then triggering the search resets the search results.

<a id="usage-refreshing"></a>

### Refreshing

If the *Refresh* button is available, the user can update the list without triggering a new search. This is usually needed when backend data changes quickly and often.

If the currently selected item is no longer available after the list has been refreshed, the next item in the line is selected. If no next item is available, the first item in the line should be selected next.

![Search field with 'Refresh' button](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/search/media_194b7419ebcc16acdabff2fc87be0c2de3e4c533e.png?width=750&format=png&optimize=medium)

*Search field with 'Refresh' button*

On mobile phones and tablets, the *Refresh* icon is not visible in the search field. In this case, *Pull Down to Refresh* is used instead. The *Pull Down to Refresh* arrow icon is animated and spins to signal that the user should release it.

<a id="usage-pull-to-refresh-on-a-touch-device"></a>

#### Pull to Refresh on a touch device

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/search/media_190d51984de2ca569e75ddd9ef0f5a89ed3b69834.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/search/media_155798aa8711904c68d5afd80daedbd74553e515d.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/search/media_1c190b16d7a1912c20df8c879f76f7cf4d0408716.png?width=750&format=png&optimize=medium)

information

For information on how to manage leading and trailing white space (blanks) when copying and pasting text into input controls, please see [removing leading and trailing white space](../foundations/best-practices/ui-elements/formatting/leading-trailing-blank-removal.md#page-top).

<a id="usage-properties"></a>

## Properties

The following methods are important.

For the live search:

- **[attachLiveChange](https://sapui5nightly.int.sap.eu2.hana.ondemand.com/docs/api/symbols/sap.m.SearchField.html#attachLiveChange)**(oData *?*, fnFunction, oListener *?*) Attach event handler fnFunction to the liveChange event of this sap.m.SearchField.
- **[detachLiveChange](https://sapui5nightly.int.sap.eu2.hana.ondemand.com/docs/api/symbols/sap.m.SearchField.html#detachLiveChange)**(fnFunction, oListener) Detach event handler fnFunction from the liveChange event of this sap.m.SearchField.
- **[fireLiveChange](https://sapui5nightly.int.sap.eu2.hana.ondemand.com/docs/api/symbols/sap.m.SearchField.html#fireLiveChange)**(mArguments *?*) Fire liveChange event to attached listeners.

For the manual search:

- **[attachSearch](https://sapui5nightly.int.sap.eu2.hana.ondemand.com/docs/api/symbols/sap.m.SearchField.html#attachSearch)**(oData *?*, fnFunction, oListener *?*) Attach event handler fnFunction to the search event of this sap.m.SearchField.
- **[detachSearch](https://sapui5nightly.int.sap.eu2.hana.ondemand.com/docs/api/symbols/sap.m.SearchField.html#detachSearch)**(fnFunction, oListener) Detach event handler fnFunction from the search event of this sap.m.SearchField.
- **[fireSearch](https://sapui5nightly.int.sap.eu2.hana.ondemand.com/docs/api/symbols/sap.m.SearchField.html#fireSearch)**(mArguments *?*) Fire search event to attached listeners.

If a *Refresh* button is needed:

- **[getShowRefreshButton](https://sapui5nightly.int.sap.eu2.hana.ondemand.com/docs/api/symbols/sap.m.SearchField.html#getShowRefreshButton)**() Getter for property showRefreshButton.
- **[setShowRefreshButton](https://sapui5nightly.int.sap.eu2.hana.ondemand.com/docs/api/symbols/sap.m.SearchField.html#setShowRefreshButton)**(bShowRefreshButton) Setter for property showRefreshButton.

To show the *Search* button:

- **[getShowSearchButton](https://sapui5nightly.int.sap.eu2.hana.ondemand.com/docs/api/symbols/sap.m.SearchField.html#getShowSearchButton)**() Getter for property showSearchButton.
- **[setShowSearchButton](https://sapui5nightly.int.sap.eu2.hana.ondemand.com/docs/api/symbols/sap.m.SearchField.html#setShowSearchButton)**(bShowSearchButton) Setter for property showSearchButton.

To ensure the focus is set to input:

- **[setSelectOnFocus](https://sapui5nightly.int.sap.eu2.hana.ondemand.com/docs/api/symbols/sap.m.SearchField.html#setSelectOnFocus)**(bSelectOnFocus) Setter for property selectOnFocus.

If the search is triggered automatically when the value of the field is changed (unlike the liveChange event, the change event is not fired for each key press):

- **[attachChange](https://sapui5nightly.int.sap.eu2.hana.ondemand.com/#/api/sap.m.SearchField%23methods/attachChange)**(oData *?*, fnFunction, oListener *?*) Attach event handler fnFunction to the change event of this sap.m.SearchField.
- **[detachChange](https://sapui5nightly.int.sap.eu2.hana.ondemand.com/#/api/sap.m.SearchField%23methods/detachChange)**(fnFunction, oListener) Detach event handler fnFunction from the change event of this sap.m.SearchField.
- **[fireChange](https://sapui5nightly.int.sap.eu2.hana.ondemand.com/#/api/sap.m.SearchField%23methods/fireChange)**(mArguments *?*) Fire change event to attached listeners.

<a id="usage-guidelines"></a>

## Guidelines

- Implement the live search whenever possible.
- Use a manual search only if the amount of data is too large and if your app would otherwise run into performance issues.
- Show an appropriate prompt text:*Search* if queries are sent to all connected services, or *Search In:* if the search is limited to a certain source or providing service.

<a id="usage-resources"></a>

## Resources

<a id="usage-elements-and-controls-1"></a>

#### Elements and Controls

- [Input Field](input-field.md#page-top) (guidelines)
- [Button](button.md#page-top) (guidelines)
- [Flexible Column Layout](../page-types/page-layouts/flexible-column-layout.md#page-top) (guidelines)
- [Split Screen](https://www.sap.com/internal/fiori-design-web/split-screen/) (guidelines)
- [Full Screen](https://www.sap.com/internal/fiori-design-web/full-screen/) (guidelines)
- [Enterprise Search](../foundations/integration-and-services/sap-fiori-launchpad/enterprise-search.md#page-top) (guidelines)
- [Cozy/Compact](../foundations/visual/cozy-compact.md#page-top) (guidelines)

<a id="usage-implementation-1"></a>

#### Implementation

- [Search Field](https://ui5.sap.com/#/entity/sap.m.SearchField) (SAPUI5 samples)
- [Search Field](https://ui5.sap.com/#/api/sap.m.SearchField) (SAPUI5 API reference)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/search/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/search": {"": "page-top", "search": "page-top", "sapmsearchfield": "page-sapmsearchfield", "usage": "tab-usage", "intro": "usage-intro", "responsiveness": "usage-responsiveness", "size-s-smart-phones": "usage-size-s-smart-phones", "size-m-tablets": "usage-size-m-tablets", "size-l-desktops": "usage-size-l-desktops", "types": "usage-types", "layout": "usage-layout", "behavior-and-interaction": "usage-behavior-and-interaction", "entering-a-search-term": "usage-entering-a-search-term", "deleting-a-search-term": "usage-deleting-a-search-term", "refreshing": "usage-refreshing", "pull-to-refresh-on-a-touch-device": "usage-pull-to-refresh-on-a-touch-device", "properties": "usage-properties", "guidelines": "usage-guidelines", "resources": "usage-resources", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/search/usage": {"": "tab-usage", "intro": "usage-intro", "usage": "usage-usage", "responsiveness": "usage-responsiveness", "size-s-smart-phones": "usage-size-s-smart-phones", "size-m-tablets": "usage-size-m-tablets", "size-l-desktops": "usage-size-l-desktops", "types": "usage-types", "layout": "usage-layout", "behavior-and-interaction": "usage-behavior-and-interaction", "entering-a-search-term": "usage-entering-a-search-term", "deleting-a-search-term": "usage-deleting-a-search-term", "refreshing": "usage-refreshing", "pull-to-refresh-on-a-touch-device": "usage-pull-to-refresh-on-a-touch-device", "properties": "usage-properties", "guidelines": "usage-guidelines", "resources": "usage-resources", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}} -->
