# Placeholder Loading

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/placeholder-loading)

Placeholder loading is a type of busy indicator that provides the user with a skeleton page as a placeholder while the content is still loading.

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/placeholder-loading/usage)

<a id="usage-intro"></a>

## Intro

Placeholder loading is a type of busy indicator that provides the user with a skeleton page as a placeholder while the content is still loading. The aim is to inform the user of the ongoing loading progress.

A skeleton page shows the frame of the final content without the content being fully loaded. Visually, skeleton pages are grey boxes with animations to indicate loading activity.

Skeleton pages are used to create an impression of speed and reliability when an app encounters performance barriers. They provide a generic preview of the layout, which makes the app seem to load faster. This improves the overall user experience.

![Placeholder Object Page](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/placeholder-loading/media_13175ff2e20060d41ef72d9cee92b3f257f4ad589.png?width=750&format=png&optimize=medium)

*Placeholder Object Page*

<a id="usage-when-to-use"></a>

## When to Use

<a id="usage-use-a-skeleton-page-with-generic-placeholders-when"></a>

### Use a skeleton page with generic placeholders when

- Launching an application from the launchpad.
- Navigating from one application to another application.

information

This happens mostly when an application is started for the first time and the application isn’t cached in the browser yet.

<a id="usage-components"></a>

## Components

For placeholder loading in Fiori, we have decided to use the **generic placeholder loading concept**. This means that for each floorplan there is a generic placeholder that is displayed as a generic fixed page.

Available Placeholder Floorplans:

- Analytical list page
- List report
- Object page
- Overview page

The placeholders are available in the following themes:

- Quartz Light
- Quartz Dark
- High Contrast White
- High Contrast Black

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/placeholder-loading/media_1284f35055c02bb1aed0cabae5d3d4df65c91db35.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/placeholder-loading/media_16412d4c65221829d36cbb27a4dbf3c805716bac8.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/placeholder-loading/media_1284c7d92429b06a99ee7af350f00bc18e027c70e.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/placeholder-loading/media_199e9c5d744e2b597bf86d58327f147493cef935d.png?width=750&format=png&optimize=medium)

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

The generic skeleton pages are visible as soon as the initial loading of an application or an app to app navigation has started when the target application is called the first time.

<a id="usage-behavior-list-report-and-object-page"></a>

### Behavior List Report and Object Page

In the first release, the placeholder is removed when all data is loaded. If the table has to be loaded manually, the busy indicator appears during the loading process.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/placeholder-loading/media_1d9309a78b0eeb86e4b981c502e08e97d9b474b41.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/placeholder-loading/media_13ef1394734bf201a67788e00a0a1fe465c58bce6.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/placeholder-loading/media_11eeaac43b61deca3710eaba40571e4eecdc6d253.png?width=750&format=png&optimize=medium)

<a id="usage-behavior-flexible-column-layout"></a>

### Behavior Flexible Column Layout

With the flexible column layout, only the newly loaded content is visible with placeholders.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/placeholder-loading/media_1f7009e4151974e161240b6ee4afe854d714037a8.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/placeholder-loading/media_13ef1394734bf201a67788e00a0a1fe465c58bce6.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/placeholder-loading/media_1600e88ba1727267c45bbcfe3320e34dd6858110c.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/placeholder-loading/media_1d26bccc1e0731e178fbfe9ad73b6a34a48997b0b.png?width=750&format=png&optimize=medium)

<a id="usage-behavior-overview-page"></a>

### Behavior Overview Page

The placeholders are removed as soon as the first card is completely loaded and the remaining cards are loaded without content

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/placeholder-loading/media_1bb72632afa23681cb30bd471a466e2acb71589cc.png?width=750&format=png&optimize=medium)

<a id="usage-responsiveness"></a>

## Responsiveness

All skeleton pages are responsive and support all SAP Fiori screen sizes: small (S), medium (M), large (L), and extra large (XL).

![Size S](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/placeholder-loading/media_1ee889917e96067aa50c6e4c803ce9da5522529dd.png?width=750&format=png&optimize=medium)

*Size S*

![Size M](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/placeholder-loading/media_184c354f67b177119e7472718f8bcfd08b1417204.png?width=750&format=png&optimize=medium)

*Size M*

![Size L](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/placeholder-loading/media_18827ea0c0a7bc2dea3d0d2cb4ca454c92f9c7cec.png?width=750&format=png&optimize=medium)

*Size L*

<a id="usage-related-links"></a>

##

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/placeholder-loading/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/placeholder-loading": {"": "page-top", "placeholder-loading": "page-top", "usage": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "use-a-skeleton-page-with-generic-placeholders-when": "usage-use-a-skeleton-page-with-generic-placeholders-when", "components": "usage-components", "behavior-and-interaction": "usage-behavior-and-interaction", "behavior-list-report-and-object-page": "usage-behavior-list-report-and-object-page", "behavior-flexible-column-layout": "usage-behavior-flexible-column-layout", "behavior-overview-page": "usage-behavior-overview-page", "responsiveness": "usage-responsiveness", "related-links": "usage-related-links"}, "/design-system/fiori-design-web/v1-154/ui-elements/placeholder-loading/usage": {"": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "use-a-skeleton-page-with-generic-placeholders-when": "usage-use-a-skeleton-page-with-generic-placeholders-when", "components": "usage-components", "behavior-and-interaction": "usage-behavior-and-interaction", "behavior-list-report-and-object-page": "usage-behavior-list-report-and-object-page", "behavior-flexible-column-layout": "usage-behavior-flexible-column-layout", "behavior-overview-page": "usage-behavior-overview-page", "responsiveness": "usage-responsiveness", "related-links": "usage-related-links"}} -->
