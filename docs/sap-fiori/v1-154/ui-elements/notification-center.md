# Notifications

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/notification-center)

Notifications are the best way to make users aware of a situation that requires timely action or attention.

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/notification-center/usage)

<a id="usage-intro"></a>

## Intro

Notifications serve as real-time alerts, providing users with information about significant events, updates, or changes in business processes, workflows, or data. Notifications ensure users remain informed and can take timely action or make decisions without disrupting ongoing tasks.

Notifications are temporary, one-way messages triggered by an event. Users can read, act on, dismiss, or simply ignore them; engagement is optional. Once sent, the notification content remains and cannot be changed or retracted, so notifications might become outdated.

Users can access notifications by clicking the bell icon :icon-bell in the shell bar on the top right corner of the screen.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/notification-center/media_114ac97a24d5b71fa2230958547548e861f448f8b.png?width=750&format=png&optimize=medium)

Open notifications panel

<a id="usage-when-to-use"></a>

## When to Use

Notifications should be well-instrumented to provide value to users. Using notifications effectively involves timing them to provide value without being intrusive. An excessive number of notifications can frustrate users, diminishing their effectiveness. Notifications should be brief and concise, conveying specific information or prompting an action.

In a nutshell, a notification should be:

- Clear on its purpose (e.g., update, reminder, or alert)
- Concise and to the point
- Relevant and useful for the user
- Well-timed
- Personalized, where possible
- Action-oriented, with a clear call to action
- Transparent on importance (ensure that you use the importance indicator consistently across your product)
- Well-paced (avoid overwhelming users with too many messages in a short time span)

<a id="usage-notification-scenarios"></a>

### Notification Scenarios

Here are some scenarios where using notifications can be beneficial:

- **Reminders**:\
  For upcoming events, appointments, deadlines, payments, or tasks that require the user's attention or action.
- **Alerts**:\
  For urgent information, such as business critical alerts.
- **Updates**:\
  Significant changes to something the user is interested in, such as status updates or workflow progress.

guideline

- Always consider the user's perspective and the context in which they're receiving the notification.
- Aim to provide value and relevance without overwhelming or interrupting the user.
- Consider grouping notifications for similar event types. If the number of notifications reaches a certain threshold and the event is not business-critical, grouping notifications reduces the overall the number of notifications.

<a id="usage-anatomy"></a>

## Anatomy

<a id="usage-notification-panel"></a>

### Notification Panel

1. **Notification panel title**
2. **Notification panel actions**

   - *Clear All*: Removes all notifications
   - *Sort*:

     - By date (default)
     - By importance
   - *Notification settings:* Link to all notification settings
3. **Notification list**: Contains notification group and notification list items (scrolling area).
4. **Notification group item**: Collapsible group that contains notification list items when expanded. The group title is displayed in bold if it contains one or more notification list item that has not been read.
5. **Notification list item**: See below.
6. **Notification panel**: A [popover](popover.md#page-top) is used as a base for the notification panel.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/notification-center/media_12408543e34dc6f5f6af9e5bd10c6b8b9b92413ee.png?width=750&format=png&optimize=medium)

Anatomy of the notification panel

<a id="usage-notification-list-item"></a>

### Notification List Item

1. **Avatar**: You can use an additional avatar to give a notification more context. Only display avatars when they help users to distinguish notification items.
2. **Status indicator (optional):** You can use this visual indicator to display the following states:

   - Success
   - Error
   - Warning
   - Information
3. **Title**: Initially displays a maximum of 2 lines.
4. **Action**: Unsubscribe and legacy actions.
5. **Delete**: Removes the notification item from the list.
6. **Description**: Initially displays a maximum of 2 lines.
7. **More / Less**: If the title or description exceeds two lines, a *More* link allows the user to display the truncated text.
8. **Timestamp**
9. **Importance indicator**: Important notifications can be marked with an importance indicator.
10. **Source information**: Indicates the business domain or process that triggered the notification. This can be beneficial for products with a broader scope.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/notification-center/media_1ad7dd4ae00fd96bcfe7455045f162cf6a3a186ca.png?width=750&format=png&optimize=medium)

Anatomy of a notification list item

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

<a id="usage-scrolling"></a>

### Scrolling

The notification group titles remain fixed at the top of the scroll container as you scroll. When you reach the next group, the title at the top of the container changes to the title of this group.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/notification-center/media_1cf109e12ae476499839e5f8fee3cce5ade347e3f.png?width=750&format=png&optimize=medium)

Notification panel – scrolling

<a id="usage-clear-all"></a>

### Clear All

The *Clear All* button removes all notifications that are currently in the panel. The user is prompted to confirm the action.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/notification-center/media_1353dcac1a1a2931108bb6fb55715c96b1bc34c1d.png?width=750&format=png&optimize=medium)

Notification panel – ‘Clear All’ button

<a id="usage-sorting"></a>

### Sorting

The notification panel offers two sort options:

- **By Date** (default): Newest to oldest
- **By Importance**: Notifications with importance indicators are grouped in an “Important” group. This group is displayed at the top of the panel and sorted by newest to oldest. The remaining notifications are grouped under “Other” below the “Important” group. They are sorted by creation date in descending order.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/notification-center/media_17091d38210373d7cb9e04db7a868b45e17778550.png?width=750&format=png&optimize=medium)

Notification panel – sorting by date or importance

<a id="usage-expand--collapse-notification-group"></a>

### Expand / Collapse Notification Group

Users can expand and collapse notification groups using the chevron to the left of the notification group title.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/notification-center/media_1485e4576165637bab508e0d583da1853a16a8f30.png?width=750&format=png&optimize=medium)

Expanded and collapsed notification groups

<a id="usage-unread--read"></a>

### Unread / Read

The title of the notification item is **bold**, indicating that it hasn't been clicked. When the user clicks the notification, the title's font weight changes from **bold** to normal.

Unread and read notification items

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/notification-center/media_18abe17165609bccb84e9693184ca17a1fdf73186.png?width=750&format=png&optimize=medium)

<a id="usage-unsubscribe-action"></a>

### Unsubscribe Action

The overflow button :icon-overflow allows the user to access the *Unsubscribe* option for this specific notification type. We do not recommend adding further actions.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/notification-center/media_15e375fb0081120a37621feaeff1e0b3edf575c7c.png?width=750&format=png&optimize=medium)

'Unsubscribe’ action for a notification item

<a id="usage-delete"></a>

### Delete

Clicking *Delete* :icon-decline1 removes the notification item.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/notification-center/media_1805530bb59bfcfa306ef7f27eea50fbc0d27d28f.png?width=750&format=png&optimize=medium)

<a id="usage-more--less"></a>

### More / Less

The title and description for a notification item are each limited to two lines. Longer texts are truncated. To view the full text, the user can click *More*. Clicking *Less* shows the truncated text again.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/notification-center/media_134c6fb3bf3069e70056d21251fc7afb014a195f6.png?width=750&format=png&optimize=medium)

'More’ and ‘Less’ buttons for a notification item

<a id="usage-banner-fly-in"></a>

### Banner Fly-In

Users can set certain notifications to fly in from the right as banners while using the product. These notifications appear for five seconds before sliding away. Users can interact with them if necessary. Clicking the *Dismiss* button :icon-decline1 removes the notification, but it remains listed in the notification panel.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/notification-center/media_1af04f061aaaa84766159bb227ac4e76451b96c03.png?width=750&format=png&optimize=medium)

Banner fly-in

<a id="usage-bell-interaction"></a>

### Bell Interaction

The counter above the bell icon :icon-bell indicates the number of new notifications received since the user last opened the notification panel. Clicking the bell icon resets the counter to zero and the badge is hidden.

Desktop: If the notification count is 1000 or more, the counter shows \+999.

Mobile: If the notification count is 100 or more, the counter shows \+99.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/notification-center/media_1f5d587405a45127b321d44c2241aede62d9fd53c.png?width=750&format=png&optimize=medium)

Bell interaction

<a id="usage-responsiveness"></a>

## Responsiveness

The notification panel is fully responsive.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/notification-center/media_140bfa197f50174764e7cffe48b70a0b4012a4a5c.png?width=750&format=png&optimize=medium)

Size S

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/notification-center/media_1e293d1fe5e357fdeb68e9ccf31f1c0d4b71685d9.png?width=750&format=png&optimize=medium)

Size XL

<a id="usage-content"></a>

## Content

To ensure clear and actionable notifications across products, follow the standard conventions for message structure, tone, terminology, and information placement.

For more information, see [UX Writing for Notifications](../foundations/writing-and-wording/ux-writing/ux-writing-for-notifications.md#page-top).

<a id="usage-related-links"></a>

## Related Links

<a id="usage-guidelines-1"></a>

#### Guidelines

**Design Guidelines**\
[UX Writing for Notifications](../foundations/writing-and-wording/ux-writing/ux-writing-for-notifications.md#page-top)

<a id="usage-implementation-1"></a>

#### Implementation

**SAP Web Components**\
[Notification List](https://sap.github.io/ui5-webcomponents/components/fiori/NotificationList/)\
[Notification List Group Item](https://sap.github.io/ui5-webcomponents/components/fiori/NotificationListGroupItem/)\
[Notification List Item](https://sap.github.io/ui5-webcomponents/components/fiori/NotificationListItem/)

<a id="usage-ui-kit-figma"></a>

#### UI Kit (Figma)

[SAP Fiori for Web UI Kit](https://www.figma.com/community/file/1494295794601744471) / Notifications

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/notification-center/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/notification-center": {"": "page-top", "notifications": "page-top", "usage": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "notification-scenarios": "usage-notification-scenarios", "anatomy": "usage-anatomy", "notification-panel": "usage-notification-panel", "notification-list-item": "usage-notification-list-item", "behavior-and-interaction": "usage-behavior-and-interaction", "scrolling": "usage-scrolling", "clear-all": "usage-clear-all", "sorting": "usage-sorting", "expand--collapse-notification-group": "usage-expand--collapse-notification-group", "unread--read": "usage-unread--read", "unsubscribe-action": "usage-unsubscribe-action", "delete": "usage-delete", "more--less": "usage-more--less", "banner-fly-in": "usage-banner-fly-in", "bell-interaction": "usage-bell-interaction", "responsiveness": "usage-responsiveness", "content": "usage-content", "related-links": "usage-related-links", "guidelines-1": "usage-guidelines-1", "implementation-1": "usage-implementation-1", "ui-kit-figma": "usage-ui-kit-figma"}, "/design-system/fiori-design-web/v1-154/ui-elements/notification-center/usage": {"": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "notification-scenarios": "usage-notification-scenarios", "anatomy": "usage-anatomy", "notification-panel": "usage-notification-panel", "notification-list-item": "usage-notification-list-item", "behavior-and-interaction": "usage-behavior-and-interaction", "scrolling": "usage-scrolling", "clear-all": "usage-clear-all", "sorting": "usage-sorting", "expand--collapse-notification-group": "usage-expand--collapse-notification-group", "unread--read": "usage-unread--read", "unsubscribe-action": "usage-unsubscribe-action", "delete": "usage-delete", "more--less": "usage-more--less", "banner-fly-in": "usage-banner-fly-in", "bell-interaction": "usage-bell-interaction", "responsiveness": "usage-responsiveness", "content": "usage-content", "related-links": "usage-related-links", "guidelines-1": "usage-guidelines-1", "implementation-1": "usage-implementation-1", "ui-kit-figma": "usage-ui-kit-figma"}} -->
