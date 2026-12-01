// The portal only changes the local view. Hash links still work without this module or WebGL.
const world = document.getElementById('mapa');
const room = document.getElementById('voz');
const entry = world?.querySelector('.core a[href="#voz"]');
const back = room?.querySelector('.room-back[href="#mapa"]');
const overlay = document.getElementById('portal-transition');

if (world && room && entry && back && overlay) {
  const root = document.documentElement;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const CLOSE_MS = 680;
  const OPEN_MS = 760;
  let inRoom = location.hash === '#voz';
  let lastHash = location.hash;
  let busy = false;
  let timer;

  root.classList.toggle('room-active', inRoom);
  root.classList.add('portal-enabled');
  if (inRoom) scrollTo(0, 0);

  function showRoom(next, focus) {
    inRoom = next;
    root.classList.toggle('room-active', next);
    if (next || location.hash === '#mapa') scrollTo(0, 0);
    const destination = !next && location.hash !== '#mapa' ? document.getElementById(location.hash.slice(1)) : null;
    destination?.scrollIntoView();
    if (!focus) return;
    if (destination) {
      const heading = destination.querySelector('h2');
      if (heading) { heading.tabIndex = -1; heading.focus({ preventScroll: true }); }
    } else (next ? room.querySelector('#voz-title') : entry).focus({ preventScroll: true });
  }

  function clearTransition() {
    clearTimeout(timer);
    root.classList.remove('portal-travel-in', 'portal-travel-out');
    overlay.classList.remove('is-closing', 'is-opening');
    overlay.hidden = true;
    busy = false;
  }

  function travel(next, origin) {
    if (busy) {
      clearTransition();
      showRoom(next, true);
      return;
    }
    if (next === inRoom) return;
    if (reduced.matches) {
      showRoom(next, true);
      return;
    }
    busy = true;
    const rect = origin.getBoundingClientRect();
    overlay.style.setProperty('--portal-x', `${rect.left + rect.width / 2}px`);
    overlay.style.setProperty('--portal-y', `${rect.top + rect.height / 2}px`);
    overlay.hidden = false;
    overlay.classList.add('is-closing');
    root.classList.add(next ? 'portal-travel-in' : 'portal-travel-out');
    timer = setTimeout(() => {
      showRoom(next, true);
      root.classList.remove('portal-travel-in', 'portal-travel-out');
      overlay.classList.replace('is-closing', 'is-opening');
      timer = setTimeout(clearTransition, OPEN_MS);
    }, CLOSE_MS);
  }

  function navigate(event, next, origin) {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (busy) return;
    history.pushState(null, '', next ? '#voz' : '#mapa');
    lastHash = location.hash;
    travel(next, origin);
  }

  entry.addEventListener('click', event => navigate(event, true, entry));
  back.addEventListener('click', event => navigate(event, false, back));
  const syncLocation = () => {
    if (location.hash === lastHash) return; // popstate and hashchange can describe the same traversal.
    lastHash = location.hash;
    travel(location.hash === '#voz', location.hash === '#voz' ? entry : back);
  };
  addEventListener('popstate', syncLocation);
  addEventListener('hashchange', syncLocation);
}
