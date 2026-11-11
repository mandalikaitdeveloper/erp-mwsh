# Collaboration

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/collaboration)

<a id="page-intro"></a>

## Intro

SAP Jam is the standard collaboration tool in SAP Fiori. There are various ways of integrating SAP Jam into the SAP Fiori experience:

- **Using tiles**: Two tile types are available for use in the SAP Fiori launchpad; one for notifications, and one to navigate to an SAP Jam group.
- **Using the menu option**: You can add the following feature to the share menu in the footer bar of the app: *Share in SAP Jam.*
- **Using a group feed / timeline**: You can offer SAP Jam collaboration in a social timeline within your app. SAP Jam integration comes out of the box in the [group feed component](../../../ui-elements/group-feed-component.md#page-top), or can be implemented manually for the [timeline](../../../ui-elements/timeline.md#page-top) control.

information

SAP Jam is an enterprise social collaboration software that brings together everything (and everyone) you need to solve problems quickly and drive results. Connects your customers, partners, and employees with key information and processes in the cloud. [Find out more about SAP Jam here.](http://go.sap.com/product/content-collaboration/enterprise-social-collaboration.html)

<a id="page-sap-jam-tiles-for-sap-fiori-launchpad"></a>

## SAP Jam Tiles for SAP Fiori Launchpad

There are two tile types available for use in the SAP Fiori launchpad:

1. The **SAP Jam notifications tile**, which displays the latest notifications and the number of new notifications pending.
2. The **SAP Jam group tile**, which allows the user to navigate directly to a specific SAP Jam group with a single click. Users can assign each of their SAP Jam groups a separate tile on the launchpad.

SAP Jam tiles can be found in the [App Finder](../../integration-and-services/sap-fiori-launchpad/app-finder.md#page-top).

<a id="page-share-in-sap-jam"></a>

## Share in SAP Jam

You can implement this feature using the launchpad footer toolbar service, which will create the entry *Share in SAP Jam* on the share menu of the footer toolbar. When the user selects this entry, the *Share in SAP Jam* dialog will appear.

The information the user sees in the dialog depends on the use case of the app. Users must belong to an SAP Jam group to share content. Users that are not yet assigned to any groups are first directed to a dialog for creating a group in SAP Jam.

In the use case shown on the right, the user is able to share information for a specific business object using the *Share in SAP* Jam function. The dialog shows the user the header information for the specific business object. The user has the option to select which SAP Jam groups they would like to share this object with, to add a note, and finally, to share the business object with the selected group. Although not shown in this particular use case, users also have the option of uploading attachments.

<a id="page-discuss-in-sap-jam"></a>

## Discuss in SAP Jam

The *Discuss in SAP Jam* dialog has been deprecated since SAPUI5 version 1.34. However, the same functionality can easily be achieved using the group feed component, which is described below.

<a id="page-group-feed-component"></a>

## Group Feed Component

You can use the [group feed component](../../../ui-elements/group-feed-component.md#page-top) to offer integrated SAP Jam collaboration within an app in the form of a social timeline. The group feed enables users to post comments and reply to posts created by other users in the specific business context without leaving the app.

The group feed can be used purely for collaboration, or to offer collaboration alongside application-generated content (such as timeline posts driven by user actions or system events).

The features of the group feed are similar to those offered by the [timeline](../../../ui-elements/timeline.md#page-top) control. The main difference is that the group feed component comes with built-in SAP Jam integration. The timeline control is more flexible, but doesn’t offer any integration with social collaboration platforms out of the box.

![Group feed component](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/media_168ec97aa1813dc871f84414be2e1e2831ce31834.png?width=750&format=png&optimize=medium)

*Group feed component*

<a id="page-timeline"></a>

## Timeline

If you want to build your own social platform or integrate an existing service other than SAP Jam, you can use the [timeline](../../../ui-elements/timeline.md#page-top) control to offer collaboration features within an app. Like the group feed component, the timeline control shows a series of user-generated or application-generated entries in chronological order. However, the timeline does not offer integrated social collaboration features out of the box.

If you are using SAP Jam, we generally recommend using the [group feed component](../../../ui-elements/group-feed-component.md#page-top), which provides built-in support for SAP Jam. Nevertheless, if you have special requirements that can’t be covered by the group feed component, or if you need your social timeline to be fully responsive, you can also use the timeline for SAP Jam integration. In this case, you would need to take care of the platform integration yourself.

![Interactive timeline](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/media_1f02b9b5996682ab4f07cb139c847569d065d9d4e.png?width=750&format=png&optimize=medium)

*Interactive timeline*

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/collaboration": {"": "page-top", "collaboration": "page-top", "intro": "page-intro", "sap-jam-tiles-for-sap-fiori-launchpad": "page-sap-jam-tiles-for-sap-fiori-launchpad", "share-in-sap-jam": "page-share-in-sap-jam", "discuss-in-sap-jam": "page-discuss-in-sap-jam", "group-feed-component": "page-group-feed-component", "timeline": "page-timeline"}} -->
