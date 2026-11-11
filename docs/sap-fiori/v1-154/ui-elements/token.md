# Token

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/token)

Tokens are small items of information (similar to tags) that mainly serve to visualize previously selected items.

<a id="page-sapmtoken--sapmtokenizer"></a>

#### sap.m.Token \| sap.m.Tokenizer

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/token/usage)

<a id="usage-intro"></a>

## Intro

Tokens are small items of information (similar to [tags](generic-tag.md#page-top)) that mainly serve to visualize previously selected items. The tokenizer is the container that handles the tokens. Tokens can be added, removed, selected, or deselected.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/token/media_14fbab56aa299c216ee66f06c2c3471ec8dc18d1c.png?width=750&format=png&optimize=medium)

*Tokens within a tokenizer*

<a id="usage-when-to-use"></a>

## When to Use

Tokens can only be used with the Tokenizer as a container. In turn, use the tokenizer only in the [multi-combo box](multi-combobox.md#page-top), [multi-input](multiinput.md#page-top) control, or [value help dialog](value-help-dialog.md#page-top).

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/token/media_1f279733687e829edb9e73e6bdf01a6314c164e87.png?width=750&format=png&optimize=medium)

*Token use in a multi-input control*

guideline

The tokenizer can also be used as a tag container.

<a id="usage-anatomy"></a>

## Anatomy

The token and tokenizer components have the following parts:

1. **Text:** Displays the token label or value.
2. **Remove icon:** Allows users to remove the token. It is hidden when the token is in edit mode.
3. **Container:** Contains the token text and :icon-decline*Remove* icon.
4. **N-more label:** Contains the number of the remaining tokens that cannot be displayed due to the limited space.
5. **Tokens:** Displays the available tokens.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/token/media_19456cf6c79a28638f8e0978c9018b01f1eba3b1e.png?width=750&format=png&optimize=medium)

*Token anatomy*

<a id="usage-components"></a>

## Components

The tokenizer (B) is an invisible container that can display a single or multiple tokens (A).

Tokens have the following properties:

- They typically contain a single piece of text.
- They may also contain key-value pairs, such as John Miller (ID1234567).
- They contain a :icon-decline*Remove* icon, which is only visible if the token is in edit mode.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/token/media_1d0aaad9f827c5be105eb0d01740da8252061e504.png?width=750&format=png&optimize=medium)

*Tokens (A) within a surrounding tokenizer (B)*

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

<a id="usage-interacting"></a>

### Interacting

Users can interact with tokens using a mouse, keyboard, and/or touch input. In size L (desktop) only, hovering with the mouse over the token produces a tooltip with the entire content of the token (on a maximum of two lines).

<a id="usage-selecting-and-deselecting-tokens"></a>

### Selecting and Deselecting Tokens

Users can select tokens by clicking them, or by using the keyboard. The selected tokens are then indicated. Users can select multiple tokens separately by holding down the **Ctrl** key and clicking the relevant tokens.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/token/media_1c50cab269b5eee800c97c8ebe1b9591967399360.png?width=750&format=png&optimize=medium)

*Single and multiple token selection*

The user can also select a series of tokens by placing the cursor in an initial position (which can also be a token), holding down the SHIFT key, and clicking a new position. The tokens between these two cursor positions are then selected.

<a id="usage-adding-tokens"></a>

### Adding Tokens

The user can add a tokenizer to the multi-combo box and multi-input control. New tokens are added in the order in which they are entered. The input field displays as many tokens as possible in the available space and an N-more label indicates the number of hidden tokens.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/token/media_1ee1808ad392709bf75de8e9d30709bb10ff073c5.png?width=750&format=png&optimize=medium)

*N-more label indicating the number of hidden tokens*

information

For information on how to manage leading and trailing white space (blanks) when copying and pasting text into input controls, please see [removing leading and trailing white space](../foundations/best-practices/ui-elements/formatting/leading-trailing-blank-removal.md#page-top).

<a id="usage-removing-tokens"></a>

### Removing Tokens

The user can instantly remove tokens via the keyboard, or by clicking the :icon-decline*Remove* icon on the token.

<a id="usage-styles"></a>

## Styles

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/token/media_1bc7454996d066a7b362b676d1c3f2f9eb2366b4b.png?width=750&format=png&optimize=medium)

*Token styles*

There are five different styles of tokens:

**A. Regular** \- Default appearance of a token when it is displayed but not interacted with.

**B. Hover** \- Highlighted appearance when the cursor hovers over the token, indicating it can be selected or acted upon.

**C. Selected** \- Appearance when a token has been clicked or selected, showing that it is active or part of a selection.

**D. Hover selected** \- Combined appearance of a selected token when the cursor hovers over it.

**E. Read only** \- Appearance of a token that cannot be modified or removed, typically used to display non-editable information.

Each style reflects a different interaction state a token can be in.

<a id="usage-localization"></a>

## Localization

The token component supports both left-to-right (LTR) and right-to-left (RTL) languages and can be configured to display text according to the language direction. In LTR layouts, the token label appears on the left and the :icon-decline*Remove* icon on the right. In RTL layouts, this order is reversed: the label is on the right, and the :icon-decline*Remove* icon on the left.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/token/media_18e6582c31c945d50b772194c47853dd72993c35e.png?width=750&format=png&optimize=medium)

*Left-to-right token*

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/token/media_197c5abb48c8f0750cd9c97432c06fd123076e751.png?width=750&format=png&optimize=medium)

*Right-to-left token*

<a id="usage-related-links"></a>

## Related Links

<a id="usage-elements-and-controls-1"></a>

#### Elements and Controls

- [Multi-Combo Box](multi-combobox.md#page-top) (guidelines)
- [Multi-Input Field](multiinput.md#page-top) (guidelines)
- [Value Help Dialog](value-help-dialog.md#page-top) (guidelines)
- [Combo Box](combo-box.md#page-top) (guidelines)

<a id="usage-implementation-1"></a>

#### Implementation

- [Token](https://ui5.sap.com/#/entity/sap.m.Token) (SAPUI5 samples)
- [Tokenizer](https://ui5.sap.com/#/entity/sap.m.Tokenizer) (SAPUI5 samples)
- [Token](https://ui5.sap.com/#/api/sap.m.Token) (SAPUI5 API reference)
- [Tokenizer](https://ui5.sap.com/#/api/sap.m.Tokenizer) (SAPUI5 API reference)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/token/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/token": {"": "page-top", "token": "page-top", "sapmtoken--sapmtokenizer": "page-sapmtoken--sapmtokenizer", "usage": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "components": "usage-components", "behavior-and-interaction": "usage-behavior-and-interaction", "interacting": "usage-interacting", "selecting-and-deselecting-tokens": "usage-selecting-and-deselecting-tokens", "adding-tokens": "usage-adding-tokens", "removing-tokens": "usage-removing-tokens", "styles": "usage-styles", "localization": "usage-localization", "related-links": "usage-related-links", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/token/usage": {"": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "components": "usage-components", "behavior-and-interaction": "usage-behavior-and-interaction", "interacting": "usage-interacting", "selecting-and-deselecting-tokens": "usage-selecting-and-deselecting-tokens", "adding-tokens": "usage-adding-tokens", "removing-tokens": "usage-removing-tokens", "styles": "usage-styles", "localization": "usage-localization", "related-links": "usage-related-links", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}} -->
