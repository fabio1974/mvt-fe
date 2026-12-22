import React, { useEffect, useRef } from "react";
import { FiMaximize2 } from "react-icons/fi";
import type { PlacePoint } from "./storePanelPlaces";

export interface StoreMapPin {
  id: string;
  point: PlacePoint;
  /** Texto dentro do pino ("1", "2"…). */
  label: string;
  /** Texto para quem passa o mouse / leitor de tela. */
  title: string;
}

interface StoreMapProps {
  /** Descrição do mapa para leitor de tela (vem da tela: entrega ou endereço da loja). */
  label: string;
  /** Onde o mapa abre (a loja). */
  center: PlacePoint;
  /** Marcador fixo da loja (azul, "L"). Na tela do endereço da loja não se usa: lá a loja é o pino. */
  store?: PlacePoint | null;
  /** Pinos arrastáveis (destinos, ou a própria loja no cadastro do endereço). */
  pins: StoreMapPin[];
  /** Traçado da rota, quando já calculada. */
  path?: PlacePoint[];
  /** Pino solto em outro lugar. */
  onPinMove: (id: string, point: PlacePoint) => void;
  /** Toque/clique no mapa (a tela decide o que marcar ali). */
  onMapClick?: (point: PlacePoint) => void;
  /** Aviso curto sobre o mapa ("Toque no mapa para marcar o destino"). */
  hint?: string;
  /** Destaca o aviso (a loja tocou no mapa e nada aconteceu). */
  hintStrong?: boolean;
}

/** Zoom de abertura e de quando há um ponto só (o Fábio aprovou este). */
const ZOOM = 17;

/**
 * Mapa grande do painel da loja: a loja, os destinos numerados (arrastáveis) e a rota.
 * Usa a API do Google direto, para caber um pino por parada com número.
 */
const StoreMap: React.FC<StoreMapProps> = ({ label, center, store = null, pins, path, onPinMove, onMapClick, hint, hintStrong = false }) => {
  const hostRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<google.maps.Map | null>(null);
  const markersRef = useRef(new Map<string, google.maps.Marker>());
  const storeMarkerRef = useRef<google.maps.Marker | null>(null);
  const lineRef = useRef<google.maps.Polyline | null>(null);
  const handlers = useRef({ onPinMove, onMapClick });
  const lastViewKey = useRef("");

  useEffect(() => {
    handlers.current = { onPinMove, onMapClick };
  }, [onPinMove, onMapClick]);

  // Cria o mapa uma vez, aberto na loja.
  useEffect(() => {
    if (!hostRef.current || typeof google === "undefined" || !google.maps?.Map) return;
    const map = new google.maps.Map(hostRef.current, {
      center,
      zoom: ZOOM,
      disableDefaultUI: true,
      zoomControl: true,
      gestureHandling: "cooperative", // no celular, rolar a página não arrasta o mapa sem querer
      clickableIcons: false,
    });
    const click = map.addListener("click", (e: google.maps.MapMouseEvent) => {
      if (e.latLng) handlers.current.onMapClick?.({ lat: e.latLng.lat(), lng: e.latLng.lng() });
    });
    mapRef.current = map;
    const markers = markersRef.current;
    return () => {
      click.remove();
      markers.forEach((m) => m.setMap(null));
      markers.clear();
      storeMarkerRef.current?.setMap(null);
      storeMarkerRef.current = null;
      lineRef.current?.setMap(null);
      lineRef.current = null;
      mapRef.current = null;
    };
    // O centro só vale na criação; depois o mapa segue os pinos.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Marcador da loja.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (!store) {
      storeMarkerRef.current?.setMap(null);
      storeMarkerRef.current = null;
      return;
    }
    if (!storeMarkerRef.current) {
      storeMarkerRef.current = new google.maps.Marker({
        map,
        position: store,
        title: "Sua loja",
        zIndex: 1,
        label: { text: "L", color: "#ffffff", fontWeight: "700" },
        icon: {
          path: google.maps.SymbolPath.CIRCLE,
          scale: 13,
          fillColor: "#1d4ed8",
          fillOpacity: 1,
          strokeColor: "#ffffff",
          strokeWeight: 3,
        },
      });
    } else {
      storeMarkerRef.current.setPosition(store);
    }
  }, [store]);

  // Pinos: cria, move, renumera e remove conforme a lista.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const markers = markersRef.current;
    const wanted = new Set(pins.map((p) => p.id));
    markers.forEach((marker, id) => {
      if (!wanted.has(id)) {
        marker.setMap(null);
        markers.delete(id);
      }
    });
    pins.forEach((pin) => {
      const label = { text: pin.label, color: "#ffffff", fontWeight: "700" };
      let marker = markers.get(pin.id);
      if (!marker) {
        marker = new google.maps.Marker({ map, position: pin.point, draggable: true, title: pin.title, label, zIndex: 2 });
        const created = marker;
        created.addListener("dragend", () => {
          const pos = created.getPosition();
          if (pos) handlers.current.onPinMove(pin.id, { lat: pos.lat(), lng: pos.lng() });
        });
        markers.set(pin.id, marker);
        return;
      }
      const current = marker.getPosition();
      if (!current || Math.abs(current.lat() - pin.point.lat) > 1e-7 || Math.abs(current.lng() - pin.point.lng) > 1e-7) {
        marker.setPosition(pin.point);
      }
      marker.setLabel(label);
      marker.setTitle(pin.title);
    });
  }, [pins]);

  // Rota.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    lineRef.current?.setMap(null);
    lineRef.current = null;
    if (path && path.length >= 2) {
      lineRef.current = new google.maps.Polyline({ map, path, strokeColor: "#2563eb", strokeOpacity: 0.85, strokeWeight: 5, clickable: false });
    }
  }, [path]);

  const showAll = () => {
    const map = mapRef.current;
    if (!map) return;
    const points = [...(store ? [store] : []), ...pins.map((p) => p.point)];
    if (points.length === 0) return;
    if (points.length === 1) {
      map.panTo(points[0]);
      return;
    }
    const bounds = new google.maps.LatLngBounds();
    points.forEach((p) => bounds.extend(p));
    map.fitBounds(bounds, 56);
  };

  // Quando os pontos mudam: um ponto só → vai até ele sem mexer no zoom; várias paradas → mostra tudo.
  const viewKey = pins.map((p) => `${p.id}:${p.point.lat.toFixed(6)},${p.point.lng.toFixed(6)}`).join("|");
  useEffect(() => {
    const map = mapRef.current;
    if (!map || viewKey === lastViewKey.current) return;
    const first = lastViewKey.current === "";
    lastViewKey.current = viewKey;
    if (pins.length === 0) {
      if (!first) map.panTo(store ?? center);
    } else if (pins.length === 1) {
      map.panTo(pins[0].point);
    } else {
      showAll();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewKey]);

  return (
    <div className="sp-map">
      <div ref={hostRef} className="sp-map-canvas" role="application" aria-label={label} />
      {hint && (
        <p className={`sp-map-hint${hintStrong ? " is-strong" : ""}`} role={hintStrong ? "status" : undefined}>
          {hint}
        </p>
      )}
      {pins.length + (store ? 1 : 0) > 1 && (
        <button type="button" className="sp-map-fit" onClick={showAll}>
          <FiMaximize2 aria-hidden /> Ver tudo
        </button>
      )}
    </div>
  );
};

export default StoreMap;
