# Shell Bar

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/shell-bar)

The shell bar is a universal header at the top of all screens, providing product-specific and global functions like search, notifications, and user profile.

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/shell-bar/usage)

<a id="usage-intro"></a>

## Intro

The shell bar is a universal header at the top of all screens. It offers both global functions (like search, notifications, and user profile) and elements that are specific to the product context.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/shell-bar/media_1f820aaa3bcdadd326c30762b28677ed461f44482.png?width=750&format=png&optimize=medium)

*Shell bar*

<a id="usage-anatomy"></a>

## Anatomy

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/shell-bar/media_11782bf7ccb0b32640f92945dd9c0f58965e710f9.png?width=750&format=png&optimize=medium)

*Anatomy of the shell bar*

1. **Side navigation**: Allows users to open or close, as well as expand or collapse, the side navigation menu.
2. **Back**: Enables users to return to the previous page or state within the application.
3. **Branding element (mandatory)**: The branding element consists of two parts:\
   a. **SAP logo**: Indicates that the product is part of the SAP product family.\
   b. **Product identifier**: Unique name that helps the user understand the specific context within the SAP portfolio.\
   When selecting the branding element, the user navigates to the product home page. The home page is the primary or initial page users encounter when accessing the product.
4. **Additional context area**: Contains specific elements applicable to the entire product. Elements can be positioned within two containers: one aligned to the left and the other to the right. You can prioritize these elements to ensure that higher-priority elements remain visible longer than lower-priority elements as the available space decreases.
5. **Search**: A search input field or button that expands the search bar, enabling users to search within the product or across multiple products. We recommend expanding the search field by default.\
6. **Joule:** Launches SAP’s AI assistant, Joule.
7. **Notifications**: Displays [notifications](notification-center.md#page-top).
8. **Additional actions**: A section for further actions that are defined by the product.
9. **Help (mandatory):** Provides access to integrated help functionality.
10. **Profile (mandatory)**: Provides access to the [user menu](user-menu.md#page-top).\
11. **Product switch**: Offers access to other products.

<a id="usage-back-button"></a>

### Back Button

**Avoid using a** ***Back*** **button in the shell bar**; use the browser's *Back* button instead. Only use the shell bar *Back* button if you can’t rely on the browser *Back* button due to technical limitations.

Only show the shell bar *Back* button if back navigation within the product is possible. Hide the *Back* button if there is no back history (for example, upon initial launch or when deep linking).

<a id="usage-additional-actions"></a>

### Additional Actions

Only add actions to the shell bar if users need to access them **frequently**. Don’t replicate shell bar actions in other areas of the product, such as the [user menu](user-menu.md#page-top) or side navigation.

<a id="usage-responsiveness"></a>

## Responsiveness

The shell bar is fully responsive. When space is limited, it collapses or hides elements in the following order:

1. The **search field** collapses first to keep other content visible.
2. Next, **additional shell actions** move to an overflow menu. The user menu and product switch icon remain in place.
3. Then, **additional context elements** are hidden based on priority: the lowest-priority element hides first, and the highest-priority last. Elements in the additional context area don’t have automatic overflow behavior. However, when an additional context element is hidden, it’s possible to listen for these events and adjust how the component is represented – for example, by switching to a minified version.
4. The **product identifier** part of the branding element is hidden.
5. If there isn’t enough space to show both the highest-priority context element and the search icon, the **search** function also moves to the overflow menu.

<a id="usage-example"></a>

### Example

The example below shows how elements are collapsed or hidden as the screen width is reduced:

- **Size XL**: All elements are visible, and the search field is expanded.
- **Size L**: The search field is collapsed, all other elements are still visible.
- **Size M**: The additional shell actions have moved to the overflow menu. In addition, 2 of 4 elements in the additional context area are now hidden (lowest-priority elements).
- **Size S**: The product identifier in the branding element is now hidden.
- Only the top-priority element in the context area remains.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/shell-bar/media_1444d5f26da7a900202fc669289944fc949d21bd6.png?width=750&format=png&optimize=medium)

*Shell bar – responsive behavior*

<a id="usage-badge-overflow"></a>

### Badge Overflow

<a id="usage-one-badge"></a>

#### One badge

If a **single action** with a badge moves into the overflow menu, the counter is also shown on the overflow button.

![A search box with a white background AI-generated content may be incorrect.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/shell-bar/media_16d5748d00fd5401f62c9078f73e66a5aa9ad2fdf.png?width=750&format=png&optimize=medium)

*Badge overflow – single action*

<a id="usage-more-than-one-badge"></a>

#### More than one badge

If multiple **actions** with a badge move into the overflow menu, only the attention indicator is shown on the overflow button.

![A search box with a white background AI-generated content may be incorrect.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/shell-bar/media_14fbd8dd971554dc2d37ed6d5e15265f9bd52f4d0.png?width=750&format=png&optimize=medium)

Badge overflow – multiple actions

<a id="usage-additional-context-examples"></a>

## Additional Context Examples

<a id="usage-trial-system"></a>

### Trial System

A trial system is a temporary setup that allows users to test and evaluate a product or service before making a commitment to purchase or implement it. It provides a hands-on experience, enabling users to explore features, assess performance, and determine if it meets their needs.

To indicate a trial system, use the [tag web component](https://sap.github.io/ui5-webcomponents/nightly/components/Tag/) with color scheme 7 from set 2\. In addition, you can also show the remaining days.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/shell-bar/media_1a718ec56354dfda9f639b910ba9c81752aa19a0a.png?width=750&format=png&optimize=medium)

Trial system

<a id="usage-multiple-productive-systems"></a>

### Multiple Productive Systems

To differentiate between multiple productive systems for the same product, use the [tag web component](https://sap.github.io/ui5-webcomponents/nightly/components/Tag/). We recommend using color scheme 10 from set 2\.

![A screenshot of a search box AI-generated content may be incorrect.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/shell-bar/media_1de00f299b0a08c4fc1433153bf7a6fe7a8e641c5.png?width=750&format=png&optimize=medium)

Multiple productive systems

<a id="usage-non-productive-systems"></a>

### Non-Productive Systems

To differentiate between multiple non-productive systems for the same product (for non-admins), use the [tag web component](https://sap.github.io/ui5-webcomponents/nightly/components/Tag/). We recommend using color scheme 8 from set 2\.

![A screenshot of a search box AI-generated content may be incorrect.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/shell-bar/media_1c377f66f0db5fedb41bb96d84da3deabdd550176.png?width=750&format=png&optimize=medium)

Non-productive systems

<a id="usage-related-links"></a>

## Related Links

<a id="usage-elements-and-controls-1"></a>

#### Elements and Controls

- [User Menu](user-menu.md#page-top)
- [Object Status](object-display-elements.md#usage-object-status)

<a id="usage-implementation-1"></a>

#### Implementation

- [Shell Bar](https://sap.github.io/ui5-webcomponents/components/fiori/ShellBar/) (UI5 Web Components)
- [Shell Bar](https://ui5.sap.com/#/entity/sap.f.ShellBar) (SAPUI5 samples)
- [Shell Bar](https://ui5.sap.com/#/api/sap.f.ShellBar) (SAPUI5 API reference)
- [Tag](https://sap.github.io/ui5-webcomponents/components/Tag/) (UI5 Web Components)
- [Object Status](https://ui5.sap.com/#/entity/sap.m.ObjectStatus/sample/sap.m.sample.ObjectStatus) (SAPUI5 samples)
- [Object Status](https://ui5.sap.com/#/api/sap.m.ObjectStatus) (SAPUI5 API reference)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/shell-bar/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/shell-bar": {"": "page-top", "shell-bar": "page-top", "usage": "tab-usage", "intro": "usage-intro", "anatomy": "usage-anatomy", "back-button": "usage-back-button", "additional-actions": "usage-additional-actions", "responsiveness": "usage-responsiveness", "example": "usage-example", "badge-overflow": "usage-badge-overflow", "one-badge": "usage-one-badge", "more-than-one-badge": "usage-more-than-one-badge", "additional-context-examples": "usage-additional-context-examples", "trial-system": "usage-trial-system", "multiple-productive-systems": "usage-multiple-productive-systems", "non-productive-systems": "usage-non-productive-systems", "related-links": "usage-related-links", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/shell-bar/usage": {"": "tab-usage", "intro": "usage-intro", "anatomy": "usage-anatomy", "back-button": "usage-back-button", "additional-actions": "usage-additional-actions", "responsiveness": "usage-responsiveness", "example": "usage-example", "badge-overflow": "usage-badge-overflow", "one-badge": "usage-one-badge", "more-than-one-badge": "usage-more-than-one-badge", "additional-context-examples": "usage-additional-context-examples", "trial-system": "usage-trial-system", "multiple-productive-systems": "usage-multiple-productive-systems", "non-productive-systems": "usage-non-productive-systems", "related-links": "usage-related-links", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}} -->
