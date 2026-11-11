# Barcode Scanning

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/barcode-scanning-mobile-integration)

This section contains guidelines for the mobile integration of a barcode scanner API in SAP Fiori applications.

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/barcode-scanning-mobile-integration/usage)

information

Barcode scanning via the SAP Fiori Client is no longer supported. For details, see [SAP Note 2992772](https://launchpad.support.sap.com/#/notes/2992772).

<a id="usage-intro"></a>

## Intro

This section contains guidelines for the mobile integration of a barcode scanner API in SAP Fiori applications. The general approach for dealing with native app capabilities is to use native user interfaces triggered by an SAPUI5 control whenever possible.

For more information, see [mobile integration concept](https://www.sap.com/design-system/fiori-design-web/foundations/interaction/mobile-integration-concept).

<a id="usage-usage"></a>

## Usage

Only use the barcode button to read barcodes. For OCR, RFID, and other scanning methods, use independent controllers.

<a id="usage-behavior-and-interaction"></a>

## Behavior and interaction

<a id="usage-main-action"></a>

### Main Action

If the main interaction of the app is to scan, highlight the button as the main action.

![Scan button in the header toolbar as the main interaction for an inventory app](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/barcode-scanning-mobile-integration/media_14cef05a5b3eeb84d3a1b7626a9f22a422dd3e54c.png?width=750&format=png&optimize=medium)

*Scan button in the header toolbar as the main interaction for an inventory app*

<a id="usage-secondary-action"></a>

### Secondary Action

If scanning is not the main feature of the app, do not highlight the button.

![Scan button in the header toolbar as a secondary interaction](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/barcode-scanning-mobile-integration/media_11a7f7c570d30367f7d1f43f44c992eeacab9af46.png?width=750&format=png&optimize=medium)

*Scan button in the header toolbar as a secondary interaction*

![Scan button in a custom list item, available as an individual action for each item](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/barcode-scanning-mobile-integration/media_1af908aa391d2b095e466808e24e2c11b6d22cff4.png?width=750&format=png&optimize=medium)

*Scan button in a custom list item, available as an individual action for each item*

<a id="usage-scanner-unavailable"></a>

### Scanner Unavailable

The barcode cannot be read if:

- The scanner is disabled, not functioning, disconnected, or damaged.
- The app is running in a “simple” browser (instead of the SAP Fiori client).
- The SAP Mobile Platform server rendered the scan feature unavailable for the application.

<a id="usage-style"></a>

## Style

<a id="usage-icon"></a>

### Icon

Font family: SAP icons (icon-bar-code). Unicode ID: e08d.

![Barcode icon](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/barcode-scanning-mobile-integration/media_13df6e306eb3acc8bddd58aa66bb4282d81e29e6c.png?width=750&format=png&optimize=medium)

*Barcode icon*

<a id="usage-guidelines"></a>

## Guidelines

<a id="usage-guidelines-for-the-scan-button"></a>

### Guidelines for the Scan Button

- Show the barcode button as a standalone button. Do not bundle it with input fields.
- On the button, show an icon. Do not show a text.
- Place the button in the header toolbar, or in the table toolbar for app-specific business actions. Only place the button in the content area if the scan action is available for individual items in the list.

<a id="usage-handling-when-the-barcode-cannot-be-read"></a>

### Handling When the Barcode Cannot Be Read

<a id="usage-scanning-is-the-main-action"></a>

#### Scanning Is the Main Action

Default to an alternative manual input option:

- Offer a placeholder (input prompt) in the [input field](input-field.md#page-top). For example: *Enter barcode*
- Below the input field, explain the reason for the manual default: *Scanner not available*
- Button for affirmative action: *OK*.
- If the default is presented in a [dialog box](dialog.md#page-top), offer a *Cancel* button.

![Scanner is not available \- Users can enter the barcode manually](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/barcode-scanning-mobile-integration/media_135fb221d42a7bef8000c2c1a6aa4806e901771cd.png?width=750&format=png&optimize=medium)

*Scanner is not available \- Users can enter the barcode manually*

<a id="usage-scanning-is-a-secondary-action"></a>

#### Scanning Is a Secondary Action

If scanning is not a main feature of the app and the barcode cannot be read, do not display the buttons. No warning is required, and a manual default input method is optional. This is also the case if the SAP Mobile Platform server has rendered the scan feature unavailable for the app.

Do

![Barcode scanning is not the main interaction \- Scan button is hidden when scanning is not available](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/barcode-scanning-mobile-integration/media_17ef7a60f5fed58ef8e89ad9c35b31a9905f97aaf.png?width=750&format=png&optimize=medium)

*Barcode scanning is not the main interaction \- Scan button is hidden when scanning is not available*

Don't

![Do not show the scan button if scanning is not the main interaction](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/barcode-scanning-mobile-integration/media_11a7f7c570d30367f7d1f43f44c992eeacab9af46.png?width=750&format=png&optimize=medium)

*Do not show the scan button if scanning is not the main interaction*

<a id="usage-resources"></a>

## Resources

<a id="usage-elements-and-controls"></a>

#### Elements and Controls

- [Mobile Integration](https://www.sap.com/design-system/fiori-design-web/foundations/interaction/mobile-integration-concept) (guidelines)

<a id="usage-i"></a>

#### I

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/barcode-scanning-mobile-integration/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/barcode-scanning-mobile-integration": {"": "page-top", "barcode-scanning": "page-top", "usage": "tab-usage", "intro": "usage-intro", "behavior-and-interaction": "usage-behavior-and-interaction", "main-action": "usage-main-action", "secondary-action": "usage-secondary-action", "scanner-unavailable": "usage-scanner-unavailable", "style": "usage-style", "icon": "usage-icon", "guidelines": "usage-guidelines", "guidelines-for-the-scan-button": "usage-guidelines-for-the-scan-button", "handling-when-the-barcode-cannot-be-read": "usage-handling-when-the-barcode-cannot-be-read", "scanning-is-the-main-action": "usage-scanning-is-the-main-action", "scanning-is-a-secondary-action": "usage-scanning-is-a-secondary-action", "resources": "usage-resources", "elements-and-controls": "usage-elements-and-controls", "i": "usage-i"}, "/design-system/fiori-design-web/v1-154/ui-elements/barcode-scanning-mobile-integration/usage": {"": "tab-usage", "intro": "usage-intro", "usage": "usage-usage", "behavior-and-interaction": "usage-behavior-and-interaction", "main-action": "usage-main-action", "secondary-action": "usage-secondary-action", "scanner-unavailable": "usage-scanner-unavailable", "style": "usage-style", "icon": "usage-icon", "guidelines": "usage-guidelines", "guidelines-for-the-scan-button": "usage-guidelines-for-the-scan-button", "handling-when-the-barcode-cannot-be-read": "usage-handling-when-the-barcode-cannot-be-read", "scanning-is-the-main-action": "usage-scanning-is-the-main-action", "scanning-is-a-secondary-action": "usage-scanning-is-a-secondary-action", "resources": "usage-resources", "elements-and-controls": "usage-elements-and-controls", "i": "usage-i"}} -->
