# Progress Indicator

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/progress-indicator)

The progress indicator visualizes the current advancement of a process or a degree of accomplishment.

<a id="page-sapmprogressindicator"></a>

#### sap.m.ProgressIndicator

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/progress-indicator/usage)

<a id="usage-intro"></a>

## Intro

The progress indicator shows how far a process has progressed or been completed. A horizontal bar filled with color represents the level of completion, and the value is displayed on top of the bar as either an absolute number or a percentage.

In SAP Fiori, the progress indicator acts as a visual "meter" or [micro chart](micro-chart.md#page-top). It shows the current status of an object and is not used for real-time or ongoing operations.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/progress-indicator/media_1844020badd3e55dac7d6c2a244e259dd5cacb36e.png?width=750&format=png&optimize=medium)

*Progress indicator*

<a id="usage-when-to-use"></a>

## When to Use

**Do**

Use the progress indicator if:

- You need to display the current status of an object visually.
- You want to emphasize a status using a visual cue.
- You need to compare multiple values at a high level.
- You want to show custom values as well as percentages.

**Don't**

Do not use the progress indicator if:

- You need to provide visual feedback for a running or ongoing process \- use a [busy indicator](busy-indicator.md#page-top) instead.
- The progress is unknown or cannot be measured \- use a [busy indicator](busy-indicator.md#page-top) instead.
- You want to show a single value using a fillable shape or icon-based layout \- use the [status indicator](status-indicator.md#page-top) instead.

<a id="usage-anatomy"></a>

## Anatomy

The progress indicator component consists of the following parts:

1. **Text:** Describes the current status. If no specific text is provided, the percentage value is displayed by default. You can also opt to hide the text.
2. **Start/end indicator:** Indicates the start and end points of the progression.
3. **Track:** Track representing the entire progression from start to finish.
4. **Progress bar:** Bar representing the current progress, based on the percentage value.
5. **Icon (semantic states only):** Additional indicator showing the value state as an icon.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/progress-indicator/media_1133ea4ff883727a3d5cc4f2117b252fac81115c4.png?width=750&format=png&optimize=medium)

Anatomy of the progress indicator

<a id="usage-types"></a>

## Types

<a id="usage-text-display-variants"></a>

### Text Display Variants

The progress indicator can be displayed with or without text. By default, it shows a percentage or custom value above the bar. You can also choose to hide the text if it’s not needed.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/progress-indicator/media_16eb8fa444ee48da1e0084ad50a5d055de89eab96.png?width=750&format=png&optimize=medium)

Progress indicators shown with and without text displayed above the bar

<a id="usage-value-states"></a>

### Value States

The progress indicator can reflect different value states using colors and icons to convey meaning and indicate the current status. The colors and styles automatically adapt to the active visual theme.\
\
The states are:\
\
**A. None:** Default appearance without additional meaning.\
**B. Information:** Neutral context or informational status.\
**C. Positive:** Indicates success or a desirable value.\
**D. Critical:** Signals a warning or concern.\
**E. Negative:** Indicates an error or failure.\
\
For more information on how to use the different semantic states of the control, see [How to Use Semantic Colors](../foundations/best-practices/ui-elements/how-to-use-semantic-colors.md#page-top).

Value states can be combined with the “enabled” and “display” states.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/progress-indicator/media_11ac7a779dd6434b6dcc0daac861b40db7eacc970.png?width=750&format=png&optimize=medium)

Different value states applied to progress indicators using color and icons

<a id="usage-guidelines"></a>

## Guidelines

Use the progress indicator to highlight a key status that users need to notice at a glance \- such as warnings, validations, or goal completion.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/progress-indicator/media_1b1a9efc5ff632c894e27f4db6b8b0b68c0387ecd.png?width=750&format=png&optimize=medium)

*Progress indicator showing password strength with a warning that the password may be too short*

<a id="usage-label"></a>

### Label

Always provide a [label](label.md#page-top) for the progress indicator.

**Exception:** If the progress indicator is used as a single control inside a cell of a [responsive table](responsive-table.md#page-top), the column header text is used as a label.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/progress-indicator/media_1507fa4be02aaad0ce669d567dd540cb8327adb8c.png?width=750&format=png&optimize=medium)

*Progress indicator in a responsive table*

<a id="usage-text-truncation"></a>

### Text Truncation

If the text inside the progress indicator is too long to fit, it is automatically truncated. In this case, clicking the progress indicator displays an information [popover](popover.md#page-top) that displays the full text.

The information popover is available only when the text is truncated, and it opens when the user clicks the progress indicator.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/progress-indicator/media_1d1e08c2b823d826e6f1b9720c75d42d096cb1f74.png?width=750&format=png&optimize=medium)

*Progress indicator with information popover below showing entire text*

information

For more information, see [Truncation](../foundations/interaction/wrapping-and-truncation.md).

<a id="usage-group"></a>

### Group

Use a group of up to five bars to help users compare different states at a high level. Note that in a group of more than five bars, slight differences are much harder to perceive than a numeric display.

If the user has to compare a group of values, be sure to use the same visual display for all of them (only bars or only numbers).

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/progress-indicator/media_1ecb44549c060a22a0cd1e426c9692f20d84f0f4a.png?width=750&format=png&optimize=medium)

*Group of progress indicators*

<a id="usage-animation"></a>

### Animation

Although the progress indicator supports an animation mode, do not use it. The animation is slow and does not provide additional value.

<a id="usage-additional-guidelines"></a>

#### Additional Guidelines:

Progress indicators are typically used within (but not restricted to) the following controls:

- [Object page header](../page-types/floorplans/object-page.md#usage-dynamic-page-header-mandatory)
- [Form](form.md#page-top)
- [List](list-overview.md#page-top)
- [Responsive table](responsive-table.md#page-top)

Do not disable a progress indicator. A progress indicator is not interactive, therefore disabling it has no effect.

**Exception:** The progress indicator is shown inside a disabled UI area, such as a completely disabled [form](form.md#page-top) or [panel](panel.md#page-top).

<a id="usage-properties"></a>

## Properties

The following additional properties are available for the progress indicator:

- The width property defines the width of the progress indicator. The height property defines the height of the progress indicator. Adapt it only if the default height does not fit into the surrounding context. Do not use a height below 1.5 rems if text is shown inside the progress indicator.
- The textDirection property is used for localiaztion (right-to-left languages).
- The busy property sets the progress indicator to busy state.
- The visible property shows or hides the progress indicator.
- The tooltip property does not have an effect.

<a id="usage-localization"></a>

## Localization

The progress indicator supports both left-to-right and right-to-left display directions. In left-to-right (LTR) languages, the bar fills from left to right. In right-to-left (RTL) languages, the bar fills from right to left. The value text displayed above the bar is also aligned according to the text direction.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/progress-indicator/media_1c8c401e7bbeac6798548116c7a5161967a601f1d.png?width=750&format=png&optimize=medium)

*Progress indicator in left-to-right layout*

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/progress-indicator/media_13bb984342eabeeaaa20b72c9c58b6bb168626e69.png?width=750&format=png&optimize=medium)

*Progress indicator in right-to-left layout*

<a id="usage-related-links"></a>

## Related Links

<a id="usage-elements-and-controls-1"></a>

#### Elements and Controls

- [Busy Dialog](busydialog.md#page-top) (guidelines)
- [Busy Indicator](busy-indicator.md#page-top) (guidelines)
- [Busy State](busy-state.md#page-top) (guidelines)
- [Using Semantic and Industry-Specific Colors](../foundations/best-practices/ui-elements/how-to-use-semantic-colors.md#page-top) (guidelines)

<a id="usage-implementation-1"></a>

#### Implementation

- [Progress Indicator](https://ui5.sap.com/#/entity/sap.m.ProgressIndicator) (SAPUI5 samples)
- [Progress Indicator](https://ui5.sap.com/#/api/sap.m.ProgressIndicator) (SAPUI5 API reference)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/progress-indicator/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/progress-indicator": {"": "page-top", "progress-indicator": "page-top", "sapmprogressindicator": "page-sapmprogressindicator", "usage": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "text-display-variants": "usage-text-display-variants", "value-states": "usage-value-states", "guidelines": "usage-guidelines", "label": "usage-label", "text-truncation": "usage-text-truncation", "group": "usage-group", "animation": "usage-animation", "additional-guidelines": "usage-additional-guidelines", "properties": "usage-properties", "localization": "usage-localization", "related-links": "usage-related-links", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/progress-indicator/usage": {"": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "text-display-variants": "usage-text-display-variants", "value-states": "usage-value-states", "guidelines": "usage-guidelines", "label": "usage-label", "text-truncation": "usage-text-truncation", "group": "usage-group", "animation": "usage-animation", "additional-guidelines": "usage-additional-guidelines", "properties": "usage-properties", "localization": "usage-localization", "related-links": "usage-related-links", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}} -->
