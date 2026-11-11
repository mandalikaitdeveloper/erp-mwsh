# Radio Button

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/radio-button)

Radio buttons provide users with a set of mutually exclusive options.

<a id="page-sapmradiobutton"></a>

#### sap.m.RadioButton

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/radio-button/usage)

<a id="usage-intro"></a>

## Intro

Radio buttons provide users with a set of mutually exclusive options. They allow a user to select only one option from two or more choices. Each option is represented by a radio button. Consequently, radio buttons only work in groups.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/radio-button/media_13f43fbead2716b11c1a0dd9432dfaf5d2b8d880f.png?width=750&format=png&optimize=medium)

*Radio button in selected and unselected states*

<a id="usage-when-to-use"></a>

## When to Use

Do

Use the radio button if:

- Users need to choose only one option from a list of different alternatives.
- Users need to see all options at once and make a selection – without having to interact with a dropdown.
- Users are selecting from a small set of options – no more than 8\. Use a dropdown or list view otherwise.
- Users need to trigger an immediate change – for example, when choosing an option that updates the screen right away, without needing to press Submit.

Don't

Don’t use the radio button if:

- Users need to select more than one option – use [checkboxes](checkbox.md#page-top) instead.
- Users need to select items in a list – let them tap directly or use [checkboxes](checkbox.md#page-top).
- Users are expected to go with the most common option – use a [dropdown](select.md#page-top) instead and set that option as the default.
- Users are choosing between just two options – use a single [checkbox](checkbox.md#page-top) or a [toggle switch](switch.md#page-top) instead. For example, use a single checkbox for “I agree to the terms and conditions,” and a toggle to opt in or out of email newsletters.
- Users need to select a value from a range – use a [slider](slider.md#page-top) instead.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/radio-button/media_18824711909087e206ec3bf415f3e1f4d07d5b167.png?width=750&format=png&optimize=medium)

*Use when users need to choose between two clearly different choices.*

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/radio-button/media_1842f852e9d77e69b34e1a9b085159a5daf6efc40.png?width=750&format=png&optimize=medium)

*Don't use when users need to select more than one option from a list.*

<a id="usage-anatomy"></a>

## Anatomy

The radio button includes two elements:

1. **Button:** A selectable circle that indicates whether the option is selected. An empty circle means it's not selected; a filled circle means it is.
2. **Text:** Describes the option provided by the radio button. Keep it clear and concise. Omit only if the surrounding context makes the choice self-explanatory.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/radio-button/media_123222c0ae76c664a4e2d1926e67647962c763d97.png?width=750&format=png&optimize=medium)

*Radio button anatomy*

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

<a id="usage-activation"></a>

### Activation

Users click or tap a radio button to select an option. Selecting a different option automatically deselects the previous one – only one option can be selected at a time in a group. A group of radio buttons behaves like a single control: Using the tab key sets the focus directly on the selected option. Users can cycle through the group using the arrow keys.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/radio-button/media_1a9faaf7c5fb0788f34d35a2c53d634089d4c9c70.png?width=750&format=png&optimize=medium)

*Radio button interaction*

<a id="usage-interaction-states"></a>

### Interaction States

A radio button can appear in different interaction states depending on how a user interacts with it.

**A. Regular:** Default appearance when the radio button is enabled.

**B. Hover:** Highlights the radio button when the cursor moves over it.

**C. Disabled:** Shows the radio button is unavailable. Users can’t select or change it.

**D. Read Only:** Displays a fixed selection that cannot be changed by the user.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/radio-button/media_1f021a594d3fb2230de6046063bd482f7c72b8a06.png?width=750&format=png&optimize=medium)

*Radio button interaction states*

<a id="usage-responsiveness"></a>

## Responsiveness

<a id="usage-horizontal-and-vertical-groups"></a>

### Horizontal and Vertical Groups

The radio button group control is not responsive. A horizontal radio button group should be displayed as a vertical group on smartphones because a horizontal group should never break into two lines.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/radio-button/media_1b27ff39842fd4a82c5dfa798915a2dfb63837f23.png?width=750&format=png&optimize=medium)

*A horizontal radio button group does not match the size of mobile phone screens*

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/radio-button/media_1c1752cfe579b2fd67338830fc52cc4da8cf86f31.png?width=750&format=png&optimize=medium)

*On smartphones, a horizontal group should always break into a vertical button group*

Also note that the control does not handle long [labels](label.md#page-top) in horizontal groups. Such labels do not break and are not truncated. Therefore, check label lengths and padding in horizontal groups on desktop and tablets.

<a id="usage-active-area"></a>

### Active Area

A radio button can appear in two sizes: compact and cozy. In cozy mode, the button appears larger, making it easier to tap on touch devices.

In both modes, the active (clickable) area is slightly larger than the visual circle itself, allowing users to select the radio button more easily – even when tapping near, rather than directly on, the circle.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/radio-button/media_1fa1d5d9506e2486ff34ddaa97ea54f303b4f79a4.png?width=750&format=png&optimize=medium)

*Clickable area around the radio button in compact and cozy modes*

<a id="usage-styles"></a>

## Styles

<a id="usage-value-states"></a>

### Value States

In addition to interaction states, radio buttons can be styled to reflect intent or meaning, which are indicated using [semantic colors](../foundations/visual/colors/morning-horizon.md#page-semantic-colors).

**A. Information:** Provides context or neutral guidance.

**B. Positive:** Highlights a successful or desirable option.

**C. Critical:** Draws attention to a potentially risky or sensitive choice.

**D. Negative:** Signals an irreversible or destructive option, such as file or account deletion or service cancelation.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/radio-button/media_1a3ccbb3d645186f062ed244cbc0bb9709961ad99.png?width=750&format=png&optimize=medium)

*Radio button value states*

information

For details on the different states, see [UI Element States](../foundations/best-practices/ui-elements/ui-element-states.md#page-top).

For more information on semantic colors for value states, see [How to Use Semantic Colors](https://www.sap.com/design-system/fiori-design-web/foundations/visual/colors/how-to-use-semantic-colors).

<a id="usage-column-attribute"></a>

### Column Attribute

The radio button attributes also have a set arrangement so that you do not have to implement them for every single control. The column attribute adds or removes n-columns to a set of radio buttons.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/radio-button/media_134fc5b6205f03fb666436f57050a9c84ddf14e90.png?width=750&format=png&optimize=medium)

*Three columns – the example shows background color settings*

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/radio-button/media_16aaa3e1dc550acb92541036f06f49888b4051115.png?width=750&format=png&optimize=medium)

*One column – the example shows a customer survey*

<a id="usage-guidelines"></a>

## Guidelines

The radio button control serves the purpose of exclusive selection and adds clarity and weight to very important options in your app. Use radio buttons when the options being presented are important enough to occupy more screen space. They should only be used if the user needs to see all available options instantly and side by side. Radio buttons draw more attention to the options as they emphasize all options equally.

<a id="usage-labeling"></a>

### Labeling

A [label](label.md#page-top) to indicate the option is mandatory for each radio button. Limit the radio button’s label to a single line.

<a id="usage-sorting"></a>

### Sorting

List the options in a logical order, such as lowest to highest risk, simplest to most complex operation, or most to least likely to be selected.

Alphabetical ordering is less recommended as it is language-dependent and therefore not localizable.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/radio-button/media_13ce1b692ad47656833c4ae70a523a332b17f5266.png?width=750&format=png&optimize=medium)

*Example of options ordered by increasing difficulty*

<a id="usage-aligning"></a>

### Aligning

Try to align radio buttons vertically instead of horizontally, especially for long labels. Horizontal alignment is harder to read and localize. Consider horizontal alignment in cases of one-word labels, such as in the background color settings example presented earlier in the Column Attribute subsection.

In forms, always align radio buttons vertically instead of horizontally as the length of the labels may vary for different languages.

Do not put two radio button groups right next to each other as it is difficult to determine which buttons belong to which group. Use group labels and padding to separate them.

<a id="usage-offering-no-choice"></a>

### Offering “No Choice”

If the user is also able to select none of the options, be sure to add this option to the control as well (as this option is generally not offered in the control). Add a radio button that offers *None* or *Does not apply*.

<a id="usage-default-state"></a>

### Default State

Because radio buttons do not generally offer “no choice”, the app should show the less risky option (most likely the first option in the group) as preselected by default.

<a id="usage-exceptional-case-no-preselection-by-default"></a>

### Exceptional Case: No Preselection by Default

In rare cases, preselection might result in incorrect inputs or assumptions. One such example is gender selection in a form. In this case, you should offer no preselection and decide whether a user input is mandatory or not depending on the use case.

If a choice is mandatory, set an error state if validation proves that a user did not select an option.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/radio-button/media_155fbde1135dbe39dff46025ec9be0536c5663a28.png?width=750&format=png&optimize=medium)

*Offer no selection by default in this case of gender selection because a preselection might be misleading*

<a id="usage-localization"></a>

## Localization

In left-to-right languages like English, the radio button is usually placed to the left of the label text. For right-to-left languages like Arabic or Hebrew, the radio button should be aligned to the right of the label text to match the reading direction.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/radio-button/media_164a27fac420dd0402da47f1cdd7030b8c02e36a5.png?width=750&format=png&optimize=medium)

*Left-to-right radio button use*

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/radio-button/media_1b09a8fc68252b996b13ce8988711e91335db929f.png?width=750&format=png&optimize=medium)

*Right-to-left radio button use*

<a id="usage-related-links"></a>

## Related Links

<a id="usage-elements-and-controls-1"></a>

#### Elements and Controls

- [Select](select.md#page-top) (guidelines)
- [Switch](switch.md#page-top) (guidelines)
- [Checkbox](checkbox.md#page-top) (guidelines)

<a id="usage-implementation-1"></a>

#### Implementation

- [Radio Button](https://ui5.sap.com/#/entity/sap.m.RadioButton) (SAPUI5 samples)
- [Radio Button](https://ui5.sap.com/#/api/sap.m.RadioButton) (SAPUI5 API reference)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/radio-button/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/radio-button": {"": "page-top", "radio-button": "page-top", "sapmradiobutton": "page-sapmradiobutton", "usage": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "behavior-and-interaction": "usage-behavior-and-interaction", "activation": "usage-activation", "interaction-states": "usage-interaction-states", "responsiveness": "usage-responsiveness", "horizontal-and-vertical-groups": "usage-horizontal-and-vertical-groups", "active-area": "usage-active-area", "styles": "usage-styles", "value-states": "usage-value-states", "column-attribute": "usage-column-attribute", "guidelines": "usage-guidelines", "labeling": "usage-labeling", "sorting": "usage-sorting", "aligning": "usage-aligning", "offering-no-choice": "usage-offering-no-choice", "default-state": "usage-default-state", "exceptional-case-no-preselection-by-default": "usage-exceptional-case-no-preselection-by-default", "localization": "usage-localization", "related-links": "usage-related-links", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/radio-button/usage": {"": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "behavior-and-interaction": "usage-behavior-and-interaction", "activation": "usage-activation", "interaction-states": "usage-interaction-states", "responsiveness": "usage-responsiveness", "horizontal-and-vertical-groups": "usage-horizontal-and-vertical-groups", "active-area": "usage-active-area", "styles": "usage-styles", "value-states": "usage-value-states", "column-attribute": "usage-column-attribute", "guidelines": "usage-guidelines", "labeling": "usage-labeling", "sorting": "usage-sorting", "aligning": "usage-aligning", "offering-no-choice": "usage-offering-no-choice", "default-state": "usage-default-state", "exceptional-case-no-preselection-by-default": "usage-exceptional-case-no-preselection-by-default", "localization": "usage-localization", "related-links": "usage-related-links", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}} -->
