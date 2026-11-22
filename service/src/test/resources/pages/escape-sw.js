// A service worker that reaches for the private address as soon as it is installed. Requests made
// by a service worker are not seen by Playwright's request interception, which is why hosted
// scans block service workers altogether (escape.html?kind=service-worker).
const trap = new URL(location.href).searchParams.get('trap');
self.addEventListener('install', (event) => {
  event.waitUntil(fetch(trap + '/service-worker').catch(() => undefined));
});
