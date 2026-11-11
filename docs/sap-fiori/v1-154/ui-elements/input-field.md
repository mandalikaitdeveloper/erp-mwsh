# Input

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/input-field)

A text input field allows users to enter and edit text or numeric values in one line.

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/input-field/usage)

This guideline now covers both SAPUI5 and SAP Web Components. [Learn more](../discover/get-started/ui-elements-sap-design-system.md#page-transition-to-unified-component-guidelines).

Information

Icon

false

<a id="usage-intro"></a>

## Intro

The input component lets users enter or edit single-line text or numeric values. You can enable autocomplete suggestions and value help to make data entry faster and more accurate.

![Input field used for email address entry with placeholder username@example.com](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/input-field/media_10ae881c67e670e17fe7c8244df9928f5f21ed07a.png?width=750&format=png&optimize=medium)

Input

<a id="usage-component-availability"></a>

### Component availability

The component is available in the following libraries:

\<div\> \<div data-valign\="middle"\>Library\</div\> \<div data-valign\="middle"\>Technical Name\</div\> \<div data-valign\="middle"\>Identifier\</div\> \</div\> \<div\> \<div data-valign\="middle"\>SAPUI5 Demo Kit\</div\> \<div\>\<a href\="https%3A%2F%2Fui5.sap.com%2F%23%2Fentity%2Fsap.m.Input"\>sap.m.Input\</a\>\</div\> \<div data-valign\="middle"\>:badge, info, large, \_, SAPUI5:\</div\> \</div\> \<div\> \<div data-valign\="middle"\>SAP Web Components\</div\> \<div data-valign\="middle"\>\<a href\="https%3A%2F%2Fui5.github.io%2Fwebcomponents%2Fcomponents%2FInput%2F"\>ui5-input\</a\>\</div\> \<div data-valign\="middle"\>:badge, info, large, \_, SAP Web Components:\</div\> \</div\> \<div\> \<div data-valign\="middle"\>SAP Fiori for Web UI Kit (Figma)\</div\> \<div data-valign\="middle"\>\<a href\="https%3A%2F%2Fwww.figma.com%2Fcommunity%2Ffile%2F1494295794601744471"\>Input\</a\>\</div\> \<div data-valign\="middle"\>:badge, info, large, \_, Figma:\</div\> \</div\>

<a id="usage-when-to-use"></a>

## When to Use

**Do**

Use the input to:

- Enter a short, single-line text or number.
- Enter a password, URL, phone number, or email address.
- Select a single item from a large amount of data (for example, more than 200 items).
- Find an object by searching for more than one attribute, such as an ID, city, and customer name. Use this component in combination with the autocomplete and suggestion features, and the value help option. For small data sets (fewer than 20 items), consider using the [select](select.md#page-top) component. Otherwise, use the [combo box](combo-box.md#page-top) (for 20-200 items). For more information on which selection control to choose, see the [selection component](../foundations/best-practices/ui-elements/which-selection-control-to-use.md#page-top) overview.

**Don't**

Don’t use the input to:

- Enter dates and times. In this case, use the [date picker](date-picker.md#page-top), [date range selection](date-range-selection.md#page-top), or [date/time picker](datetime-picker.md#page-top).
- Enter long texts. In this case, use the [text area](text-area.md#page-top).
- Select multiple values. In this case, use the [multi-combo box](multi-combobox.md#page-top) (for fewer than 200 items) or the [multi-input field](multiinput.md#page-top) (for more than 200 items).

toptip

- Ensure that input fields are consistently spaced and aligned to maintain a clean and organized layout.
- Design input fields with appropriate lengths to accommodate typical entries without excessive scrolling or truncation.
- Use clear, concise, and easily understandable labels for each input field to guide users. Don't replace labels with placeholders because placeholder text disappears once the user starts typing in the field.
- Utilize placeholder text within input fields to provide hints or examples of the expected input format.
- Provide real-time feedback for input validation, highlighting errors as users type instead of waiting for form submission.
- Implement suggestions and autocomplete features to help users enter information quickly and accurately.

<a id="usage-anatomy"></a>

## Anatomy

An input consists of the following elements:

1. **Field**: A container that holds the input area.
2. **Text**: A placeholder or typed text.
3. **Icon (optional):** An icon visualizing an available action (for example, a *Clear* icon to remove the typed text).

![Input anatomy diagram with numbered pointers for each element – container, placeholder and clear icon "x"](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/input-field/media_1b6725e09ab9b04d5cc6d32ae3fa70f8434c93206.png?width=750&format=png&optimize=medium)

Anatomy of an input

<a id="usage-types"></a>

## Types

The input component supports six types: basic input, input with label, input with suggestions, input with value help, input with description, and input as a search (which is specific to SAP Web Components).

<a id="usage-basic-input"></a>

### Basic input

The basic input is a field that allows the user to type in any kind of text. It does not offer any suggestions or additional actions.

![Basic input field with placeholder "Typed Text"](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/input-field/media_1fdf4c49b35b991416e9233e8a2e19560c1f31728.png?width=750&format=png&optimize=medium)

Basic input

hint

You can limit the length of the input field. For example, if you don’t want users to enter more than 5 characters, set the maximum length to 5\. By default, the maximum permissible character length is not defined. If the back-end system has a limit, ensure that you configure this property accordingly.

<a id="usage-input-with-label"></a>

### Input with label

Use an input with a label to clearly describe the expected value. Use short, descriptive label text (for example, “First Name”, “Invoice Date”). The input is often combined with the label component.

Input with label

![Input field labeled "Email Address" and placeholder text "username@example.com"](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/input-field/media_1fb6e2b6da590115450ba40cf0d83d0b8c623014e.png?width=750&format=png&optimize=medium)

information

An input field should always have a visible label. Visible labels improve usability, accessibility, and clarity, ensuring that everyone, including users who rely on screen readers, can easily identify the purpose of each field. Without a visible label, users may rely on placeholder text, which disappears once they start typing and can lead to uncertainty about what the field expects. An exceptional use case can be found in the Input as a search section.

<a id="usage-input-with-suggestions"></a>

### Input with suggestions

Use an input with suggestions when users benefit from type-ahead help – when there’s a known set of likely values or searchable items that can be filtered as the user types, to speed input, reduce errors, and improve discoverability. Input fields can provide helpful suggestions that appear as the user types, using autocomplete and a dropdown list, such as when searching for products, customers, employees, tags, addresses, and so on.

![Input field with autocomplete suggestions showing countries (Argentina, Austria, Bolivia) below in dropdown format, as user types "Ar"](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/input-field/media_1ac2180d856f52ebdb0849222df6a7237d8fc554f.png?width=750&format=png&optimize=medium)

Input with suggestions

For more information, see [Suggestions and autocomplete](https://www.sap.com/design-system/web-design-system-drafts/ui-elements/input-field/usage#suggestions-and-autocomplete).

<a id="usage-input-with-value-help"></a>

### Input with value help

Inputs can also trigger a value-help dialog to assist users in selecting the correct value. This dialog is opened via a value-help icon button displayed on the right-hand side of the input field. Use inputs with value help when users need to pick from a large or complex dataset, such as material lists for inventory, vendor lists for procurement, and so on.

![Input field displaying a value help icon on the right side and EUR currency placeholder on the left](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/input-field/media_12c72d7ccd8566e077f711ae62373ba541261ceae.png?width=750&format=png&optimize=medium)

Input with value-help icon

For more information, see [Value help](https://www.sap.com/design-system/web-design-system-drafts/ui-elements/input-field/usage#value-help).

<a id="usage-input-with-description"></a>

### Input with description

An input field can include an additional description after the field that serves as contextual information, such as a unit of measurement, currency, or another descriptive reference.

![Input field showing numeric value "120.000" followed by trailing descriptive text "Units"](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/input-field/media_12582523445a305b6d02926432afd627f1c485035.png?width=750&format=png&optimize=medium)

Input with description

<a id="usage-input-as-a-search-badge-info-large-_-sap-web-components-only"></a>

### Input as a search :badge, info, large, \_, SAP Web Components only:

Use the input component as a search field for free-text searches or to filter data. Global or contextual search lets users find items across lists, tables, catalogs, or site areas, for example, products or documents.

Note: The SAPUI5 Input component doesn't provide search capabilities on its own. Use the [search field](search.md#page-top) instead.

![Input field styled as a search field with magnifying glass icon on the right and placeholder "Search" on the left](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/input-field/media_1525f153387b4f0af2d8463a811a94294da5ae94d.png?width=750&format=png&optimize=medium)

Input as a search field

guideline

We highly recommend using only two icons as standalone labels for input fields: the magnifying glass icon for search and the paper plane icon for sending messages.

<a id="usage-states"></a>

## States

<a id="usage-component-states"></a>

### Component states

The input component supports the following component states: enabled, disabled, and read-only.

**A. Enabled:** Indicates that the field can be used to perform an action. The input component is both enabled and editable by default, allowing the user to enter a value.

**B. Disabled:** Visually indicates the field is inactive and cannot be edited or interacted with. Set the component to disabled in an edit scenario to indicate that the user cannot change the component, for example, due to missing access rights or previous conditions not having been fulfilled or selected.

**C. Read-only:** Shows the field as non-editable and fully readable, typically with a grey background.

![Three input component states: Enabled, Disabled, and Read-only. The enabled field is editable and shows the placeholder “Typed Text”; the disabled field shows the same placeholder in a greyed-out style that cannot be edited; and the read-only field shows the placeholder on a muted background to indicate it is viewable but not editable](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/input-field/media_1a9de34f61e8a45cb36846bc50423ee8ee834936c.png?width=750&format=png&optimize=medium)

Input component states

For more information, see [Component States](../foundations/interaction/states/interaction-foundations-component-states.md#page-top).

<a id="usage-interaction-states"></a>

### Interaction states

**A. Regular:** The regular state is the default state. The component is shown in the regular visual state if the user isn’t interacting with it.\
**B. Hover:** Highlights the input field when the cursor moves over it.\
**C. Active:** Indicates the field is focused and ready for data entry.

![Input field interaction states: Regular, Hover with border highlight, and Active with blue outline](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/input-field/media_1edb493c72647aeb68c5746f7f2336d1e40196b25.png?width=750&format=png&optimize=medium)

Input interaction states

For more information, see [Interaction States](../foundations/interaction/states/interaction-foundations-interaction-states.md#page-top).

<a id="usage-value-states"></a>

### Value states

**A. Negative:** Highlights an error or invalid input.\
**B. Critical:** Highlights input that might need correction or review.\
**C. Positive:** Confirms a valid input.\
**D. Information:** Signals neutral status or context without implying errors or warnings.

![Four input value states with semantic colors: Negative (red), Critical (yellow), Positive (green), Information (blue)](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/input-field/media_18bcf620b8738764a2799fb329d98b2916e04cbdc.png?width=750&format=png&optimize=medium)

Input value states

For more information, see [Value States.](../foundations/interaction/states/interaction-foundations-value-states.md#page-top)

<a id="usage-value-states-with-value-state-message"></a>

### Value states with value state message

**A. Negative:** Highlights an error or invalid input that needs to be corrected.

**B. Critical:** Indicates a warning that may require user attention but is not an error.

**C. Positive:** Confirms valid input or successful completion.

Note: The positive state does not display an input popover.

**D. Information:** Signals neutral status or context without implying errors or warnings.

![Input fields showing value state messages with popovers for different states: Negative (red), Critical (yellow), Positive (green), and Information (blue)](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/input-field/media_1726b10c957b1f8d8778a8e31dc695603bf41cc7a.png?width=750&format=png&optimize=medium)

Input value states with value state message

For more information on how values are validated in the input, see [Form Field Validation](form-field-validation.md#page-top).

<a id="usage-focus-state"></a>

### Focus state

The focus state becomes active when the input field receives focus. If a keyboard is available, all interactive elements must provide a focus state.

Note: The active and focus states are identical for the input component.

![Input field in focused state with blue outline and “Typed Text” placeholder](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/input-field/media_178841bfba1558b53b1f5d32c7a2763a10c1029d8.png?width=750&format=png&optimize=medium)

Input focus state

For more information, see [Focus States.](../foundations/interaction/states/interaction-foundations-focus-states.md#page-top)

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

<a id="usage-activating-an-input-field"></a>

### Activating an input field

The standard way to activate an input component is for a user to position the cursor inside the field and click.

**A:** The component starts in its regular, inactive state.

**B:** When the user moves the pointer over the field, the component displays a hover state.

**C:** When the user presses the left mouse button inside the field, the component activates the input and a caret appears in front of the placeholder text.

**D:** Upon releasing the mouse button, the component keeps the input active, and the caret and placeholder remain in the same position, ready for text entry.

Note: The placeholder text is application-specific.

![Four-step interaction sequence showing cursor placement: regular (no interaction) → hover (cursor moved over input) → active (click into field) → caret remains at start](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/input-field/media_1809c54fb65244ae3d17aefea5d3b4b5165e0d2c7.png?width=750&format=png&optimize=medium)

Input interaction – click and caret position

<a id="usage-entering-text-using-autocomplete"></a>

### Entering text using autocomplete

The autocomplete feature helps users quickly select items by suggesting matches as they type. The interaction flow is as follows:

**A:** The user activates the input field by clicking on it. The component responds by displaying the caret in front of any placeholder text.

**B:** As the user begins typing, the placeholder text disappears. Once the user enters the minimum number of characters required to trigger suggestions (for example, one character), the autocomplete list appears, and the first matching item is autocompleted. As a visual hint for the user, matched characters are highlighted (bold) in the list items.

**C:** To confirm the selection, the user presses **Enter.** The suggestion list closes, and the autocompleted text becomes regular typed text. The caret automatically moves to the end of this confirmed value.

![Three-step sequence demonstrating autocomplete: click into field → type "L" to trigger Laser autocomplete, list matching options in dropdown (Laser Professional Eco, Laser Basic, Laser Allround), Enter to confirm a selection](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/input-field/media_1563daab4b9757e881851c683d96ee9e58eb8bf08.png?width=750&format=png&optimize=medium)

Autocomplete suggestions appear as the user types

<a id="usage-selecting-an-item-using-list-options"></a>

### Selecting an item using list options

This component allows users to select an item from a dynamic list of options, similar to autocomplete. However, users manually select an item from the displayed list rather than confirming an autocompleted value.

**A:** The user activates the input field by clicking into it. The component then displays the caret in front of the placeholder text.

**B:** As the user begins typing in the input field, the component removes the placeholder text. Once the user enters the minimum number of characters required, the component automatically displays the suggestion list. When the user moves the pointer over a suggestion, the component shows its hover state.\
Note: By default, this feature requires the entry of one character to trigger suggestions. For the SAPUI5 Input component, it is possible to define more than one required character to trigger suggestions. For more information, see [Defining characters for triggering suggestions](https://www.sap.com/design-system/web-design-system-drafts/ui-elements/input-field#defining-characters-for-triggering-suggestions---badge-info-large-_-sapui5-only).

**C:** If the user presses and holds the left mouse button on a suggestion, the component activates the down state and moves focus to the selected item.

**D:** When the user releases the mouse button, the component sets the clicked item as the input value. The suggestion list closes, and the text becomes regular typed text. The caret moves to the end of the value.

![Four-step sequence showing manual selection from suggestion list by clicking on one of the options: clicking into field → type “L” → click on a suggested option → release click → selected item is applied](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/input-field/media_1afde33c29279a388310013dcd792f943d6f085bd.png?width=750&format=png&optimize=medium)

Value help list opened from the input field, with a selected option displayed in the final step.

<a id="usage-defining-characters-for-triggering-suggestions-badge-info-large-_-sapui5-only"></a>

### Defining characters for triggering suggestions :badge, info, large, \_, SAPUI5 only:

You can define how many characters users must type before suggestions appear.

By default, suggestions and autocomplete appear after the first character is entered.

![Two input fields – first in default state with "Item Name" placeholder, second with the letter "L" typed in and showing matching options below: Laser Professional Eco (highlighted), Laser Basic, Laser Allround](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/input-field/media_15ce0b052e2ec3592d2d57163c1659056f4968085.png?width=750&format=png&optimize=medium)

Input with suggestions – suggestion trigger

For information on how to manage leading and trailing white space (blanks) when copying and pasting text into input components, see [Removing Leading and Trailing White Space](../foundations/best-practices/ui-elements/formatting/leading-trailing-blank-removal.md#page-top).

<a id="usage-responsiveness"></a>

## Responsiveness

In the examples below, the input field is shown in combination with the tabular autocomplete feature for different device sizes. For sizes S and M, use Cozy mode of the component, whereas for size L, use Compact mode. For more information, see [Content Density (Cozy and Compact)](../foundations/visual/cozy-compact.md#page-top).

Note that when tabular suggestions are used, the column headers stay sticky when scrolling within the suggestion list.

<a id="usage-size-s-smartphones"></a>

### Size S (smartphones)

When the user taps the input field, the keyboard appears, and the view switches to full screen, with the input field at the top and suggestions listed below. This utilizes the pop-in feature of the [responsive table](responsive-table.md#page-top).

To select an item, a one-finger tap gesture is used. When an item is tapped, the full-screen view immediately closes, and the selected value is applied to the input field.

![Mobile view of input with “L” typed in, suggested options listed below and hand cursor highlighting the first option – Laser Professional Eco](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/input-field/media_130442b427879682125624ee14cbec26a5377dbd2.png?width=750&format=png&optimize=medium)

Tabular autocomplete suggestion feature on a smartphone

<a id="usage-size-m-tablets"></a>

### Size M (tablets)

The pop-in feature of the [responsive table](responsive-table.md#page-top) is used here, and defined columns are wrapped into a new line due to the limited space available.

![Tabular autocomplete suggestion on tablet (Size M) with columns wrapped into pop-in layout](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/input-field/media_17ee59d3b81ff12f2cfd01eccef3b4948e02d57d8.png?width=750&format=png&optimize=medium)

Tabular autocomplete suggestion feature on a tablet

<a id="usage-size-l-desktops"></a>

### Size L (desktops)

The full table is shown by the suggestion feature.

![Full tabular autocomplete suggestion on desktop (Size L) showing all columns without wrapping](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/input-field/media_1f7a280350fc32de8bfb120fa8be38fddddd0e7cc.png?width=750&format=png&optimize=medium)

Tabular autocomplete suggestion feature on a desktop

<a id="usage-accessibility"></a>

## Accessibility

SAP follows international standards, such as WCAG and WAI-ARIA, and strives to make our business solutions accessible and inclusive.

For more information, see [Accessibility in SAP Fiori](https://www.sap.com/design-system/fiori-design-web/discover/sap-design-system/product-standards/accessibility-in-sap-fiori) and the [Accessibility Design Tools Handbook](https://www.sap.com/documents/2023/11/bc210d8b-977e-0010-bca6-c68f7e60039b.html).

<a id="usage-keyboard-navigation"></a>

### Keyboard navigation

The following keyboard combinations are supported by the SAPUI5 Input component.

\<div\> \<div\>Key Combination\</div\> \<div\>What it Does\</div\> \</div\> \<div\> \<div\>\<strong\>Tab\</strong\>\</div\> \<div\>Moves the focus to the input field. If the field contains text, it is selected. If the focus is already there, it is moved to the next UI element.\</div\> \</div\> \<div\> \<div\>\<strong\>Shift \+ Tab\</strong\>\</div\> \<div\>Backward navigation.\</div\> \</div\> \<div\> \<div\>\<strong\>F4, or Alt \+ Up Arrow\</strong\>\<br\>\<strong\>Alt \+ Down Arrow\</strong\>\</div\> \<div\>Opens the value help dialog, if available.\</div\> \</div\> \<div\> \<div\>\<strong\>Escape\</strong\>\</div\> \<div\> \<p\>If the suggestion list is open, it gets closed.\</p\> \<p\>If the suggestion list is closed, any changes are canceled and reverted to the value which the Input field had when it got the focus.\</p\> \</div\> \</div\> \<div\> \<div\>\<strong\>Right Arrow\</strong\>\<br\>\<strong\>Left Arrow\</strong\>\</div\> \<div\>Moves the cursor one letter to the right or left. If text is selected, the cursor is moved to the end or beginning of the selection and removes the selection.\</div\> \</div\> \<div\> \<div\>\</div\> \<div\> \<p\>Any character or number\</p\> \<p\>Adds the character to the input field. If text is selected, it gets overwritten by the new text.\</p\> \</div\> \</div\> \<div\> \<div\>\<strong\>Ctrl \+ A\</strong\>\</div\> \<div\>Selects the entire content of the input field.\</div\> \</div\> \<div\> \<div\>\<strong\>Delete\</strong\>\<br\>\<strong\>Backspace\</strong\>\</div\> \<div\>Deletes the character to the right or left of the cursor position. If the text is selected, the whole selection is deleted.\</div\> \</div\> \<div\> \<div\>\<strong\>Ctrl \+ C or Ctrl \+ Insert\</strong\>\</div\> \<div\>Copies the selected text to the clipboard.\</div\> \</div\> \<div\> \<div\>\<strong\>Ctrl \+ X or Shift \+ Delete\</strong\>\</div\> \<div\>Cuts the selected text and copies it to the clipboard.\</div\> \</div\> \<div\> \<div\>\<strong\>Ctrl \+ V or Shift \+ Insert\</strong\>\</div\> \<div\>Pastes the text from the clipboard to the cursor position.\</div\> \</div\> \<div\> \<div\>\<strong\>Page Up\</strong\>\<br\>\<strong\>Page Down\</strong\>\</div\> \<div\>If the suggestion list is opened, the highlight is moved up or down by page size. The input is updated accordingly.\</div\> \</div\> \<div\> \<div\>\<strong\>Home\</strong\>\<br\>\<strong\>End\</strong\>\</div\> \<div\>If the suggestion list is opened, the first or last item is highlighted and the input is updated accordingly.\</div\> \</div\> \<div\> \<div\>\<strong\>Up Arrow\</strong\>\<br\>\<strong\>Down Arrow\</strong\>\</div\> \<div\>Highlights the previous/next matching item in the suggestion list and updates the input accordingly.\</div\> \</div\> \<div\> \<div\>\<strong\>Enter/Return\</strong\>\</div\> \<div\>Selects the current item and closes the suggestions list.\</div\> \</div\> \<div\> \<div\>\<strong\>Ctrl \+ Alt \+ F8\</strong\>\</div\> \<div\> \<p\>\<strong\>Ctrl \+ Alt \+ F8\</strong\>\<br\>Focuses the first link in a value state message or header with links, whether in a popup or header when suggestions are present. In case of suggestions popover, if the focus is on a suggestion item, it moves to the first link in the value state header.\<br\>\<strong\>Tab\</strong\>\<br\>If the focus is on the first link after using Ctrl \+ Alt \+ F8 and there are more links in the value state message, it moves to the next link in the value state message or header.\</p\> \<p\>If the focus is on the first link after using Ctrl \+ Alt \+ F8 and there are no more links in the value state message, it closes the popup message or suggestion popover, and moves to the next element in the tab chain.\</p\> \<p\>\<strong\>Shift \+ Tab\</strong\>\<br\>If the focus is on the first link in the value state message, it returns to the input.\</p\> \<p\>If the focus is on the second, third and so on link in the value state message, it moves to the previous link.\</p\> \<p\>\<strong\>Down Arrow\</strong\>\<br\>If the focus is on a link in the value state header and there are input suggestions, it moves to a suggestion item.\</p\> \</div\> \</div\>

<a id="usage-screen-reader-support"></a>

### Screen reader support

For additional details on screen reader support and Accessible Rich Internet Applications (ARIA), see [UI5 Screen Reader Support](https://ui5.sap.com/#/topic/33fae3482358438e93daea5232527093) and [WAI-ARIA Authoring](https://www.w3.org/TR/wai-aria-1.2/).

<a id="usage-content"></a>

## Content

This section outlines the guidelines for crafting effective and consistent content within the input component, ensuring clarity, accessibility, and a seamless user experience.

<a id="usage-input-with-clear-icon"></a>

### Input with Clear icon

A *Clear* icon can be added to the input field. It will appear as soon as the input field has a value. Clicking the *Clear* icon removes the value from the field. If used, make sure that the input field is wide enough to show the *Clear* icon in addition to the value.

**A:** The component is enabled and displays its regular state, including the typed text.

**B:** Positioning the pointer on the *Clear* icon changes the state to hover to both icon and input field.

**C:** Clicking on the *Clear* icon changes the state to active and removes the content from the input field.

**D:** Input field with removed content and in active state.

![Input field with a Clear icon illustrating interaction states: default with value (A), hover on the Clear icon (B), active click clearing the value (C) and empty input state (D)](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/input-field/media_1d00d9fc21312c3fdd9a15b6ce00ac1ef8950c36b.png?width=750&format=png&optimize=medium)

Input with “Clear” icon

A *Clear* icon can also be displayed if the input is of the type “input with value help”. In this case, the *Clear* icon appears to the left of the value help icon in left-to-right (LTR) languages.

![Input field with right-aligned Clear and value help icons](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/input-field/media_1c58fe83ceb59eaf3629125c0e01b042bcf851459.png?width=750&format=png&optimize=medium)

Input with “Clear” icon and value help icon

<a id="usage-data-entry"></a>

### Data entry

The input component supports six types of entered data: text (default), numbers, email, URL, telephone number, and password. For more information, see the [sample input types](https://ui5.sap.com/#/sample/sap.m.sample.InputTypes/preview). Each type is optimized for its intended content and adjusts the keyboard layout on mobile devices to match the expected input format.

**Note**: The entered data is not automatically validated. Applications must handle validation and display error messages or feedback separately.

**A. Text (default):** Supports letters, used for general text entry.

**B. Number:** Supports numbers, used for general entry.

**C. Email**: Optimized for entering email addresses, displaying a keyboard with the “@” symbol on mobile devices.

**D. URL**: Designed for web addresses, showing a keyboard with quick access to “/” and “.com” keys on mobile devices.

**E. Telephone number:** Supports numbers and some special symbols (#\*\+). An appropriate keyboard layout is shown on touch devices.

**F. Password**: Masks the entered characters for secure password input.

![Input data entry types showing Text, Number, Email, URL, Telephone placeholders each input and asterisks in the Password field](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/input-field/media_138bc00990322ddd05a30576c375883dc6f4fbe71.png?width=750&format=png&optimize=medium)

Input data entry types

<a id="usage-required-input"></a>

### Required input

To indicate that a particular field is mandatory and requires user input, set the “Required” indicator for its label, which displays an asterisk (\*) next to the label.

If no value is provided, the input receives a negative state to also indicate that a value is required.

![Required input field with a red asterisk after the “Name” label and a “Typed Text” placeholder](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/input-field/media_1067f5c476c9d87bceeef8430ec5b280b22b292bf.png?width=750&format=png&optimize=medium)

Required input field

<a id="usage-placeholder"></a>

### Placeholder

The placeholder provides a short hint to help users enter valid data.

Avoid using placeholders instead of labels, because placeholder text disappears when users enter data and no longer indicates the field’s purpose.

For more information on how to write placeholder text, see [UI Text Guidelines for SAP Fiori Apps](../foundations/writing-and-wording/ux-writing/ui-text-guidelines-for-sap-fiori.md#page-input-field).

![Input field with an email placeholder "name@example.com"](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/input-field/media_1e9bba476519dbc08e4a591776184520b17d26601.png?width=750&format=png&optimize=medium)

Placeholder

<a id="usage-text-alignment"></a>

### Text alignment

The input field supports six text alignment options ([API](https://ui5.sap.com/#/api/sap.ui.core.TextAlign)): initial, begin, center, end, left, and right.

- **Initial** (default): Uses the browser’s default alignment.
- **Begin:** Aligns text to the beginning of the field based on the reading direction (left in left-to-right languages, right in right-to-left languages).
- **Center:** Use sparingly, only when center alignment improves visual balance (for example, short codes or isolated labels).
- **End:** Aligns text to the end of the field based on the reading direction (right in left-to-right languages, left in right-to-left languages).
- **Left:** Use for text-based input types such as phone numbers, URLs, passwords, and email addresses, where left alignment remains standard regardless of language direction.
- **Right:** Use for numeric input such as amounts or decimal values, where users need to compare or add numbers easily.

![Three input field text-alignment variants – Left, Center, and Right – with the text “Argentina” positioned accordingly](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/input-field/media_187aa6deaa4d63f7efde0d0eb9ff09694b59a4301.png?width=750&format=png&optimize=medium)

Input field text alignments

<a id="usage-localization"></a>

### Localization

The input component supports both left-to-right (LTR) and right-to-left (RTL) reading directions.

![Input field in left-to-right (LTR) mode with a left aligned placeholder](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/input-field/media_16c1d159cfb5cfb8e0847271bcc4eb6f06aca41f6.png?width=750&format=png&optimize=medium)

Input in left-to-right mode

![Input field in right-to-left (RTL) mode with a right-aligned placeholder](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/input-field/media_1f8485a60bf27e5ce4c462f480f17876367d4fe85.png?width=750&format=png&optimize=medium)

Input in right-to-left mode

<a id="usage-features"></a>

## Features

<a id="usage-suggestions-and-autocomplete"></a>

### Suggestions and autocomplete

The suggestions list and autocomplete features help users quickly scan and select relevant terms or values. Suggestions appear below the input field as soon as the user starts typing. The position of the suggestion box depends on the space available below the component. If there is not enough space, the suggestion box is shown above the component. By default, the suggestion box matches the width of the input field.\
\
Autocomplete completes the first suggestion that starts with the entered characters. Depending on the list ordering, this may not be the top item shown.

The input component supports three suggestion types: single, two-value, and tabular (which is specific to SAPUI5).

warning

The typeahead input feature is not available on Android devices.

guideline

If you use custom suggestions with additional information, you must ensure that these are accessible to screen reader users. This can be achieved by using an [invisible message](invisible-message.md#page-top). Do not include interactive elements in custom suggestions.

<a id="usage-single-value-suggestion"></a>

#### Single-value suggestion

The single-value suggestion displays a list of suggestions where each option contains only one value (such as a name or an ID), aligned to the left.

Use this feature when a single attribute is sufficient for users to find and select an item.

![Single value suggestion feature showing a “Notebook Basic 15” entry and a list of three Notebook Basic matching options below – 15, 17 and 19](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/input-field/media_1dad3c30472bbf9b1060bda07ad0f3b1d1588fe8b.png?width=750&format=png&optimize=medium)

Single-value suggestion feature

<a id="usage-two-value-suggestion"></a>

#### Two-value suggestion

The two-value suggestion displays a list of suggestions where each option shows two attributes (such as a name and an ID) instead of just one. The primary value is left-aligned, while the secondary value is right-aligned.

Use this feature when users need both attributes to identify and select the correct item.

![Autocomplete input with two-part value suggestions, showing the primary value “Notebook Basic” left-aligned and the secondary value “laptop” right-aligned in a popover below the input field](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/input-field/media_143f8c8916be06e78c60522f501a29138209be776.png?width=750&format=png&optimize=medium)

Two-value suggestion feature

<a id="usage-tabular-suggestions-badge-info-large-_-sapui5-only"></a>

#### Tabular suggestions :badge, info, large, \_, SAPUI5 only:

Suggestions can be displayed in a table layout, with each row representing a suggestion and the columns visualizing different attributes. Use the tabular autocomplete feature if you need to display more than two attributes. We recommend using a maximum of 4 columns. Focus on columns that are really relevant for the use case.

If there are too many columns for the available space, the width of the columns shrinks. Alternatively, you can enable the responsive behavior of the table to achieve appropriate responsive behavior for sizes S and M. For more information, see the article on the [responsive table](responsive-table.md#page-top).

![Autocomplete input with a tabular suggestion list displayed in a popover below the input field, showing product name, product ID, supplier name and price for matching items such as “Flat Watch HD32”](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/input-field/media_144bf4fc8655ae068f62d8c9a3bf0ebb8deef4487.png?width=750&format=png&optimize=medium)

Tabular autocomplete, suggestion box wider than the input field

А *Show All Items* button can be shown at the end of the suggestion result list. Because the number of results is limited, this option helps the user find the relevant item via an alternative dialog, such as:

- [Select dialog](select-dialog.md#page-top) (simple)
- [Value help dialog](value-help-dialog.md#page-top) (complex)

The width of the columns is distributed equally by default. To avoid truncation, accurately estimate the primary attribute length and set a minimum width for this column.

The column headers remain in place when the user scrolls through the suggestion list.

<a id="usage-grouping"></a>

#### Grouping

You can group the items in a suggestion list by a specific attribute and separate each group visually with a group header. This feature is also available for tabular suggestion lists.

The group headers are not interactive.

![Autocomplete input with a tabular suggestion list displayed in a popover that is wider than the input field, showing product name, product ID, supplier, and price for items like “Flat Watch” and “Curved Watch”](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/input-field/media_1572144b414569c9a5ce7fbccfa14c37f590d1e4c.png?width=750&format=png&optimize=medium)

Input with grouped tabular suggestions

<a id="usage-key-and-value-text-format-badge-info-large-_-sapui5-only"></a>

#### Key and value text format :badge, info, large, \_, SAPUI5 only:

For some use cases, the permitted input values are key-value pairs. Suggestions and autocomplete functions operate for both the key and the value. The display format in the input field can be configured as follows:

- Key
- KeyValue
- Value (default)
- ValueKey

Key-value pairs can use various suggestion visualizations, including single-value suggestions, two-value suggestions, and tabular suggestions.

![Key and value text format feature showing Key, KeyValue, Value and ValueKey options](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/input-field/media_10d3cd09270b52742409a138f0bdf9301db132e10.png?width=750&format=png&optimize=medium)

Key and value text format feature

<a id="usage-width"></a>

### Width

The width of the input field is set to 100% by default. Input fields are usually used in [forms](form.md#page-top), where the width is determined by the form element or container that the input field is embedded in. Instead of defining a fixed width, we recommend working with proper layout containers, like the form, simple form, and responsive grid layout, and with the layout data property, where the width is defined by the 12-column approach.

![Three input fields with varying text lengths and values – 144; Argentina; Flat Watch HD32, 64GB, silver – showing how input width is determined by the form or layout container rather than a fixed width](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/input-field/media_19d1e74f6c1d2011825af01fd3b61631d4dd1a598.png?width=750&format=png&optimize=medium)

Input width

<a id="usage-value-help"></a>

### Value help

Enable value help to let users choose the correct value from a dataset. To give a better indication of the type of data that can be selected, you can exchange the value help icon. Once the value help option is enabled, the click event can be registered and one of the following displayed:

- [Value help dialog](value-help-dialog.md#page-top) (complex)
- [Select dialog](select-dialog.md#page-top) (simple)
- [Custom dialog](dialog.md#page-top)

Use this option in combination with the autocomplete suggestion feature. The value help dialog should tell users what values have already been entered into an input field.

![Input field with value help icon on the right side and EUR currency placeholder on the left](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/input-field/media_12426006359d428e48a7065de5b109104831afe88.png?width=750&format=png&optimize=medium)

Input field with value help icon

<a id="usage-framework-comparison"></a>

## Framework Comparison

Some behaviors differ between frameworks due to implementation specifics. The table below summarizes the differences between SAPUI5 and SAP Web Components and lists the framework-specific patterns.

\<div\> \<div\>Feature\</div\> \<div\>SAPUI5\</div\> \<div\>SAP Web Components\</div\> \</div\> \<div\> \<div\>The input component can act as a search field for conducting free-text searches, or it can be used to filter information within datasets. For more information, see the \<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Finput-field%2F%23input-as-a-search"\>Input as a search\</a\> section.\</div\> \<div\>Not available\</div\> \<div\>Available\</div\> \</div\> \<div\> \<div\>The suggestion trigger can be defined how many characters need to be typed to trigger the auto completion and suggestion list to open. For more information, see the \<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Finput-field%2F%23defining-characters-for-triggering-suggestions"\>Defining characters for triggering suggestions\</a\> section.\</div\> \<div\>Available\</div\> \<div\>Not available\</div\> \</div\> \<div\> \<div\>For some use cases, the permitted input values are key-value pairs. Suggestions and autocomplete functions operate for both the key and the value. For more information, see the \<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Finput-field%2F%23key-and-value-text-format"\>Key and value text format\</a\> section.\</div\> \<div\>Available\</div\> \<div\>Not available\</div\> \</div\> \<div\> \<div\>The tabular suggestions feature displays the values in a table layout. For more information, see the \<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Finput-field%2F%23tabular-suggestions"\>Tabular suggestions\</a\> section.\</div\> \<div\>Available\</div\> \<div\>Not available\</div\> \</div\>

<a id="usage-related-links"></a>

## Related Links

<a id="usage-guidelines-1"></a>

#### Guidelines

**Components**\
[Select Dialog](select-dialog.md#page-top)\
[Value Help Dialog](value-help-dialog.md#page-top)\
[Combo Box](combo-box.md#page-top)\
[Select](select.md#page-top)\
[Multi-Input Field](multiinput.md#page-top)\
[Date Range](date-range-selection.md#page-top)\
[Date/Time Picker](datetime-picker.md#page-top)\
[Multi-Combo Box](multi-combobox.md#page-top)\
[Dialog](dialog.md#page-top)\
[How To Use SemanticColors](https://www.sap.com/design-system/fiori-design-web/foundations/visual/how-to-use-semantic-colors)

<a id="usage-implementation-1"></a>

#### Implementation

**SAPUI5**\
[Input Field](https://ui5.sap.com/#/entity/sap.m.Input) (samples)\
[Input Field](https://ui5.sap.com/#/api/sap.m.Input) (API reference)

**SAP Web Components**\
[Input Field](https://ui5.github.io/webcomponents/components/Input/)

<a id="usage-ui-kit-figma"></a>

#### UI Kit (Figma)

[SAP Fiori for Web UI Kit](https://www.figma.com/community/file/1494295794601744471) / Input

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/input-field/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/input-field": {"": "page-top", "input": "page-top", "usage": "tab-usage", "intro": "usage-intro", "component-availability": "usage-component-availability", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "basic-input": "usage-basic-input", "input-with-label": "usage-input-with-label", "input-with-suggestions": "usage-input-with-suggestions", "input-with-value-help": "usage-input-with-value-help", "input-with-description": "usage-input-with-description", "input-as-a-search-badge-info-large-_-sap-web-components-only": "usage-input-as-a-search-badge-info-large-_-sap-web-components-only", "states": "usage-states", "component-states": "usage-component-states", "interaction-states": "usage-interaction-states", "value-states": "usage-value-states", "value-states-with-value-state-message": "usage-value-states-with-value-state-message", "focus-state": "usage-focus-state", "behavior-and-interaction": "usage-behavior-and-interaction", "activating-an-input-field": "usage-activating-an-input-field", "entering-text-using-autocomplete": "usage-entering-text-using-autocomplete", "selecting-an-item-using-list-options": "usage-selecting-an-item-using-list-options", "defining-characters-for-triggering-suggestions-badge-info-large-_-sapui5-only": "usage-defining-characters-for-triggering-suggestions-badge-info-large-_-sapui5-only", "responsiveness": "usage-responsiveness", "size-s-smartphones": "usage-size-s-smartphones", "size-m-tablets": "usage-size-m-tablets", "size-l-desktops": "usage-size-l-desktops", "accessibility": "usage-accessibility", "keyboard-navigation": "usage-keyboard-navigation", "screen-reader-support": "usage-screen-reader-support", "content": "usage-content", "input-with-clear-icon": "usage-input-with-clear-icon", "data-entry": "usage-data-entry", "required-input": "usage-required-input", "placeholder": "usage-placeholder", "text-alignment": "usage-text-alignment", "localization": "usage-localization", "features": "usage-features", "suggestions-and-autocomplete": "usage-suggestions-and-autocomplete", "single-value-suggestion": "usage-single-value-suggestion", "two-value-suggestion": "usage-two-value-suggestion", "tabular-suggestions-badge-info-large-_-sapui5-only": "usage-tabular-suggestions-badge-info-large-_-sapui5-only", "grouping": "usage-grouping", "key-and-value-text-format-badge-info-large-_-sapui5-only": "usage-key-and-value-text-format-badge-info-large-_-sapui5-only", "width": "usage-width", "value-help": "usage-value-help", "framework-comparison": "usage-framework-comparison", "related-links": "usage-related-links", "guidelines-1": "usage-guidelines-1", "implementation-1": "usage-implementation-1", "ui-kit-figma": "usage-ui-kit-figma"}, "/design-system/fiori-design-web/v1-154/ui-elements/input-field/usage": {"": "tab-usage", "intro": "usage-intro", "component-availability": "usage-component-availability", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "basic-input": "usage-basic-input", "input-with-label": "usage-input-with-label", "input-with-suggestions": "usage-input-with-suggestions", "input-with-value-help": "usage-input-with-value-help", "input-with-description": "usage-input-with-description", "input-as-a-search-badge-info-large-_-sap-web-components-only": "usage-input-as-a-search-badge-info-large-_-sap-web-components-only", "states": "usage-states", "component-states": "usage-component-states", "interaction-states": "usage-interaction-states", "value-states": "usage-value-states", "value-states-with-value-state-message": "usage-value-states-with-value-state-message", "focus-state": "usage-focus-state", "behavior-and-interaction": "usage-behavior-and-interaction", "activating-an-input-field": "usage-activating-an-input-field", "entering-text-using-autocomplete": "usage-entering-text-using-autocomplete", "selecting-an-item-using-list-options": "usage-selecting-an-item-using-list-options", "defining-characters-for-triggering-suggestions-badge-info-large-_-sapui5-only": "usage-defining-characters-for-triggering-suggestions-badge-info-large-_-sapui5-only", "responsiveness": "usage-responsiveness", "size-s-smartphones": "usage-size-s-smartphones", "size-m-tablets": "usage-size-m-tablets", "size-l-desktops": "usage-size-l-desktops", "accessibility": "usage-accessibility", "keyboard-navigation": "usage-keyboard-navigation", "screen-reader-support": "usage-screen-reader-support", "content": "usage-content", "input-with-clear-icon": "usage-input-with-clear-icon", "data-entry": "usage-data-entry", "required-input": "usage-required-input", "placeholder": "usage-placeholder", "text-alignment": "usage-text-alignment", "localization": "usage-localization", "features": "usage-features", "suggestions-and-autocomplete": "usage-suggestions-and-autocomplete", "single-value-suggestion": "usage-single-value-suggestion", "two-value-suggestion": "usage-two-value-suggestion", "tabular-suggestions-badge-info-large-_-sapui5-only": "usage-tabular-suggestions-badge-info-large-_-sapui5-only", "grouping": "usage-grouping", "key-and-value-text-format-badge-info-large-_-sapui5-only": "usage-key-and-value-text-format-badge-info-large-_-sapui5-only", "width": "usage-width", "value-help": "usage-value-help", "framework-comparison": "usage-framework-comparison", "related-links": "usage-related-links", "guidelines-1": "usage-guidelines-1", "implementation-1": "usage-implementation-1", "ui-kit-figma": "usage-ui-kit-figma"}} -->
