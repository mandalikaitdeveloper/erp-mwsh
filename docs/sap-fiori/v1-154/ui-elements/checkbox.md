# Checkbox

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/checkbox)

A checkbox lets the user set a binary value (such as “true/false”).

<a id="page-sapmcheckbox"></a>

#### sap.m.CheckBox

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/checkbox/usage)

<a id="usage-intro"></a>

## Intro

A checkbox lets users make a yes or no choice or turn a setting on or off. The checked state means the option is on or selected.

Checkboxes can also be grouped. Within a group, users can check any combination of options.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/checkbox/media_12d611bf9595c410f8fd554460012e83598fb7831.png?width=750&format=png&optimize=medium)

*Checkbox – unchecked and checked*

<a id="usage-when-to-use"></a>

## When to Use

Do

Use the checkbox if:

- Only one option can be selected or deselected, for example to accept terms of use. Use it only if the meaning is obvious (single checkbox).
- You have a group or a list of options that can be selected independently of each other (checkbox group).
- Your use case requires all available options to be displayed right away without any user interaction (also in read-only cases).
- The values of the option list are primary information and need to be displayed right away.
- Changes to the settings need to be confirmed and reviewed by the user before they are submitted. This helps prevent users from changing settings accidentally.
- You want to group multiple suboptions under a parent option, and require an intermediate selection state (indeterminate state). This state indicates that some (but not all) suboptions are selected.

Don't

Don’t use the checkbox if:

- The user needs to choose multiple options from a large list. Use a [multi-combo box](multi-combobox.md#page-top) instead.
- The user can choose only one option from a list. For a small list, use a [radio button](radio-button.md#page-top) group instead. For a large list, use the [select control](select.md#page-top) or a list with multi-selection functionality.
- You want to offer two options for a “yes/no” or “on/off” type of decision. Consider using a [switch](switch.md#page-top) control instead.
- The user needs to perform instantaneous actions that don't need reviewing or confirming. Consider using the [switch](switch.md#page-top) control instead.
- There is not enough space available on the screen. Use the [combo box](combo-box.md#page-top) control instead.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/checkbox/media_1d6b5fd84d45397ae478548b131cd64e87b63f39a.png?width=750&format=png&optimize=medium)

*Use for a list of options that can be selected independently of each other.*

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/checkbox/media_1092126a5c3a565c9ab6bd93e20c57cbe2385293a.png?width=750&format=png&optimize=medium)

*Don't use when the user can choose only one option from a list.*

<a id="usage-anatomy"></a>

## Anatomy

1. **Box:** Represents a selectable control with 3 possible states: selected, unselected, or [indeterminate](checkbox.md#usage-indeterminate-state).
2. **Text:** Describes the purpose of the checkbox. If the purpose of the checkbox is already described by another element, such as a label, the checkbox text is optional.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/checkbox/media_11fbcdf3083866d1a6a5c59c49efbda2421f30727.png?width=750&format=png&optimize=medium)

*Checkbox anatomy*

guideline

- If there is only one checkbox, you can use a label or a checkbox text, depending on the form format.
- If there is more than one checkbox, the label describes the whole group of checkboxes. In this case, use the text property of the checkbox to describe the individual checkboxes.

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

<a id="usage-checkedunchecked"></a>

### Checked/Unchecked

Clicking a checkbox toggles the state of the checkbox between checked and unchecked.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/checkbox/media_1fa21164fb6a39e0682bb86ae8f501bbcc3661834.png?width=750&format=png&optimize=medium)

*Checkbox click interaction*

A checkbox doesn't apply a setting right away; the changes take effect after user confirmation via a triggering action button (such as *Save*).

<a id="usage-indeterminate-state"></a>

### Indeterminate State

The main purpose of this state is to represent the mixed selection states of dependent input fields. If some (but not all) of the dependent fields are selected, the checkbox shows a partially selected state. This is only a visual state and can’t be achieved by direct user interaction.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/checkbox/media_1f17ca5b3f802af109e8d41a2834f00195a3e1cba.png?width=750&format=png&optimize=medium)

*Checkbox selection states*

<a id="usage-error-handling-for-a-checkbox-group"></a>

### Error Handling for a Checkbox Group

You can apply selection rules to a checkbox group. If an error occurs, the checkbox group is displayed in an error state. You can also display an error message below the checkbox group to explain the problem. For the error message, use the [message strip](message-strip.md#page-top).

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/checkbox/media_15c4aec1f911fd3d42df6cddbf7edd6b566be5012.png?width=750&format=png&optimize=medium)

*Error handling for checkbox group*

<a id="usage-responsiveness"></a>

## Responsiveness

<a id="usage-checkbox-sizes"></a>

### Checkbox Sizes

A checkbox can appear in two different sizes. In cozy mode, it is bigger than it is in compact mode. This makes the checkbox easier to select on touch devices. For more information on cozy and compact modes, see the article on [content density](../foundations/visual/cozy-compact.md#page-top).

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/checkbox/media_1ae1dbc9a8b413389129dbe58f80174104cd9ccec.png?width=750&format=png&optimize=medium)

*Compact and cozy mode*

<a id="usage-active-area"></a>

### Active Area

In both sizes, the touch/click area around the checkbox is bigger than the checkbox itself, making the checkbox easier to select. Clicking inside this area toggles the checkbox.

**Note**: Because the touch/click area doesn't include the label on the left, clicking the label won't toggle the checkbox.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/checkbox/media_1256e2de0c508aaf98b2f9d6664aa4f0aa762ec4c.png?width=750&format=png&optimize=medium)

*Checkbox touch/click area with label*

<a id="usage-layout"></a>

## Layout

<a id="usage-checkbox-control"></a>

### Checkbox Control

The checkbox control consists of a box and a text that describes the purpose of the checkbox. If the checkbox is checked, an indicator is shown inside the box.

Focus is indicated by a solid line that surrounds both the checkbox and the text to the right of it.

If the checkbox appears alone inside a form, the text can be omitted if the label in front of the checkbox takes over its function.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/checkbox/media_11f58ec307fa327e4a606526b25d25427be166bee.png?width=750&format=png&optimize=medium)

*Checkbox layout*

If there are several options to choose from in a form, the label describes the entire checkbox group, and the texts describe the individual checkboxes. When selection rules need to be explained, add the explanation in parentheses ( ) as part of the label component.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/checkbox/media_14a3c79c6c6dfbd3f1a61bd9fffe24fc78c25af91.png?width=750&format=png&optimize=medium)

*Layout for a checkbox group*

<a id="usage-text-formatting"></a>

### Text Formatting

Since **checkbox texts** are also a type of label, use **title case** to be consistent with other labels. If a label is too long, it wraps to fit within the visible area. There is no limit on the number of lines a text can wrap.

**Exception:** If one or several of the checkbox texts is too long, or is framed as a phrase, use sentence case and appropriate ending punctuation.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/checkbox/media_1743599854c58fc5c390a72b75acec99b993ba24e.png?width=750&format=png&optimize=medium)

*Short text in title case; Long text in sentence case; Text wrap*

<a id="usage-labels-and-text"></a>

### Labels and Text

For forms with **labels above the fields**, place the label above the checkbox group. For a single checkbox, use only a checkbox text.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/checkbox/media_1494319eeb570734a5dbb54781851d04a954573b4.png?width=750&format=png&optimize=medium)

*Labels for a checkbox group / single checkbox – form labels **above** fields*

For forms with **labels to the left of the fields**, place the label next to the group, aligned with the first checkbox field. For a single checkbox, use only a label, or only a checkbox text.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/checkbox/media_1e31f4956f224006266dc455fe44e4fdac9f2738c.png?width=750&format=png&optimize=medium)

*Labels for a checkbox group / single checkbox – form labels **left** of fields*

hint

**Don't use empty labels to arrange the checkboxes.** Creating a label in front of each checkbox and leaving the text empty looks fine – nobody sees the label, and the checkboxes are aligned correctly underneath each other. However, the screen reader will notice these labels and read each of them as “label”. Instead, use the layout data property (layoutData) for the checkbox. In this property, force a line break (linebreak) and set the value of the indents in sizes L and M (indentL, indentM) according to the value of the label span in the simple form (labelSpanL, labelSpanM).

<a id="usage-states"></a>

## States

<a id="usage-interaction-states"></a>

### Interaction States

A checkbox can appear in different interaction states depending on how a user interacts with it.

**A. Regular:** Default appearance when the checkbox is enabled.

**B. Hover:** Highlights the checkbox when the cursor moves over it.

**C. Disabled:** Shows the checkbox is unavailable. Users can’t select or change it.

**D. Read Only:** Displays a fixed selection that can't be changed by the user.

**E. Display Only:** Shows a non-interactive checkbox for visual reference only.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/checkbox/media_1e64fcbb14f1a1eb9e67a316def2eeacd1a242d94.png?width=750&format=png&optimize=medium)

*Checkbox interaction states*

<a id="usage-value-states"></a>

### Value States

In addition to interaction states, checkboxes can be styled to reflect intent or meaning, which are indicated using [semantic colors](../foundations/visual/colors/morning-horizon.md#page-semantic-colors).

**A. Information:** Provides context or neutral guidance.

**B. Positive:** Highlights a successful or desirable option.

**C. Critical:** Draws attention to a potentially risky or sensitive choice.

**D. Negative:** Signals an irreversible or destructive option, such as file or account deletion or service cancelation.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/checkbox/media_119a3684912f381c28a33b966fd758978e69ee0ca.png?width=750&format=png&optimize=medium)

*Checkbox value states*

information

For details on the different states, see [States](../foundations/interaction/interaction-design-foundations-states.md#page-top).

For more information on semantic colors for value states, see [Using Semantic and Industry-Specific Colors](https://www.sap.com/design-system/fiori-design-web/foundations/visual/colors/how-to-use-semantic-colors).

<a id="usage-localization"></a>

## Localization

In left-to-right languages like English, the checkbox is typically aligned to the left of the label text. For right-to-left languages like Arabic or Hebrew, the checkbox should be aligned to the right of the label text to maintain consistency with the reading flow.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/checkbox/media_1cf2988301641fecf0bfbd812da368269226e2ec2.png?width=750&format=png&optimize=medium)

*Left-to-right checkbox use*

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/checkbox/media_1d933b9309bd7160e69d3623c154182e004c6bcdb.png?width=750&format=png&optimize=medium)

*Right-to-left checkbox use*

<a id="usage-related-links"></a>

## Related Links

<a id="usage-guidelines-1"></a>

#### Guidelines

**Components**\
[Label](label.md#page-top)\
[Combo Box](combo-box.md#page-top)\
[Message Strip](message-strip.md#page-top)\
[Multi-Combo Box](multi-combobox.md#page-top)\
[Radio Button](radio-button.md#page-top)\
[Select](select.md#page-top)\
[Switch](switch.md#page-top)

**Best Practices**\
[How To Use Semantic Colors](https://www.sap.com/fiori-design-web/foundations/visual/how-to-use-semantic-colors)

<a id="usage-implementation-1"></a>

#### Implementation

**SAPUI5**\
[Checkbox](https://ui5.sap.com/#/entity/sap.m.CheckBox) (samples)\
[Checkbox](https://ui5.sap.com/#/api/sap.m.CheckBox) (API reference)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/checkbox/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/checkbox": {"": "page-top", "checkbox": "page-top", "sapmcheckbox": "page-sapmcheckbox", "usage": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "behavior-and-interaction": "usage-behavior-and-interaction", "checkedunchecked": "usage-checkedunchecked", "indeterminate-state": "usage-indeterminate-state", "error-handling-for-a-checkbox-group": "usage-error-handling-for-a-checkbox-group", "responsiveness": "usage-responsiveness", "checkbox-sizes": "usage-checkbox-sizes", "active-area": "usage-active-area", "layout": "usage-layout", "checkbox-control": "usage-checkbox-control", "text-formatting": "usage-text-formatting", "labels-and-text": "usage-labels-and-text", "states": "usage-states", "interaction-states": "usage-interaction-states", "value-states": "usage-value-states", "localization": "usage-localization", "related-links": "usage-related-links", "guidelines-1": "usage-guidelines-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/checkbox/usage": {"": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "behavior-and-interaction": "usage-behavior-and-interaction", "checkedunchecked": "usage-checkedunchecked", "indeterminate-state": "usage-indeterminate-state", "error-handling-for-a-checkbox-group": "usage-error-handling-for-a-checkbox-group", "responsiveness": "usage-responsiveness", "checkbox-sizes": "usage-checkbox-sizes", "active-area": "usage-active-area", "layout": "usage-layout", "checkbox-control": "usage-checkbox-control", "text-formatting": "usage-text-formatting", "labels-and-text": "usage-labels-and-text", "states": "usage-states", "interaction-states": "usage-interaction-states", "value-states": "usage-value-states", "localization": "usage-localization", "related-links": "usage-related-links", "guidelines-1": "usage-guidelines-1", "implementation-1": "usage-implementation-1"}} -->
