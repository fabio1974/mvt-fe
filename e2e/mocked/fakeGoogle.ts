import type { Page } from '@playwright/test';

/**
 * Google Maps de mentira para os testes do painel da loja (sem internet e sem gastar a chave):
 * serviço de sugestões, detalhes do lugar, geocodificação, mapa com pino arrastável e rota.
 * Usado pela suíte com backend simulado (store-panel.mocked.ts) e pela bateria contra o
 * backend real (e2e/store-real).
 */
export const GOOGLE_STUB = `
(() => {
  const DEG_PER_PX = 0.00002; // escala do mapa de mentira
  const comp = (long_name, ...types) => ({ long_name, short_name: long_name, types });
  const CITY = [comp('Sobral', 'locality'), { long_name: 'Ceará', short_name: 'CE', types: ['administrative_area_level_1'] }, comp('62010-000', 'postal_code')];
  const PLACES = {
    p1: { main: 'Rua das Flores, 10', secondary: 'Centro, Sobral - CE, Brasil', formatted: 'Rua das Flores, 10 - Centro, Sobral - CE, 62010-000, Brasil', lat: -3.6950, lng: -40.3580,
          parts: [comp('10', 'street_number'), comp('Rua das Flores', 'route'), comp('Centro', 'sublocality_level_1', 'sublocality'), ...CITY] },
    p2: { main: 'Rua das Flores, 250', secondary: 'Junco, Sobral - CE, Brasil', formatted: 'Rua das Flores, 250 - Junco, Sobral - CE, 62030-000, Brasil', lat: -3.6790, lng: -40.3370,
          parts: [comp('250', 'street_number'), comp('Rua das Flores', 'route'), comp('Junco', 'sublocality_level_1', 'sublocality'), ...CITY] },
    p3: { main: 'Rua Coronel Diogo Gomes', secondary: 'Centro, Sobral - CE, Brasil', formatted: 'Rua Coronel Diogo Gomes - Centro, Sobral - CE, 62010-150, Brasil', lat: -3.6900, lng: -40.3520,
          parts: [comp('Rua Coronel Diogo Gomes', 'route'), comp('Centro', 'sublocality_level_1', 'sublocality'), ...CITY] },
  };
  PLACES.p4 = { main: 'Rua das Flores, 99', secondary: 'Centro, Curitiba - PR, Brasil', formatted: 'Rua das Flores, 99 - Centro, Curitiba - PR, 80010-000, Brasil', lat: -25.4290, lng: -49.2710,
    parts: [comp('99', 'street_number'), comp('Rua das Flores', 'route'), comp('Centro', 'sublocality_level_1', 'sublocality')] };
  PLACES.p5 = { main: 'Avenida Dom José, 1200', secondary: 'Centro, Sobral - CE, Brasil', formatted: 'Av. Dom José, 1200 - Centro, Sobral - CE, 62010-290, Brasil', lat: -3.6905, lng: -40.3560,
    parts: [comp('1200', 'street_number'), comp('Avenida Dom José', 'route'), comp('Centro', 'sublocality_level_1', 'sublocality'), ...CITY] };
  PLACES.p6 = { main: 'Avenida Dom José, 2000', secondary: 'Centro, Sobral - CE, Brasil', formatted: 'Av. Dom José, 2000 - Centro, Sobral - CE, 62010-290, Brasil', lat: -3.6930, lng: -40.3600,
    parts: [comp('2000', 'street_number'), comp('Avenida Dom José', 'route'), comp('Centro', 'sublocality_level_1', 'sublocality'), ...CITY] };
  PLACES.p7 = { main: 'Avenida Dom José, 300', secondary: 'Centro, Sobral - CE, Brasil', formatted: 'Av. Dom José, 300 - Centro, Sobral - CE, 62010-290, Brasil', lat: -3.6880, lng: -40.3520,
    parts: [comp('300', 'street_number'), comp('Avenida Dom José', 'route'), comp('Centro', 'sublocality_level_1', 'sublocality'), ...CITY] };
  const latLng = (lat, lng) => ({ lat: () => lat, lng: () => lng });
  const km = (a, b) => {
    const rad = (d) => (d * Math.PI) / 180;
    const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
    return 6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  };
  const log = (window.__places = { predictions: [], details: [], geocodes: [] });

  class AutocompleteSessionToken { constructor() { this.id = 'sessao-' + Math.random().toString(36).slice(2); } }
  class AutocompleteService {
    getPlacePredictions(req, cb) {
      log.predictions.push({ input: req.input, token: req.sessionToken && req.sessionToken.id, bias: req.locationBias, restriction: req.locationRestriction, country: req.componentRestrictions && req.componentRestrictions.country });
      const q = req.input.toLowerCase();
      const wide = !req.locationRestriction; // sem restrição o Google mistura outras cidades (e na frente)
      setTimeout(() => {
        if (/s[ií]tio|xyz/.test(q)) return cb(null, 'ZERO_RESULTS');
        const ids = /diogo/.test(q) ? ['p3'] : /dom jos/.test(q) ? ['p5', 'p6', 'p7'] : wide ? ['p4', 'p1', 'p2'] : ['p1', 'p2'];
        cb(ids.map((id) => ({ place_id: id, description: PLACES[id].main + ' - ' + PLACES[id].secondary,
          structured_formatting: { main_text: PLACES[id].main, secondary_text: PLACES[id].secondary } })), 'OK');
      }, 250);
    }
  }
  class PlacesService {
    getDetails(req, cb) {
      log.details.push({ placeId: req.placeId, token: req.sessionToken && req.sessionToken.id, fields: req.fields });
      const p = PLACES[req.placeId];
      setTimeout(() => p
        ? cb({ formatted_address: p.formatted, geometry: { location: latLng(p.lat, p.lng) }, address_components: p.parts }, 'OK')
        : cb(null, 'NOT_FOUND'), 120);
    }
  }
  class Geocoder {
    async geocode(req) {
      log.geocodes.push(req.location ? { location: req.location } : { address: req.address });
      if (req.location) {
        return { results: [{ formatted_address: 'Rua do Mapa, 77 - Derby, Sobral - CE, 62042-000, Brasil', geometry: { location: latLng(req.location.lat, req.location.lng) },
          address_components: [comp('77', 'street_number'), comp('Rua do Mapa', 'route'), comp('Derby', 'sublocality_level_1', 'sublocality'), ...CITY] }] };
      }
      return { results: [{ formatted_address: req.address, geometry: { location: latLng(-3.6900, -40.3520) }, address_components: [comp('Rua Coronel Diogo Gomes', 'route')] }] };
    }
  }

  const toPoint = (p) => (!p ? { lat: 0, lng: 0 } : typeof p.lat === 'function' ? { lat: p.lat(), lng: p.lng() } : { lat: p.lat, lng: p.lng });
  // métodos que o mapa de rota (react-google-maps) chama e que aqui não fazem nada
  const inert = (cls, names) => names.forEach((n) => { if (!cls.prototype[n]) cls.prototype[n] = function () {}; });
  const bus = () => {
    const map = {};
    return {
      on(name, fn) { (map[name] = map[name] || []).push(fn); return { remove() { map[name] = (map[name] || []).filter((x) => x !== fn); } }; },
      fire(name, arg) { (map[name] || []).slice().forEach((fn) => fn(arg)); },
    };
  };
  class Map {
    constructor(host, opts) {
      opts = opts || {}; this.host = host; this.center = toPoint(opts.center); this.zoom = opts.zoom; this.bus = bus(); this.markers = [];
      window.__maps = (window.__maps || []); window.__maps.push(this);
      host.style.overflow = 'hidden';
      host.style.background = 'repeating-linear-gradient(0deg,#dfe7df 0 38px,#f6f3ea 38px 46px),repeating-linear-gradient(90deg,transparent 0 58px,rgba(246,243,234,.9) 58px 66px)';
      host.style.backgroundColor = '#e4ebe2';
      const tag = document.createElement('span');
      tag.textContent = 'mapa de teste';
      tag.style.cssText = 'position:absolute;left:8px;bottom:6px;font:11px system-ui;color:#64748b;pointer-events:none;';
      host.appendChild(tag);
      host.addEventListener('click', (e) => {
        if (e.target.closest('[data-pin],[data-store]')) return;
        const r = host.getBoundingClientRect();
        const lng = this.center.lng + (e.clientX - (r.left + r.width / 2)) * DEG_PER_PX;
        const lat = this.center.lat - (e.clientY - (r.top + r.height / 2)) * DEG_PER_PX;
        this.bus.fire('click', { latLng: latLng(lat, lng) });
      });
    }
    addListener(name, fn) { return this.bus.on(name, fn); }
    redraw() { this.markers.forEach((m) => m.draw()); }
    panTo(p) { this.center = toPoint(p); this.redraw(); }
    setCenter(p) { this.panTo(p); }
    getZoom() { return this.zoom; }
    // "mostrar tudo": o mapa de teste só centraliza (não muda a escala), e anota que foi pedido
    fitBounds(bounds) { this.fitted = (this.fitted || 0) + 1; this.center = bounds.center(); this.redraw(); }
  }
  class LatLngBounds {
    constructor() { this.points = []; }
    extend(p) { this.points.push(toPoint(p)); return this; }
    center() {
      const lats = this.points.map((p) => p.lat), lngs = this.points.map((p) => p.lng);
      return { lat: (Math.min(...lats) + Math.max(...lats)) / 2, lng: (Math.min(...lngs) + Math.max(...lngs)) / 2 };
    }
  }
  class Polyline {
    constructor(opts) { this.path = (opts && opts.path) || []; window.__routeLine = this.path.length; }
    setMap(map) { if (!map) window.__routeLine = 0; }
  }
  class Marker {
    constructor(opts) {
      opts = opts || {}; this.bus = bus(); this.pos = toPoint(opts.position); this.map = null; this.draggable = !!opts.draggable;
      const pin = (this.pin = document.createElement('div'));
      pin.setAttribute(this.draggable ? 'data-pin' : 'data-store', '');
      pin.style.cssText = this.draggable
        ? 'position:absolute;width:32px;height:32px;margin:-32px 0 0 -16px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);background:#dc2626;border:3px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.45);cursor:grab;touch-action:none;display:flex;align-items:center;justify-content:center;'
        : 'position:absolute;width:30px;height:30px;margin:-15px 0 0 -15px;border-radius:50%;background:#1d4ed8;border:3px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;';
      this.text = document.createElement('span');
      this.text.style.cssText = 'color:#fff;font:700 13px system-ui;' + (this.draggable ? 'transform:rotate(45deg);' : '');
      pin.appendChild(this.text);
      this.setLabel(opts.label); this.setTitle(opts.title);
      if (this.draggable) pin.addEventListener('mousedown', (down) => {
        down.preventDefault();
        const start = { x: down.clientX, y: down.clientY, lat: this.pos.lat, lng: this.pos.lng };
        const move = (e) => {
          this.pos = { lat: start.lat - (e.clientY - start.y) * DEG_PER_PX, lng: start.lng + (e.clientX - start.x) * DEG_PER_PX };
          this.draw();
        };
        const up = () => {
          document.removeEventListener('mousemove', move);
          document.removeEventListener('mouseup', up);
          this.bus.fire('dragend', { latLng: latLng(this.pos.lat, this.pos.lng) });
        };
        document.addEventListener('mousemove', move);
        document.addEventListener('mouseup', up);
      });
      this.setMap(opts.map || null);
    }
    draw() {
      if (!this.map) return;
      const r = this.map.host.getBoundingClientRect();
      this.pin.style.left = (r.width / 2 + (this.pos.lng - this.map.center.lng) / DEG_PER_PX) + 'px';
      this.pin.style.top = (r.height / 2 - (this.pos.lat - this.map.center.lat) / DEG_PER_PX) + 'px';
    }
    setMap(map) {
      if (this.map) { this.map.markers = this.map.markers.filter((m) => m !== this); this.pin.remove(); }
      this.map = map;
      if (map) { map.markers.push(this); map.host.appendChild(this.pin); this.draw(); }
    }
    setLabel(label) { this.text.textContent = label ? (label.text || label) : ''; }
    setTitle(title) { this.pin.title = title || ''; }
    getPosition() { return latLng(this.pos.lat, this.pos.lng); }
    setPosition(p) { this.pos = toPoint(p); this.draw(); }
    addListener(name, fn) { return this.bus.on(name, fn); }
  }
  class Point { constructor(x, y) { this.x = x; this.y = y; } }
  class Size { constructor(w, h) { this.width = w; this.height = h; } }
  class DirectionsRenderer {
    constructor() { window.__renderers = (window.__renderers || 0) + 1; }
    setDirections(d) { window.__renderedRoute = d ? ((d.routes[0] || {}).legs || []).length : 0; }
  }
  class InfoWindow {}
  inert(Map, ['setOptions', 'setZoom', 'setHeading', 'setTilt', 'setMapTypeId', 'setStreetView', 'setClickableIcons', 'panBy', 'panToBounds']);
  inert(Marker, ['setOptions', 'setIcon', 'setZIndex', 'setVisible', 'setAnimation', 'setClickable', 'setCursor', 'setDraggable', 'setOpacity', 'setShape']);
  inert(Polyline, ['setOptions', 'setPath', 'setDraggable', 'setEditable', 'setVisible']);
  inert(DirectionsRenderer, ['setMap', 'setOptions', 'setPanel', 'setRouteIndex']);
  inert(InfoWindow, ['setMap', 'setOptions', 'setContent', 'setPosition', 'setZIndex', 'open', 'close']);
  class DirectionsService {
    route(req, cb) {
      (window.__routes = window.__routes || []).push({ waypoints: (req.waypoints || []).length, optimize: !!req.optimizeWaypoints });
      const way = (req.waypoints || []).map((w) => w.location);
      // uma parada só: 3,2 km fixos (os testes de frete contam com isso)
      if (way.length === 0) {
        return cb({ routes: [{ legs: [{ distance: { value: 3200 }, duration: { value: 540 } }], waypoint_order: [], overview_path: [req.origin, req.destination].map((p) => latLng(p.lat, p.lng)) }] }, 'OK');
      }
      // várias: distância em linha reta x 1,3; com optimizeWaypoints o "Google" reordena as do meio
      let order = way.map((_, i) => i);
      if (req.optimizeWaypoints) {
        const left = order.slice(); order = []; let cur = req.origin;
        while (left.length) {
          left.sort((a, b) => km(cur, way[a]) - km(cur, way[b]));
          const next = left.shift(); order.push(next); cur = way[next];
        }
      }
      const seq = [req.origin, ...order.map((i) => way[i]), req.destination];
      const legs = seq.slice(1).map((p, i) => ({ distance: { value: Math.round(km(seq[i], p) * 1300) }, duration: { value: Math.round(km(seq[i], p) * 200) } }));
      cb({ routes: [{ legs, waypoint_order: order, overview_path: seq.map((p) => latLng(p.lat, p.lng)) }] }, 'OK');
    }
  }
  const g = (window.google = window.google || {});
  const maps = (g.maps = g.maps || {});
  const ib = maps.__ib__;
  Object.assign(maps, {
    places: { AutocompleteService, AutocompleteSessionToken, PlacesService, PlacesServiceStatus: { OK: 'OK', ZERO_RESULTS: 'ZERO_RESULTS' } },
    Geocoder, Map, Marker, DirectionsService, DirectionsRenderer, InfoWindow, LatLngBounds, Polyline, Point, Size,
    SymbolPath: { CIRCLE: 0, FORWARD_CLOSED_ARROW: 1, FORWARD_OPEN_ARROW: 2, BACKWARD_CLOSED_ARROW: 3, BACKWARD_OPEN_ARROW: 4 },
    TravelMode: { DRIVING: 'DRIVING' },
    DirectionsStatus: { OK: 'OK' },
    event: {
      clearInstanceListeners() {},
      addListener(target, name, fn) { return target && target.addListener ? target.addListener(name, fn) : { remove() {} }; },
      removeListener(l) { if (l && l.remove) l.remove(); },
      trigger() {},
    },
    importLibrary: async () => maps,
  });
  if (typeof ib === 'function') ib();
  if (typeof window.__googleMapsCallback === 'function') window.__googleMapsCallback();
})();
`;

/** 1 pixel do mapa de mentira, em graus (igual ao DEG_PER_PX do stub). */
export const DEG_PER_PX = 0.00002;

/** Corta toda saída para fora do computador e entrega o Google Maps de mentira. */
export async function installFakeGoogle(page: Page): Promise<void> {
  await page.route(/^https?:\/\/(?!localhost)/, (route) => route.abort());
  await page.route(/maps\.googleapis\.com\/maps\/api\/js/, (route) =>
    route.fulfill({ contentType: 'application/javascript', body: GOOGLE_STUB }),
  );
}
