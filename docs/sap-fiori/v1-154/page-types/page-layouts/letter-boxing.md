# Letterboxing

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/letter-boxing)

Letterboxing in SAP Fiori restricts the UI width to 1280px, ensuring consistent aspect ratios, with optional use for adapting to larger screens.

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/letter-boxing/usage)

<a id="usage-intro"></a>

## Intro

In web design, it’s common practice to restrict the user interface to a certain width in order to preserve its original aspect ratio. This way, the interface does not become distorted or stretched when adapting to larger screen sizes.

If the screen is wider than the set width restriction, blank areas to the left and right of the user interface will appear. In many cases, these areas are used to display advertisements. This design element is called **letterboxing** because it restricts the user interface to a certain width similar to the shape of a classical letterbox.

SAP Fiori also offers letterboxing. Today, we can easily adjust content to different screen sizes by using responsive layouts and controls, so letterboxing is an optional feature. If letterboxing is switched on, the screen size is reduced to 1280 px.

![Letterboxing switched on (screen width 1280 px)](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/letter-boxing/media_1b9793eb36bcd37dcb7e0f6f6875f012c4604a06c.png?width=750&format=png&optimize=medium)

*Letterboxing switched on (screen width 1280 px)*

![Letterboxing switched off (full screen width)](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/letter-boxing/media_13036584642051e84eef657ec734ff388e471730c.png?width=750&format=png&optimize=medium)

*Letterboxing switched off (full screen width)*

<a id="usage-guidelines"></a>

## Guidelines

<a id="usage-when-to-switch-on-letterboxing"></a>

### When to Switch ON Letterboxing

- You want to make the UI appear simple and focused.
- There is too little content on the UI to require using the full width of the screen.
- The content cannot respond to large differences in size, and stretching the app would distort the content and lead to poor usability.

Letterboxing can be switched on or off per entire application or for individual pages within an application. Only enable letterboxing for individual pages if the app contains one or a few pages that benefit from using letterboxing.

information

If a user frequently navigates between two apps / pages, avoid changing between letterboxing and full screen settings. Otherwise, users might lose focus due to the constant layout change.

If you want to use letterboxing for an application, set the *appWidthLimited* property of the *sap.m.Shell* control to *true*.

In some cases, applications may need to have the flexibility to change the width at runtime for different views. Example: fullWidth in view A and letterboxing in view B.

Through a new API, apps can change the width in the AppConfiguration service at runtime for different views.

<a id="usage-when-to-switch-off-letterboxing"></a>

### When to Switch OFF Letterboxing

- A lot of information needs to be displayed. This will require the app to accommodate the content to all intermediate screen sizes in a graceful way.
- The user needs to have as much content as possible on the screen without having to scroll. This has to be handled carefully as it can create a crowded and messy appearance.

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/page-types/page-layouts/letter-boxing/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/page-types/page-layouts/letter-boxing": {"": "page-top", "letterboxing": "page-top", "usage": "tab-usage", "intro": "usage-intro", "guidelines": "usage-guidelines", "when-to-switch-on-letterboxing": "usage-when-to-switch-on-letterboxing", "when-to-switch-off-letterboxing": "usage-when-to-switch-off-letterboxing"}, "/design-system/fiori-design-web/v1-154/page-types/page-layouts/letter-boxing/usage": {"": "tab-usage", "intro": "usage-intro", "guidelines": "usage-guidelines", "when-to-switch-on-letterboxing": "usage-when-to-switch-on-letterboxing", "when-to-switch-off-letterboxing": "usage-when-to-switch-off-letterboxing"}} -->
