// A full page load: the satellite app is another origin, so the router cannot navigate there.
// replace, not assign: Back from the app must not return to the authorize page and issue a new code.
export function leaveToApp(url: string): void {
    window.location.replace(url);
}
