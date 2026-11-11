# T Account

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/t-account)

In double-entry bookkeeping, journal entries are transferred to the general ledger by posting their debit and credit amounts on specific ledger accounts, which are often referred to as T accounts.

<a id="page-sapsuiteuicommonstaccount"></a>

#### sap.suite.ui.commons.TAccount

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/t-account/usage)

<a id="usage-intro"></a>

## Intro

In double-entry bookkeeping, journal entries are transferred to the general ledger by posting their debit and credit amounts on specific ledger accounts, which are often referred to as T accounts. A ledger account (or T account) is usually displayed in a format that resembles the letter T: with the account name above the T, debit entries to the left of the T, and credit entries to the right of the T.

T accounts are usually clustered together, so the accountants can analyze how individual line items from different journal entries affect the ledger balances.

![Example of a T account](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/t-account/media_1ccbaadae1bac820e07a14d6c01adbc357033d172.png?width=750&format=png&optimize=medium)

*Example of a T account*

<a id="usage-usage"></a>

## Usage

<a id="usage-use-the-t-account-if"></a>

### Use the T account if:

- You need to analyze how individual line items affect one or several ledger accounts.
- You want to highlight the cross-account impact of one journal entry.
- You want to aggregate data of individual ledger accounts and provide total balances.

<a id="usage-do-not-use-the-t-account-if"></a>

### Do not use the T account if:

- You need to aggregate data through a different dimension than the account balance. Use a table instead.
- You need to display objects that are not journal entry line items.

<a id="usage-responsiveness"></a>

## Responsiveness

The T account control is fully responsive, and uses 100% of the available width of the container in which it is embedded. Depending on the available width, the number of T accounts on each line is updated dynamically to fit the available space.

On mobile devices, the T account control requires the full available width in order to display all its content.

The minimum width of each T account element is **20 rem** (320 px). The width of the T account element grows until it reaches a breakpoint where enough width is available to render 2 or more T accounts on one line, leaving a space of **1 rem** (16 px) between the T account items.

![Size S](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/t-account/media_1d20c86725ec593439db1535b530176827d2e33d2.png?width=750&format=png&optimize=medium)

*Size S*

![Size M](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/t-account/media_123a070f5acb6287a47381953c3d474dcb564bfe0.png?width=750&format=png&optimize=medium)

*Size M*

![Size L](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/t-account/media_1681bf32f0bf1c4b1369b0c41202117dc1ed05a42.png?width=750&format=png&optimize=medium)

*Size L*

<a id="usage-layout"></a>

## Layout

The T account control consists of a header toolbar, an account group heading, and individual T account elements. The header toolbar and account group heading can be hidden on the API level.

![Schematic visualization of a T account](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/t-account/media_16c38aeec3312463e1ddea6d536f97dbff992e8d5.png?width=750&format=png&optimize=medium)

*Schematic visualization of a T account*

<a id="usage-components"></a>

## Components

By default, the T account control consists of a header toolbar, account group heading, and T accounts.

<a id="usage-header-toolbar"></a>

### Header Toolbar

- **A – Title:** Provides a short and meaningful summary of the control’s content.
- **B – Total Balance:** Calculates the overall balance based on total credit and debit amounts of the ledger accounts included.
- **C – View Switch:** Switches the view between the T account view and table view.
- **D – Settings:** Displays a settings dialog, allowing users to show or hide additional information about accounts.

<a id="usage-account-group-heading"></a>

### Account Group Heading

Each account group heading uses the expand/collapse behavior of the sap.m.Panel control, with an additional total balance indicator for the T accounts in the group as well as *Expand All* / *Collapse All* buttons. The *Expand All* / *Collapse All* buttons can be used to expand or collapse the content of all T accounts included in this account group.

- **A – Expand/Collapse:** Expands or collapses the group of accounts.
- **B – Account Group Title:** The name of the group of accounts.
- **C – Group Balance:** Calculates the balance based on total credit and debit entries of all T accounts included in the account group.
- **D – Expand All:** Expands all T accounts within the group of accounts.
- **E – Collapse All:** Collapses all T accounts within the group of accounts.

<a id="usage-t-account"></a>

### T Account

Every T account element consists of a heading, debit and credit content headings, and individual ledger entry blocks.

The number of individual entry blocks is unlimited and could potentially reach hundreds of blocks.

The entry blocks are nested under **Credit** and **Debit** headings. Each entry block takes **50%** of the available width of the container. The credit and debit entry blocks are separated by a **1 rem** (16 px) space.

- **A – Expand/Collapse:** Expands or collapses the T account.
- **B – Account Title:** The name of the T account.
- **C – Account Balance:** The sum of all credit and debit entries in the T account.
- **D – Debit Content Heading**
- **E – Credit Content Heading**
- **F – Entry Block Amount**: Provides the amount for a single ledger entry.
- **G – Entry Block**: Displays details of a specific ledger entry.

![Header toolbar](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/t-account/media_121e90b0a0881deb0c5bedd93dc80c691a69b4aa6.png?width=750&format=png&optimize=medium)

*Header toolbar*

![Account group heading](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/t-account/media_15da5182b56e7fa5ab0b175cc032a1ebf9d486e25.png?width=750&format=png&optimize=medium)

*Account group heading*

![T account](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/t-account/media_17e046d1d3c73512f62d1974795e0ad95c750cf8c.png?width=750&format=png&optimize=medium)

*T account*

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

<a id="usage-matching-entries"></a>

### Matching Entries

Each journal entry usually impacts several ledger accounts. When the user clicks an entry in a T account, the control highlights this entry and all related entries in other T accounts, which helps identify matching entries in different accounts.

![Highlighting for related entries](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/t-account/media_1f3ad307b09fa5a0e5afa8302a380fee8f6647144.png?width=750&format=png&optimize=medium)

*Highlighting for related entries*

<a id="usage-color-indicators"></a>

### Color Indicators

You can allow users to add color indicators to specific journal entries.

The T account control supports this on API level. However, the implementation should be done on the app level.

information

To ensure consistency with other controls, sap.m.ColorPalette or sap.ui.unified.ColorPicker controls must be used together with standard SAP Fiori color palettes.

![Tagging](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/t-account/media_195f5dde920ac0bfe478661c104f223db1f7aa69e.png?width=750&format=png&optimize=medium)

*Tagging*

<a id="usage-drag-and-drop"></a>

### Drag and Drop

By default, the control arranges T accounts dynamically to consume as little space as possible within the column grid. However, users can rearrange the T accounts freely by dragging them around.

If you would like to let users store their reordered layouts, use the variant management control.

<a id="usage-view-settings"></a>

### View Settings

The view settings dialog enables the users to show or hide certain attributes of each entry block in a T account.

Additionally, you can show or hide labels that precede the values.

![View settings](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/t-account/media_1065a69e2b14a22ae0c4d0017b88aedbe6ed485bd.png?width=750&format=png&optimize=medium)

*View settings*

<a id="usage-resources"></a>

## Resources

<a id="usage-elements-and-controls-1"></a>

#### Elements and Controls

- [Dialog](dialog.md#page-top) (guidelines)
- [Colors](../foundations/visual/colors/colors.md#page-top) (guidelines)

<a id="usage-implementation-1"></a>

#### Implementation

- [T Account](https://ui5.sap.com/#/entity/sap.suite.ui.commons.taccount.TAccount) (SAPUI5 samples)
- [T Account](https://ui5.sap.com/#/api/sap.suite.ui.commons.taccount) (SAPUI5 API)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/t-account/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/t-account": {"": "page-top", "t-account": "page-top", "sapsuiteuicommonstaccount": "page-sapsuiteuicommonstaccount", "usage": "tab-usage", "intro": "usage-intro", "use-the-t-account-if": "usage-use-the-t-account-if", "do-not-use-the-t-account-if": "usage-do-not-use-the-t-account-if", "responsiveness": "usage-responsiveness", "layout": "usage-layout", "components": "usage-components", "header-toolbar": "usage-header-toolbar", "account-group-heading": "usage-account-group-heading", "behavior-and-interaction": "usage-behavior-and-interaction", "matching-entries": "usage-matching-entries", "color-indicators": "usage-color-indicators", "drag-and-drop": "usage-drag-and-drop", "view-settings": "usage-view-settings", "resources": "usage-resources", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/t-account/usage": {"": "tab-usage", "intro": "usage-intro", "usage": "usage-usage", "use-the-t-account-if": "usage-use-the-t-account-if", "do-not-use-the-t-account-if": "usage-do-not-use-the-t-account-if", "responsiveness": "usage-responsiveness", "layout": "usage-layout", "components": "usage-components", "header-toolbar": "usage-header-toolbar", "account-group-heading": "usage-account-group-heading", "t-account": "usage-t-account", "behavior-and-interaction": "usage-behavior-and-interaction", "matching-entries": "usage-matching-entries", "color-indicators": "usage-color-indicators", "drag-and-drop": "usage-drag-and-drop", "view-settings": "usage-view-settings", "resources": "usage-resources", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}} -->
