# Group Feed Component

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/group-feed-component)

You can use the group feed component to offer a social timeline that is integrated with SAP Jam.

<a id="page-sapcollaborationcomponentsfeedcomponent"></a>

#### sap.collaboration.components.feed.Component

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/group-feed-component/usage)

<a id="usage-intro"></a>

## Intro

You can use the group feed component to offer a social timeline that is **integrated with SAP Jam**. The group feed enables SAP Jam users to post comments and reply to posts created by other users. You can use it just for collaboration, or offer collaboration alongside application-generated content.

Like the [timeline](timeline.md#page-top), the group feed component shows a series of entries in chronological order, such as changes to an object, events related to an object, or user-driven updates and comments. The latest entry is always on top.

information

Although both the group feed component and the [timeline](timeline.md#page-top) control offer similar features, the group feed component was created explicitly for integration with SAP Jam. The timeline control is more flexible, fully responsive, and not restricted to a specific source, but doesn’t offer any integration with social collaboration platforms out of the box.

<a id="usage-usage"></a>

## Usage

<a id="usage-use-the-group-feed-component-if"></a>

### Use the group feed component if:

- You need SAP Jam integration.
- You want users to be able to create their own posts.
- You need social interaction, such as replies.
- You expect a long list of posts triggered by the system, the users, or both.
- You want users to be able to create their own posts.

<a id="usage-do-not-use-the-group-feed-component-if"></a>

### Do not use the group feed component if:

- You don’t need the social features offered by SAP Jam. In this case, use the [timeline](timeline.md#page-top) control.
- You need social collaboration, but without using SAP Jam. In this case, use the [timeline](timeline.md#page-top) control.
- You expect only a few entries. Instead, use a simple [feed](feedinput.md#page-top).
- You want to provide a way to upload files. Use the [upload set](upload-set.md#page-top) control instead. You can still use the group feed component to show automated updates about the user’s uploads.
- You require fully responsive behavior and are not dependent on SAP Jam integration. In this case, use the [timeline](timeline.md#page-top) control.

<a id="usage-placement"></a>

### Placement

The group feed does not have a fixed location on the UI. Where you place it depends on your use case:

- If users need to check the content of the group feed on a regular basis, you can display the group feed component as part of the page content (however, because the responsiveness of the group feed is limited, we advise against placing it in an object page section).
- If the posts and updates are closely related to the content and need to be seen in parallel, you can use the [dynamic side content](dynamic-side-content.md#page-top) floorplan. Alternatively, you can create a separate page with the feed as the central element and show it next to your main content using the [flexible column layout](../page-types/page-layouts/flexible-column-layout.md#page-top).
- If the group feed component contains only secondary information, or only needs to be accessed occasionally, you can embed it in a [tab](icontabbar.md#page-top) or trigger it dynamically using the [dynamic side content](dynamic-side-content.md#page-top).

![Group feed component](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/group-feed-component/media_168ec97aa1813dc871f84414be2e1e2831ce31834.png?width=750&format=png&optimize=medium)

*Group feed component*

<a id="usage-responsiveness"></a>

## Responsiveness

The group feed lacks responsive and adaptive behavior. However, it works well in small spaces, such as the dynamic side panel or on a smartphone. If you require fully responsive behavior and are not dependent on SAP Jam integration, please use the fully responsive [timeline](timeline.md#page-top) instead.

<a id="usage-layout"></a>

## Layout

The group feed component consists of:

- A header (optional, but highly recommended)
- A chronological axis
- Posts/entries

The following optional features can be added:

- Filter
- Group
- Add entries

<a id="usage-header"></a>

### Header

The title describes the content displayed along the group feed axis.

<a id="usage-axis"></a>

### Axis

Along the axis, the entries are arranged chronologically. The distance does not correspond to the time between each occurrence.

The group feed component always uses a single-sided vertical axis. It can be scrolled along its axis.

By default, the latest entries appear on top. Replies are sorted the other way round.

![Vertical feed, single-sided (right)](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/group-feed-component/media_1f60f22ee50fda4fac645b96daf536d3d27eb3c9b.png?width=750&format=png&optimize=medium)

*Vertical feed, single-sided (right)*

![Vertical feed, single-sided (left)](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/group-feed-component/media_12aabebf5e3fbe9c688f503baf11e9865457508ff.png?width=750&format=png&optimize=medium)

*Vertical feed, single-sided (left)*

<a id="usage-post-entryfeed-update"></a>

### Post (Entry/Feed Update)

Posts can be entered manually or generated by the system (for example, “Object ABC was changed by Mr. X.”). The entry should include information about who changed what, and when (depending on the use case). Typically, posts in the group feed consist of four sections:

1. A **node** Using icons on a node is optional. Use icons for either **all or none** of the posts.
2. A **header section**, which can contain:

- An image or an icon
- Text(s) and/or link(s)
- A time stamp (use [SAP Fiori formatting](../foundations/best-practices/ui-elements/formatting/formatting-time.md#page-top))

1. An (expandable) **content section**, which can contain:

- Text(s) and/or link(s)
- Structured or unstructured information
- Images

1. An optional **action section** containing some or all of the actions offered by SAP Jam (such as *Reply*, *Like*, *Bookmark*, or *Share*). You can also offer application-specific actions (see [custom actions](group-feed-component.md#usage-custom-actions)).

**Note:** If a section is not used, it should not take up any space within the bubble.

![Group feed – Layout](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/group-feed-component/media_10e2c778a4b63512156dd905eab2e96ef864a9cfe.png?width=750&format=png&optimize=medium)

*Group feed – Layout*

Here are just a few examples of different visualizations. Because the group feed is very flexible, there are also numerous other possibilities.

![Group feed – Layout examples](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/group-feed-component/media_1f9f8cc00c50c1a592a160998be01f198b4999981.png?width=750&format=png&optimize=medium)

*Group feed – Layout examples*

<a id="usage-posts-can-originate-from-three-sources"></a>

#### Posts can originate from three sources:

- **Manual post**: A person actively posts to the group feed (or to another place that supplies updates to the group feed).

Example:\
*Julie Armstrong: Can someone please have a look at these numbers?*

- **Post triggered by user action**: The post is triggered by something a person does (such as creating an object, adding a note, or uploading an attachment).

Examples:

*Julie Armstrong created sales order 4815162342.*\
(Followed by an optional preview of the header data)

*John Miller uploaded the document Sales-Revenue\_Q4.xls*\
(Followed by an optional preview of the document, if available)

*Donna Moore added a note:*\
(Followed by an optional preview of the note)

*Julie Armstrong added the picture our\_team.jpg*\
(Followed by an optional preview of the image)

- **Post triggered by a technical source**: Posts can also originate from a purely technical source (for example, if a threshold has been exceeded, or a deadline has been reached).

Examples:

*Boiler BB-258/80 has exceeded its maximum temperature.* *Server DS209 is running out of space.* *Order #052690 is overdue.*

information

**Notes vs. Posts:**

Notes are not the same as group feed posts. They must be kept separate and visualized differently. Like attachments, users create notes in the context of a business object, typically within a *Notes* tab.

In the context of a business object, notes have the same character as attachments.

The difference is even more apparent if you compare posts to complex notes created with a rich text editor. These notes are fundamentally different from posts on the group feed.

To show notes on the group feed, trigger a feed post with a teaser text. For example, “Julie Armstrong added a new note: Lorem ipsum…”.

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

<a id="usage-search"></a>

### Search

Because a group feed can contain a vast number of entries, always offer a search. A search helps users to find what they are looking for without having to scroll through all the posts and updates.

Initially, the search field is closed and only visualized with a search icon. Clicking the icon opens the search field with the focus in the field so the user can start typing.

<a id="usage-search-in-the-group-feed"></a>

#### Search in the Group Feed

![group feed – interaction – search (1)](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/group-feed-component/media_19062446b80fcdcee913e288150ea570912f7bdd4.png?width=750&format=png&optimize=medium)

![group feed – interaction – search (2)](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/group-feed-component/media_10e0c916f03cc37d670e39f45a295ebab028c7230.png?width=750&format=png&optimize=medium)

![group feed – interaction – search (3)](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/group-feed-component/media_19dfd511af1d1105320cf3628edbf1907667ef8ce.png?width=750&format=png&optimize=medium)

<a id="usage-expand-and-collapse"></a>

### Expand and Collapse

Some updates might be too lengthy to show in full. For these cases, applications can decide to show only a preview and let users expand the post if they want to read it. You can set a limit for the number of lines to be shown (recommended), or for the number of characters.

This example shows a post that previews 3 lines before truncating and showing a *More* button in the next line. Clicking this button expands the post to its full length and changes the button text to *Less*. Clicking this button again collapses the post to its previous height.

![Group feed interaction – Expand/collapse](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/group-feed-component/media_1b52a75aecd6fecd00069ffcf8f09827c586d74f1.png?width=750&format=png&optimize=medium)

*Group feed interaction – Expand/collapse*

<a id="usage-filter-optional"></a>

### Filter (Optional)

For group feeds with several entries or entry types, it makes sense to enable filtering. You can let users filter by entry type and by other useful attributes (such as *bookmarked*). Users can even filter by time range to find posts between two specific dates, months, quarters, or years.

The filter is triggered with the filter icon :icon-filter icon in the toolbar.

Depending on the complexity of the group feed, you can offer different kinds of filter dialog:

- **Single selection**

![Group feed interaction – Filter with single selection](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/group-feed-component/media_1edadfa6b85f80a446c7cc1fb8420123c1441681b.png?width=750&format=png&optimize=medium)

*Group feed interaction – Filter with single selection*

- **Multi-selection**

![Group feed interaction – Filter with multi-selection](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/group-feed-component/media_166d4012e4d6215d749c5acd166a61d882af2e177.png?width=750&format=png&optimize=medium)

*Group feed interaction – Filter with multi-selection*

- **Multi-faceted filter**\
  To implement this combination of feed source and filter, use the [view settings dialog](view-settings-dialog.md#page-top).

![Group feed interaction – Filter with view settings dialog](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/group-feed-component/media_109a0112d375f29cec23f4734e48ff34081039827.png?width=750&format=png&optimize=medium)

*Group feed interaction – Filter with view settings dialog*

If a filter is set, inform the user in the [infobar](infobar.md#page-top).

![Group feed interaction – Set filter](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/group-feed-component/media_18e9e9616f6602dbfa6cdd2bc520b653c68965b00.png?width=750&format=png&optimize=medium)

*Group feed interaction – Set filter*

<a id="usage-refresh"></a>

### Refresh

Instead of showing new posts as soon as they arrive (which would interrupt users while they are reading), the group feed offers a very subtle way of notifying users about new posts.

You can place a [message strip](https://sapui5nightly.int.sap.eu2.hana.ondemand.com/#/sample/sap.m.sample.MessageStrip/preview) directly below the toolbar to show how many new posts are waiting to be retrieved from the back end.

![Group feed – Refresh](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/group-feed-component/media_14fbceb6fae47cdc3ebd8ae394ccdb9c4268d2d3b.png?width=750&format=png&optimize=medium)

*Group feed – Refresh*

If a filter is active, the message strip shows alongside the filter infobar.

![Group feed – Refresh and filter](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/group-feed-component/media_13ce94cdd5128090750e638262d7e21db04ea80c3.png?width=750&format=png&optimize=medium)

*Group feed – Refresh and filter*

<a id="usage-social-actions"></a>

### Social Actions

<a id="usage-adding-a-post"></a>

#### Adding a Post

In the group feed, users can add new posts by clicking the plus (:icon-add ) icon on top of the control. This opens a popover with the focus set inside the text area so the user can start typing right away.

*Post* sends the user’s text, which then appears in the group feed. To prevent empty posts, the button stays inactive until the user has typed something.

Users can also add [@mentions](../foundations/best-practices/ui-elements/collaboration.md) (references) to other users or business objects.

![Interaction – Post](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/group-feed-component/media_1316c599cd69538983df700f086d33c29ca7bc430.png?width=750&format=png&optimize=medium)

*Interaction – Post*

<a id="usage-replying-to-a-post"></a>

#### Replying to a Post

Alongside the *Post* function, *Reply* is probably the most basic and essential social feature. Unlike [feed controls](feedinput.md#page-top) (\
sap.m.FeedInput and sap.m.FeedListItem), the group feed control enables communication at item level. Feed controls always add entries to the top of the list; there are no inline replies within the feed. By contrast, the group feed lets users reply directly to a specific entry. The number of replies is shown next to the *Reply* action, for example, *Reply (5)*.

Clicking the reply link triggers a popover that shows all previous replies, as well as a text area for posting a reply.

![Interaction – Reply](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/group-feed-component/media_139c710290d329a18b9e15ec81cd30645dab67330.png?width=750&format=png&optimize=medium)

*Interaction – Reply*

<a id="usage-mention"></a>

#### @Mention

This feature is well known from multiple social networks, and allows users to add a reference to another person or a business object. A “mentioned” person usually receives a notification about the respective post.

The @mention feature is available in all areas that allow the user to post something:

- Create new post
- Reply (example in the image)
- [Share in SAP Jam dialog](../foundations/best-practices/ui-elements/collaboration.md#page-share-in-sap-jam)

Due to technical restrictions, this feature cannot be used on smartphones.

![Interaction – @Mention](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/group-feed-component/media_1f350fcbacb0d3ce31d328ffd69f299c17c3d6e65.png?width=750&format=png&optimize=medium)

*Interaction – @Mention*

<a id="usage-custom-actions"></a>

### Custom Actions

Applications can provide custom actions by using an overflow menu ([action sheet](action-sheet.md#page-top)).

![Interaction – Custom actions](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/group-feed-component/media_14c8a807df87f8a745651d1144b88f4e5bf24b014.png?width=750&format=png&optimize=medium)

*Interaction – Custom actions*

<a id="usage-styles"></a>

## Styles

<a id="usage-icons-vs-bullets"></a>

### Icons vs. Bullets

When you design your application, you can chose between two visualizations for listing posts on the group feed: icons or bullet points.

You can use icons if all entry types that will appear in the group feed can be represented by an icon.

If you cannot find icons for all post types, use bullet points instead.

![Group feed with icons](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/group-feed-component/media_1baa21fc7811287d09f9cb143eb550ec3f281b019.png?width=750&format=png&optimize=medium)

*Group feed with icons*

![Group feed without icons](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/group-feed-component/media_18b2273dd62d30e8a659a290f69d278d76334577c.png?width=750&format=png&optimize=medium)

*Group feed without icons*

<a id="usage-colors"></a>

### Colors

You can use colors to highlight entries in the group feed and to convey semantic information (for example, to indicate the status or urgency of an entry).

![Group feed with icons and semantic colors](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/group-feed-component/media_1f3f80d72afcbda10a1d9cb5efcd6a605645d93f9.png?width=750&format=png&optimize=medium)

*Group feed with icons and semantic colors*

<a id="usage-guidelines"></a>

## Guidelines

- Only use the speech bubble icon for posts entered manually by users::icon-post\
  CSS name: icon-post\
  HTML Unicode: \& \# xe 0 a b ; (remove the spaces)
- Do not use colors for decoration. Only use colors to convey semantic information (for example, warnings or errors).

<a id="usage-resources"></a>

## Resources

<a id="usage-elements-and-controls"></a>

#### Elements and Controls

- [Collaboration](../foundations/best-practices/ui-elements/collaboration.md#page-top) (guidelines)
- [Toolbar](toolbar-overview.md#page-top) (guidelines)
- [Popover](message-popover.md#page-top) (guidelines)

<a id="usage-implementation"></a>

#### Implementation

- [Group Feed Component](https://ui5.sap.com/#/entity/sap.collaboration.components.feed.Component) (SAPUI5 samples)
- [Group Feed Component](https://ui5.sap.com/#/api/sap.collaboration.components.feed.Component) (SAPUI5 API reference)
- [Message Strip](https://ui5.sap.com/#/entity/sap.m.MessageStrip/sample/sap.m.sample.MessageStrip) (SAPUI5 samples)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/group-feed-component/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/group-feed-component": {"": "page-top", "group-feed-component": "page-top", "sapcollaborationcomponentsfeedcomponent": "page-sapcollaborationcomponentsfeedcomponent", "usage": "tab-usage", "intro": "usage-intro", "use-the-group-feed-component-if": "usage-use-the-group-feed-component-if", "do-not-use-the-group-feed-component-if": "usage-do-not-use-the-group-feed-component-if", "placement": "usage-placement", "responsiveness": "usage-responsiveness", "layout": "usage-layout", "header": "usage-header", "axis": "usage-axis", "post-entryfeed-update": "usage-post-entryfeed-update", "posts-can-originate-from-three-sources": "usage-posts-can-originate-from-three-sources", "behavior-and-interaction": "usage-behavior-and-interaction", "search": "usage-search", "search-in-the-group-feed": "usage-search-in-the-group-feed", "expand-and-collapse": "usage-expand-and-collapse", "filter-optional": "usage-filter-optional", "refresh": "usage-refresh", "social-actions": "usage-social-actions", "adding-a-post": "usage-adding-a-post", "replying-to-a-post": "usage-replying-to-a-post", "mention": "usage-mention", "custom-actions": "usage-custom-actions", "styles": "usage-styles", "icons-vs-bullets": "usage-icons-vs-bullets", "colors": "usage-colors", "guidelines": "usage-guidelines", "resources": "usage-resources", "elements-and-controls": "usage-elements-and-controls", "implementation": "usage-implementation"}, "/design-system/fiori-design-web/v1-154/ui-elements/group-feed-component/usage": {"": "tab-usage", "intro": "usage-intro", "usage": "usage-usage", "use-the-group-feed-component-if": "usage-use-the-group-feed-component-if", "do-not-use-the-group-feed-component-if": "usage-do-not-use-the-group-feed-component-if", "placement": "usage-placement", "responsiveness": "usage-responsiveness", "layout": "usage-layout", "header": "usage-header", "axis": "usage-axis", "post-entryfeed-update": "usage-post-entryfeed-update", "posts-can-originate-from-three-sources": "usage-posts-can-originate-from-three-sources", "behavior-and-interaction": "usage-behavior-and-interaction", "search": "usage-search", "search-in-the-group-feed": "usage-search-in-the-group-feed", "expand-and-collapse": "usage-expand-and-collapse", "filter-optional": "usage-filter-optional", "refresh": "usage-refresh", "social-actions": "usage-social-actions", "adding-a-post": "usage-adding-a-post", "replying-to-a-post": "usage-replying-to-a-post", "mention": "usage-mention", "custom-actions": "usage-custom-actions", "styles": "usage-styles", "icons-vs-bullets": "usage-icons-vs-bullets", "colors": "usage-colors", "guidelines": "usage-guidelines", "resources": "usage-resources", "elements-and-controls": "usage-elements-and-controls", "implementation": "usage-implementation"}} -->
