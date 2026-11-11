# Shell Search

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/shell-search)

The shell search in the shell bar helps users quickly find relevant information or resources.

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/shell-search/usage)

<a id="usage-intro"></a>

## Intro

The shell search in the [shell bar](shell-bar.md#page-top) helps users quickly find information and resources across your product or product suite. It provides a unified experience with results from all connected systems, enabling users to locate objects from a single entry point.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/shell-search/media_117bcb087669b9b42acbf862d6ab5d04c89cf5f30.png?width=750&format=png&optimize=medium)

Shell search

<a id="usage-when-to-use"></a>

## When to Use

Do

Use the shell search:

When a product-wide or cross-product search is required, allowing users to find content, objects, or features across the application or suite.

Don't

Don't use the shell search:

- For localized datasets, such as searching within a table, list, or specific page section.
- In any location other than the top-right area of the shell bar.

toptip

- To improve discoverability, keep the search field expanded by default.
- Keep the suggestion list short and relevant. If a search results page is available, use the button in the footer area of the suggestion list to load more results.
- We recommend grouping search results rather than presenting them as a static list.
- When a search results page isn't available and a group has more than five results, use a *Show More* list item to load results progressively.

<a id="usage-anatomy"></a>

## Anatomy

The shell search has two main parts:

- **Search field:** Users type their queries in this input field.
- **Suggestion list (optional):** Displays a dropdown list of suggestions or results when the search field is focused or when the user starts typing. As the search input changes, the list updates to show relevant results.

<a id="usage-search-field"></a>

### Search field

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/shell-search/media_1305072e384a94e30b005b8d5063fc4503e4a4acb.png?width=750&format=png&optimize=medium)

Anatomy of the shell search field

1. **Placeholder (mandatory):** A guiding text that is displayed when the search field is empty or not selected. See the [guidelines for placeholder text](shell-search.md#usage-guidelines-for-placeholder-text).
2. **Magnifier icon button (mandatory):**\
   The magnifier icon button (:icon-search) supports two actions, depending on the state of the search field:\
   a. **Inactive State:** When the search is inactive (no query), the button expands or collapses the search field.\
   b. **Active State:** When the search is active, the button executes the search.
3. **Search query:** Text the user enters in the search field. This input triggers the suggestion list with relevant results.
4. **Autocomplete (mandatory):** Provides real-time query completions and suggestions as users type.
5. ***Clear Search*** **button (mandatory):** Clears the search field.
6. **Scope selector (optional):** Lets users preselect a search scope, such as a business object, area, or type. The default scope is "All." Users can switch to a specific scope to search only within that scope.
7. **Advanced filtering (optional):** Provides quick access to advanced filter options through a filter icon button (:icon-filter ). The presentation, interaction pattern, and structure of advanced filters are flexible and tailored to individual product requirements.

<a id="usage-suggestion-list"></a>

### Suggestion list

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/shell-search/media_10a2f506a73e7ca5ed252e8ce1b7c5e666675b3d7.png?width=750&format=png&optimize=medium)

Anatomy of the suggestion list (includes all types of list items for reference)

1. **Suggestions dropdown:** Contains the list of search results.
2. **Text message area (optional):** Displays contextual guidance to help users understand what to search for or to highlight newly introduced capabilities within the search experience.
3. **List:** Displays search results ordered by relevance. The top five best matches are shown first, followed by additional relevant results.
4. **Suggestion list item:** Displays search suggestions in the list using different list item types. See [Suggestion List Item Types](shell-search.md#usage-suggestion-list-item-types).
5. **Tertiary footer button (optional):** When a dedicated search results page is available, a footer button provides access to the complete set of results.
6. **Action buttons (optional):**\
   a. **Delete search history** (:icon-decline1): Removes search history entries from the suggestions (as configured at application level).\
   b. **Secondary action:** Supports secondary actions that don't affect the list item itself. These actions typically open additional information about the suggestion, allowing users to access more details without leaving the search context. Don't use the secondary actions for navigation or for performing business actions like approve or reject.\
   See [List Item Actions](shell-search.md#usage-list-item-actions).

guideline

Don't use an overlay or dim the rest of the screen when the shell search is active. The suggestion list dropdown already provides the visual separation.

<a id="usage-suggestion-list-item-types"></a>

## Suggestion List Item Types

To help users easily identify how suggestions relate to their search query, matched text within each suggestion list item is highlighted in bold. The following types of suggestion list items are available out of the box.

<a id="usage-standard-list-item"></a>

### Standard list item

The standard list item is used in simple lists. It's typically used to display less complex text suggestions with a prefix icon.

Standard list items are also used to display search history entries and query completion suggestions. Search history entries are denoted by a history icon (:icon-history1), while query completions are denoted by a search icon (:icon-search).

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/shell-search/media_114fccfff346101e8d606c276971e13ef8371764b.png?width=750&format=png&optimize=medium)

Standard list items

<a id="usage-text-message-area"></a>

### Text message area

The text message area is used to display contextual guidance to help users understand what to search for, or to highlight newly introduced capabilities within the search experience.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/shell-search/media_153aa8a6a2b986196bcc18704d0ef1518766de0e0.png?width=750&format=png&optimize=medium)

Example text message area

guideline

- Place the text message at the top of the suggestion list.
- Use sentence case for the title.
- Keep the text as short as possible.

<a id="usage-group-header"></a>

### Group header

The group header organizes search results into meaningful categories, making it easier for users to scan and quickly choose the most relevant option.\
\
Keep the group header text as short as possible.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/shell-search/media_1a398629baa28acdcfe06eee560a906f01d088cd8.png?width=750&format=png&optimize=medium)

Example of a group header

<a id="usage-show-more"></a>

### "Show More"

When no search results page is available, and results are grouped with more than five items per group, add a *Show More* list item at the end of each group to load additional results inline.

If a search results page is available, don't use inline loading. Instead, open a filtered search results view to display additional results.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/shell-search/media_1f83aea69c9c924e6aa160701b4474a732d8bfea6.png?width=750&format=png&optimize=medium)

Example of a "Show More" list item

<a id="usage-list-item-with-byline"></a>

### List item with byline

A list item with a byline displays a title alongside an avatar or icon. It's used to show either a single detail, such as a title, or a more detailed set of information, like a product name with key attributes or contact details.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/shell-search/media_1976e6f11bc8d69ea7b7e706d043da1b754458240.png?width=750&format=png&optimize=medium)

Example of a list item with a byline

<a id="usage-prefix-list-item"></a>

### Prefix list item

A prefix in a list item indicates its scope. The prefix is typically shown when users apply commands to limit a query to a specific category.

For example, in the query "apps: Customer", "apps:" acts as the prefix. When you use queries in this way, typeahead suggestions are disabled.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/shell-search/media_10915667beb9036280eb0479a293be93a51497f52.png?width=750&format=png&optimize=medium)

Example of a prefix list item

When building a query, prefix list items help define the scope of each part, guiding the search toward specific categories.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/shell-search/media_1a3821951535c228db0a91265decc2ef862e5aed2.png?width=750&format=png&optimize=medium)

Example of a guided query

<a id="usage-search-in-list-item"></a>

### "Search In" list item

"Search In" list items indicate whether results are present within a specific category.

Format:\
Search In \[Scope\]

Example:\
Search In Sales Orders

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/shell-search/media_114076eb9d9ca139a363b6d25d639815c141172e7.png?width=750&format=png&optimize=medium)

Example of a "Search In" list item

guideline

All list items support multi-line text wrapping except **“**Show More**”** and **“**Search In**”.** Keep text concise across all translations for readability.

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

The following examples illustrate the search flow, from typing a query to displaying the list of suggestions.

<a id="usage-search-icon-button-expand-and-collapse"></a>

### Search icon button: expand and collapse

The default state of the shell search can be either expanded, showing the whole search field, or collapsed, displaying only the search icon.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/shell-search/media_1eec5342fe4299466183ac0d775e009361fa695ca.png?width=750&format=png&optimize=medium)

Expanding and collapsing the shell search button

**A: Default (collapsed)**\
**B: Pressed (collapsed)**\
**C: Active (expanded)**\
**D: Hover (expanded)**\
**E: Pressed (expanded)**\
**F: Back to default (collapsed)**

guideline

For better usability, we recommend keeping the search field expanded by default.

<a id="usage-search-query-and-trigger"></a>

### Search query and trigger

When the user triggers the search field, the field transitions to the pressed state and provides immediate visual feedback. On focusing, the field becomes active, allowing the user to enter a query.

As the user types, results are loaded dynamically via autocomplete. A suggestion list appears below the search field, showing relevant suggestions based on the input.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/shell-search/media_109b3c15ac661c67d6eb9f34ab1df26c4a752b22a.png?width=750&format=png&optimize=medium)

Basic search interaction flow

When the search is triggered, the suggestion list popover closes, and the search field transitions to one of two states, depending on the navigation outcome: **Regular** or **Searched.**

![A screenshot of a computer AI-generated content may be incorrect.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/shell-search/media_189a115186e28b06296d084ef697ca87a623293e6.png?width=750&format=png&optimize=medium)

Two states after triggering the shell search

**A: Regular state:** Applied when the search opens results in a new window or tab, or navigates within the product (for example, selecting an object from the suggestion list that opens its overview page).

**B: Searched state:** Applied when the search navigates to a dedicated search results page, or when returning to the page where the search was initiated after navigating elsewhere (for example, navigating from search results to an object page and then back to the results to continue exploration).

<a id="usage-autocomplete"></a>

### Autocomplete

Autocomplete suggests system-generated values that start with the user's input. The first matching suggestion is offered as the autocomplete value, with the matching text visually emphasized. Users can accept the suggestion by pressing the Right Arrow key to complete the query.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/shell-search/media_1f440a446fdd101f7d46104ea703e2762a10042da.png?width=750&format=png&optimize=medium)

Autocomplete in shell search

<a id="usage-initial-state"></a>

### Initial state

If the user hasn't enabled search tracking and has no usage history, and no help content is available, use an [illustrated message](illustrated-message-web-component.md#page-top) to prompt the user to enter a search query.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/shell-search/media_1c55eedced6b3e91cb6378ae87ccb987a3dbc3b18.png?width=750&format=png&optimize=medium)

*No initial suggestions*

If search tracking is enabled and a search history exists, list the queries or objects the user recently accessed via the shell search. Display these suggestions with a history icon (:icon-history1).

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/shell-search/media_115763ad8610528a572a5af241db02abd7b495a9b.png?width=750&format=png&optimize=medium)

Initial suggestion list with search history

<a id="usage-empty-state"></a>

### Empty state

If the user hasn't enabled search tracking and has no usage history, and no help content is available, use an [illustrated message](illustrated-message-web-component.md#page-top) to indicate that no results are available.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/shell-search/media_165dda2ff2d91932d0246b65bd64ea723f9210690.png?width=750&format=png&optimize=medium)

No suggestions or results

If search tracking is enabled and a search history exists, show an information message at the top of the suggestion list. Below the message, list the recent queries or objects the user recently accessed using the shell search. Display these suggestions with a history icon (:icon-history1).

If fuzzy search is available, show users the most relevant results for their current query using fuzzy matching. These can include:

- **Completions:** Suggest ways to complete what users have typed.

- **Corrections:** Suggest spelling corrections or synonyms.

Display both completions and corrections with a search icon (:icon-search).

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/shell-search/media_1e53d535e964f08ed8fda717826b4b59343dca687.png?width=750&format=png&optimize=medium)

Suggestion list with search history and fuzzy search

<a id="usage-busy-state"></a>

### Busy state

If loading suggestions takes more than one second, the component automatically displays the loader.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/shell-search/media_1d064dcf61dd4c243eb0cb331734cfd95f256974c.png?width=750&format=png&optimize=medium)

Loading suggestions

<a id="usage-clearing-a-search-query"></a>

### Clearing a search query

The *Clear Search* icon button appears when the search field is active and contains text. The query remains in the search field until the user removes it using the backspace key or by triggering the *Clear Search* button (:icon-decline1).

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/shell-search/media_1f60509a17a3277ea641d10b8dc7315b74a7d7380.png?width=750&format=png&optimize=medium)

*Clearing a search query*

<a id="usage-list-item-actions"></a>

### List item actions

Users can remove individual search history entries from the suggestions list using the remove icon button :icon-decline1. For mouse users, the delete button appears on hover. For keyboard users, it becomes visible when focused. On touch devices, the delete button is always visible.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/shell-search/media_1d0ab9a205b707b602c0b9f9d985842a7c09ab980.png?width=750&format=png&optimize=medium)

Deleting suggestions from the search history

You can add an optional secondary action icon button to list items for actions that don't affect the list item itself. These actions typically display additional information, allowing users to access helpful content without leaving the search context. Avoid using secondary actions for navigation or for performing business actions on list items, such as approve and reject.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/shell-search/media_10c64c9e3e25093732e8a935faabd2b2f3612f15b.png?width=750&format=png&optimize=medium)

Secondary action button

<a id="usage-responsive-behavior"></a>

## Responsive Behavior

<a id="usage-desktop-and-tablet-devices"></a>

### Desktop and tablet devices

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/shell-search/media_13dcfc951fa5b35aa6803a8a805768312508a9ba8.png?width=750&format=png&optimize=medium)

Responsiveness for desktop and tablet devices

On tablets and desktop devices, the suggestion list appears as a dropdown. The suggestion list follows the responsive popover behavior. The search field is displayed either in expanded form or as a collapsed icon, depending on the available space in the shell bar.

For smaller breakpoints, the search field is represented by an icon button that expands to fill the full width of the shell bar. If there are multiple icon buttons in the shell bar, the search may move into the overflow menu. When space in the shell bar is limited, the search input expands to occupy the full width, and a *Cancel* button appears. The C*ancel* button clears any existing queries and collapses the search field.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/shell-search/media_10a7a91f66b86e577d7e2c2a10360c435f7f1e64b.png?width=750&format=png&optimize=medium)

Shell search input field with smaller breakpoints

<a id="usage-phones"></a>

### Phones

For mobile phones, the search field is represented by an icon button. If there are multiple icon buttons in the shell bar, the search may move into the overflow menu. When triggered, the icon button expands to fill the full width of the shell bar. If a suggestion list is configured, it opens in full screen mode.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/shell-search/media_1ae02eef1cad0e4f1de12f2f4f15d03d00cd07c51.png?width=750&format=png&optimize=medium)

Responsiveness for phones

If scope selection or advanced filtering is enabled, the scope selection opens in full screen mode.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/shell-search/media_15f18833a2c48966f07d4791a6f35678cb8a28917.png?width=750&format=png&optimize=medium)

Scope selection for phones

<a id="usage-guidelines-for-placeholder-text"></a>

## Guidelines for Placeholder Text

The placeholder text must clearly indicate the scope of the shell search.

<a id="usage-general-rules"></a>

### General Rules

- Start the placeholder text with **Search**.
- Avoid truncation. Only add one or multiple scopes if there is sufficient space. Remember that other languages may require more space than English.
- Use title case.
- Align the placeholder text with your content and translation experts.

<a id="usage-format"></a>

### Format

Use the following format:

\<div\> \<div\>Scope\</div\> \<div\>Placeholder / Format\</div\> \</div\> \<div\> \<div\>All\</div\> \<div\>\<strong\>Search\</strong\>\</div\> \</div\> \<div\> \<div\>Single scope\</div\> \<div\> \<p\>\<strong\>Search\</strong\> \[\<strong\>in/for/by\</strong\>\] \[\<strong\>Scope\</strong\>\]\</p\> \<p\>\<strong\>Examples\</strong\>:\<br\>\<em\>Search in Sales\</em\>\<br\>\<em\>Search for Devices\</em\>\<br\>\<em\>Search by ID\</em\>\</p\> \</div\> \</div\> \<div\> \<div\>Multiple scopes\</div\> \<div\> \<p\>\<strong\>Search\</strong\> \[\<strong\>in/for/by\</strong\>\]: \[\<strong\>Scope1\</strong\>\], \[\<strong\>Scope2\</strong\>\], \[optional: \<strong\>Scope3\</strong\>\] \[optional: \<strong\>and more\</strong\>\]\</p\> \<p\>\<strong\>Examples\</strong\>:\<br\>\<em\>Search in Sales, Finance\</em\>\<br\>\<em\>Search for Tag, Keyword\</em\>\<br\>\<em\>Search by Task, Assignee, Due Date\</em\>\<br\>\<em\>Search by Company, Department, Team\</em\>\</p\> \</div\> \</div\> \<div\> \<div\>Scope text exceeds available space\</div\> \<div\>\<strong\>Search\</strong\>\</div\> \</div\>

On phones, the scope selector is displayed as an icon-only dropdown button. Because the selected scope is not visible, the placeholder must communicate the current search scope.

- Include the selected scope in the placeholder text on smaller screens. Use the format: Search in: \[Scope\].
- Update the placeholder dynamically whenever the selected scope changes.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/shell-search/media_18368a3720e76401252ee8829a50f448712227b28.png?width=750&format=png&optimize=medium)

Scope information in placeholder on phones

Do

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/shell-search/media_1bf3c9de5866f629cb13ab68448e4d7c958c3ebb5.png?width=750&format=png&optimize=medium)

Full placeholder is visible.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/shell-search/media_15621377976988a5dacc46c3ea42938416fed39d2.png?width=750&format=png&optimize=medium)

When AI-powered search is enabled, the placeholder text should indicate that users can interact with the search using natural language, rather than relying solely on keyword-based searches.

Don't

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/shell-search/media_1f5069b1e5694556c2f3f1040477153bc9639ad7d.png?width=750&format=png&optimize=medium)

The third scope is truncated.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/shell-search/media_15ea5ecac6d7562e5491d278a6ccec5815cea2aa6.png?width=750&format=png&optimize=medium)

Use visual indicators, such as icons, badges, or other graphical elements, within the search field to signal that AI powers the search.

hint

Always expose the full placeholder text as a translatable string. Never concatenate text via the code. This can result in translation errors.

<a id="usage-related-links"></a>

## Related Links

<a id="usage-guidelines-1"></a>

#### Guidelines

**Components**\
[Shell Bar](shell-bar.md#page-top)\
[Enterprise Search](../foundations/integration-and-services/sap-fiori-launchpad/enterprise-search.md#page-top)

<a id="usage-implementation-1"></a>

#### Implementation

**SAP Web Components**\
[Shell Search](https://sap.github.io/ui5-webcomponents/components/fiori/ShellBarSearch/)\
[Shell Bar](https://ui5.github.io/webcomponents/components/fiori/ShellBar/)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/shell-search/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/shell-search": {"": "page-top", "shell-search": "page-top", "usage": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "search-field": "usage-search-field", "suggestion-list": "usage-suggestion-list", "suggestion-list-item-types": "usage-suggestion-list-item-types", "standard-list-item": "usage-standard-list-item", "text-message-area": "usage-text-message-area", "group-header": "usage-group-header", "show-more": "usage-show-more", "list-item-with-byline": "usage-list-item-with-byline", "prefix-list-item": "usage-prefix-list-item", "search-in-list-item": "usage-search-in-list-item", "behavior-and-interaction": "usage-behavior-and-interaction", "search-icon-button-expand-and-collapse": "usage-search-icon-button-expand-and-collapse", "search-query-and-trigger": "usage-search-query-and-trigger", "autocomplete": "usage-autocomplete", "initial-state": "usage-initial-state", "empty-state": "usage-empty-state", "busy-state": "usage-busy-state", "clearing-a-search-query": "usage-clearing-a-search-query", "list-item-actions": "usage-list-item-actions", "responsive-behavior": "usage-responsive-behavior", "desktop-and-tablet-devices": "usage-desktop-and-tablet-devices", "phones": "usage-phones", "guidelines-for-placeholder-text": "usage-guidelines-for-placeholder-text", "general-rules": "usage-general-rules", "format": "usage-format", "related-links": "usage-related-links", "guidelines-1": "usage-guidelines-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/shell-search/usage": {"": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "search-field": "usage-search-field", "suggestion-list": "usage-suggestion-list", "suggestion-list-item-types": "usage-suggestion-list-item-types", "standard-list-item": "usage-standard-list-item", "text-message-area": "usage-text-message-area", "group-header": "usage-group-header", "show-more": "usage-show-more", "list-item-with-byline": "usage-list-item-with-byline", "prefix-list-item": "usage-prefix-list-item", "search-in-list-item": "usage-search-in-list-item", "behavior-and-interaction": "usage-behavior-and-interaction", "search-icon-button-expand-and-collapse": "usage-search-icon-button-expand-and-collapse", "search-query-and-trigger": "usage-search-query-and-trigger", "autocomplete": "usage-autocomplete", "initial-state": "usage-initial-state", "empty-state": "usage-empty-state", "busy-state": "usage-busy-state", "clearing-a-search-query": "usage-clearing-a-search-query", "list-item-actions": "usage-list-item-actions", "responsive-behavior": "usage-responsive-behavior", "desktop-and-tablet-devices": "usage-desktop-and-tablet-devices", "phones": "usage-phones", "guidelines-for-placeholder-text": "usage-guidelines-for-placeholder-text", "general-rules": "usage-general-rules", "format": "usage-format", "related-links": "usage-related-links", "guidelines-1": "usage-guidelines-1", "implementation-1": "usage-implementation-1"}} -->
