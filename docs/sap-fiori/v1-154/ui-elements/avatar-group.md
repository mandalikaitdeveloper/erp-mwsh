# Avatar Group

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/avatar-group)

The avatar group displays a number of avatars, which act as a digital representation of a user.

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/avatar-group/usage)

This guideline now covers both SAPUI5 and SAP Web Components. [Learn more](../discover/get-started/ui-elements-sap-design-system.md#page-transition-to-unified-component-guidelines).

Information

Icon

false

<a id="usage-intro"></a>

## Intro

The avatar group is a visual element that displays several [avatars](avatar.md#page-top) together, indicating that more than one person or business entity is associated with an item. It’s typically used to represent a group of people who belong together – for example, members of a project team or department.

![Avatar group showing overlapping circular avatars with a mix of initials, avatar icons, a photo of a person’s face, and a \+8 overflow button.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/avatar-group/media_1f6b95c4b8042c5ef1822a2cfc58a9120358fbba3.png?width=750&format=png&optimize=medium)

*Avatar group*

<a id="usage-component-availability"></a>

### Component availability

The avatar group component is available in the following libraries:

\<div\> \<div data-valign\="middle"\>Library\</div\> \<div data-valign\="middle"\>Technical Name\</div\> \<div data-valign\="middle"\>Identifier\</div\> \</div\> \<div\> \<div data-valign\="middle"\>SAPUI5 Demo Kit\</div\> \<div\>\<a href\="https%3A%2F%2Fui5.sap.com%2F%23%2Fentity%2Fsap.f.AvatarGroup"\>sap.f.AvatarGroup\</a\>\</div\> \<div data-valign\="middle"\>:badge, info, large, \_, SAPUI5:\</div\> \</div\> \<div\> \<div data-valign\="middle"\>SAP Web Components\</div\> \<div data-valign\="middle"\>\<a href\="https%3A%2F%2Fui5.github.io%2Fwebcomponents%2Fcomponents%2FAvatarGroup%2F"\>ui5-avatar-group\</a\>\</div\> \<div data-valign\="middle"\>:badge, info, large, \_, SAP Web Components:\</div\> \</div\> \<div\> \<div data-valign\="middle"\>SAP Fiori for Web UI Kit (Figma)\</div\> \<div data-valign\="middle"\>\<a href\="https%3A%2F%2Fwww.figma.com%2Fcommunity%2Ffile%2F1494295794601744471"\>Avatar Group\</a\>\</div\> \<div data-valign\="middle"\>:badge, info, large, \_, Figma:\</div\> \</div\>

<a id="usage-when-to-use"></a>

## When to Use

**Do**

Use the avatar group to:

- Display a group of at least two people.
- Display several people who share something in common, such as a project or a team.

**Don't**

Don’t use the avatar group to:

- Display a gallery of simple images. Use the [carousel](carousel.md#page-top) instead.
- Display a single [avatar](avatar.md#page-top).
- Show visual content other than avatars.
- Show unrelated media or content types.

toptip

- Always display avatar groups horizontally.
- Use the [group](avatar-group.md#usage-group-type--focus-on-the-sum-of-people) type when it’s more important to show the avatar group as a whole.
- Use the [individual](avatar-group.md#usage-individual-type--focus-on-each-person) type when users need to focus on each person in the avatar group.
- Use the avatar group to display at least two avatars.
- Use size S by default for most layouts. Use sizes M or L only when avatars are key to the page.

<a id="usage-anatomy"></a>

## Anatomy

The avatar group component consists of the following elements:

1. **Avatar group:** Container that displays multiple avatars side by side.
2. **Overflow button:** Button that appears automatically if there isn’t enough space to show all avatars.
3. **Avatar:** Visual representation of a person, shown as an image, initials, or icon.

![Anatomy of avatar group with numbered pointers for the avatar group container, overflow button, and avatar.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/avatar-group/media_16b0d006883de9c04ca63b2a13a738e7c35db4894.png?width=750&format=png&optimize=medium)

Anatomy of an avatar group

<a id="usage-types"></a>

## Types

<a id="usage-display-types"></a>

### Display types

The avatar group offers two display types: [Group](avatar-group.md#usage-group-type--focus-on-the-sum-of-people) and [Individual](avatar-group.md#usage-individual-type--focus-on-each-person).

In both cases, the order of the avatars can be defined flexibly – for example, alphabetical, history-based, or random.

Avatar groups support multiple variants, including avatars that show images, initials, or icons. These elements can also be combined in different ways to suit your needs.

**Note:** The avatar group reuses the avatar component and its logic. If a person’s image is not available, the person’s initials are displayed. If there are more than three initials or the language system doesn’t support initials, the avatar displays a gender-neutral person icon.

<a id="usage-group-type--focus-on-the-sum-of-people"></a>

#### Group type – focus on the sum of people

Use the group type when it’s more important to show the group as a whole. This type displays avatars with partial overlap to save space. It’s commonly used in cards, org charts, or when representing large groups (100\+ people).

This is the **default** type.

![Group type avatar group with partial overlap to represent the sum of people.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/avatar-group/media_164b1f7fe5427d46468b7bd79c5500ae022dd133a.png?width=750&format=png&optimize=medium)

*Group type*

<a id="usage-individual-type--focus-on-each-person"></a>

#### Individual type – focus on each person

Use the individual type when users need to focus on each person in the group. Avatars are shown side by side without overlapping. This type works well for smaller groups like project teams or department members, where users may want to view details about individuals (for example, via a business card).

![Individual type avatar group with side-by-side non-overlapping avatars to focus on each person.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/avatar-group/media_1a93becd4879e167592c40bf5779ee60bd4658a9c.png?width=750&format=png&optimize=medium)

*Individual type*

guideline

- Always provide a clear [label](label.md#page-top) or description for either type of avatar group.
- Always display avatar groups horizontally.
- The avatar group must contain at least two avatars.
- Once you’ve decided on the avatar order that best fits your use case (for example, alphabetical), use it consistently within your app.

<a id="usage-size-types"></a>

### Size types

The avatar group supports the different sizes of the [avatar](avatar.md#page-top) component.

**A:** Size XS\
**B:** Size S\
**C:** Size M\
**D:** Size L\
**E:** Size XL

![Five avatar groups displayed in different sizes in ascending order: XS, S, M, L, XL.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/avatar-group/media_18bfeb7e40b2843a2c22e7546a12341a707a79710.png?width=750&format=png&optimize=medium)

*Avatar group sizes*

<a id="usage-scale-types"></a>

### Scale types

You can specify how the original image fits into every avatar in the group:

- **Cover** (default): The size of the image is scaled up to completely cover the avatar area. As a result, parts of the image may be outside the avatar shape. Use the “cover” fit type if the focal point is in the center of the image.
- **Contain**: The image is scaled down to fit into the component area. The entire image is displayed but might not fully fill the shape. In this case, the avatar displays a default background color. The image itself is always centered inside the shape. Use the “contain” fit type for images that need to be displayed in full.

Scale types “cover” (left) and “contain” (right)

![Scale types for avatar images: Left – "Cover" (default) scales up to fill the avatar area, cropping edges for centered focal points; Right – "Contain" scales down to fit the full image inside, centering it with background fill.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/avatar-group/media_19fcd6affec442a467701f55d926ce82bfb28ba5b.png?width=750&format=png&optimize=medium)

<a id="usage-states"></a>

## States

<a id="usage-component-states"></a>

### Component states

The avatar group component supports the following component states: enabled, disabled, and hidden.

![Group and individual avatar group types in different component states: enabled (top) and disabled (bottom).](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/avatar-group/media_1721656663900e4b9cd45cf1030b91adcc32f895d.png?width=750&format=png&optimize=medium)

*Avatar group component states: enabled (top), disabled (bottom)*

For more information, see [Component States](../foundations/interaction/states/interaction-foundations-component-states.md#page-top).

<a id="usage-interaction-states"></a>

### Interaction states

The avatar group component supports the following interaction states: regular, hover and down.

![Regular interaction state for group (left) and individual (right) avatar group types.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/avatar-group/media_1aef877c822282707dd228d7f443a452658d0b6ed.png?width=750&format=png&optimize=medium)

*“Regular” interaction state for avatar group (group and individual type)*

![Hover interaction state for group (left) and individual (right) avatar group types, showing a border around all avatar circles upon mouse over.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/avatar-group/media_1b6df407a39d6c897bf7cd30af90ac5592c9b535d.png?width=750&format=png&optimize=medium)

*“Hover” interaction state for avatar group (group and individual type)*

![Down interaction state for group avatars with white backgrounds (left) and individual avatars (right), showing pressed circles with white background fill.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/avatar-group/media_1fc237cb3b94bf4241228d683d6f137aab04179c4.png?width=750&format=png&optimize=medium)

*“Down” interaction state for avatar group (group and individual type)*

For more information, see [Interaction States](../foundations/interaction/states/interaction-foundations-interaction-states.md#page-top).



<a id="usage-focus-state"></a>

### Focus state

Clicking an avatar group (**type: group**) or selecting it via keyboard activates its focus state, visualized with a solid line around the avatar group.

![Focus state for group avatars (left) and individual avatars (right): focused with blue border, unfocused without border.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/avatar-group/media_1f24dd8c3532eec549f7799f9a496882482eb77cd.png?width=750&format=png&optimize=medium)

*Focused (left) and unfocused (right) avatar group (type: group)*

Clicking an individual avatar within avatar group (**type: individual**) or selecting it via keyboard activates its focus state, visualized with a solid line surrounding the individual avatar.

![Individual avatar groups in focused state (left, with blue border on the SR avatar only) and unfocused state (right, without border).](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/avatar-group/media_1aec8e38b5d7710bd0ad1571c6934c38094ec92b3.png?width=750&format=png&optimize=medium)

*Focused (left) and unfocused (right) avatar group (type: individual)*

For more information, see [Focus States](../foundations/interaction/interaction-design-foundations-states.md#page-focus-state).

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

<a id="usage-mouse-interaction"></a>

### Mouse interaction

<a id="usage-type-group"></a>

#### Type: group

In group mode, the entire avatar group acts as one interactive area.

Moving the cursor over the avatar group triggers the **hover state**.

![Hover state of group type avatar, where the entire group of overlapping circles acts as one interactive area.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/avatar-group/media_13bcad18b590f847dcaed80a64c4cc58b31fa1356.png?width=750&format=png&optimize=medium)

*Hover state of an avatar group (type: group)*

While the user holds down the left mouse button, the entire avatar group displays the **down state** and receives focus.

![Down state of a group avatar showing all circles with white backgrounds and a blue border around the entire group.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/avatar-group/media_168abcf4288d088656584b6c6064d4e6aac1b057a.png?width=750&format=png&optimize=medium)

*Down state of an avatar group (type: group)*

On release, an overview of all avatars appears, including those in the overflow. By default, the full avatar group opens in a [popover](popover.md#page-top), but app teams can also display it on a details page.

When the popover opens, the avatar group returns to its default state, and the focus state moves to the first avatar in the popover.

![Group avatar with a popover appearing after releasing avatar group with overview of all avatars.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/avatar-group/media_1e21b2331fe8b749ed0e1bcd59a66306332e846da.png?width=750&format=png&optimize=medium)

*A popover appears after releasing the avatar group*

Clicking outside the popover closes it and returns the avatar group to its **regular state**.

![Regular state of group avatar to which the component returns after clicking outside a popover.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/avatar-group/media_16667f7d9fe5810e4b6371048b0e19af4244cbadd.png?width=750&format=png&optimize=medium)

*Regular state of an avatar group (type: group)*

<a id="usage-type-individual"></a>

#### Type: individual

Each avatar and the overflow avatar respond individually to user interaction. When the type is set to "Individual," hovering over an avatar only applies the **hover state** to that specific avatar, not to the entire avatar group.

![Hover state of individual avatar group showing a border around an individual circle upon mouse over.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/avatar-group/media_1cd065dc115d537f3374b1b6b15622d0065682374.png?width=750&format=png&optimize=medium)

*Hover state of an avatar group (type: individual)*

While the user holds down the left mouse button, the selected avatar within the group displays the **down state** and receives focus.

![Down state of individual avatar group showing a pressed circle with a blue border and a white background.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/avatar-group/media_11e2466b24c5c606407699553fd73ffca58b72a06.png?width=750&format=png&optimize=medium)

*Down state of an avatar group (type: individual)*

Releasing the avatar triggers the action. A [popover](popover.md#page-top) appears, displaying additional information about the avatar. The content of the popover depends on the information that needs to be shown about the person.

![Popover showing information about the person in the avatar, appearing after releasing the avatar.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/avatar-group/media_1e51f2a84eb998a4296348b1c6812ec23fe27d223.png?width=750&format=png&optimize=medium)

*A popover appears after releasing the avatar*

Clicking outside the popover closes it, and the avatar group stays in its **regular state**.

![Regular state of individual avatar group showing circles without borders and with different color backgrounds.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/avatar-group/media_17c8e47ced9e4c03ffc2447913bcdf5e6749f330b.png?width=750&format=png&optimize=medium)

*Regular state of an avatar group (type: individual)*

<a id="usage-overflow-button"></a>

#### Overflow button

While the user holds down the left mouse button, the overflow button displays the **down state** and receives focus.

![Down state of an overflow button in an individual avatar group showing a blue border around the pressed overflow circle.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/avatar-group/media_1565b1801cda12bd53236d5d507e2a2ac1cc203e0.png?width=750&format=png&optimize=medium)

*Down state of the overflow button in the avatar group (type: individual)*

On a release, a [popover](popover.md#page-top) appears, displaying all avatars in the group, including those in the overflow. The overflow button returns to its default state, and the focus state moves to the first avatar in the popover.

![An individual avatar group showing a popover after under an overflow button after releasing it.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/avatar-group/media_14afca0cca29ae10372b5c49d6da017faabe2f461.png?width=750&format=png&optimize=medium)

*A popover appears after releasing the overflow button*

Clicking outside the popover closes it, and the avatar group stays in its **regular state**.

<a id="usage-overflow-popover-content"></a>

#### Overflow (popover) content

When users interact with the overflow shape, they expect information about the “overflowed” avatars. By default, an overview of all “overflowed” avatars is displayed directly in a [popover](popover.md#page-top). **Adapt the content in the popover** to your individual app needs. We recommend displaying additional information for each avatar.

![Minimum overflow popover (left) showing only avatars and popover version (right) showing context-specific information, in this case the person’s name and their role at work.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/avatar-group/media_1095a9b9a656290b1cc670e173695b46f1a1d2e39.png?width=750&format=png&optimize=medium)

*Minimum version of the overflow popover (left), popover with context-specific information (right)*

<a id="usage-interacting-with-avatars-in-the-overflow-popover"></a>

#### Interacting with avatars in the overflow popover

When an avatar is in the [overflow popover](avatar-group.md#usage-overflow-popover-content), the user should have access to the same detailed information as for avatars displayed in the visible group outside the overflow. Choosing the avatar either triggers navigation within the popover or navigation to another page (for example, with a person’s profile).

![Individual group avatar showing the user journey from an overflow button to overflow popover and avatar details.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/avatar-group/media_1bc4aee15998847461bb456d7c3d4d7cbbc1d22a4.png?width=750&format=png&optimize=medium)

*Navigation from the overflow button to the overflow popover and avatar details*

guideline

- If the group has fewer than 100 avatars, try to show all of them in the popover. This is the minimum visualization for overflowed avatars.
- Recommended: Provide primary or secondary information in the overflow popover to offer additional value to the user. Carefully select which details should be primary and which should be secondary for display in the avatars, based on your user research findings.
- If you have more than 100 “overflowed” avatars, we recommend navigating to another page that displays all avatars properly. For example, you can display them in a [grid list](grid-list.md#page-top) together with primary or even secondary information. Ensure that the avatars in the list display in the same order as in the avatar group control on the page before.

<a id="usage-touch-enablement"></a>

### Touch enablement

On touch devices, users interact with the avatar group using a [single finger tap gesture](../foundations/interaction/gestures.md#page-tap-press-and-release), mirroring mouse click behavior but without hover states.

<a id="usage-tooltip-badge-info-large-_-sapui5-only"></a>

### Tooltip :badge, info, large, \_, SAPUI5 Only:

When enabled, the tooltip helps clarify the purpose or identity of each avatar. It appears on hover and provides additional context without interrupting the user experience.

When users hover over an avatar in an individual-type avatar group, a tooltip appears showing the person's name.

![Interactive individual avatar group with tooltip under the middle avatar showing the person's first and last name.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/avatar-group/media_117b75bd956c7727ae6529f94f2d756ba7de8aac7.png?width=750&format=png&optimize=medium)

*Interactive avatar group (type: individual) with a tooltip*

When users hover over a group-type avatar group, a tooltip appears showing the name of the entire group.

![Interactive group avatar with a cursor pointing at the middle circle and a "Nova Team" tooltip under it.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/avatar-group/media_10aa21e5058720b5738d239630235ffae9ffbee07.png?width=750&format=png&optimize=medium)

*Interactive avatar group (type: group) with a tooltip*

<a id="usage-responsiveness"></a>

## Responsiveness

<a id="usage-overflow-button-1"></a>

### Overflow button

The avatar group is responsive. If there isn’t sufficient space to display all the avatars in a group, the overflow button appears and one or more avatars move into the overflow popover. The circular overflow button indicates the exact number of avatars that can’t be displayed on the screen. The size of the overflow button supports up to 3 symbols before truncation.

If the number no longer fits within the overflow shape, the shape expands to accommodate it.

You can also define a custom overflow to display the full avatar group on a separate page. This is recommended if you have a large number of avatars.

![Avatar group with overflow button showing the number of hidden avatars in single (left) and double digit numbers (right).](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/avatar-group/media_160f0990cc8e7b9747ced417560073599f155b2fa.png?width=750&format=png&optimize=medium)

*Avatar group with overflow button*

<a id="usage-accessibility"></a>

## Accessibility

SAP follows international standards, such as WCAG and WAI-ARIA, and strives to make our business solutions accessible and inclusive.

For more information, see [Accessibility in SAP Fiori](https://www.sap.com/design-system/fiori-design-web/discover/sap-design-system/product-standards/accessibility-in-sap-fiori) and the [Accessibility Design Tools Handbook](https://www.sap.com/documents/2023/11/bc210d8b-977e-0010-bca6-c68f7e60039b.html).

<a id="usage-keyboard-navigation"></a>

### Keyboard navigation

The following keyboard combinations are supported by the SAPUI5 Avatar Group component.

\<div\> \<div\>Key combination\</div\> \<div\>What it does\</div\> \</div\> \<div\> \<div\>\<strong\>Tab\</strong\>\</div\> \<div\>Forward navigation. Moves the focus forward to the next interactive element.\</div\> \</div\> \<div\> \<div\>\<strong\>Shift \+ Tab\</strong\>\</div\> \<div\>Backward navigation.\</div\> \</div\> \<div\> \<div\>\<strong\>Enter/ Return\</strong\> or \<strong\>Spacebar\</strong\> or screen tap gesture\</div\> \<div\>Triggers the default action for the focused element, if available.\</div\> \</div\> \<div\> \<div\>\<strong\>Shift \+ F10\</strong\>\</div\> \<div\>Opens the context menu with all actions related to the focused element.\</div\> \</div\>

<a id="usage-screen-reader-support"></a>

### Screen reader support

For additional details on screen reader support and Accessible Rich Internet Applications (ARIA), see [UI5 Screen Reader Support](https://openui5nightly.hana.ondemand.com/topic/33fae3482358438e93daea5232527093) and [WAI-ARIA Authoring](https://www.w3.org/TR/wai-aria-1.2/).

<a id="usage-content"></a>

## Content

<a id="usage-localization"></a>

### Localization

The avatar group supports left-to-right (LTR) and right-to-left (RTL) reading directions.

![Individual and group avatars in left-to-right (LTR) mode, with overflow buttons displayed on the far right.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/avatar-group/media_1292a922ea233bdcbcedeeff0226d44cc8d1542f1.png?width=750&format=png&optimize=medium)

*Avatar group – left-to-right*

![Individual and group avatars in right-to-left (RTL) mode, with overflow buttons on the far left.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/avatar-group/media_1010bfdbceefaefaddc0c32ac47eadc47fbcbb5cd.png?width=750&format=png&optimize=medium)

*Avatar group – right-to-left*

<a id="usage-framework-comparison"></a>

## Framework Comparison

Some behaviors differ between frameworks due to implementation specifics. The table below summarizes the differences between SAPUI5 and SAP Web Components and lists the framework-specific patterns.

\<div\> \<div data-valign\="middle"\>Feature\</div\> \<div data-valign\="middle"\>SAPUI5\</div\> \<div data-valign\="middle"\>SAP Web Components\</div\> \</div\> \<div\> \<div data-valign\="middle"\>\<strong\>Tooltips\</strong\> can be used to help users identify avatars or understand their purpose. For more information, see the \<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fv1-145%2Fui-elements%2Favatar-group%2Fusage%23tooltip"\>Tooltip\</a\> section.\</div\> \<div\>Available\</div\> \<div data-valign\="middle"\>In progress\</div\> \</div\>

<a id="usage-related-links"></a>

## Related Links

<a id="usage-guidelines-1"></a>

#### Guidelines

**Components**\
[Avatar](avatar.md#page-top)\
[Popover](popover.md#page-top)\
[Link](link.md#page-top)

<a id="usage-implementation-1"></a>

#### Implementation

**SAPUI5**\
[Avatar Group](https://ui5.sap.com/#/entity/sap.f.AvatarGroup) (samples)\
[Avatar Group](https://ui5.sap.com/#/api/sap.f.AvatarGroup) (API reference)

**SAP Web Components**\
[Avatar Group](https://ui5.github.io/webcomponents/components/AvatarGroup/)

<a id="usage-ui-kit-figma"></a>

#### UI Kit (Figma)

[SAP Fiori for Web UI Kit](https://www.figma.com/community/file/1494295794601744471/sap-fiori-for-web-ui-kit) / Avatar Group

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/avatar-group/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/avatar-group": {"": "page-top", "avatar-group": "page-top", "usage": "tab-usage", "intro": "usage-intro", "component-availability": "usage-component-availability", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "display-types": "usage-display-types", "group-type--focus-on-the-sum-of-people": "usage-group-type--focus-on-the-sum-of-people", "individual-type--focus-on-each-person": "usage-individual-type--focus-on-each-person", "size-types": "usage-size-types", "scale-types": "usage-scale-types", "states": "usage-states", "component-states": "usage-component-states", "interaction-states": "usage-interaction-states", "focus-state": "usage-focus-state", "behavior-and-interaction": "usage-behavior-and-interaction", "mouse-interaction": "usage-mouse-interaction", "type-group": "usage-type-group", "type-individual": "usage-type-individual", "overflow-button": "usage-overflow-button", "overflow-popover-content": "usage-overflow-popover-content", "interacting-with-avatars-in-the-overflow-popover": "usage-interacting-with-avatars-in-the-overflow-popover", "touch-enablement": "usage-touch-enablement", "tooltip-badge-info-large-_-sapui5-only": "usage-tooltip-badge-info-large-_-sapui5-only", "responsiveness": "usage-responsiveness", "overflow-button-1": "usage-overflow-button-1", "accessibility": "usage-accessibility", "keyboard-navigation": "usage-keyboard-navigation", "screen-reader-support": "usage-screen-reader-support", "content": "usage-content", "localization": "usage-localization", "framework-comparison": "usage-framework-comparison", "related-links": "usage-related-links", "guidelines-1": "usage-guidelines-1", "implementation-1": "usage-implementation-1", "ui-kit-figma": "usage-ui-kit-figma"}, "/design-system/fiori-design-web/v1-154/ui-elements/avatar-group/usage": {"": "tab-usage", "intro": "usage-intro", "component-availability": "usage-component-availability", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "display-types": "usage-display-types", "group-type--focus-on-the-sum-of-people": "usage-group-type--focus-on-the-sum-of-people", "individual-type--focus-on-each-person": "usage-individual-type--focus-on-each-person", "size-types": "usage-size-types", "scale-types": "usage-scale-types", "states": "usage-states", "component-states": "usage-component-states", "interaction-states": "usage-interaction-states", "focus-state": "usage-focus-state", "behavior-and-interaction": "usage-behavior-and-interaction", "mouse-interaction": "usage-mouse-interaction", "type-group": "usage-type-group", "type-individual": "usage-type-individual", "overflow-button": "usage-overflow-button", "overflow-popover-content": "usage-overflow-popover-content", "interacting-with-avatars-in-the-overflow-popover": "usage-interacting-with-avatars-in-the-overflow-popover", "touch-enablement": "usage-touch-enablement", "tooltip-badge-info-large-_-sapui5-only": "usage-tooltip-badge-info-large-_-sapui5-only", "responsiveness": "usage-responsiveness", "overflow-button-1": "usage-overflow-button-1", "accessibility": "usage-accessibility", "keyboard-navigation": "usage-keyboard-navigation", "screen-reader-support": "usage-screen-reader-support", "content": "usage-content", "localization": "usage-localization", "framework-comparison": "usage-framework-comparison", "related-links": "usage-related-links", "guidelines-1": "usage-guidelines-1", "implementation-1": "usage-implementation-1", "ui-kit-figma": "usage-ui-kit-figma"}} -->
