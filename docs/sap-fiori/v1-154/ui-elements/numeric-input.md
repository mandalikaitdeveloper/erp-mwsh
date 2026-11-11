# Numeric Input

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/numeric-input)

The numeric input allows users to enter numeric values by typing directly into the input field.

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/numeric-input/usage)

This guideline now covers both SAPUI5 and SAP Web Components. [Learn more](../discover/get-started/ui-elements-sap-design-system.md#page-transition-to-unified-component-guidelines).

Information

Icon

false

<a id="usage-intro"></a>

## Intro

The numeric input allows users to enter numeric values by typing directly into the input field. The value can also be changed in predefined steps using the keyboard or the mouse wheel.

![A numeric input field in the focused state, displaying the value '100'.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/numeric-input/media_12648fd5cb1c6312350c389e08629ab86475448a1.png?width=750&format=png&optimize=medium)

Numeric input component

<a id="usage-component-availability"></a>

### Component availability

This component is available in the following libraries:

|  |  |  |
| --- | --- | --- |
|  |  |  |
|  |  |  |
|  |  |  |

| Library | Technical Name | Identifier |
| --- | --- | --- |
| SAPUI5 Demo Kit | [sap.m.NumericInput](https://ui5.sap.com/#/entity/sap.m.NumericInput) | :badge, info, large, \_, SAPUI5: |
| SAP Web Components | [ui5-numeric-input](https://ui5.github.io/webcomponents/components/NumericInput/) | :badge, info, large, \_, SAP Web Components: |
| SAP Fiori for Web UI Kit (Figma) | [Numeric Input](https://www.figma.com/community/file/1494295794601744471/sap-fiori-for-web-ui-kit?fuid=1560258741969316030) | :badge, info, large, \_, Figma: |

<a id="usage-when-to-use"></a>

## When to Use

**Do**

Use the numeric input to:

- Enter amounts, quantities, or other numeric values by typing them directly or by using keyboard.
- Enter values that need a defined range, precision, or format (for example, a minimum and maximum value, a set numeric of decimal places, or thousands separators).

**Don't**

Do not use the numeric input to:

- Enter a fixed numeric (for example, a postal code, phone numeric, or ID). Use a regular [input](input-field.md#page-top) field instead.
- Adjust values mainly in small, defined increments using visible controls (for example, in a shopping cart). Use a [step input](step-input.md#page-top) instead.
- Enter dates or times. Use a [date picker](date-picker.md#page-top), [date range selection](date-range-selection.md#page-top), [time picker](time-picker.md#page-top), or [date/time picker](datetime-picker.md#page-top) instead.

toptip

- Define a step size that specifies the numeric by which the value of the numeric input is increased or decreased.
- Set an initial value that provides a meaningful basis for the user to enter a numeric.
- Set minimum and/or maximum values to define an allowed range and have the entered value validated.
- Define the value precision to match the expected numeric of decimal places.
- Consider when entered values are supposed to be validated, and have them validated either live or with a delay.
- Always use a visible label that describes the expected value.

<a id="usage-anatomy"></a>

## Anatomy

1. **Input:** A single-line container for numeric input.
2. **Value:** A placeholder or typed text.

![Anatomy diagram of a numeric input with two callout labels: (1) input, and (2) value. The field displays '50'.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/numeric-input/media_1a87792a562b34337f6e8bc92cfc0307e7d6a25fe.png?width=750&format=png&optimize=medium)

Anatomy of the numeric input

<a id="usage-types"></a>

## Types

<a id="usage-basic-numeric-input"></a>

### Basic numeric input

The basic type contains only the numeric input field. This is the default and only visual configuration of the component.

A numeric input should always have a visible label, as described in the accessibility guidelines.

![A basic numeric input field showing '50'.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/numeric-input/media_1dd1ee793f9d68de4ff44afadbfb48464bf64c762.png?width=750&format=png&optimize=medium)

Numeric input

<a id="usage-numeric-input-with-description"></a>

### Numeric input with description

The numeric input with description contains both a numeric input component and a description (for example, a currency or unit of measure). The width distribution between the numeric input and the description can be set by the application.

![A numeric input with description: a field showing '50' and the unit description 'kg'.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/numeric-input/media_1d4eb670554d1c57edd761c34bf70e5728789579e.png?width=750&format=png&optimize=medium)

Numeric input with description

<a id="usage-numeric-input-with-label"></a>

### Numeric input with label

Use numeric input with a [label](label.md#page-top) to clearly describe the expected value. Use short, descriptive label text (for example, “Amount”, “Weight”).

![A numeric input with label: the label 'Amount:' above a field showing '50'.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/numeric-input/media_17c0a2a61fa5c74d4bfed114336262a574cdd3e6c.png?width=750&format=png&optimize=medium)

Numeric input with label

<a id="usage-states"></a>

## States

<a id="usage-component-states"></a>

### Component states

The numeric input has three states: enabled, disabled, and read-only.\
\
**A. Enabled:** The component is interactive, and the user can use it to perform the action assigned to it.\
**B. Disabled:** The component cannot be used by the user at this time.\
**C. Read-only:** The component cannot be edited by the user at this time.

![Three component states labeled A, B, and C: (A) an enabled numeric input showing '50', (B) a disabled field showing '50' with a grayed-out appearance, and (C) a read-only field showing '50' with a dashed border.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/numeric-input/media_1ec48c94e5a17344e45c96bfad095ec33d5a2a7dd.png?width=750&format=png&optimize=medium)

Numeric input component states

For more information, see [Component States](../foundations/interaction/states/interaction-foundations-component-states.md#page-top).

<a id="usage-interaction-states"></a>

### Interaction states

The numeric input has three interaction states: regular, hover, and active/down.\
\
**A. Regular:** The default state for the component.\
**B. Hover:** When the cursor of a pointing device (such as a mouse or pen) is currently placed on the component that is in an enabled state.\
**C. Active/Down:** Displayed while activating or triggering the component.

![Three interaction states labeled A, B, and C: (A) a numeric input in the regular state showing '50', (B) the field in the hover state with a light blue border, and (C) the field in the focused state with a blue border.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/numeric-input/media_1cc31b2521ec49a1cdfc95a2c171bc328d392b203.png?width=750&format=png&optimize=medium)

Numer input interaction states

For more information, see [Interaction States](../foundations/interaction/states/interaction-foundations-interaction-states.md#page-top).

<a id="usage-value-states"></a>

### Value states

**A. None:** The component is in default state.\
**B. Negative:** Highlights an error or invalid input.\
**C. Critical:** Highlights input that might need correction or review.\
**D. Positive:** Confirms a valid input.\
**E. Information:** Signals neutral status or context without implying errors or warnings.

![Five value state variants labeled A through E, each showing '50': (A) no value state, (B) negative with a red border, (C) critical with an orange border, (D) positive with a green border, and (E) information with a blue border.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/numeric-input/media_158d579df7d9054a4a635a47beb7a1a044e6aa66d.png?width=750&format=png&optimize=medium)

Numeric input value states

For more information, see [Value States.](../foundations/interaction/states/interaction-foundations-value-states.md#page-top)

<a id="usage-value-states-and-value-state-message"></a>

### Value states and value state message

A value state text can be defined, which is displayed below the numeric input when it is active and has either a **negative**, **critical**, or **information** value state.\
\
**A. None:** The component is in active state.\
**B. Negative:** Highlights an error or invalid input that needs to be corrected.\
**C. Critical:** Indicates a warning that may require user attention but is not an error.\
**D. Positive:** Confirms valid input or successful completion.\
**E. Information:** Signals neutral status or context without implying errors or warnings.

![Five value states with messages labeled A through E: (A) a neutral field showing '50', (B) a negative field showing '50' with the message 'Value exceeds the maximum of 40', (C) a critical field showing '50' with the message 'Items are sold in packs of 3.', (D) a positive field showing '50', and (E) an information field showing '55' with the message '50 or more items need approval.'](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/numeric-input/media_19011e450fc20bddd4285d7eb9a08bb7206e8a794.png?width=750&format=png&optimize=medium)

Numeric input value states with a message

For more information on the validation of values in the numeric input, see the article on [Form Field Validation](form-field-validation.md#page-top).

<a id="usage-focus-states"></a>

### Focus states

The focus state determines which component receives the user input when using an input device like a keyboard.\
\
**A. Unfocused:** State is applied to all elements which are not focused.\
**B. Focused:** State is visualized by an additional border that the numeric input receives. In Morning and Evening Horizon, the focus visualization for the numeric input is identical to the active state.

![Two focus states labeled A and B: (A) a numeric input in the regular state showing '50', and (B) the field in the focused state with a blue border.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/numeric-input/media_1822d9b2d458143c850ebce0e1960f80fbb06f0f7.png?width=750&format=png&optimize=medium)

Numeric input focus states

For more information, see [Focus States](../foundations/interaction/states/interaction-foundations-focus-states.md#page-top).

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

The numeric input always displays a value when not in active state. The value is a rational numeric. The default value is 0\. If a minimum or maximum value is defined, the default value is the closest value to 0\.

<a id="usage-changing-the-value"></a>

### Changing the value

Users can change the value in several ways:

- By typing a numeric directly into the input field.
- By using keyboard shortcuts (Up or Down arrows, Page Up or Page Down).
- By scrolling with the mouse wheel while the input is focused.

Clicking the input field places the cursor inside it and allows direct editing. The current value is selected on focus. When an invalid value is entered, it remains visible in the input field and an error state is shown. On pressing **ESCAPE**, the value reverts to what it was.

<a id="usage-changing-the-value-by-scrolling-with-the-mouse-wheel"></a>

#### Changing the value by scrolling with the mouse wheel

The user interacts with the numeric input by clicking into the field and typing a value directly. Scrolling while the field is focused increases or decreases the value by one step.

**Increasing the value**

**A.** The numeric input is in the regular state. The step size is 5\.\
**B.** Left-clicking on the input field. The active/focus state is applied to the input field, and the cursor appears.\
**C.** Scrolling up with the mouse wheel while hovering over the numeric input. The value is increased by one step.

![Three steps labeled A, B, and C: (A) a numeric input in the regular state showing '50', (B) the field in the focused and hover state, and (C) the field showing '55' after a mouse wheel up.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/numeric-input/media_101e90b9169461409eec9cafa5a0f1bda61f8d08a.png?width=750&format=png&optimize=medium)

Increasing the value by scrolling with the mouse wheel

**Decreasing the value**

**A.** The numeric input is in the regular state. The step size is 10\.\
**B.** Left-clicking on the input field. The active/focus state is applied to the input field, and the cursor appears.\
**C.** Scrolling down with the mouse wheel while hovering over the numeric input. The value is decreased by one step.

![Three steps labeled A, B, and C: (A) a numeric input in the regular state showing '50', (B) the field in the focused state, and (C) the field showing '40' after a mouse wheel down.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/numeric-input/media_10ab9d48138f3225e38628ea3c7929999020ab15c.png?width=750&format=png&optimize=medium)

Decreasing the value by scrolling with the mouse wheel

<a id="usage-maximum-and-minimum-values"></a>

### Maximum and minimum values

The numeric input can be configured with minimum and maximum values to control the valid range of inputs.

Minimum and maximum values can be set as rational numbers. When the value reaches the minimum or maximum, the Up or Down keyboard shortcuts are disabled at that boundary. If a value outside the range is entered, an error state appears. When adding or subtracting a step size would exceed the minimum or maximum, the value is set to the minimum or maximum instead.

<a id="usage-responsiveness"></a>

## Responsiveness

The width of the numeric input is set to 100% by default. Numeric inputs can be used in forms, tables and so on, where the width is determined by the form element or container that the input field is embedded in. If required, a fixed width can be set by an application. If the value exceeds the width of the numeric input, it truncates.

![Three numeric input fields at different widths: a narrow field with a truncated value '200,00...', a medium field showing '200,000', and a wide field showing '200,000'.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/numeric-input/media_1fff359d87145c6f9621d234bfaea1921ce2bff72.png?width=750&format=png&optimize=medium)

Numeric input responsiveness

<a id="usage-accessibility"></a>

## Accessibility

SAP follows international standards, such as WCAG and WAI-ARIA, and strives to make our business solutions accessible and inclusive.

For more information, see [Accessibility in SAP Fiori](https://www.sap.com/design-system/fiori-design-web/discover/sap-design-system/product-standards/accessibility-in-sap-fiori) and the [Accessibility Design Tools Handbook](https://www.sap.com/documents/2023/11/bc210d8b-977e-0010-bca6-c68f7e60039b.html).

<a id="usage-keyboard-navigation"></a>

### Keyboard navigation

The following keyboard combinations are supported by the SAPUI5 numeric input component.

| Key combination | What it does |
| --- | --- |
| **Tab** | The focus moves to the input field. The current value is selected. |
| **Shift \+ Tab** | On enter, move focus to the numeric input. The current value is selected. On leave, take over the changes and move focus to the previous element in the tab chain before the numeric input. |
| **0 to 9 or \+ or \- or . or ,** | Values are typed by using the dedicated keyboard keys 0, 1, 2, ..., 9, the plus and minus sign as well as the period and comma as separators. |
| **Arrow Up** | Increases the value by one step size. |
| **Arrow Down** | Decreases the value by one step size. |
| **Page Up or Shift \+ Arrow Up** | Increases the value by one large step size. |
| **Page Up or Shift \+ Arrow Down** | Decreases the value by one large step size. |
| **Shift \+ Page Up or Shift \+ Ctrl \+ Arrow Up** | Sets the value to the maximum (if defined). |
| **Shift \+ Page Up or Shift \+ Ctrl \+ Arrow Down** | Sets the value to the minimum (if defined). |

<a id="usage-screen-reader-support"></a>

### Screen reader support

For details on screen reader support and Accessible Rich Internet Applications (ARIA), see the [UI5 Screen Reader Support](https://ui5.sap.com/#/topic/33fae3482358438e93daea5232527093) and [WAI-ARIA Authoring](https://www.w3.org/TR/wai-aria-1.2/).

<a id="usage-content"></a>

## Content

<a id="usage-value-and-placeholder"></a>

### Value and placeholder

The numeric input always displays a value when not in active state. The value is a rational number.\
\
The default value is 0\. If a minimum or maximum value is defined, the default value is the closest value to 0\. While the numeric input is in active state and the value has been cleared, placeholder text can be displayed.\
\
**A.** Active state and value.\
**B.** Cleared value by pressing *Delete*, placeholder appears.\
**C.** Pressing *Enter* returns the default value 0\.

![Three steps labeled A, B, and C: (A) a numeric input showing '0', (B) the field in the focused empty state with the placeholder text 'Enter Amount', and (C) the field returning to '0' after losing focus.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/numeric-input/media_1a299f94371fe6cb2ddf864a9ab98e5278c8b4302.png?width=750&format=png&optimize=medium)

Numeric input – value and placeholder

<a id="usage-step-size"></a>

### Step size

A step size can be set. It is defined as a rational number that is added to or subtracted from the current value when the value is increased or decreased via keyboard or scroll.\
\
**Step size \= 5**\
\
**A.** Active state and value.\
**B.** Increased value (first iteration).\
**C.** Increased value (second iteration).\
**D.** Decreased value (third iteration).

![Four steps labeled A through D: (A) a focused numeric input showing '3', (B) the field at '8' after one step increment, (C) the field at '13' after a second step increment, and (D) the field at '8' after one step decrement.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/numeric-input/media_113e5bccb44fb4102b87c6fc3415605ade8713de3.png?width=750&format=png&optimize=medium)

Numeric input – step size

<a id="usage-larger-step-size"></a>

### Larger step size

A larger step size can be set. It is defined as a rational number. When pressing Page Up or Page Down, the current value is increased or decreased by the product of the step size and the larger step size.\
\
**Larger step size \= 3 (3x5)**\
**Step size \= 5**\
\
**A.** Active state and typed value.\
**B.** Increased value (first iteration).\
**C.** Increased value (second iteration).\
**D.** Increased value (third iteration).\
**E.** Decreased value (fourth iteration).

![Five step positions labeled A through E: a numeric input showing (A) '0', (B) '5', (C) '20', (D) '35', and (E) '20'.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/numeric-input/media_1b5db9182f1eba9d23a180b88fc06069429161088.png?width=750&format=png&optimize=medium)

Numeric input – larger step size

<a id="usage-step-mode"></a>

### Step mode

The step mode defines how the resulting new value is calculated. There are two options:

<a id="usage-addition-and-subtraction"></a>

#### Addition and subtraction

When increasing or decreasing the value by a step size, the new value results from adding or subtracting the current value and the step size.\
\
**Step size \= 5**\
\
**A.** Active state and typed value.\
**B.** Increased value (first iteration).\
**C.** Decreased value (second iteration).

![Three steps labeled A, B, and C: (A) a focused numeric input showing '3', (B) the field at '8' after one step increment, and (C) the field returned to '3' after one step decrement.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/numeric-input/media_14067ff89a195c2be75a96ae22d2b1408e1ed3c63.png?width=750&format=png&optimize=medium)

Numeric input step mode – addition and subtraction

The step mode defines how the resulting new value is calculated. There are two options: When increasing or decreasing the value by a larger step size, the new value results from adding or subtracting the current value, and the product resulting from the multiplication of the step size and the larger step size.\
\
**Step size \= 5**\
**Larger step size \= 3**\
\
**A.** Active state and typed value.\
**B.** Increased value (first iteration).\
**C.** Decreased value (second iteration).

![Three steps labeled A, B, and C: (A) a focused numeric input showing '3', (B) the field at '18' after one larger step increment, and (C) the field returned to '3' after one step decrement.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/numeric-input/media_1315119a639ee8bb54f6fd8f57cd766eee31088fb.png?width=750&format=png&optimize=medium)

Numeric input step mode – addition and subtraction

<a id="usage-multiple"></a>

#### Multiple

When increasing or decreasing the value by a step size, the new value results from increasing or decreasing the current value to the closest number that is divisible by the step size.\
\
**Step size \= 5**\
\
**A.** Active state and typed value.\
**B.** Increased value (first iteration).\
**C.** Decreased value (second iteration).

![Three steps labeled A, B, and C: (A) a focused numeric input showing '3', (B) the field at '5', and (C) the field at '0'.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/numeric-input/media_1363741d87d6daade1108db470a0e216748fd2035.png?width=750&format=png&optimize=medium)

Numeric input step mode – multiple

When increasing or decreasing the value by a larger step size, the new value results from increasing or decreasing the current value to the closest number that is divisible by the multiplication of the step size and the larger step size. Step mode multiple only works when both the step size and larger step size are integers.\
\
**Step size \= 5**\
**Larger step size \= 3**\
\
**A.** Active state and typed value.\
**B.** Increased value (first iteration).\
**C.** Decreased value (second iteration).

![Three steps labeled A, B, and C: (A) a focused numeric input showing '3', (B) the field at '15', and (C) the field at '0'.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/numeric-input/media_19da713d71e605bb0031660010637d7c2e38ac31f.png?width=750&format=png&optimize=medium)

Numeric input step mode – multiple

<a id="usage-validation-mode"></a>

### Validation mode

The value of the numeric input can be validated either after a delay or live on each keystroke.

<a id="usage-delayed"></a>

#### Delayed

The value of the numeric input is validated only after the user presses the *Enter* key or after the focus leaves the numeric input.\
\
**Maximum value \= 50**\
\
**A.** Active state and maximum value.\
**B.** Pressing “0” on the keyboard.\
**C.** Pressing *Enter* on the keyboard.

![Three steps labeled A, B, and C: (A) a focused numeric input showing '3', (B) the field showing '500', and (C) the field in the error state showing '500' with a red border and the message 'Maximum value of 50'.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/numeric-input/media_18d12e4cf6200a7f4aa45d8fc346644312b5cd444.png?width=750&format=png&optimize=medium)

Numeric input validation mode – delayed

<a id="usage-live"></a>

#### Live

The value of the numeric input is validated immediately after each keystroke.\
\
**Maximum value \= 50**\
\
**A.** Active state and maximum value.\
**B.** Press “0” on the keyboard.

![Two steps labeled A and B: (A) a focused numeric input showing '500', and (B) the field in the error state showing '500' with a red border and the message 'Maximum value of 50'.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/numeric-input/media_1057da067901ca595f2856ced9aec8be24a509c42.png?width=750&format=png&optimize=medium)

Numeric input validation mode – live

information

In the current SAPUI5 implementation, this feature affects the validation of minimum and maximum values, but it does not impact the value precision.

<a id="usage-value-precision"></a>

### Value precision

The number of digits after the decimal point can be defined as a natural number, including 0\. When typing or pasting a value, digits exceeding the defined precision are not accepted and an error state appears briefly.

![Three numeric input fields showing the value '50' with increasing decimal precision: '50', '50.5', and '50.50'.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/numeric-input/media_13d2ef8f57455b842de098149f1e55f0b1074a01e.png?width=750&format=png&optimize=medium)

Numeric input with value precision

<a id="usage-thousands-separator"></a>

### Thousands separator

Large values are displayed using one or multiple thousands separators to enhance their readability. Digits in sets of three are grouped starting from the end, and a comma is inserted between each group. Only the integer part of the value is grouped. Depending on the locale, thousands separators other than a comma may be used.

![Three numeric input fields showing number formatting with thousands separators: '1.0', '1,000.5', and '100,000,000.0'.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/numeric-input/media_189d3fada526981382eeea11fa6cdbf9245def989.png?width=750&format=png&optimize=medium)

Numeric input separators

<a id="usage-localization"></a>

### Localization

The numeric input supports left-to-right (LTR) and right-to-left (RTL) reading directions. All features work in both directions.

![A numeric input field showing '50' right-aligned.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/numeric-input/media_1c3de1dde6a91ca6de2255479cdf9094129842481.png?width=750&format=png&optimize=medium)

Numeric input in left-to-right mode

![A numeric input field showing '50' left-aligned.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/numeric-input/media_101e6f6904d85ed8aebab2507a27d4bb69a6629ba.png?width=750&format=png&optimize=medium)

Numeric input in right-to-left mode

<a id="usage-related-links"></a>

## Related Links

<a id="usage-guidelines"></a>

####

<a id="usage-implementation"></a>

####

<a id="usage-specifications"></a>

#### 

<a id="usage-sap-web-ui-kit"></a>

####

<a id="usage-guidelines-1"></a>

#### Guidelines

**Components**

[Step Input](step-input.md#page-top)\
[Input](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/numeric-input/sap.com/design-system/fiori-design-web/ui-elements/input-field)\
[How To Use Semantic Colors](../foundations/best-practices/ui-elements/how-to-use-semantic-colors.md#page-top)

<a id="usage-implementation-1"></a>

#### Implementation

[Numeric Input](https://ui5.sap.com/#/entity/sap.m.NumericInput) (SAPUI5 Sample)\
[Numeric Input](https://ui5.sap.com/#/api/sap.m.NumericInput) (API reference)

**SAP Web Components**\
[Numeric Input](https://ui5.github.io/webcomponents/components/NumericInput/)

<a id="usage-ui-kit-figma"></a>

#### UI Kit (Figma)

[SAP Fiori for Web UI Kit](https://www.figma.com/community/file/1494295794601744471) / Numeric Input

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/numeric-input/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/numeric-input": {"": "page-top", "numeric-input": "page-top", "usage": "tab-usage", "intro": "usage-intro", "component-availability": "usage-component-availability", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "basic-numeric-input": "usage-basic-numeric-input", "numeric-input-with-description": "usage-numeric-input-with-description", "numeric-input-with-label": "usage-numeric-input-with-label", "states": "usage-states", "component-states": "usage-component-states", "interaction-states": "usage-interaction-states", "value-states": "usage-value-states", "value-states-and-value-state-message": "usage-value-states-and-value-state-message", "focus-states": "usage-focus-states", "behavior-and-interaction": "usage-behavior-and-interaction", "changing-the-value": "usage-changing-the-value", "changing-the-value-by-scrolling-with-the-mouse-wheel": "usage-changing-the-value-by-scrolling-with-the-mouse-wheel", "maximum-and-minimum-values": "usage-maximum-and-minimum-values", "responsiveness": "usage-responsiveness", "accessibility": "usage-accessibility", "keyboard-navigation": "usage-keyboard-navigation", "screen-reader-support": "usage-screen-reader-support", "content": "usage-content", "value-and-placeholder": "usage-value-and-placeholder", "step-size": "usage-step-size", "larger-step-size": "usage-larger-step-size", "step-mode": "usage-step-mode", "addition-and-subtraction": "usage-addition-and-subtraction", "multiple": "usage-multiple", "validation-mode": "usage-validation-mode", "delayed": "usage-delayed", "live": "usage-live", "value-precision": "usage-value-precision", "thousands-separator": "usage-thousands-separator", "localization": "usage-localization", "related-links": "usage-related-links", "guidelines": "usage-guidelines", "implementation": "usage-implementation", "specifications": "usage-specifications", "sap-web-ui-kit": "usage-sap-web-ui-kit", "guidelines-1": "usage-guidelines-1", "implementation-1": "usage-implementation-1", "ui-kit-figma": "usage-ui-kit-figma"}, "/design-system/fiori-design-web/v1-154/ui-elements/numeric-input/usage": {"": "tab-usage", "intro": "usage-intro", "component-availability": "usage-component-availability", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "basic-numeric-input": "usage-basic-numeric-input", "numeric-input-with-description": "usage-numeric-input-with-description", "numeric-input-with-label": "usage-numeric-input-with-label", "states": "usage-states", "component-states": "usage-component-states", "interaction-states": "usage-interaction-states", "value-states": "usage-value-states", "value-states-and-value-state-message": "usage-value-states-and-value-state-message", "focus-states": "usage-focus-states", "behavior-and-interaction": "usage-behavior-and-interaction", "changing-the-value": "usage-changing-the-value", "changing-the-value-by-scrolling-with-the-mouse-wheel": "usage-changing-the-value-by-scrolling-with-the-mouse-wheel", "maximum-and-minimum-values": "usage-maximum-and-minimum-values", "responsiveness": "usage-responsiveness", "accessibility": "usage-accessibility", "keyboard-navigation": "usage-keyboard-navigation", "screen-reader-support": "usage-screen-reader-support", "content": "usage-content", "value-and-placeholder": "usage-value-and-placeholder", "step-size": "usage-step-size", "larger-step-size": "usage-larger-step-size", "step-mode": "usage-step-mode", "addition-and-subtraction": "usage-addition-and-subtraction", "multiple": "usage-multiple", "validation-mode": "usage-validation-mode", "delayed": "usage-delayed", "live": "usage-live", "value-precision": "usage-value-precision", "thousands-separator": "usage-thousands-separator", "localization": "usage-localization", "related-links": "usage-related-links", "guidelines": "usage-guidelines", "implementation": "usage-implementation", "specifications": "usage-specifications", "sap-web-ui-kit": "usage-sap-web-ui-kit", "guidelines-1": "usage-guidelines-1", "implementation-1": "usage-implementation-1", "ui-kit-figma": "usage-ui-kit-figma"}} -->
