# Feed and Notes

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/feedinput)

Feeds and notes are commonplace in many SAP Fiori applications. The sap.m.FeedInput control allows users to input and post plain text, while the sap.m.FeedListItem control handles and displays this text.

<a id="page-sapmfeedinput--sapmfeedlistitem"></a>

#### sap.m.FeedInput \| sap.m.FeedListItem

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/feedinput/usage)

<a id="usage-intro"></a>

## Intro

Feeds and notes are commonplace in many SAP Fiori applications. The [sap.m.FeedInput](https://sapui5nightly.int.sap.eu2.hana.ondemand.com/#/sample/sap.m.sample.FeedInput/preview) control allows users to input and post plain text, while the [sap.m.FeedListItem](https://sapui5nightly.int.sap.eu2.hana.ondemand.com/#/sample/sap.m.sample.FeedListItem/preview) control handles and displays this text. Both can be used individually, but they also complement each other well to create a simple feed or notes control.

<a id="usage-usage"></a>

## Usage

<a id="usage-feed-input"></a>

### Feed Input

<a id="usage-use-the-feed-input-if"></a>

#### Use the feed input if:

- A user needs to input small amounts of text without formatting.
- You expect multiple instances, such as notes or feed entries.

<a id="usage-do-not-use-the-feed-input-if"></a>

#### Do not use the feed input if:

- The user needs to format the text (rich text editor).
- You need only a single text box instance. In this case, use the [text area](text-area.md#page-top) (for multiple lines) or the [text control](text.md#page-top) (for a single line).

<a id="usage-combination-of-both-controls-as-feed-or-notes-control"></a>

### Combination of Both Controls (as Feed or Notes Control)

<a id="usage-use-both-controls-if"></a>

#### Use both controls if:

- You need a feed to show textual posts.
- Your users need to input notes.

<a id="usage-do-not-use-both-controls-if"></a>

#### Do not use both controls if:

- You expect extensive social interaction in the feed.
- Users need to reply at item level instead of creating a new post.
- You want to display SAP Jam feeds.

In these cases, use the [social timeline](timeline.md) instead (requires SAP Jam).

<a id="usage-responsiveness"></a>

## Responsiveness

Due to their responsive behavior, both controls can be used in small and large view ports or screens.

For better usability, we highly recommend that you do not stretch the controls across the full width on large screens – 2/3 or even 1/2 works just fine. This can easily be achieved using the grid layout .

![Feed – Size S](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/feedinput/media_11b7a529fcc4ef4db57e1f2259811def5acfc7da4.png?width=750&format=png&optimize=medium)

*Feed – Size S*

![Feed – Size M](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/feedinput/media_190be332098de41ee24dfdfb5465824e2f41f4546.png?width=750&format=png&optimize=medium)

*Feed – Size M*

![Feed – Size L](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/feedinput/media_19e024fdae7fe3bbf1ae346cb62bb32508590ffa0.png?width=750&format=png&optimize=medium)

*Feed – Size L*

When the width of the available space falls below 25 rem (for example, in portrait mode on smartphones), the two controls respond as follows:

- If a user image previously appeared in the feed input, it will be omitted in narrow screens to give the text field more space.
- If there is no user image, there will be no visual change.

![Feed input – Responsiveness](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/feedinput/media_1352a18bb3a1c31bfbd068d73644dfc3818503499.png?width=750&format=png&optimize=medium)

*Feed input – Responsiveness*

In the feed list item, the user’s name, image, and the time stamp move on top of the text. If there is no image, the name and time stamp are left-aligned together with the text.

![Feed list item – Responsiveness – With image](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/feedinput/media_161333777422739b3f77a1e6d4776ba53e247c2fd.png?width=750&format=png&optimize=medium)

*Feed list item – Responsiveness – With image*

![Feed list item – Responsiveness – Without image](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/feedinput/media_170d613158340144ae043b92504abf9b976d3c0e1.png?width=750&format=png&optimize=medium)

*Feed list item – Responsiveness – Without image*

<a id="usage-layout"></a>

## Layout

<a id="usage-feed-input-1"></a>

### Feed Input

The feed input consists of:

- A text input field with a placeholder (input prompt)\
  Example: *Add a comment*
- A *Send* button
- An optional user image

You can also choose not to show user images at all. In this case, the size of the input area increases automatically.

![Feed input – Layout – With user image](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/feedinput/media_1a62e94cc50756274feee1afa4d671a888f2d48fa.png?width=750&format=png&optimize=medium)

*Feed input – Layout – With user image*

![Feed input – Layout – With generic user image](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/feedinput/media_1386796ab00f567c1214e785c24da8b22db207123.png?width=750&format=png&optimize=medium)

*Feed input – Layout – With generic user image*

![Feed input – Layout – Without user image](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/feedinput/media_156ee81740016e8ff07433fcb719bc925b20f0774.png?width=750&format=png&optimize=medium)

*Feed input – Layout – Without user image*

<a id="usage-feed-list-item"></a>

### Feed List Item

The feed list item consists of the user’s name and an optional picture of the user who wrote the note or update. The name can contain a link that triggers a quick overview of the user’s profile data. The actual text written by the user follows the name. Below it is a separate byline that can contain a time stamp and an attribute in the form of free text. This allows you to put in your own attribute, such as *Approval*, *Internal*, or *External*. Both the time stamp and the attribute are optional.

If the name is a link, the picture should also be linked with the same attributes.

![Feed list item – With user image and linked name](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/feedinput/media_14f037ab9c07dac9aeb32c494e49e7f1da8cebc1d.png?width=750&format=png&optimize=medium)

*Feed list item – With user image and linked name*

If the user does not have a picture assigned, a placeholder is shown instead:

![Feed list item – With generic user image and linked name](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/feedinput/media_1a0a4d6847b6a6a2a07b8d07603d5f1c11978396b.png?width=750&format=png&optimize=medium)

*Feed list item – With generic user image and linked name*

The name (and picture) can also be read-only, that is, without a link:

![Feed list item – With user image but without links](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/feedinput/media_19486d2c3e602b1af2840b96224cd8fb4a16ec512.png?width=750&format=png&optimize=medium)

*Feed list item – With user image but without links*

If the app does not support user images, they can be omitted:

![Feed list item – Without user image but with linked name](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/feedinput/media_102f347b2d114438e85e752a904bc3a309ae56cff.png?width=750&format=png&optimize=medium)

*Feed list item – Without user image but with linked name*

Here, too, the name can be read-only:

![Feed list item – Without user image and read-only name](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/feedinput/media_16a4dd98ef90e6f2e0e5c4092c8da1e4996a86a86.png?width=750&format=png&optimize=medium)

*Feed list item – Without user image and read-only name*

It’s also possible to display rich text (formatted text) in the feed list item. This feature should be handled with care as it allows for countless custom layouts.

Please see that you use it responsibly and provide your users with a consistent experience. Only deviate from the default layout and font if absolutely required by the use case.

Example use case: Render URLs as links.

![Feed list item – Layout – Rich text](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/feedinput/media_11e80d8d33972a5d4d52837ae37654edcd0c1b80c.png?width=750&format=png&optimize=medium)

*Feed list item – Layout – Rich text*

information

The items in the feed list must be **homogeneous**. This means that they must contain the same layout and visualization. For example, it is not possible to have a feed containing both linked and plain names, or both user images and default images.

<a id="usage-special-case-multiple-types-of-notes"></a>

### Special Case: Multiple Types of Notes

Apps sometimes need to discern between different types of notes. There is an easy way to allow users to choose which type they want to see or add to the list.

You can place a toolbar containing a [select control](select.md#page-top) at the top of the feed input control. From there, users can select the type of notes, such as *Internal Notes* or *External Notes*. The list of notes must contain only the type selected. If the user adds a note via the feed input, the type must be set automatically according to the selection.

<a id="usage-interaction--note-types"></a>

### Interaction – Note Types

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/feedinput/media_189877d7fc5ec93f0bc8d6c2a46c752d55df3a2ab.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/feedinput/media_1a41bd92d1eada5cfd82e97d4b59816e957c9ef3b.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/feedinput/media_1746f4189ff17abbc74102174bbf273ef961bcbea.png?width=750&format=png&optimize=medium)

<a id="usage-components"></a>

## Components

The [feed input](https://sapui5nightly.int.sap.eu2.hana.ondemand.com/#/sample/sap.m.sample.FeedInput/preview) and [feed list item](https://sapui5nightly.int.sap.eu2.hana.ondemand.com/#/sample/sap.m.sample.FeedListItem/preview) do not contain subcontrols. However, you can easily combine them to create a simple feed or notes control.

Although the feed input counts as a single control, the input area inherits its behavior from the [sap.m.TextArea](text-area.md#page-top) control.

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

<a id="usage-send-message"></a>

### Send Message

Initially, the feeder contains a placeholder (input prompt), and the *Send* button is disabled, with reduced opacity.

Clicking into the input field puts the focus on the field and allows to start typing.

When the user starts to type, the placeholder disappears and the *Send* button becomes active and more prominent.

If the available width is below 25 rem (for example, in portrait mode on a smartphone), the picture is removed.

To send the text, the user must explicitly click the *Send* button. Pressing Enter on the keyboard (on-screen or physical) results in a line break.

![Feed input – Behavior](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/feedinput/media_1e43e64b7cda0ed6b1c80f93758192eaedb09357d.png?width=750&format=png&optimize=medium)

*Feed input – Behavior*

<a id="usage-show-more-text"></a>

### Show More Text

When the text exceeds a certain number of characters (you can overwrite the default value), the rest of the text is truncated and a *MORE* link appears after the truncated section.

The *MORE* link indicates the possibility of expanding the section of the feed list item itself. Hovering over the link underlines it.

<a id="usage-show-less-text"></a>

### Show Less Text

When the user expands the text, the name of this link changes to *LESS*, but still behaves the same way as before.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/feedinput/media_14e615b27cc8f40fd817dcc9b4a90ce2a7e0b1d81.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/feedinput/media_10cc560b8effdce4ca38531628dbfa8a339aef335.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/feedinput/media_12d12b43b4e5609560d3c4c8e5f075a7705f44bb9.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/feedinput/media_1992e860dc75f7751e77ea8ea4011cbcd6b7de8fb.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/feedinput/media_14e615b27cc8f40fd817dcc9b4a90ce2a7e0b1d81.png?width=750&format=png&optimize=medium)

Modify “MORE” / “LESS” links to “More / Less” to be consistent with other components.

![More link](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/feedinput/media_1b66c17f3314d192322918db2008c52c7e7b02734.png?width=750&format=png&optimize=medium)

*More link*

<a id="usage-feed-and-notes-in-tables"></a>

### Feed and Notes in Tables

In tables, users sometimes need to see if an object has a comment (or feed or note) without further navigation, and even be able to add/edit right from the table.

Add an additional column, named according to the type of user input, such as *Comment*, *Note*, or *Feed*.

Place a link inside each cell with the appropriate action (row: *Comment*, link: *Comment* / row: *Feed*, link: *Post*).\
If there can be more than one item, add a counter after the text as well (see example on the right).

This solution works with **every** table control.

![Feed and notes in tables (1)](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/feedinput/media_1687d26ace54c96833ef628d7678bee870bc7f780.png?width=750&format=png&optimize=medium)

*Feed and notes in tables (1)*

**Optional**:\
Depending on the use case, it might help users if they can see the latest note. The [responsive table](responsive-table.md#page-top) allows the feed list item (sap.m.FeedListItem) to be used inside a cell.

Reduce the property “maxCharacters” to an amount that your table can handle.\
Note that once the maximum number of characters has been reached, a *MORE* link allows users to expand the text. Technically, this is no problem for the responsive table, but you need to ensure that the layout of your page allows this kind of expansion.

Place a link below the feed list item to allow users to add something (as described above).

![Feed and notes in tables (2)](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/feedinput/media_15cb1044b13a63bd21d7f5359389404c9d6672ca7.png?width=750&format=png&optimize=medium)

*Feed and notes in tables (2)*

When the user clicks a link, such as *Comment* or *Note*, display a [dialog](https://sapui5nightly.int.sap.eu2.hana.ondemand.com/#/entity/sap.m.Dialog/samples) showing all comments (notes, feed entries, and so on) along with possible actions, such as *Add* or *Edit*, depending on your use case.

There are several ways to show notes (comments, feed entries, and so on) in a dialog:

- You can use the feed list item (and feed input) as described in this article.
- If only one single note is allowed, you can use the [text area](text-area.md#page-top).
- For a large feed, you can use the [timeline control](timeline.md#page-top) (SAP Jam is required for social features).

<a id="usage-actions-on-feed-list-items"></a>

### Actions On Feed List Items

Applications can define actions that users can perform on individual feed posts. The two most typical actions are *Edit* and *Delete*. Other actions can be introduced as required by the use case. To keep the feed as lightweight as possible, don’t overwhelm users with too many actions or complicated actions (max. 5 per post).

![Interaction \- Actions](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/feedinput/media_1a1fbfa4bcb3f2b8a5287f62c6d40412dfa569c08.png?width=750&format=png&optimize=medium)

*Interaction – Actions*

<a id="usage-styles"></a>

## Styles

By default, feed entries are separated by divider lines. We recommend that these separators remain enabled, since they help distinguish between individual posts. However, if your list is expected to hold only a handful of entries, you can disable the separators by setting the *showSeparators* property at list level (not at list item level) to *none*.

<a id="usage-guidelines"></a>

## Guidelines

Because the feed list item is built on the basis of the standard list item, it inherits multiple properties that may not make sense in a feed use case.

**Use only properties that are described in this article.** Especially making the entire feed list item clickable can lead to functional issues and usability problems.

Don’t stretch the feed input or the feed list items across large screens (size L and beyond). This will have a negative effect on usability and readability. Instead, only use 1/3 or even 1/2 of the screen. Implement this with the grid layout .

If you display formatted text (rich text) in the feed list item, use formatting that is beneficial to users, **not decorative formatting**. Use formatting responsibly, and provide your users with a consistent experience. Deviate from the default layout and font only if absolutely required by the use case (example: render URLs as links).

<a id="usage-resources"></a>

## Resources

<a id="usage-implementation-1"></a>

#### Implementation

- [Feed Input](https://ui5.sap.com/#/entity/sap.m.FeedInput) (SAPUI5 samples)
- [Feed List Item](https://ui5.sap.com/#/entity/sap.m.FeedListItem) (SAPUI5 samples)
- [Feed Content](https://ui5.sap.com/#/entity/sap.m.FeedContent) (SAPUI5 samples)
- [Feed Input](https://ui5.sap.com/#/api/sap.m.FeedInput) (SAPUI5 API reference)
- [Feed List Item](https://ui5.sap.com/#/api/sap.m.FeedListItem) (SAPUI5 API reference)
- [Feed Content](https://ui5.sap.com/#/api/sap.m.FeedContent) (SAPUI5 API reference)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/feedinput/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/feedinput": {"": "page-top", "feed-and-notes": "page-top", "sapmfeedinput--sapmfeedlistitem": "page-sapmfeedinput--sapmfeedlistitem", "usage": "tab-usage", "intro": "usage-intro", "feed-input": "usage-feed-input", "use-the-feed-input-if": "usage-use-the-feed-input-if", "do-not-use-the-feed-input-if": "usage-do-not-use-the-feed-input-if", "combination-of-both-controls-as-feed-or-notes-control": "usage-combination-of-both-controls-as-feed-or-notes-control", "use-both-controls-if": "usage-use-both-controls-if", "do-not-use-both-controls-if": "usage-do-not-use-both-controls-if", "responsiveness": "usage-responsiveness", "layout": "usage-layout", "feed-input-1": "usage-feed-input-1", "feed-list-item": "usage-feed-list-item", "special-case-multiple-types-of-notes": "usage-special-case-multiple-types-of-notes", "interaction--note-types": "usage-interaction--note-types", "components": "usage-components", "behavior-and-interaction": "usage-behavior-and-interaction", "send-message": "usage-send-message", "show-more-text": "usage-show-more-text", "show-less-text": "usage-show-less-text", "feed-and-notes-in-tables": "usage-feed-and-notes-in-tables", "actions-on-feed-list-items": "usage-actions-on-feed-list-items", "styles": "usage-styles", "guidelines": "usage-guidelines", "resources": "usage-resources", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/feedinput/usage": {"": "tab-usage", "intro": "usage-intro", "usage": "usage-usage", "feed-input": "usage-feed-input", "use-the-feed-input-if": "usage-use-the-feed-input-if", "do-not-use-the-feed-input-if": "usage-do-not-use-the-feed-input-if", "combination-of-both-controls-as-feed-or-notes-control": "usage-combination-of-both-controls-as-feed-or-notes-control", "use-both-controls-if": "usage-use-both-controls-if", "do-not-use-both-controls-if": "usage-do-not-use-both-controls-if", "responsiveness": "usage-responsiveness", "layout": "usage-layout", "feed-input-1": "usage-feed-input-1", "feed-list-item": "usage-feed-list-item", "special-case-multiple-types-of-notes": "usage-special-case-multiple-types-of-notes", "interaction--note-types": "usage-interaction--note-types", "components": "usage-components", "behavior-and-interaction": "usage-behavior-and-interaction", "send-message": "usage-send-message", "show-more-text": "usage-show-more-text", "show-less-text": "usage-show-less-text", "feed-and-notes-in-tables": "usage-feed-and-notes-in-tables", "actions-on-feed-list-items": "usage-actions-on-feed-list-items", "styles": "usage-styles", "guidelines": "usage-guidelines", "resources": "usage-resources", "implementation-1": "usage-implementation-1"}} -->
