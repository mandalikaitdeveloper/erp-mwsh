# Avatar

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/avatar)

The avatar is a component for displaying images. These can be user profiles, user initials, placeholder images, icons, or business-related images, such as product pictures.

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/avatar/usage)

This guideline now covers both SAPUI5 and SAP Web Components. [Learn more](../discover/get-started/ui-elements-sap-design-system.md#page-transition-to-unified-component-guidelines).

Information

Icon

false

<a id="usage-intro"></a>

## Intro

Avatars are visual representations of users, products, or business entities, helping people quickly identify them within an application. Users can be shown with their own photos or initials, while products can be depicted with representative images or logos.

![Avatar examples: user photo, initials 'SD', standard user placeholder icon](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/avatar/media_1e6fe5715bb11a8601431411546cd1eb3a52283eb.png?width=750&format=png&optimize=medium)

Examples of a user image, user initials, and standard user placeholder icon

<a id="usage-component-availability"></a>

### Component availability

This component is available in the following libraries:

\<div\> \<div data-valign\="middle"\>Library\</div\> \<div data-valign\="middle"\>Technical Name\</div\> \<div data-valign\="middle"\>Identifier\</div\> \</div\> \<div\> \<div data-valign\="middle"\>SAPUI5 Demo Kit\</div\> \<div\>\<a href\="https%3A%2F%2Fui5.sap.com%2F%23%2Fentity%2Fsap.m.Avatar"\>sap.m.Avatar\</a\>\</div\> \<div data-valign\="middle"\>:badge, info, large, \_, SAPUI5:\</div\> \</div\> \<div\> \<div data-valign\="middle"\>SAP Web Components\</div\> \<div data-valign\="middle"\>\<a href\="https%3A%2F%2Fui5.github.io%2Fwebcomponents%2Fcomponents%2FAvatar%2F"\>ui5-avatar\</a\>\</div\> \<div data-valign\="middle"\>:badge, info, large, \_, SAP Web Components:\</div\> \</div\> \<div\> \<div data-valign\="middle"\>SAP Fiori for Web UI Kit (Figma)\</div\> \<div data-valign\="middle"\>\<a href\="https%3A%2F%2Fwww.figma.com%2Fcommunity%2Ffile%2F1494295794601744471%2Fsap-fiori-for-web-ui-kit"\>Avatar\</a\>\</div\> \<div data-valign\="middle"\>:badge, info, large, \_, Figma:\</div\> \</div\>

<a id="usage-when-to-use"></a>

## When to Use

**Do**

Use the avatar to:

- Display user photos, initials, or placeholders for personal identification.
- Show standardized images for business content such as products, parts, logos, or campaign visuals.
- Represent concepts or entities with icons when images aren’t available.
- Present images with transparent backgrounds when needed for clarity or design fit.
- Provide placeholder images when no other source image is available.
- Apply avatars consistently in places like lists, cards, and headers to create familiarity and a uniform visual pattern across the interface.

**Don't**

Don’t use the avatar to:

- Display pictures in a sequence, such as a slideshow or carousel. Instead, use the [carousel](carousel.md#page-top) component.
- Display an interactive icon. Instead, use the [button](button.md#page-top) with an icon inside.

toptip

- Use a circle for people and a square for product or business-related images.
- Use the predefined sizes. If you need a custom size, follow [these guidelines](avatar.md).
- For product icons, replace the default icon with a more suitable icon for your use case.
- Provide a clear alternative text for the avatar image.
- For interactive avatars and badges, provide both a tooltip and an alternative text.
- Avoid unnecessarily large files.
- Avoid badges on avatars smaller than size S.
- Don’t attach actions to icons in the avatar.

<a id="usage-anatomy"></a>

## Anatomy

1. **Avatar:** Main avatar component with different display options. See [Types](avatar.md#usage-types).
2. **Border (optional):** An avatar can have a very subtle border.
3. **Badge (optional):** Displays a visual indication of the action triggered when clicking the avatar.

![Avatar anatomy with numbered pointers: 1\. main component, 2\. optional border, 3\. optional badge](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/avatar/media_1e375cfd0f20ca5515cc9d6e5c8a8f38a094f930d.png?width=750&format=png&optimize=medium)

Anatomy of an avatar

<a id="usage-types"></a>

## Types

<a id="usage-content-types"></a>

### Content types

Avatars represent people, products, or business objects, and can display a photo, initials, or a placeholder icon.

**A:** User photo or business image\
**B:** User’s initials\
**C:** Placeholder icon

![Avatar types: A. user photo, B. initials 'SD', C. user placeholder icon](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/avatar/media_1ac84040c29907ba1c283449d705273043fa4084a.png?width=750&format=png&optimize=medium)

Avatar types

<a id="usage-images"></a>

#### Images

Use images for avatars when representing people or business content. Avatars can display either user or business images.

The avatar component can be configured in various shapes. For more information on the shape types and their usage, see the [Shape Types](avatar.md#usage-shape-types) section.

Optimize high-resolution images to avoid unnecessarily large files. Large image files can severely impede page performance.

The examples below show square avatars for business content.

![Square avatars: tennis court, chocolate bars, sampling bottle with lavender pieces](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/avatar/media_198b918f630a4a8bcb73d38c56f673919b3d5c908.png?width=750&format=png&optimize=medium)

*Examples of business images*

<a id="usage-initials"></a>

#### Initials

The initials stand for the first and last name of a person – for example, JD for Jane Doe, or MvV for Marjolein van Veen. The order of the initials depends on the language – for example, first name before last name in English.

Initials can have up to three alphabetical characters (A-Z, a-z). If more than 3 initials are required for longer names (such as Anna María Agustí Suárez), the gender-neutral placeholder icon is displayed instead. The placeholder is also used if the three letters don’t fit into the circle (for example, WWW).

![Initials in circular avatars: 'A', 'KM', 'BvV', 'WWW'](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/avatar/media_1a1d946070333f58d70cb1d39d7d695db00660949.png?width=750&format=png&optimize=medium)

User initials with 1, 2, and 3 characters

<a id="usage-placeholder-icons"></a>

#### Placeholder icons

Placeholder icons are used for both user and business images when no other image is available:

- The default placeholder for a **user** is a gender-neutral person icon inside a circle.
- The default placeholder for **other images** is a neutral product icon inside a square.

![Default placeholders: circular person icon, square product icon](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/avatar/media_11f9a4a91cd928db3eb5691d8411f7a410820b734.png?width=750&format=png&optimize=medium)

Default person and product placeholders

You can specify your own default placeholder icon for business images. Always replace the default product icon if there is a more suitable icon for your use case and industry.

![Custom product avatars: leaf, football and building icons](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/avatar/media_1c964a0fad24615463eb617a3de5cea958b6c8cc4.png?width=750&format=png&optimize=medium)

Product placeholders with custom icons

<a id="usage-background-color"></a>

#### Background color

The background color is set to blue by default. However, to add more visual variety to the UI, you can change the background color using one of the following options:

- **Avatar colors:** You can specify one of 10 different avatar colors as the placeholder background color.
- **Random color:** The component automatically picks a random color from the avatar color palette.

All avatar colors can be [themed](../foundations/visual/theming.md#page-top).

![Initials in circular avatars in 10 accent colors: ZR, UE, ZHK, I, DdV, JK, VM, KBM, SP, OW](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/avatar/media_11d3069afb64bd90f3248df9d232b0650679b4dfc.png?width=750&format=png&optimize=medium)

User initials in all 10 accent colors

For images in the **content area**, use the background color “placeholder” to keep the primary focus on the text. This approach ensures that image content plays a secondary role.

![Mountain illustration and placeholder icon with neutral background](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/avatar/media_143534781475416c1b48d2787e8d515e52596e164.png?width=750&format=png&optimize=medium)

Image and placeholder icon with background color “placeholder”

You can use **images with transparent backgrounds** to display descriptive illustrations and visuals.

![Mobile phone and bank notes icons with transparent backgrounds](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/avatar/media_13f6633e61e4bafca73a0db620a7e9d3c6ab12839.png?width=750&format=png&optimize=medium)

Images with transparent backgrounds

You can use the avatar component to display **icons** as non-interactive elements. To do this, apply the background color “placeholder”.

Don’t use icons as images. Icons are usually part of an [icon font](../foundations/visual/iconography/icons.md#page-sap-icon-font).

Don’t apply actions to icons. If you want to place an action on the icon, use the [button](button.md#page-top) with an icon inside instead.

![Four icons: swimming, droplet, earth globe, magic wand](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/avatar/media_1da4eaf0953e6536c16ab56db869c05b2c31488a8.png?width=750&format=png&optimize=medium)

Icon examples with background color “placeholder”

<a id="usage-interaction-types"></a>

### Interaction types

From an interaction standpoint, an avatar can be one of two types:

- **Interactive:** Focusable and pressable. Interactive avatars can display a badge.
- **Non-interactive:** Not focusable and not pressable.

Users can press or click an interactive avatar to trigger an action.

![Interactive avatar with a user photo – with badge (A), non-interactive avatar with user initials SD – without a badge (B)](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/avatar/media_166460f79731ebb0d2468d8f13771ca329931feba.png?width=750&format=png&optimize=medium)

Interactive avatar (A) and non-interactive avatar (B)

If the avatar is interactive, you can display a badge with an icon. The badge signals that the avatar is interactive, and the icon indicates the action that will be triggered. This is especially useful for images.

Avoid badges on avatars smaller than size S to preserve visibility. Always include a tooltip that describes the action.

![Avatar with user photo and a magnifying glass badge (zoom), avatar with party lights and a pencil badge (edit), avatar with a leaf icon and a camera badge (upload).](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/avatar/media_1e392b0d4afa3a4a5228bd07b32629e346147705a.png?width=750&format=png&optimize=medium)

Avatars with badges for zoom in (left), edit (center), and change picture (right)

<a id="usage-shape-types"></a>

### Shape types

The avatar component can be configured to display in various shape types, including circular or square, to best represent different types of entities.

Use a circle for people and a square for product or business-related images. Circles emphasize individuality and work best for people, while squares convey structure and are better suited for products, companies, or other business objects. This distinction helps users quickly recognize whether content represents a person or a business.

In general, the avatar component is typically used in a circular or square shape. Custom shapes can be defined using CSS classes.

![Shapes: circular avatars – user photo, initials, user icon; square avatars: product (laptop), initials, placeholder icon](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/avatar/media_18c8543307d6463643bdc2a68e1496cb7326eba17.png?width=750&format=png&optimize=medium)

Avatar shapes

<a id="usage-size-types"></a>

### Size types

<a id="usage-predefined-sizes"></a>

#### Predefined sizes

The avatar component is available in a set of predefined sizes to ensure a consistent appearance across the user interface.

![Five avatars, ascending in size from XS to XL showing user photo](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/avatar/media_16c562aaf16cfc40b6622a8a7d6e7c283abc0e194.png?width=750&format=png&optimize=medium)

Predefined sizes: XS, S, M, L, XL

The table below outlines when to use each avatar size.

\<div\> \<div\>Size\</div\> \<div\>Use In\</div\> \</div\> \<div\> \<div\>\<strong\>XS\</strong\>\</div\> \<div\>Table list items, card list items\</div\> \</div\> \<div\> \<div\>\<strong\>S\</strong\>\</div\> \<div\>Card headers, card list items\</div\> \</div\> \<div\> \<div\>\<strong\>M\</strong\>\</div\> \<div\>App headers for small screen sizes\</div\> \</div\> \<div\> \<div\>\<strong\>L\</strong\>\</div\> \<div\>App headers for normal screen sizes\</div\> \</div\> \<div\> \<div\>\<strong\>XL\</strong\>\</div\> \<div\>App headers for large screen sizes\</div\> \</div\>

<a id="usage-custom-sizes"></a>

#### Custom sizes

If your use case requires it, you can also set a custom size.

When using a custom avatar size with initials or icons:

- Ensure that the font size is consistent with the size of the component itself.
- If your custom size is between two predefined sizes, use the font size corresponding to the smaller predefined size.

Example: If your avatar is 5.5 rem (between sizes L and XL), use the font size for size L (2 rem).

<a id="usage-scale-types"></a>

### Scale types

You can specify how the original image fits into the avatar:

- **Cover (default)** – The size of the image is scaled up to completely cover the avatar area. As a result, parts of the image may be outside the avatar shape. Use the “cover” fit type if the focal point is in the center of the image.
- **Contain** – The image is scaled down to fit into the component area. The entire image is displayed, but it might not completely fill the shape. In this case, the avatar displays a default background color. The image itself is always centered inside the shape. Use the “contain” fit type for images that need to be displayed in full.

![Scale types: cover crops image (A), contain shows full image with background (B)](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/avatar/media_14d4355baf0651c4ea6e6012241d91c81ff3361e1.png?width=750&format=png&optimize=medium)

Avatar scale types: cover scale type (A) and contain scale type (B)

<a id="usage-states"></a>

## States

<a id="usage-component-states"></a>

### Component states

The avatar component supports three component states: enabled, disabled, and hidden.

![Enabled avatar with initials 'SD' (A), disabled avatar with faded user photo (B)](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/avatar/media_12dc712fd12d8eaa12794a6b70fcbf717e713346a.png?width=750&format=png&optimize=medium)

Avatar component states: enabled (A) and disabled (B)

For more information, see [Component States](../foundations/interaction/states/interaction-foundations-component-states.md#page-top).

<a id="usage-interaction-states"></a>

### Interaction states

The avatar component supports four interaction states: regular, hover, down, and down-hover.

**A: Regular**\
**B: Hover**\
**C: Down:** This state is sometimes described as an “active” or “active/toggled” state.\
**D: Down-Hover:** A combination of the down and hover states.

![Interaction states: regular (A), hover (B), down (C), down hover (D)](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/avatar/media_1b834ccec60babe82ac74c721127ebd770297d4ce.png?width=750&format=png&optimize=medium)

Avatar interaction states

For more information, see [Interaction States](../foundations/interaction/states/interaction-foundations-interaction-states.md#page-top).

:badge, info, large, \_, SAPUI5 only:

The SAPUI5 avatar component also supports an active/toggled state, which inherits the styling of the standard button. The active/toggled state changes the visual appearance of the avatar even if the focus is changed to another component.

![Active and toggled avatar with open menu showing Settings, Legal and About options.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/avatar/media_15d75dd24ff51786f2e6a545130626c9e65c2b0f2.png?width=750&format=png&optimize=medium)

Avatar active/toggled state

<a id="usage-value-states"></a>

### Value states

Badges on avatars can display value states to indicate status. Each state uses a distinct color and icon to help users quickly understand the context:

**A: Negative:** Indicates an error or issue that requires attention or resolution.\
**B: Critical:** Signals a warning or something that needs caution or a follow-up action.\
**C: Positive:** Shows success or confirmation that an action has been completed.\
**D: Information:** Provides neutral information or context without implying an issue.\
**E: None:** No value state is shown. When the avatar has no image, the badge can display a camera icon to prompt the user to change a picture.

![Circular avatars in different states: negative with a red “x”, critical with a yellow exclamation mark, positive with a green check mark, information with a blue “i” and none with a blue camera badge.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/avatar/media_1941e3e20cf572b6785d3a2e4d71494194b2eca19.png?width=750&format=png&optimize=medium)

Badge value states

For more information, see [Value States](../foundations/interaction/states/interaction-foundations-value-states.md#page-top).

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

<a id="usage-focus"></a>

### Focus

After a user clicks an interactive avatar, it receives focus. The pressed state is active while the mouse button is down.

![Mouse interaction: hover, press and release for initials and user photo avatars](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/avatar/media_1dc1af5d694b381533390081f30669d69212aa334.png?width=750&format=png&optimize=medium)

Avatar mouse interaction – hover, press or click

<a id="usage-fallback-icon"></a>

### Fallback icon

You can set a fallback icon to appear when the avatar can’t display its intended content. This icon shows up automatically in cases where the image source is incorrect or unavailable, or when the avatar is too small to display the initials properly.

![Fallback icons: product placeholder (A), person (B), custom icon (calendar) (C)](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/avatar/media_1bf805bd8627f8f6bd48bc36a2361eba3e836aabd.png?width=750&format=png&optimize=medium)

Fallback icon with product icon (A), person icon (B), and custom fallback icon (C)

<a id="usage-tooltip-badge-info-large-_-sapui5-only"></a>

### Tooltip :badge, info, large, \_, SAPUI5 only:

When adding a badge to the avatar component, always pair it with a tooltip that explains the action. This ensures users understand its purpose and avoids any confusion.

The badge’s tooltip is displayed when the user hovers the mouse pointer over the badge.

When using interactive avatars, always include both a tooltip and an alternative text to [support screen reader users](avatar.md#usage-screen-reader-support).

![A two-part illustration demonstrating a tooltip appearing when a user hovers over a badge on an avatar. The left side shows an avatar with an edit badge and a mouse cursor positioned near it. The right side shows the same avatar and badge, but the mouse cursor is now hovering directly over the badge, causing a gray "Tooltip text" box to appear beneath it.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/avatar/media_1ed6e01ab2a5dd9665a7447094f14bc4aef6dc205.png?width=750&format=png&optimize=medium)

Interactive avatar with a tooltip

<a id="usage-responsiveness"></a>

## Responsiveness

The avatar adapts to different layouts using five predefined sizes optimized for each device type.

Use the predefined sizes to match the surrounding layout density – from compact table items to spacious app headers – ensuring a consistent visual rhythm across your application.

For a full overview of available sizes and their recommended use cases, see [Size Types](avatar.md#usage-size-types).

<a id="usage-accessibility"></a>

## Accessibility

SAP follows international standards, such as WCAG and WAI-ARIA, and strives to make our business solutions accessible and inclusive.

For more information, see [Accessibility in SAP Fiori](https://www.sap.com/design-system/fiori-design-web/discover/sap-design-system/product-standards/accessibility-in-sap-fiori) and the [Accessibility Design Tools Handbook](https://www.sap.com/documents/2023/11/bc210d8b-977e-0010-bca6-c68f7e60039b.html).

<a id="usage-keyboard-navigation"></a>

### Keyboard navigation

The following keyboard combinations are supported by the SAPUI5 Avatar component.

\<div\> \<div\>Key Combination\</div\> \<div\>What it Does\</div\> \</div\> \<div\> \<div\>\<strong\>Tab\</strong\>\</div\> \<div\>Forward navigation. If an element is interactive, it is focused.\</div\> \</div\> \<div\> \<div\>\<strong\>Shift \+ Tab\</strong\>\</div\> \<div\>Backward navigation.\</div\> \</div\> \<div\> \<div\>\<strong\>Enter/ Return\</strong\> or \<strong\>Spacebar\</strong\> or screen tap gesture\</div\> \<div\>Triggers the corresponding event if available.\</div\> \</div\> \<div\> \<div\>\<strong\>Shift \+ F10\</strong\>\</div\> \<div\>Opens the context menu with all actions relevant to the focused element.\</div\> \</div\>

<a id="usage-screen-reader-support"></a>

### Screen reader support

Provide concise alt text that describes what the **avatar** represents.

Add clear alternative text to every **avatar image** so it’s announced by screen readers and shown when the image isn’t available or can’t be displayed.

When the avatar is just used for decorative purpose (e.g avatar username is displayed in text beside the avatar), the aria role for the avatar should be ‘presentation’ so that it’s ignored by accessibility tools to avoid repetitive information for screen reader user.

For an **interactive avatar or badge**, provide a tooltip and an alternative text to indicate the available action.

For details on screen reader support and Accessible Rich Internet Applications (ARIA), see [UI5 Screen Reader Support](https://ui5.sap.com/#/topic/33fae3482358438e93daea5232527093) and [WAI-ARIA Authoring](https://www.w3.org/TR/wai-aria-1.2/).

<a id="usage-content"></a>

## Content

<a id="usage-localization"></a>

### Localization

<a id="usage-initials-1"></a>

#### Initials

Some languages don’t build on an alphabet, or don’t use initials at all. In such cases, the gender-neutral person icon is displayed instead.

<a id="usage-reading-direction"></a>

#### Reading direction

For right-to-left languages, such as Arabic or Hebrew, the position of the avatar badge is mirrored. This way, badge placement aligns naturally with the reading direction.

![Badge placement: bottom-left in RTL avatars](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/avatar/media_198a5785b834f2df8358c041bdc674cb19cb6b45e.png?width=750&format=png&optimize=medium)

Left-to-right avatar badges

![Badge placement: bottom-left in RTL avatars](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/avatar/media_1d5aabe138953ac391b25f9a29e8e1e5429f2f83e.png?width=750&format=png&optimize=medium)

Right-to-left avatar badges

<a id="usage-framework-comparison"></a>

## Framework Comparison

Some behaviors differ between frameworks due to implementation specifics. The table below summarizes the differences between SAPUI5 and SAP Web Components and lists the framework-specific patterns.

\<div\> \<div data-valign\="middle"\>Feature\</div\> \<div data-valign\="middle"\>SAPUI5\</div\> \<div data-valign\="middle"\>SAP Web Components\</div\> \</div\> \<div\> \<div data-valign\="middle"\>The avatar’s \<strong\>active/toggled\</strong\> state adopts the standard button styling and remains visible even when it loses focus. For more information, see the \<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Favatar%2F%23interaction-states"\>Interaction States\</a\> section.\</div\> \<div\>Available\</div\> \<div data-valign\="middle"\>Not Available\</div\> \</div\> \<div\> \<div data-valign\="middle"\>\<strong\>Tooltip\</strong\> explanations for avatar badges clarify the badge’s action and reduce user confusion. For more information, see the \<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Favatar%2F%23tooltip"\>Tooltip\</a\> section.\</div\> \<div\>Available\</div\> \<div data-valign\="middle"\>In Progress\</div\> \</div\>

<a id="usage-related-links"></a>

## Related Links

<a id="usage-guidelines-1"></a>

#### Guidelines

**Components**\
[Image](image.md#page-top)\
[Carousel](carousel.md#page-top)

<a id="usage-implementation-1"></a>

#### Implementation

**SAPUI5**\
[Avatar](https://ui5.sap.com/#/entity/sap.m.Avatar) (sample)\
[Avatar](https://ui5.sap.com/#/api/sap.m.Avatar) (API reference)

**SAP Web Components**\
[Avatar](https://ui5.github.io/webcomponents/components/Avatar/)

<a id="usage-ui-kit-figma"></a>

#### UI Kit (Figma)

[SAP Fiori for Web UI Kit](https://www.figma.com/community/file/1494295794601744471/sap-fiori-for-web-ui-kit) / Avatar

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/avatar/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/avatar": {"": "page-top", "avatar": "page-top", "usage": "tab-usage", "intro": "usage-intro", "component-availability": "usage-component-availability", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "content-types": "usage-content-types", "images": "usage-images", "initials": "usage-initials", "placeholder-icons": "usage-placeholder-icons", "background-color": "usage-background-color", "interaction-types": "usage-interaction-types", "shape-types": "usage-shape-types", "size-types": "usage-size-types", "predefined-sizes": "usage-predefined-sizes", "custom-sizes": "usage-custom-sizes", "scale-types": "usage-scale-types", "states": "usage-states", "component-states": "usage-component-states", "interaction-states": "usage-interaction-states", "value-states": "usage-value-states", "behavior-and-interaction": "usage-behavior-and-interaction", "focus": "usage-focus", "fallback-icon": "usage-fallback-icon", "tooltip-badge-info-large-_-sapui5-only": "usage-tooltip-badge-info-large-_-sapui5-only", "responsiveness": "usage-responsiveness", "accessibility": "usage-accessibility", "keyboard-navigation": "usage-keyboard-navigation", "screen-reader-support": "usage-screen-reader-support", "content": "usage-content", "localization": "usage-localization", "initials-1": "usage-initials-1", "reading-direction": "usage-reading-direction", "framework-comparison": "usage-framework-comparison", "related-links": "usage-related-links", "guidelines-1": "usage-guidelines-1", "implementation-1": "usage-implementation-1", "ui-kit-figma": "usage-ui-kit-figma"}, "/design-system/fiori-design-web/v1-154/ui-elements/avatar/usage": {"": "tab-usage", "intro": "usage-intro", "component-availability": "usage-component-availability", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "content-types": "usage-content-types", "images": "usage-images", "initials": "usage-initials", "placeholder-icons": "usage-placeholder-icons", "background-color": "usage-background-color", "interaction-types": "usage-interaction-types", "shape-types": "usage-shape-types", "size-types": "usage-size-types", "predefined-sizes": "usage-predefined-sizes", "custom-sizes": "usage-custom-sizes", "scale-types": "usage-scale-types", "states": "usage-states", "component-states": "usage-component-states", "interaction-states": "usage-interaction-states", "value-states": "usage-value-states", "behavior-and-interaction": "usage-behavior-and-interaction", "focus": "usage-focus", "fallback-icon": "usage-fallback-icon", "tooltip-badge-info-large-_-sapui5-only": "usage-tooltip-badge-info-large-_-sapui5-only", "responsiveness": "usage-responsiveness", "accessibility": "usage-accessibility", "keyboard-navigation": "usage-keyboard-navigation", "screen-reader-support": "usage-screen-reader-support", "content": "usage-content", "localization": "usage-localization", "initials-1": "usage-initials-1", "reading-direction": "usage-reading-direction", "framework-comparison": "usage-framework-comparison", "related-links": "usage-related-links", "guidelines-1": "usage-guidelines-1", "implementation-1": "usage-implementation-1", "ui-kit-figma": "usage-ui-kit-figma"}} -->
