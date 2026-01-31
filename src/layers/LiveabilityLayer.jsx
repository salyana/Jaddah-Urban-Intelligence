import { useEffect, useRef } from 'react';
import mapboxgl from 'mapbox-gl';
import * as turf from '@turf/turf';

const SRC_HEX = 'hex-data';
const SRC_HOVER = 'hover-radius';
const LAYER_HEX = 'hex-3d';
const LAYER_RADIUS = 'walk-radius';

const LiveabilityLayer = ({ map, data, isActive }) => {
  const handlersRef = useRef({});

  useEffect(() => {
    if (!map || !isActive || !data) {
      cleanup();
      return;
    }

    const grid = buildHexGrid(data);
    upsertSources(grid);
    ensureLayers();
    bindHandlers();

    return () => {
      cleanup();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, data, isActive]);

  const cleanup = () => {
    if (!map) return;

    try {
      // Remove handlers first (prevents callbacks firing against removed layers/sources)
      const h = handlersRef.current;
      if (h.mouseMove) map.off('mousemove', LAYER_HEX, h.mouseMove);
      if (h.mouseLeave) map.off('mouseleave', LAYER_HEX, h.mouseLeave);
      if (h.click) map.off('click', LAYER_HEX, h.click);
      handlersRef.current = {};

      [LAYER_RADIUS, LAYER_HEX].forEach((id) => {
        if (map.getLayer(id)) map.removeLayer(id);
      });

      [SRC_HOVER, SRC_HEX].forEach((id) => {
        if (map.getSource(id)) map.removeSource(id);
      });
    } catch (err) {
      console.warn('[LiveabilityLayer] Cleanup error:', err);
    }
  };

  const buildHexGrid = (geojson) => {
    // Do not mutate the original reference in case the parent reuses it.
    const fc = {
      type: 'FeatureCollection',
      features: (geojson?.features ?? []).map((f) => ({
        ...f,
        properties: { ...(f.properties ?? {}) }
      }))
    };

    fc.features.forEach((f) => {
      const p = f.properties;
      if (p.amenity === 'school' || p.amenity === 'university' || p.amenity === 'college') p.category = 'education';
      else if (p.amenity === 'hospital' || p.amenity === 'clinic' || p.amenity === 'pharmacy') p.category = 'health';
      else if (p.leisure === 'park' || p.landuse === 'grass') p.category = 'environment';
      else if (p.amenity === 'place_of_worship' || p.building === 'mosque') p.category = 'worship';
      else p.category = 'other';
    });

    const bbox = turf.bbox(fc);
    const grid = turf.hexGrid(bbox, 1, { units: 'kilometers' });

    const processed = grid.features
      .map((hex) => {
        const contained = turf.pointsWithinPolygon(fc, hex);
        const types = contained.features.map((f) => f.properties.category);

        const counts = {
          education: types.filter((t) => t === 'education').length,
          health: types.filter((t) => t === 'health').length,
          environment: types.filter((t) => t === 'environment').length,
          worship: types.filter((t) => t === 'worship').length,
          other: types.filter((t) => t === 'other').length
        };

        const total = types.length;
        if (total === 0) return null;

        let dominant = 'other';
        let max = 0;
        for (const [k, v] of Object.entries(counts)) {
          if (v > max) {
            max = v;
            dominant = k;
          }
        }

        const score = counts.health * 3 + counts.education * 2 + counts.environment + counts.worship;

        return {
          ...hex,
          properties: {
            ...hex.properties,
            ...counts,
            total,
            score,
            dominant,
            height: score * 100
          }
        };
      })
      .filter(Boolean);

    return turf.featureCollection(processed);
  };

  const upsertSources = (grid) => {
    if (!map) return;

    if (map.getSource(SRC_HEX)) {
      map.getSource(SRC_HEX).setData(grid);
    } else {
      map.addSource(SRC_HEX, { type: 'geojson', data: grid });
    }

    const empty = { type: 'FeatureCollection', features: [] };
    if (map.getSource(SRC_HOVER)) {
      map.getSource(SRC_HOVER).setData(empty);
    } else {
      map.addSource(SRC_HOVER, { type: 'geojson', data: empty });
    }
  };

  const ensureLayers = () => {
    if (!map) return;

    if (!map.getLayer(LAYER_HEX)) {
      map.addLayer({
        id: LAYER_HEX,
        type: 'fill-extrusion',
        source: SRC_HEX,
        paint: {
          'fill-extrusion-color': [
            'case',
            ['==', ['get', 'dominant'], 'education'],
            '#00F0FF',
            ['==', ['get', 'dominant'], 'health'],
            '#FF0055',
            ['==', ['get', 'dominant'], 'environment'],
            '#39FF14',
            ['==', ['get', 'dominant'], 'worship'],
            '#FFD700',
            '#888888'
          ],
          'fill-extrusion-height': ['interpolate', ['linear'], ['zoom'], 10, ['get', 'height'], 15, ['*', ['get', 'height'], 0.4]],
          'fill-extrusion-opacity': 0.8,
          'fill-extrusion-base': 0
        }
      });
    }

    if (!map.getLayer(LAYER_RADIUS)) {
      map.addLayer({
        id: LAYER_RADIUS,
        type: 'line',
        source: SRC_HOVER,
        paint: {
          'line-color': '#fff',
          'line-width': 2,
          'line-dasharray': [2, 2],
          'line-opacity': 0.7
        }
      });
    }
  };

  const bindHandlers = () => {
    if (!map) return;

    // Ensure we don't bind duplicates
    if (handlersRef.current.mouseMove) return;

    handlersRef.current.mouseMove = (e) => {
      try {
        if (!e.features || !e.features[0]) return;
        map.getCanvas().style.cursor = 'pointer';
        const center = turf.centroid(e.features[0]);
        const circle = turf.circle(center, 1, { steps: 64, units: 'kilometers' });
        const src = map.getSource(SRC_HOVER);
        if (src) src.setData(circle);
      } catch {
        // ignore
      }
    };

    handlersRef.current.mouseLeave = () => {
      try {
        map.getCanvas().style.cursor = '';
        const src = map.getSource(SRC_HOVER);
        if (src) src.setData({ type: 'FeatureCollection', features: [] });
      } catch {
        // ignore
      }
    };

    handlersRef.current.click = (e) => {
      try {
        if (!e.features || !e.features[0]) return;
        const p = e.features[0].properties;
        new mapboxgl.Popup()
          .setLngLat(e.lngLat)
          .setHTML(`
            <div style="font-family:'Space Grotesk'; font-size:20px; font-weight:700; color:#66FCF1; margin-bottom:8px;">Zone Score: ${p.score}</div>
            <div style="font-size:10px; color:#666; margin-bottom:10px;">1KM RADIUS ANALYSIS</div>
            <div style="display:flex; justify-content:space-between; margin-bottom:4px; font-size:11px;"><span>Education</span><span style="color:#00F0FF; font-weight:600">${p.education}</span></div>
            <div style="display:flex; justify-content:space-between; margin-bottom:4px; font-size:11px;"><span>Healthcare</span><span style="color:#FF0055; font-weight:600">${p.health}</span></div>
            <div style="display:flex; justify-content:space-between; margin-bottom:4px; font-size:11px;"><span>Parks</span><span style="color:#39FF14; font-weight:600">${p.environment}</span></div>
            <div style="display:flex; justify-content:space-between; margin-bottom:4px; font-size:11px;"><span>Mosques</span><span style="color:#FFD700; font-weight:600">${p.worship}</span></div>
          `)
          .addTo(map);
      } catch {
        // ignore
      }
    };

    map.on('mousemove', LAYER_HEX, handlersRef.current.mouseMove);
    map.on('mouseleave', LAYER_HEX, handlersRef.current.mouseLeave);
    map.on('click', LAYER_HEX, handlersRef.current.click);
  };

  return null;
};

export default LiveabilityLayer;
