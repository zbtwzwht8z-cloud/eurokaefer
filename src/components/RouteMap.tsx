'use client';
// Client-only (loaded via next/dynamic, ssr: false): MapLibre needs WebGL.
// Deliberately sparse. While choosing: you, and the cities you can reach
// with their price. Once you open a trip: only that trip.
import { useEffect, useLayoutEffect, useRef } from 'react';
import * as maplibregl from 'maplibre-gl';
import type { GeoJSONSource, Map as MLMap } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { Coord } from '@/lib/types';
import type { City, Option } from '@/lib/planner';
import { arc, haversineKm } from '@/lib/geo';
import { fmtEur } from '@/lib/format';

type Props = {
  home: Coord | null;
  cities: City[];
  option: Option | null;
  hover: string | null;
  onOpen: (o: Option) => void;
};

// Keyless vector tiles, softened on load below.
const STYLE = 'https://tiles.openfreemap.org/styles/liberty';
const FONT = ['Noto Sans Bold'];
const ACCENT = '#f0521a';
const INK = '#16181b';

type FC = GeoJSON.FeatureCollection;
const EMPTY: FC = { type: 'FeatureCollection', features: [] };
const ll = (c: Coord): [number, number] => [c[1], c[0]];
const point = (c: Coord, properties: Record<string, unknown>): GeoJSON.Feature =>
  ({ type: 'Feature', geometry: { type: 'Point', coordinates: ll(c) }, properties });
const line = (pts: Coord[], kind: string): GeoJSON.Feature =>
  ({ type: 'Feature', geometry: { type: 'LineString', coordinates: pts.map(ll) }, properties: { kind } });

/** White chevron used as a direction marker along the selected route. */
function arrowImage(): ImageData {
  const size = 32;
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const ctx = cv.getContext('2d')!;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(11, 8); ctx.lineTo(21, 16); ctx.lineTo(11, 24);
  ctx.stroke();
  return ctx.getImageData(0, 0, size, size);
}

// Worker served from /public (see scripts/copy-maplibre-worker.mjs).
maplibregl.setWorkerUrl('/maplibre/maplibre-gl-worker.mjs');

export default function RouteMap(props: Props) {
  const el = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MLMap | null>(null);
  const ready = useRef(false);
  const latest = useRef(props);
  useLayoutEffect(() => { latest.current = props; });

  useEffect(() => {
    if (!el.current || mapRef.current) return;
    const map = new maplibregl.Map({
      container: el.current, style: STYLE, center: [9.5, 48.5], zoom: 4.3, minZoom: 2.5, maxZoom: 14,
      attributionControl: { compact: true }, dragRotate: false, pitchWithRotate: false, touchPitch: false,
    });
    map.touchZoomRotate.disableRotation();
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
    mapRef.current = map;

    map.on('load', () => {
      soften(map);
      el.current?.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show');
      if (!map.hasImage('ek-arrow')) map.addImage('ek-arrow', arrowImage(), { pixelRatio: 2 });
      for (const id of ['cities', 'home', 'route', 'stops']) map.addSource(id, { type: 'geojson', data: EMPTY });

      map.addLayer({ id: 'route-train', type: 'line', source: 'route', filter: ['==', ['get', 'kind'], 'train'], layout: { 'line-cap': 'round' }, paint: { 'line-color': INK, 'line-width': 2.5, 'line-dasharray': [0.5, 2.2] } });
      map.addLayer({ id: 'route-casing', type: 'line', source: 'route', filter: ['==', ['get', 'kind'], 'drive'], layout: { 'line-cap': 'round' }, paint: { 'line-color': '#fff', 'line-width': 9 } });
      map.addLayer({ id: 'route-line', type: 'line', source: 'route', filter: ['==', ['get', 'kind'], 'drive'], layout: { 'line-cap': 'round' }, paint: { 'line-color': ACCENT, 'line-width': 5 } });
      map.addLayer({ id: 'route-arrows', type: 'symbol', source: 'route', filter: ['==', ['get', 'kind'], 'drive'], layout: { 'symbol-placement': 'line', 'symbol-spacing': 110, 'icon-image': 'ek-arrow', 'icon-size': 0.9, 'icon-allow-overlap': true } });

      map.addLayer({ id: 'city-dots', type: 'circle', source: 'cities', paint: {
        'circle-radius': ['case', ['get', 'on'], 10, 7], 'circle-color': ['case', ['get', 'on'], ACCENT, INK],
        'circle-stroke-color': '#fff', 'circle-stroke-width': 2 } });
      map.addLayer({ id: 'city-names', type: 'symbol', source: 'cities', layout: {
        'text-field': ['concat', ['get', 'name'], ' ', ['get', 'price']], 'text-font': FONT, 'text-size': 13, 'text-anchor': 'top',
        'text-offset': [0, 0.9], 'symbol-sort-key': ['get', 'rank'],
      }, paint: { 'text-color': INK, 'text-halo-color': '#fff', 'text-halo-width': 2 } });
      map.addLayer({ id: 'home-dot', type: 'circle', source: 'home', paint: { 'circle-radius': 8, 'circle-color': '#fff', 'circle-stroke-color': INK, 'circle-stroke-width': 4 } });
      map.addLayer({ id: 'home-name', type: 'symbol', source: 'home', layout: { 'text-field': 'You', 'text-font': FONT, 'text-size': 13, 'text-anchor': 'bottom', 'text-offset': [0, -1], 'text-allow-overlap': true }, paint: { 'text-color': INK, 'text-halo-color': '#fff', 'text-halo-width': 2 } });
      map.addLayer({ id: 'stop-dots', type: 'circle', source: 'stops', paint: { 'circle-radius': 7, 'circle-color': INK, 'circle-stroke-color': '#fff', 'circle-stroke-width': 2.5 } });
      map.addLayer({ id: 'stop-names', type: 'symbol', source: 'stops', layout: { 'text-field': ['get', 'name'], 'text-font': FONT, 'text-size': 14, 'text-anchor': 'left', 'text-offset': [1, 0], 'text-allow-overlap': true }, paint: { 'text-color': INK, 'text-halo-color': '#fff', 'text-halo-width': 2 } });

      map.on('mouseenter', 'city-dots', () => { map.getCanvas().style.cursor = 'pointer'; });
      map.on('mouseleave', 'city-dots', () => { map.getCanvas().style.cursor = ''; });
      for (const layer of ['city-dots', 'city-names']) {
        map.on('click', layer, e => {
          const c = latest.current.cities.find(x => x.name === e.features?.[0]?.properties.name);
          if (c) latest.current.onOpen(c.options[0]);
        });
      }
      ready.current = true;
      draw(map, latest.current);
      frame(map, latest.current);
    });

    const ro = new ResizeObserver(() => { map.resize(); if (ready.current) frame(map, latest.current); });
    ro.observe(el.current);
    return () => { ro.disconnect(); map.remove(); mapRef.current = null; ready.current = false; };
  }, []);

  const { home, cities, option, hover } = props;
  useEffect(() => { if (ready.current && mapRef.current) draw(mapRef.current, latest.current); }, [home, cities, option, hover]);
  useEffect(() => { if (ready.current && mapRef.current) frame(mapRef.current, latest.current); }, [home, cities, option]);

  return <div ref={el} className="map" role="region" aria-label="Map" />;
}

function draw(map: MLMap, { home, cities, option, hover }: Props) {
  const set = (id: string, features: GeoJSON.Feature[]) => (map.getSource(id) as GeoJSONSource).setData({ type: 'FeatureCollection', features });
  set('home', home ? [point(home, {})] : []);
  if (!option) {
    set('route', []); set('stops', []);
    set('cities', cities.map((c, i) => point(c.coord, { name: c.name, price: fmtEur(c.options[0].price), rank: i, on: c.name === hover })));
    return;
  }
  set('cities', []);
  const lines: GeoJSON.Feature[] = [], stops: GeoJSON.Feature[] = [];
  const first = option.offers[0];
  if (home && haversineKm(home, first.origin) > 10) lines.push(line([home, first.origin], 'train'));
  if (!home || haversineKm(home, first.origin) > 10) stops.push(point(first.origin, { name: first.originName }));
  option.offers.forEach((o, i) => {
    const prev = option.offers[i - 1];
    if (prev && haversineKm(prev.dest, o.origin) > 2) lines.push(line([prev.dest, o.origin], 'train'));
    lines.push(line(arc(o.origin, o.dest, 0.12, 40), 'drive'));
    stops.push(point(o.dest, { name: o.destName }));
  });
  set('route', lines); set('stops', stops);
}

function frame(map: MLMap, { home, cities, option }: Props) {
  const pts: Coord[] = option ? option.offers.flatMap(o => [o.origin, o.dest]) : cities.slice(0, 30).map(c => c.coord);
  if (!pts.length) return;
  if (home) pts.push(home);
  const lats = pts.map(p => p[0]), lngs = pts.map(p => p[1]);
  const { width, height } = map.getContainer().getBoundingClientRect();
  if (width < 50 || height < 50) return;
  const pad = Math.min(72, Math.round(Math.min(width, height) / 7));
  map.fitBounds([[Math.min(...lngs), Math.min(...lats)], [Math.max(...lngs), Math.max(...lats)]], {
    padding: pad, maxZoom: 8, duration: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 600,
  });
}

/** Calm the basemap down so routes are the loudest thing on it. */
function soften(map: MLMap) {
  type PaintProp = Parameters<MLMap['setPaintProperty']>[1];
  const paint = (id: string, prop: PaintProp, value: Parameters<MLMap['setPaintProperty']>[2]) => {
    if (map.getLayer(id)) map.setPaintProperty(id, prop, value);
  };
  const hide = (id: string) => { if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', 'none'); };
  paint('water', 'fill-color', '#c4dcf2');
  // Low-zoom shaded relief carries its own saturated ocean blue on top of the
  // water fill: keep the terrain, lose the loud blue.
  paint('natural_earth', 'raster-saturation', -0.4);
  paint('natural_earth', 'raster-opacity', ['interpolate', ['exponential', 1.5], ['zoom'], 0, 0.38, 6, 0.06]);
  for (const id of ['waterway_river', 'waterway_other', 'waterway_tunnel']) paint(id, 'line-color', '#b4d1ec');
  for (const id of ['label_city', 'label_city_capital', 'label_town']) paint(id, 'text-color', '#3a4350');
  for (const id of ['label_country_1', 'label_country_2', 'label_country_3']) paint(id, 'text-color', '#6b7480');
  for (const id of ['poi_r1', 'poi_r7', 'poi_r20', 'building-3d']) hide(id);
}
