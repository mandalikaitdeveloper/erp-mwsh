// A full page load: the satellite app is another origin, so the router cannot navigate there.
export function leaveToApp(url: string): void {
    window.location.assign(url);
}
