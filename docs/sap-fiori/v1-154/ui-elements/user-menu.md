# User Menu

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/user-menu)

The user menu provides access to user-specific settings and information. It is accessed by clicking on the user profile icon within the shell bar, represented by an avatar.

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/user-menu/usage)

<a id="usage-intro"></a>

## Intro

The user menu provides access to user-specific settings and information. It is accessed by clicking on the user profile icon within the shell bar, represented by an avatar.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/user-menu/media_1bc58cbd1e71d95e88ec4d71712156e6c1baf7892.png?width=750&format=png&optimize=medium)

User menu

<a id="usage-anatomy"></a>

## Anatomy

The user menu popover comprises of the following SAP Web Components:

1. **Popover:** Holds all the content of the user menu. The popover represents the user currently signed in and contains the following information:
2. **Avatar:** A prominent visual element with the user's profile picture.

   1. If no profile picture is available, the avatar displays the user's initials. If the user is not signed in, an icon is displayed.
   2. By default, the avatar is non-interactive, but can be configured to be interactive.
   3. The edit badge is rendered only when the avatar is configured as interactive.
3. **Title:** A UI element that displays the user's first and last name.
4. **Subtitle 1:** Shows the unique identifier of the signed-in user, such as an email address or username.
5. **Subtitle 2:** Can display additional details about the user, such as their job role or position.
6. **Additional information:** An extra line intended to present supplementary details. This information is not displayed within the Accounts panel.
7. **Header content area:** An optional generic container that accepts any content component. A typical use case is a message strip for contextual notifications, though the container is intentionally generic to remain future-proof. When empty, it collapses and takes up no space.
8. **"Manage Account" button:** If the product's user profile is managed outside the product itself as a central profile, this button navigates the user to the appropriate experience. Don’t display this button if no central profile is available.
9. **Panel:** If the product supports multiple accounts, this panel lists other accounts the user can sign into.
10. **User menu items:** Displays list items that provide access to standard options, such as *Settings*, *Legal Information*, or *About*. If necessary, you can also include product-specific options that are related to the user.
11. **Submenu:** If necessary, you can add a second-level menu.
12. **"Sign Out":** Procedure to exit the product in a secure manner.
13. **"Manage Accounts" icon button:** Links to the experience where accounts can be managed.

![Anatomy of user menu](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/user-menu/media_1181f2f1d70c744e293e2ac35b1ccb188fd45574b.png?width=750&format=png&optimize=medium)

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

<a id="usage-scrolling"></a>

### Scrolling

When scrolling, the title snaps into place at the top.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/user-menu/media_16e9a15adaa4f2fcfaf163de2a7d86e6166f9d2e7.png?width=750&format=png&optimize=medium)

<a id="usage-avatar-interaction-modes"></a>

### Avatar interaction modes

- **Non-interactive mode (default):** The avatar is purely informational. It has no edit badge, no click affordance, and isn't in the keyboard tab order. Screen readers announce it as an image.
- **Interactive (optional):** The avatar is actionable (for example, to edit a profile picture). An edit badge is shown on the bottom right. Screen readers announce it as a button.

![The interactive modes of the Avatar](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/user-menu/media_1e4103e0c128cf8719b4766598f78309a60871f44.png?width=750&format=png&optimize=medium)

<a id="usage-account-switch"></a>

### Account switch

Selecting another account under *Other Accounts* signs the user into the selected account and switches the view from the original account to the new one.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/user-menu/media_1ab92f90e235d7d96a11150c37bb8f6f176bb5077.png?width=750&format=png&optimize=medium)

Switching to another account

<a id="usage-submenu-item-selection"></a>

### Submenu item selection

If a submenu item is selected, it can be displayed as a subtext for the menu item.

![Show the user menu with two submenu items open. The first subitems in the submenu is selected. This subitem appears as a text below the main menu item.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/user-menu/media_1c6a644b11490359771c782a107ff2e519910de1f.png?width=750&format=png&optimize=medium)

Submenu item displayed below the menu item

<a id="usage-responsiveness"></a>

## Responsiveness

The user menu opens in full screen on Size S for touch-enabled devices.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/user-menu/media_1912c3744bcbdfa5cfdde8b7bfc06339fe27ae667.png?width=750&format=png&optimize=medium)

User menu responsiveness – Size S (touch)

<a id="usage-related-links"></a>

## Related Links

<a id="usage-guidelines-1"></a>

#### Guidelines

- [Shell Bar](shell-bar.md#page-top)

<a id="usage-implementation-1"></a>

#### Implementation

- [SAP Web Components](https://sap.github.io/ui5-webcomponents/components/fiori/UserMenu/)
- [SAP Fundamental Styles NGX](https://fundamental-ngx.netlify.app/#/core/user-menu)
- [SAP Fundamental Styles](https://fundamental-styles.netlify.app/?path=/docs/sap-design-components-user-menu--docs)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/user-menu/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/user-menu": {"": "page-top", "user-menu": "page-top", "usage": "tab-usage", "intro": "usage-intro", "anatomy": "usage-anatomy", "behavior-and-interaction": "usage-behavior-and-interaction", "scrolling": "usage-scrolling", "avatar-interaction-modes": "usage-avatar-interaction-modes", "account-switch": "usage-account-switch", "submenu-item-selection": "usage-submenu-item-selection", "responsiveness": "usage-responsiveness", "related-links": "usage-related-links", "guidelines-1": "usage-guidelines-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/user-menu/usage": {"": "tab-usage", "intro": "usage-intro", "anatomy": "usage-anatomy", "behavior-and-interaction": "usage-behavior-and-interaction", "scrolling": "usage-scrolling", "avatar-interaction-modes": "usage-avatar-interaction-modes", "account-switch": "usage-account-switch", "submenu-item-selection": "usage-submenu-item-selection", "responsiveness": "usage-responsiveness", "related-links": "usage-related-links", "guidelines-1": "usage-guidelines-1", "implementation-1": "usage-implementation-1"}} -->
