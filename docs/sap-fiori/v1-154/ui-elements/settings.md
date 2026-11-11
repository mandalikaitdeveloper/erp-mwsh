# Settings

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/settings)

Standard component to configure user account, appearance, language, accessibility, notifications, and more.

## Component

<a id="tab-component"></a>

[Sumber Component](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/settings/component)

<a id="component-intro"></a>

### Intro

The *Settings* dialog is a centralized configuration space where users can manage personal preferences such as account details, appearance, language and region, accessibility, and notifications. It lets users tailor their experience without leaving the current product context.

![Two-panel layout: a scrollable list of settings items on the left, content area for the selected item on the right.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/settings/media_16f5a5063c48b7d03ed6726eb859d2abaf83aebb3.png?width=750&format=png&optimize=medium)

Settings dialog

<a id="component-when-to-use"></a>

### When to Use

Use the *Settings* component when users need to access or modify settings without navigating away from the current page. For content guidelines, see the [Content Area](settings.md#tab-content-area) tab.

toptip

- Follow the standard guidelines for [User Account](settings.md#content-area-user-account), [Appearance](settings.md#content-area-appearance), [Language and Region](settings.md#content-area-language-and-region) and [Notifications](settings.md#content-area-notifications).
- Prefer implicit save.
- Avoid navigating away from settings.
- Offer a search field if there are so many items that the user needs to scroll.
- To prevent data loss, handle any unsaved changes in the product screen before opening the *Settings* dialog.

<a id="component-anatomy"></a>

### Anatomy

The *Settings* dialog includes:

1. **Header with title:** A dialog header with a fixed position.
2. **Settings item with an icon:** Represents a settings section.
3. **Fixed header with title:** A settings section header with a fixed position.
4. **Content area:** Contains swap slots and can accommodate different components. The content area is not part of the *Settings* dialog base control. The core dialog component provides structure only, leaving content to be determined by the use case or line of business. For details, see the [Content Area](settings.md#tab-content-area) tab.
5. **Dialog footer with action:** Closes the dialog.

![Callout positions: 1 – left panel title bar, 2 – a settings item in the navigation list, 3 – right panel title bar, 4 – right panel content area, 5 – dialog footer.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/settings/media_1833a6a611bccd063737f5d8f79cd080bd6ba38aa.png?width=750&format=png&optimize=medium)

Anatomy of the 'Settings' dialog

<a id="component-additional-features"></a>

#### Additional Features

**1\. Search:** Search is an optional feature that lets users search across the left menu items. Offer the search field when there are many menu items and the list requires scrolling. Avoid it when there are only a few items and no scrolling is needed.

![Callout 1 – search field at the top of the left panel, above a long scrollable list of settings items.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/settings/media_19113322ec08ce62c464dd18128636fde80a3dd1f.png?width=750&format=png&optimize=medium)

Search in the 'Settings' dialog

**2\. Tabs:** Use tabs when a settings item contains a lot of related information that can't be split into multiple sections.

**3\. Fixed settings item:** Pins the settings item to the bottom left. Use this when a settings item needs to stand out and stay fixed while the rest of the list scrolls.

![Callout 2 – tab bar at the top of the right content panel; callout 3 – fixed settings item pinned below the scrollable list at the bottom left.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/settings/media_1d39f9da61ed46b69c2d24791b75832da6f2dc233.png?width=750&format=png&optimize=medium)

Tabs for a settings item (2), fixed settings item (3)

**4\. Back button:** Use the *Back* button :icon-nav-back when users need to drill into several levels of a settings section and navigate back.

![Callout 4 – back button (left-pointing chevron) to the left of the right panel title.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/settings/media_1c122d4bd91efc02d87739858bd7b1a342d912519.png?width=750&format=png&optimize=medium)

'Back' button

<a id="component-behavior-and-interaction"></a>

### Behavior and Interaction

The dialog takes full focus, interrupting current app processing and dimming or blocking the main screen. It appears at the center of the screen.

A toast appears after the dialog closes and the settings are applied.

![Toast message reading 'Settings applied', appearing centered below the dialog.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/settings/media_15441717c07b67958ec8f50a451f9a38814ad75bb.png?width=750&format=png&optimize=medium)

Toast message after applying settings

<a id="component-search"></a>

#### Search

Search filters the existing list of menu items as the user types. This differs from "Search as you type" in that items are already displayed before the user starts typing.

![Empty search field with the full list of settings items already displayed below it.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/settings/media_17954458f24faf21fac8cab5adf304fd23dd2cc49.png?width=750&format=png&optimize=medium)

Settings dialog with search – default

Filtering begins after the user enters the first character. The filter uses a "starts with any" pattern: items are included when any word in the label starts with the typed characters. If the result list contains the currently selected item, the selected state is still shown.

![Search field containing 'P', with the list filtered to show only matching results. User Profile remains selected and highlighted. The fixed settings item remains at the bottom.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/settings/media_12bd724c77e97ebf276fbe37aaeec0c5b28f59fae.png?width=750&format=png&optimize=medium)

Settings dialog with search – search result

<a id="component-save-behavior"></a>

#### Save behavior

Implicit save is the recommended behavior for user settings, regardless of layout. The sections below describe other available approaches.

<a id="component-in-page-experience--implicit-save"></a>

##### In-page experience – implicit save

In this pattern, settings appear directly on a dedicated page in the application. Use this pattern for larger configurations or settings that require more space, structured content, or multiple sections.

Best practices:

- Apply changes immediately after user interaction.
- Use a message strip to give users instant feedback so they understand what changed.

<a id="component-in-page-experience--explicit-save"></a>

##### In-page experience – explicit save

In this pattern, settings appear on a dedicated page and changes are applied only after the user selects the *Save* action. Use this model for complex configurations where users may modify multiple settings before committing their changes.

Best practices:

- Provide persistent *Save* and *Cancel* actions using a floating footer.
- Prevent navigation away from the page without confirming unsaved changes.

<a id="component-dialog-experience--implicit-save"></a>

##### Dialog experience – implicit save

In this pattern, settings are presented in a modal dialog and changes are applied automatically when the user modifies a setting. Use this approach for quick configuration tasks that don't require an explicit save action.

Best practices:

- Apply changes immediately after the user modifies the setting.
- If the change triggers a system action (for example, a page reload), inform the user before applying it.

<a id="component-dialog-experience--explicit-save"></a>

##### Dialog experience – explicit save

In this pattern, settings are presented in a modal dialog and changes are applied only after the user selects the *Save* action in the dialog footer. This approach is suitable when the dialog contains multiple settings that users should review before applying the changes.

Best practices:

- Provide *Save* and *Cancel* actions in the dialog footer.
- Apply changes only after the user selects *Save*.
- Clearly indicate when the dialog has unsaved changes and use in-field validations where required (dirty state).
- Discard changes when the user selects *Cancel* or closes the dialog.

<a id="component-navigating-away-from-settings"></a>

#### Navigating away from "Settings"

Sometimes a setting requires users to leave the current *Settings* dialog or page to complete additional configuration elsewhere in the product.

Best practices:

- Avoid navigating away from settings whenever possible. Settings dialogs are designed for quick, focused configuration within the current context.
- Navigate away from settings only when the configuration requires complex workflows, large forms, or specialized management screens that can't be accommodated within the settings experience.
- Clearly communicate when a setting will take users to another location in the application.
- Clearly communicate if navigating away could result in data loss.
- Provide a clear navigation affordance (for example, a link or navigation indicator) so users understand that additional configuration exists elsewhere.

<a id="component-unsaved-changes-in-the-product-screen"></a>

#### Unsaved changes in the product screen

Before opening the *Settings* dialog, handle any unsaved changes in the product screen. This prevents data loss.

If the product screen still has unsaved changes when settings are saved, show a confirmation dialog to warn the user that these changes will be lost.

<a id="component-responsiveness"></a>

### Responsiveness

The *Settings* dialog behaves differently on a smartphone than on a tablet or desktop.

<a id="component-size-s"></a>

#### Size S

On size S (320px), the dialog can be stretched to fill the screen or used as a standard dialog. To enable full-screen mode, set the stretch property to true (the default is false).

We recommend using the dialog in full-screen mode to help users focus on the content. This applies to both portrait and landscape orientations. Note that the height of the dialog may increase automatically if the text size is significantly increased.

![wo mobile screens connected by an arrow: the left shows the settings item list in a standard dialog; the right shows the content area for the selected item, with a back button to return to the list.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/settings/media_1ba0d6a0566b38f48d56b228f9c07b5f9ba53e950.png?width=750&format=png&optimize=medium)

Size S (mobile) – 320px

<a id="component-size-m"></a>

#### Size M

If the content height exceeds the screen height, users can scroll through the content area.

- Minimum width: 80% of the screen size
- Minimum height: 88% of the screen size

![Two tablet screens connected by an arrow: the left shows the settings item list in a dialog; the right shows the content area for the selected item, with a back button to return to the list.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/settings/media_15f2c8aafc565a5666f5823f8265d013b22ccad49.png?width=750&format=png&optimize=medium)

Size M – 600px

<a id="component-size-l--xl--xxl"></a>

#### Size L / XL / XXL

The following values apply for sizes L (1024–1439px), XL (1440–1919px), and XXL (≥ 1920px):

- Minimum width: 960px
- Maximum width: 960px
- Minimum height: 680px or 88% of the screen size
- Maximum height: 680px

If the content height exceeds the screen height, users can scroll through the content area.

![Settings dialog at larger breakpoints displaying both panels simultaneously: navigation list on the left and content area on the right.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/settings/media_16f5a5063c48b7d03ed6726eb859d2abaf83aebb3.png?width=750&format=png&optimize=medium)

Sizes L, XL, and XXL

<a id="component-accessibility"></a>

### Accessibility

SAP follows international standards, such as WCAG and WAI-ARIA, and strives to make our business solutions accessible and inclusive.

For more information, see [Accessibility in SAP Fiori](https://www.sap.com/design-system/fiori-design-web/discover/sap-design-system/product-standards/accessibility-in-sap-fiori) and the [Accessibility Design Tools Handbook](https://www.sap.com/documents/2023/11/bc210d8b-977e-0010-bca6-c68f7e60039b.html).

<a id="component-keyboard-navigation"></a>

#### Keyboard navigation

The following keyboard combinations are supported by the settings component.

Note: On Mac, use Command (⌘) in place of Ctrl.

| Key combination | What it does |
| --- | --- |
| **Tab** | Forward navigation between controls. |
| **Shift \+ Tab** | Backward navigation. |
| **Alt \+ Left Arrow** **Ctrl \+ Right Arrow** | Move back inside settings section if the *Back* navigation is used. |
| **Up Arrow Left Arrow** | If the focus is on an item, move the focus to the previous item. If selection follows focus, also move the selection accordingly.  If the focus is on the first item, do nothing. |
| **Down Arrow Right Arrow** | If the focus is on an item, move the focus to the next item. If selection follows focus, also move the selection accordingly  If the focus is on the last item, do nothing. |
| **F6** | Forward navigation: Move the focus to the first control of the next group. |
| **Shift \+ F6** | Backward navigation: Move the focus to the first control of the previous group. |
| **Esc** | Closes element / reverts changes.  Close the (current level of the) context menu. Sets the focus back to the element from which the context menu was opened. |
| **Enter / Space** | Triggers focused action.   - **Space** is the equivalent for left mouse click. - **Enter** is the equivalent for double-click. |
| **Shift \+ F10** | Universal key combination to access the context menu of the focused UI element. |
| **Tab \+ M** | Mobile devices: Opens the context menu of the focused UI element. |
| **F4** | Open/close the value help. |
| **F1** | Opens the help system and displays information for the currently focused UI element. |
| **Shift \+ F1** | Display direct help (dialog-based help, on-screen-help, tooltips) |
| **Ctrl \+ F1** | Open help and display application help content. |
| **Shift \+ Ctrl \+ F** | Trigger global search. |

<a id="component-screen-reader-support"></a>

#### Screen reader support

For additional details on screen reader support and Accessible Rich Internet Applications (ARIA), see [SAPUI5 Screen Reader Support](https://ui5.sap.com/#/topic/33fae3482358438e93daea5232527093) and [WAI-ARIA Authoring](https://www.w3.org/TR/wai-aria-1.2/).

<a id="component-related-links"></a>

### Related Links

<a id="component-guidelines-1"></a>

##### Guidelines

- [User Menu](user-menu.md#page-top)

<a id="component-implementation-1"></a>

##### Implementation

- [SAP Web Components](https://ui5.github.io/webcomponents/components/fiori/UserSettingsDialog/)

## Content Area

<a id="tab-content-area"></a>

[Sumber Content Area](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/settings/content-area)

<a id="content-area-intro"></a>

### Intro

This tab describes the standard settings sections that can appear in the content area of the Settings dialog (User Account, Appearance, Language and Region, and Notifications), along with content guidelines for all setting items.

For guidance on the dialog itself, including its anatomy, usage, behavior, and responsiveness, see the [Component](settings.md#tab-component) tab.

<a id="content-area-user-account"></a>

### User Account

*User Account* is a standard settings item that contains user profile information.

1. **User avatar:**  Displays the profile picture. If no picture is available, the avatar shows user initials. Editing the avatar is optional.
2. **Title:** Shows the first and last name of the signed-in user.
3. **Subtitle 1:** Shows the unique identifier of the signed-in user, such as an email address or username.
4. **Subtitle 2:**  Can display additional details about the user, such as their job role or position.
5. **"Manage Account" button:** If the user profile is managed outside the product as a central profile, this button navigates the user to the appropriate experience. Don't display this button if no central profile is available.
6. **Content area:** The dynamic configuration space where settings related to the user account can be displayed. It can contain form elements, dropdowns, and informational messages relevant to user accounts.

![Callout positions: 1 – circular avatar with an edit button overlay, at the top of the content panel; 2 – full name below; 3 – email address; 4 – job role; 5 – Manage Account button; 6 – content area below all user details.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/settings/media_182a4354a59c221c58bca6ee56837233b79baf0c2.png?width=750&format=png&optimize=medium)

User account – anatomy

<a id="content-area-appearance"></a>

### Appearance

Appearance is a standard settings item where users can select a theme.

1. **Content area:**  Additional settings related to appearance can be placed in the content area. For example, *Optimize for Touch Input*.
2. **Group header:** A UI section header that groups themes clearly.
3. **List items:** A selectable list item representing an individual theme option. Each theme list item may contain:

   - Theme Image (optional)
   - Theme name (mandatory)
4. **Selected theme**

![Two-part image. Top: anatomy diagram with callout positions: 1 – content area at the top of the right panel; 2 – 'Themes' group header; 3 – 'Horizon' sub-group label; 4 – selected theme list item. Bottom: example showing the content area populated with an 'Optimize for Touch Input' toggle and description, followed by the themes list.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/settings/media_15ff76448383731b8adf46a5757b63cf0f7bc0454.png?width=750&format=png&optimize=medium)

Appearance \- anatomy

<a id="content-area-language-and-region"></a>

### Language and Region

Language and Region is a standard settings item for configuring display language and regional preferences.

1. **Information message strip:** Informs the user about display language behavior.
2. **Individual settings:** Select fields, each offering standard options for configuring display language, region, date format, time format, time zone, currency, and number format.

![Callout positions: 1 – information strip reading 'Close to apply your chosen language – the page will reload', at the top of the content panel; 2 – group of select fields for the individual settings, below the information strip.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/settings/media_12c181085366a7c502aa0bbf8bbf432ed99190a10.png?width=750&format=png&optimize=medium)

Language and Region – anatomy

<a id="content-area-notifications"></a>

### Notifications

Notifications is a standard settings item for managing notification preferences.

1. **Informational message strip:** Displays system-level constraints at the top of the content area (for example, when certain settings are managed by the organization), and may include an optional link for additional information.
2. **Master toggle:** A primary switch that enables or disables notifications globally. When disabled, the list is replaced by an empty state.
3. **Master banner toggle:** A primary switch that enables or disables banner alert notifications.
4. **Notification group title:** A section header that groups related notification types.
5. **Notification type item:** An individual notification setting represented as a list item. Each item should include:

   - A descriptive label
   - A toggle component to enable or disable the notification type
   - A navigation indicator if additional configuration is available

![Callout positions: 1 – information strip reading 'Some settings are managed by your organization. Learn More'; 2 – 'Allow Notifications' master toggle; 3 – 'Allow Banner Alerts' master toggle below it; 4 – notification group title; 5 – individual notification type item with toggle and navigation indicator.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/settings/media_1a2e94a6ced3d115346c2cb665d9e48e9fae860c2.png?width=750&format=png&optimize=medium)

Notifications – anatomy

<a id="content-area-notification-type-drill-down-screen"></a>

#### Notification type drill-down screen

1. **Header:** A contextual header indicating the selected notification type, with a back navigation button to return to the previous screen.
2. **Description:** A short explanatory text describing the purpose and scope of the selected notification type.
3. **Notification preferences:** A section header that organizes the available notification delivery channels and the notification frequency.

   - **Notifications panel:** Delivery through the central notifications panel
   - **Banner alerts:** Delivery as a fly-in banner
   - **Push notifications:** Delivery to mobile devices
   - **Email:** Delivery by email

![Callout positions: 1 – header with back button at the top of the content panel; 2 – description text below the header; 3 – bracket spanning the notification preferences section, which includes toggles for each delivery channel and a Frequency dropdown at the bottom.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/settings/media_14c7e476c4846fde3749c67804669b98845aba12f.png?width=750&format=png&optimize=medium)

Notification type – anatomy

<a id="content-area-content-guidelines"></a>

### Content Guidelines

<a id="content-area-general-content-guidelines"></a>

#### General content guidelines

- Use the voice of an approachable expert.
- Use a supportive and transparent tone.
- Keep CTA labels, dialog headings, and page headings in title case.

<a id="content-area-setting-descriptions"></a>

#### Setting descriptions

- Lead with a verb and write in active voice.
- Keep sentences short and specific to the settings component they describe.
- Include what happens when a setting is enabled or disabled.

Do

"Increase the size and spacing of components to allow you to interact with them more easily using your fingertips."

Don't

"This feature allows you to increase the size and spacing of components to allow you to interact with them more easily using your fingertips."

<a id="content-area-feature-labels"></a>

#### Feature labels

- Write labels in noun form (for example, *Date Format*, *Display Language*), not in verb form (for example, *Change Date Format*, *Change Display Language*).
- Be mindful of space and keep labels concise.
- Use universal terms. Use the [SAP Terminology Database](https://www.sapterm.com/sap/bc/webdynpro/sap/sterm_webaccess), also known as SAPterm.

<a id="content-area-toggle-button-labels"></a>

#### Toggle button labels

- Describe the feature in its ON state. For example, *Change background color*.
- Write toggle text in sentence case.
- Avoid negative words and call out the defaults, if applicable.
- For settings with irrecoverable consequences, clearly call out the impact of disabling or enabling the feature.
- Include a confirmation dialog to make sure the user understands the consequences.
- Explain why a component is disabled and how to meet prerequisites.

<a id="content-area-discoverability-and-help"></a>

#### Discoverability and help

- Use tooltips for icon labels.
- Provide on-screen descriptions for essential context that users must read.

<a id="content-area-confirmation-dialogs"></a>

#### Confirmation dialogs

- Front-load the message with the most important information.
- Don't phrase confirmation messages in a way that questions user decisions. For example, "Are you sure you want to..."

<a id="content-area-toast-messages"></a>

#### Toast messages

- Write in active voice and in a conversational tone.
- Front-load the message with the most important information.

<a id="content-area-writing-for-accessibility"></a>

#### Writing for accessibility

- Associate labels with components and keep labels visible. Don't rely only on placeholder text.
- Don't convey meaning with color alone. Ensure contrast and clear focus order.
- Ensure copy supports screen readers (concise, meaningful labels, ARIA descriptions for helper text).
- Write alternative text for icons and toggle states ("On/Off").

<a id="content-area-localization"></a>

#### Localization

- Avoid idioms and cultural references. Prefer simple, translatable phrasing.
- Externalize strings and anticipate length expansion. Avoid hard line breaks in copy.
- Use standard formats for dates and numbers.

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/settings/component /design-system/fiori-design-web/v1-154/ui-elements/settings/content-area -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/settings": {"": "page-top", "settings": "page-top", "component": "tab-component", "intro": "component-intro", "when-to-use": "component-when-to-use", "anatomy": "component-anatomy", "additional-features": "component-additional-features", "behavior-and-interaction": "component-behavior-and-interaction", "search": "component-search", "save-behavior": "component-save-behavior", "in-page-experience--implicit-save": "component-in-page-experience--implicit-save", "in-page-experience--explicit-save": "component-in-page-experience--explicit-save", "dialog-experience--implicit-save": "component-dialog-experience--implicit-save", "dialog-experience--explicit-save": "component-dialog-experience--explicit-save", "navigating-away-from-settings": "component-navigating-away-from-settings", "unsaved-changes-in-the-product-screen": "component-unsaved-changes-in-the-product-screen", "responsiveness": "component-responsiveness", "size-s": "component-size-s", "size-m": "component-size-m", "size-l--xl--xxl": "component-size-l--xl--xxl", "accessibility": "component-accessibility", "keyboard-navigation": "component-keyboard-navigation", "screen-reader-support": "component-screen-reader-support", "related-links": "component-related-links", "guidelines-1": "component-guidelines-1", "implementation-1": "component-implementation-1", "content-area": "tab-content-area", "user-account": "content-area-user-account", "appearance": "content-area-appearance", "language-and-region": "content-area-language-and-region", "notifications": "content-area-notifications", "notification-type-drill-down-screen": "content-area-notification-type-drill-down-screen", "content-guidelines": "content-area-content-guidelines", "general-content-guidelines": "content-area-general-content-guidelines", "setting-descriptions": "content-area-setting-descriptions", "feature-labels": "content-area-feature-labels", "toggle-button-labels": "content-area-toggle-button-labels", "discoverability-and-help": "content-area-discoverability-and-help", "confirmation-dialogs": "content-area-confirmation-dialogs", "toast-messages": "content-area-toast-messages", "writing-for-accessibility": "content-area-writing-for-accessibility", "localization": "content-area-localization"}, "/design-system/fiori-design-web/v1-154/ui-elements/settings/component": {"": "tab-component", "intro": "component-intro", "when-to-use": "component-when-to-use", "anatomy": "component-anatomy", "additional-features": "component-additional-features", "behavior-and-interaction": "component-behavior-and-interaction", "search": "component-search", "save-behavior": "component-save-behavior", "in-page-experience--implicit-save": "component-in-page-experience--implicit-save", "in-page-experience--explicit-save": "component-in-page-experience--explicit-save", "dialog-experience--implicit-save": "component-dialog-experience--implicit-save", "dialog-experience--explicit-save": "component-dialog-experience--explicit-save", "navigating-away-from-settings": "component-navigating-away-from-settings", "unsaved-changes-in-the-product-screen": "component-unsaved-changes-in-the-product-screen", "responsiveness": "component-responsiveness", "size-s": "component-size-s", "size-m": "component-size-m", "size-l--xl--xxl": "component-size-l--xl--xxl", "accessibility": "component-accessibility", "keyboard-navigation": "component-keyboard-navigation", "screen-reader-support": "component-screen-reader-support", "related-links": "component-related-links", "guidelines-1": "component-guidelines-1", "implementation-1": "component-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/settings/content-area": {"": "tab-content-area", "intro": "content-area-intro", "user-account": "content-area-user-account", "appearance": "content-area-appearance", "language-and-region": "content-area-language-and-region", "notifications": "content-area-notifications", "notification-type-drill-down-screen": "content-area-notification-type-drill-down-screen", "content-guidelines": "content-area-content-guidelines", "general-content-guidelines": "content-area-general-content-guidelines", "setting-descriptions": "content-area-setting-descriptions", "feature-labels": "content-area-feature-labels", "toggle-button-labels": "content-area-toggle-button-labels", "discoverability-and-help": "content-area-discoverability-and-help", "confirmation-dialogs": "content-area-confirmation-dialogs", "toast-messages": "content-area-toast-messages", "writing-for-accessibility": "content-area-writing-for-accessibility", "localization": "content-area-localization"}} -->
