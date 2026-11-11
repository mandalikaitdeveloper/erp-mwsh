# Value Help Dialog

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/value-help-dialog)

The value help dialog is a UI pattern that helps the user search and select single and multiple values.

<a id="page-sapuicompvaluehelpdialogvaluehelpdialog"></a>

#### sap.ui.comp.valuehelpdialog.ValueHelpDialog

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/value-help-dialog/usage)

<a id="usage-intro"></a>

## Intro

The value help dialog is a UI pattern that helps the user **search and select** single and multiple values. The user can also **define conditions**.

The value help dialog is generally called from an [input field](input-field.md#page-top) or a [multi-input field](multiinput.md#page-top) by clicking the selection icon (value help icon) of the input field.

![Clicking the value help icon opens the value help dialog](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/value-help-dialog/media_1fd34221a75309df9689cb0b23e9f9ca8a59fbd70.png?width=750&format=png&optimize=medium)

*Clicking the value help icon opens the value help dialog*

<a id="usage-usage"></a>

## Usage

<a id="usage-use-the-value-help-dialog-if"></a>

### Use the value help dialog if:

- The user is searching within a dataset that contains more than 1,000 items.
- The user needs to use different attributes to find an object (such as city, company name, and so on).
- The user needs to define conditions, such as ranges and exclusions.

<a id="usage-do-not-use-the-value-help-dialog-if"></a>

### Do not use the value help dialog if:

- There is a simpler control that fits the use case. Always start with the least complex control. For example, use the select control if the user needs to select only one item from a short list.

information

For more information on which selection control to choose, see the [selection control overview](../foundations/best-practices/ui-elements/which-selection-control-to-use.md).

<a id="usage-responsiveness"></a>

## Responsiveness

The behavior of the value help dialog on a phone differs from its behavior on a tablet or desktop device. Both the navigation and the positioning of the selection area differ depending on the device.

![Value help dialog \- Sizes L and XL](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/value-help-dialog/media_1074f02df90ded97233198270b18a7868344fe363.png?width=750&format=png&optimize=medium)

*Value help dialog \- Sizes L and XL*

![Value help dialog \- Size M](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/value-help-dialog/media_1238cf9c9f272e60ad90fbba0ab0a6526cd8c3170.png?width=750&format=png&optimize=medium)

*Value help dialog \- Size M*

![Value help dialog \- Size S](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/value-help-dialog/media_1cdb1133a32d927e2f705afcbb37c009da83022de.png?width=750&format=png&optimize=medium)

*Value help dialog \- Size S*

<a id="usage-components"></a>

## Components

The value help dialog contains the following components:

1\) [Header](value-help-dialog.md#usage-header-1)\
2\) [Icon tab bar / list control (phone)](value-help-dialog.md)\
3\) [Search template (optional)](value-help-dialog.md#usage-search-template-3)\
4\) [Basic search](value-help-dialog.md#usage-basic-search-4)\
5\) [*Go* button](value-help-dialog.md#usage-go-button-5)\
6\) [Result list](value-help-dialog.md#usage-result-list-6)\
7\) [Selected items and conditions](value-help-dialog.md#usage-selected-items-and-conditions-7)\
8\) [Footer toolbar](value-help-dialog.md#usage-footer-toolbar-8)\
9\) [Filters](value-help-dialog.md#usage-filters-9)\
10\) [Area for defining conditions](value-help-dialog.md#usage-area-for-defining-conditions-10), such as ranges and exclusions

<a id="usage-components-of-the-value-help-dialog"></a>

#### Components of the Value Help Dialog

![Value help dialog diagram. components 1-8](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/value-help-dialog/media_1bc7b6d20f3c1bd5f02724ab053479f085eb3387c.png?width=750&format=png&optimize=medium)

![Value help dialog diagram, component 9](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/value-help-dialog/media_115751cdf0047a7c72d3dd4509721941430eacae0.png?width=750&format=png&optimize=medium)

![Value help dialog diagram, component 10](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/value-help-dialog/media_17ddd2ba19901a68cab0a3c91173f11c3f8314df8.png?width=750&format=png&optimize=medium)

<a id="usage-header-1"></a>

### Header (1)

The header bar contains the dialog title. See the [Guidelines](value-help-dialog.md#usage-guidelines) section below.

<a id="usage-icon-tab-bar--list-control-phone-2"></a>

### Icon Tab Bar / List Control (Phone) (2)

Depending on the device, the following controls are used to display the content of the value help dialog:

- **Smartphones:** The start dialog provides a list ([sap.m.List](https://sapui5nightly.int.sap.eu2.hana.ondemand.com/#/entity/sap.m.List)) with the standard list items ([sap.m.StandardListItem](https://sapui5nightly.int.sap.eu2.hana.ondemand.com/#/entity/sap.m.StandardListItem)), *Search and Select*, and *Define Conditions* to navigate between the different dialogs.
- **Tablet and desktop devices:** The value help dialog contains an icon tab bar ([sap.m.IconTabBar](https://sapui5nightly.int.sap.eu2.hana.ondemand.com/#/sample/sap.m.sample.IconTabBarNoIcons/preview)) to navigate between the *Search and Select* and the *Define Conditions* tab.
- Both controls have a counter in the title that indicates the number of items/conditions selected.

<a id="usage-search-template-3"></a>

### Search Template (3)

Search templates allow the user to display different or additional fields in the filter area and result list. Depending on the use case, the user can switch between the different search templates in order to use different fields when searching. For example, the search template “Customer (by Company Code)” displays the additional field “Company Code” in the filter area and result list.

<a id="usage-basic-search-4"></a>

### Basic Search (4)

The basic search finds all results that are somehow related to the input. For example, the search term “A” returns all the results containing the letter “A”.

Always offer the basic search in the value help dialog. Position the basic search to the right of the search template control. If there is no search template control, left-align the basic search.

<a id="usage-go-button-5"></a>

### *Go* Button (5)

The *Go* button triggers the search and filters the result list.

<a id="usage-result-list-6"></a>

### Result List (6)

- The result list is populated on initial load by default.
- If you transferred values from the input field to the basic search field of the value help dialog, the results are filtered accordingly. Only the entered (or modified) value is transferred to the basic search. Type-ahead suggestions are ignored. The search is triggered automatically when the dialog opens.
- If available, display the ID and description of the business object in the first and second columns. Display additional information in the next columns.
- We recommend a maximum of five columns in the result list.

<a id="usage-selected-items-and-conditions-7"></a>

### Selected Items and Conditions (7)

The selected items and conditions are displayed in a tokenizer (see [Token](token.md#page-top) for more information). Each selected item or condition is displayed as one token.

There is no longer a visual difference between included and excluded items and conditions. They are now differentiated using operators (see [Using the Filters](value-help-dialog.md#usage-using-the-filters)).

<a id="usage-footer-toolbar-8"></a>

### Footer Toolbar (8)

The footer bar offers the *OK* and *Cancel* buttons.

<a id="usage-filters-9"></a>

### Filters (9)

The filter area offers a filter field for each column in the result list. In some cases, there can be specific filter fields that do not have a corresponding column on the UI. These fields typically come from the back-end service. Initially, the filter area is hidden.

![Value help dialog \- Filters](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/value-help-dialog/media_16ceeac8b9e50ae9d8bbc430f26846adc62fe3124.png?width=750&format=png&optimize=medium)

*Value help dialog \- Filters*

For the basic search with filters, the filter bar ([sap.ui.comp.filterbar.FilterBar](https://sapui5nightly.int.sap.eu2.hana.ondemand.com/#/entity/sap.ui.comp.filterbar.FilterBar/properties)) is implemented in advanced mode. Advanced mode differs from the basic mode in the following ways:

- There is no *Filters* link or a dialog to make additional filter fields visible. All filter fields are added automatically to the filter area.
- There is a toggle button to show and hide the filters.
- In each of the filter fields, users can use operators like “between” or “lower than” to define conditions.

Always hide the filter area in the value help dialog by default. Only show the filter area by default if the basic search can’t be provided.

Note that the value help icon of the *Product ID* field in the current value help dialog will open only the *Define Conditions* screen. The full value help dialog is not shown in order to prevent endless loops. For example, the value help icon of the *Product Name* or *Category* field in the value help for a *Product* field will navigate directly to the *Define Conditions: Product* screen.

<a id="usage-using-the-filters"></a>

#### Using the Filters

Users can enter operators (such as “**\=**“) to define the conditions directly within the field without opening the *Define Conditions* tab.

\<div\> \<div\>Operator\</div\> \<div\>Input Notation\</div\> \<div\>Example\</div\> \</div\> \<div\> \<div\>between\</div\> \<div\>value\[…\]{color\=pink-8}value\</div\> \<div\>000 … 100\</div\> \</div\> \<div\> \<div\>equal to\</div\> \<div\>\[\=value\]{color\=pink-8}\</div\> \<div\>\=0001\</div\> \</div\> \<div\> \<div\>contains\</div\> \<div\>\[\*\]{color\=pink-8}value\[\*\]{color\=pink-8}\</div\> \<div\>\*1\*\</div\> \</div\> \<div\> \<div\>starts with\</div\> \<div\>value\[\*\]{color\=pink-8}\</div\> \<div\>001\*\</div\> \</div\> \<div\> \<div\>ends with\</div\> \<div\>\[\*\]{color\=pink-8}value\</div\> \<div\>\*5\</div\> \</div\> \<div\> \<div\>less than\</div\> \<div\>\[\<\]{color\=pink-8}value\</div\> \<div\>\<100\</div\> \</div\> \<div\> \<div\>less than or equal to\</div\> \<div\>\[\<\=\]{color\=pink-8}value\</div\> \<div\>\<\=200\</div\> \</div\> \<div\> \<div\>greater than\</div\> \<div\>\[\>\]{color\=pink-8}value\</div\> \<div\>\>0300\</div\> \</div\> \<div\> \<div\>greater than or equal to\</div\> \<div\>\[\>\=\]{color\=pink-8}value\</div\> \<div\>\>\=0500\</div\> \</div\> \<div\> \<div\>not between\</div\> \<div\>\[!(\]{color\=pink-8} value\[…\]{color\=pink-8}value \[)\]{color\=pink-8}\</div\> \<div\>!(000 … 100)\</div\> \</div\> \<div\> \<div\>not equal to\</div\> \<div\>\[!(\=\]{color\=pink-8}value \[)\]{color\=pink-8}\</div\> \<div\>!(\=0)\</div\> \</div\> \<div\> \<div\>does not contain\</div\> \<div\>\[!(\*\]{color\=pink-8}value\[\*)\]{color\=pink-8}\</div\> \<div\>!(\*1\*)\</div\> \</div\> \<div\> \<div\>does not start with\</div\> \<div\>\[!(\]{color\=pink-8}value\[\*)\]{color\=pink-8}\</div\> \<div\>!(001\*)\</div\> \</div\> \<div\> \<div\>does not end with\</div\> \<div\>\[!(\]{color\=pink-8}\[\*\]{color\=pink-8}value\[)\]{color\=pink-8}\</div\> \<div\>!(\*5)\</div\> \</div\> \<div\> \<div\>not less than\</div\> \<div\>\[!(\<\]{color\=pink-8}value \[)\]{color\=pink-8}\</div\> \<div\>!(\<100)\</div\> \</div\> \<div\> \<div\>not less than or equal to\</div\> \<div\>\[!(\<\=\]{color\=pink-8}value \[)\]{color\=pink-8}\</div\> \<div\>!(\<\=200)\</div\> \</div\> \<div\> \<div\>not greater than\</div\> \<div\>\[!(\>\]{color\=pink-8}value \[)\]{color\=pink-8}\</div\> \<div\>!(\>0300)\</div\> \</div\> \<div\> \<div\>not greater than or equal to\</div\> \<div\>\[!(\>\=\]{color\=pink-8}value \[)\]{color\=pink-8}\</div\> \<div\>!(\>\=0500)\</div\> \</div\> \<div\> \<div\>empty\</div\> \<div\>\[\<empty\>\]{color\=pink-8}\</div\> \<div\>\<empty\>\</div\> \</div\> \<div\> \<div\>not empty\</div\> \<div\>\[!(\]{color\=pink-8}\[\<empty\>)\]{color\=pink-8}\</div\> \<div\>!(\<empty\>)\</div\> \</div\>

<a id="usage-note"></a>

##### Note:

Depending on the underlying field, the operators may be labeled differently in the [Define Conditions](value-help-dialog.md#usage-area-for-defining-conditions-10) area. This doesn’t affect the input notation, which is based on the operator logic and remains constant.

<a id="usage-example-operators-for-date-fields"></a>

##### Example: Operators for Date Fields

\<div\> \<div\>Operator Label\</div\> \<div\>Input Notation\</div\> \</div\> \<div\> \<div\>before\</div\> \<div\>\<strong\>\[\<\]{color\=pink-8}\</strong\> value\</div\> \</div\> \<div\> \<div\>before or on\</div\> \<div\>\[\<\=\]{color\=pink-8}value\</div\> \</div\> \<div\> \<div\>after\</div\> \<div\>\[\>\]{color\=pink-8}value\</div\> \</div\> \<div\> \<div\>after or on\</div\> \<div\>\[\>\=\]{color\=pink-8}value\</div\> \</div\>

Users must use the following notation to get results:

![Using an operator to filter the result list](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/value-help-dialog/media_11fe8895f183a6888929b9d7dae7d52552d93eb8d.png?width=750&format=png&optimize=medium)

*Using an operator to filter the result list*

<a id="usage-area-for-defining-conditions-10"></a>

### Area for Defining Conditions (10)

In the ***Define Conditions*** tab, you can use the following operators to define single and multiple conditions:

- between
- equal to
- contains
- starts with
- ends with
- less than
- less than or equal to
- greater than
- greater than or equal to
- empty
- not between
- not equal to
- does not contains
- does not start with
- does not end with
- not less than
- not less than or equal to
- not greater than
- not greater than or equal to
- not empty

For convenience, the operators are grouped into two categories: *Include* and *Exclude*.

For Boolean attributes, where only two values are available, the operator dropdown in the condition panel is read-only. Users can pick one of the values from the combo box.

You can also use a combo box if the possible values for a condition are fixed. Users can then choose the value they need from the list.

Each condition is displayed as a token in the *Selected Items and Conditions* tokenizer.

information

The operator dropdown list may not contain all the operators listed above. The type of field value determines which operators are available.

The type of field value also determines how the operators are labeled. For example, if the field is a date field, the operator labels “less than” and “greater than” change to “before” and “after”.

hint

For information on how to manage white space characters (blanks) when users copy and paste text into input controls, see [Removing Leading and Trailing White Space](../foundations/best-practices/ui-elements/formatting/leading-trailing-blank-removal.md#page-top).

!['Define Conditions' \- List of operators](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/value-help-dialog/media_1d67bec4a0fb415a4be04804bd15cb729d343e169.png?width=750&format=png&optimize=medium)

*'Define Conditions' \- List of operators*

![Defining a condition for a Boolean attribute](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/value-help-dialog/media_14ada88fb07473608bea5882384f0789919352c12.png?width=750&format=png&optimize=medium)

*Defining a condition for a Boolean attribute*

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

<a id="usage-basic-search-and-filters"></a>

### Basic Search and Filters

- The basic search (mandatory) and filters (optional) are triggered by clicking the *Go* button. The search results are shown in the result list.
- If data was already entered in input field from which the user triggered the value help, this data is transferred to the basic search and the results are then filtered accordingly.
- The basic search performs a search across all fields that are displayed in the filter area and the result list.

<a id="usage-selecting-items-and-defining-conditions"></a>

### Selecting Items and Defining Conditions

Depending on your use case, the value help dialog can offer different selection options:

- Select a single item
- Define a single condition
- Select multiple items
- Define multiple conditions
- Select multiple items and define multiple conditions

Users open the value help dialog by clicking the value help icon in the input field. The next steps depend on the use case and form factor (smartphone or desktop/tablet).

The different use cases are described in the sections below.

<a id="usage-select-a-single-item-smartphone"></a>

#### Select a Single Item (Smartphone)

Tapping the value help icon opens the dialog. As soon as an item is selected, the value help dialog closes automatically.

![Single item selection on a smartphone](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/value-help-dialog/media_1dc29fde17aa9d446040df8a266527b45bdbe3dee.png?width=750&format=png&optimize=medium)

*Single item selection on a smartphone*

<a id="usage-select-a-single-item-desktoptablet"></a>

#### Select a Single Item (Desktop/Tablet)

Clicking the value help icon opens the value help dialog for single selection. The icon tab bar and the *Selected Items and Conditions* are hidden. As soon as an item is selected, the value help dialog closes automatically.

![Single item selection on a desktop/tablet device](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/value-help-dialog/media_1d5b4cff1e09e5c49e033ae3848aeaac088ab3d03.png?width=750&format=png&optimize=medium)

*Single item selection on a desktop/tablet device*

<a id="usage-define-a-single-condition-smartphone"></a>

#### Define a Single Condition (Smartphone)

Tapping the value help icon opens the *Define Condition* tab. Users define a condition by choosing the relevant operator and entering the value or values in the corresponding input field(s).

In this example, we have defined a range.

![Defining a single condition on a smartphone](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/value-help-dialog/media_1eed8e6a42ea2cf84b4af9ad4c7f4b609a314145f.png?width=750&format=png&optimize=medium)

*Defining a single condition on a smartphone*

<a id="usage-define-a-single-condition-desktoptablet"></a>

#### Define a Single Condition (Desktop/Tablet)

Clicking the value help icon opens the *Define Condition* tab. Users define a condition by choosing the relevant operator and entering the value or values in the corresponding input field(s).

In this example, we have defined a range.

![Defining a single condition (desktop/tablet)](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/value-help-dialog/media_16941dd85a57751f29276eb428936de2e0777e92b.png?width=750&format=png&optimize=medium)

*Defining a single condition (desktop/tablet)*

<a id="usage-select-multiple-items-and-define-multiple-conditions-smartphone"></a>

#### Select Multiple Items and Define Multiple Conditions (Smartphone)

Tapping the value help icon displays the start dialog.

- The *Search and Select* tab is used to select multiple items.
- The *Define Conditions* tab is used to define multiple conditions.
- The counters in the titles of both tabs represent the number of selected items/defined conditions.

All selected items and conditions are added as tokens to the *Selected Items and Conditions (n)* field at the bottom of the start dialog. The counter *n* indicates the combined number of items selected and conditions defined.

![Start dialog](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/value-help-dialog/media_1ea9820c1f5c3231af9f41e40ee8ec57b02012d87.png?width=750&format=png&optimize=medium)

*Start dialog*

![Selecting multiple items on a smartphone](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/value-help-dialog/media_17fe6988d01d9e81b6f74fb121364899fe6c8a25d.png?width=750&format=png&optimize=medium)

*Selecting multiple items on a smartphone*

![Defining multiple conditions (smartphone)](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/value-help-dialog/media_11abe5c50debe4037ead585389f75eae4a770b5b4.png?width=750&format=png&optimize=medium)

*Defining multiple conditions (smartphone)*

![Filters on a smartphone](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/value-help-dialog/media_11d5fb337031bcddeb25821d12438099fe6cb5b75.png?width=750&format=png&optimize=medium)

*Filters on a smartphone*

<a id="usage-select-multiple-items-and-define-multiple-conditions-desktoptablet"></a>

#### Select Multiple Items and Define Multiple Conditions (Desktop/Tablet)

Clicking the value help icon displays the icon tab bar with the *Search and Select* and *Define Conditions* tabs.

- The *Search and Select* tab is used to select multiple items
- The *Define Conditions* tab is used to define multiple conditions.

All selected items and conditions are added as tokens to the *Selected Items and Conditions (n)* field at the bottom of the dialog. The counter *n* indicates the combined number of items selected and conditions defined.

![Selecting multiple items and conditions on a desktop](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/value-help-dialog/media_17cd81335fad6b0f8a4263fd623d7bc84f9bc2cf8.png?width=750&format=png&optimize=medium)

*Selecting multiple items and conditions on a desktop*

![Selecting multiple items and conditions on a desktop](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/value-help-dialog/media_116779bcb3a8109287d5ec16624b9ff8996446ab1.png?width=750&format=png&optimize=medium)

*Selecting multiple items and conditions on a desktop*

<a id="usage-define-multiple-conditions-smartphone"></a>

#### Define Multiple Conditions (Smartphone)

Tapping the value help icon opens the start dialog with the *Define Conditions* tab.

The selected values are added as tokens to the *Selected Conditions* at the bottom of the start dialog.

![Start dialog](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/value-help-dialog/media_155304872ba5638e68eac99ab4a0049b9d454e73a.png?width=750&format=png&optimize=medium)

*Start dialog*

![Defining multiple conditions on a smartphone](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/value-help-dialog/media_1ac11f3e9129f9fce4987ac0aee6107442e33712c.png?width=750&format=png&optimize=medium)

*Defining multiple conditions on a smartphone*

<a id="usage-define-multiple-conditions-desktoptablet"></a>

#### Define Multiple Conditions (Desktop/Tablet)

Clicking the value help icon opens the *Define Conditions* tab.

The selected values are added as tokens to the *Selected Conditions* at the bottom of the start dialog.

![Defining multiple conditions on a desktop](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/value-help-dialog/media_107562daca70e3ba9a08750b404d503b76ee8aee4.png?width=750&format=png&optimize=medium)

*Defining multiple conditions on a desktop*

<a id="usage-copying-and-pasting-multiple-values"></a>

### Copying and Pasting Multiple Values

The area for defining conditions allows the user to enter multiple values at once (copied from the clipboard).

Users can paste more than one value into the value input field. In this case, the condition row repeats with the previously selected condition and shows one value per row.

If there is no vertical space for the conditions, vertical scrolling is added to the top of the dialog.

![Copying and pasting multiple values](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/value-help-dialog/media_1b9a6c8f31f42389c8f89a878feb4d0d4e8e45b4e.png?width=750&format=png&optimize=medium)

*Copying and pasting multiple values*

<a id="usage-guidelines"></a>

## Guidelines

<a id="usage-dialog-title"></a>

### Dialog Title

The dialog title differs depending on the device and whether multiple or single selection is used.

For smartphones:

- Start dialog: *\[Object\]* (for example, *Company*)
- Search and Select Dialog: *Search and Select*
- Filters dialog: *Show Filters*
- Define single condition: **Define Condition**
- Define multiple conditions: *Define Conditions*

For tablet and desktop devices:

- Selection of multiple items combined with selection of multiple conditions: *\[Object\]* (for example, *Company*)
- Single item selection: *Select: \[Object\]* (for example, *Select: Company*)
- Define single condition: *Define Condition: \[Object\]* (for example, *Define Condition: Company)*
- Define multiple conditions: *Define Conditions: \[Object\]* (for example, *Define Conditions: Company*)

<a id="usage-filtering"></a>

### Filtering

If necessary, also provide value help for fields offered in the filters. However, do **not** provide the full value help dialog for the ID and description fields of the business object that is being selected. For these two fields, make sure that the value help icon opens only the *Define Conditions* screen.

For example, in a value help dialog for selecting the customer, do not offer full value help for the *Customer ID* and *Customer Name* fields. Instead, try to use the value help in combination with a helpful suggestion.

<a id="usage-constant-parameters"></a>

#### Constant Parameters

You can use constant parameters to pre-filter suggestion lists, dropdowns, and the value help results list. Users can’t change these parameters.

Do not show parameters with constant values as filterable fields in the filter bar of the value help dialog or in the result table columns. Constant values should not be visible to users in any way.

<a id="usage-related-links"></a>

## Related Links

<a id="usage-elements-and-controls-1"></a>

#### Elements and Controls

- [Combo Box](combo-box.md#page-top) (guidelines)
- [Filter Bar](filter-bar.md#page-top) (guidelines)
- [Input Field](input-field.md#page-top) (guidelines)
- [Multi Input Field](multiinput.md#page-top) (guidelines)
- [Token](token.md#page-top) (guidelines)
- [Icon Tab Bar](icontabbar.md#page-top) (guidelines)
- [List](list-overview.md#page-top) (guidelines)
- [Which Selection Control Should I Use](../foundations/best-practices/ui-elements/which-selection-control-to-use.md#page-top) (guidelines)

<a id="usage-implementation-1"></a>

#### Implementation

- [Value Help Dialog](https://ui5.sap.com/#/entity/sap.ui.comp.valuehelpdialog.ValueHelpDialog) (SAPUI5 samples)
- [Smart Filter Bar](https://ui5.sap.com/#/entity/sap.ui.comp.smartfilterbar.SmartFilterBar/sample/sap.ui.comp.sample.smartfilterbar.example1) with value help dialog (SAPUI5 samples)
- [Value Help Dialog](https://ui5.sap.com/#/api/sap.ui.comp.valuehelpdialog.ValueHelpDialog) (SAPUI5 API reference)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/value-help-dialog/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/value-help-dialog": {"": "page-top", "value-help-dialog": "page-top", "sapuicompvaluehelpdialogvaluehelpdialog": "page-sapuicompvaluehelpdialogvaluehelpdialog", "usage": "tab-usage", "intro": "usage-intro", "use-the-value-help-dialog-if": "usage-use-the-value-help-dialog-if", "do-not-use-the-value-help-dialog-if": "usage-do-not-use-the-value-help-dialog-if", "responsiveness": "usage-responsiveness", "components": "usage-components", "components-of-the-value-help-dialog": "usage-components-of-the-value-help-dialog", "header-1": "usage-header-1", "icon-tab-bar--list-control-phone-2": "usage-icon-tab-bar--list-control-phone-2", "search-template-3": "usage-search-template-3", "basic-search-4": "usage-basic-search-4", "go-button-5": "usage-go-button-5", "result-list-6": "usage-result-list-6", "selected-items-and-conditions-7": "usage-selected-items-and-conditions-7", "footer-toolbar-8": "usage-footer-toolbar-8", "filters-9": "usage-filters-9", "using-the-filters": "usage-using-the-filters", "note": "usage-note", "example-operators-for-date-fields": "usage-example-operators-for-date-fields", "area-for-defining-conditions-10": "usage-area-for-defining-conditions-10", "behavior-and-interaction": "usage-behavior-and-interaction", "basic-search-and-filters": "usage-basic-search-and-filters", "selecting-items-and-defining-conditions": "usage-selecting-items-and-defining-conditions", "select-a-single-item-smartphone": "usage-select-a-single-item-smartphone", "select-a-single-item-desktoptablet": "usage-select-a-single-item-desktoptablet", "define-a-single-condition-smartphone": "usage-define-a-single-condition-smartphone", "define-a-single-condition-desktoptablet": "usage-define-a-single-condition-desktoptablet", "select-multiple-items-and-define-multiple-conditions-smartphone": "usage-select-multiple-items-and-define-multiple-conditions-smartphone", "select-multiple-items-and-define-multiple-conditions-desktoptablet": "usage-select-multiple-items-and-define-multiple-conditions-desktoptablet", "define-multiple-conditions-smartphone": "usage-define-multiple-conditions-smartphone", "define-multiple-conditions-desktoptablet": "usage-define-multiple-conditions-desktoptablet", "copying-and-pasting-multiple-values": "usage-copying-and-pasting-multiple-values", "guidelines": "usage-guidelines", "dialog-title": "usage-dialog-title", "filtering": "usage-filtering", "constant-parameters": "usage-constant-parameters", "related-links": "usage-related-links", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/value-help-dialog/usage": {"": "tab-usage", "intro": "usage-intro", "usage": "usage-usage", "use-the-value-help-dialog-if": "usage-use-the-value-help-dialog-if", "do-not-use-the-value-help-dialog-if": "usage-do-not-use-the-value-help-dialog-if", "responsiveness": "usage-responsiveness", "components": "usage-components", "components-of-the-value-help-dialog": "usage-components-of-the-value-help-dialog", "header-1": "usage-header-1", "icon-tab-bar--list-control-phone-2": "usage-icon-tab-bar--list-control-phone-2", "search-template-3": "usage-search-template-3", "basic-search-4": "usage-basic-search-4", "go-button-5": "usage-go-button-5", "result-list-6": "usage-result-list-6", "selected-items-and-conditions-7": "usage-selected-items-and-conditions-7", "footer-toolbar-8": "usage-footer-toolbar-8", "filters-9": "usage-filters-9", "using-the-filters": "usage-using-the-filters", "note": "usage-note", "example-operators-for-date-fields": "usage-example-operators-for-date-fields", "area-for-defining-conditions-10": "usage-area-for-defining-conditions-10", "behavior-and-interaction": "usage-behavior-and-interaction", "basic-search-and-filters": "usage-basic-search-and-filters", "selecting-items-and-defining-conditions": "usage-selecting-items-and-defining-conditions", "select-a-single-item-smartphone": "usage-select-a-single-item-smartphone", "select-a-single-item-desktoptablet": "usage-select-a-single-item-desktoptablet", "define-a-single-condition-smartphone": "usage-define-a-single-condition-smartphone", "define-a-single-condition-desktoptablet": "usage-define-a-single-condition-desktoptablet", "select-multiple-items-and-define-multiple-conditions-smartphone": "usage-select-multiple-items-and-define-multiple-conditions-smartphone", "select-multiple-items-and-define-multiple-conditions-desktoptablet": "usage-select-multiple-items-and-define-multiple-conditions-desktoptablet", "define-multiple-conditions-smartphone": "usage-define-multiple-conditions-smartphone", "define-multiple-conditions-desktoptablet": "usage-define-multiple-conditions-desktoptablet", "copying-and-pasting-multiple-values": "usage-copying-and-pasting-multiple-values", "guidelines": "usage-guidelines", "dialog-title": "usage-dialog-title", "filtering": "usage-filtering", "constant-parameters": "usage-constant-parameters", "related-links": "usage-related-links", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}} -->
