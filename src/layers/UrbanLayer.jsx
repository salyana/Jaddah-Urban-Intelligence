import { useEffect, useRef, useMemo } from 'react';
import mapboxgl from 'mapbox-gl';

const SRC_BUILDINGS = 'buildings-src';
const SRC_ROADS = 'roads-src';

const LAYERS = {
  buildings: 'buildings-3d',
  roadsGlow: 'roads-glow',
  roadsBase: 'roads-base',
  roadsFlow: 'roads-flow'
};

/**
 * UrbanLayer (Robust Toggle Version)
 * - When toggled OFF: removes layers + source (prevents "sticking" and worker edge cases).
 * - When toggled ON: adds sources + layers again.
 * - Sanitizes roads to LineString only.
 * - Keeps animation strictly scoped to when roads are enabled.
 */
const UrbanLayer = ({ map, buildingsData, roadsData, showBuildings, showRoads }) => {
  const animationRef = useRef(null);
  const handlersRef = useRef({ buildings: { click: null, enter: null, leave: null } });

  // Preprocess once per input to avoid redoing heavy loops on every toggle
  const preparedBuildings = useMemo(() => {
    if (!buildingsData) return null;
    return processBuildings(buildingsData);
  }, [buildingsData]);

  const preparedRoads = useMemo(() => {
    if (!roadsData) return null;
    return filterToLineStrings(roadsData);
  }, [roadsData]);

  // --- Buildings lifecycle ---
  useEffect(() => {
    if (!map) return;

    if (!showBuildings) {
      // Fully remove when off
      safeRemoveBuildingHandlers();
      safeRemoveLayer(LAYERS.buildings);
      safeRemoveSource(SRC_BUILDINGS);
      return;
    }

    if (!preparedBuildings) return;

    runWhenStyleReady(() => {
      // Add/refresh source
      if (!map.getSource(SRC_BUILDINGS)) {
        map.addSource(SRC_BUILDINGS, {
          type: 'geojson',
          data: preparedBuildings,
          // Reduce worker pressure a bit
          maxzoom: 12,
          buffer: 64,
          tolerance: 0.375
        });
      } else {
        map.getSource(SRC_BUILDINGS).setData(preparedBuildings);
      }

      // Add layer
      if (!map.getLayer(LAYERS.buildings)) {
        map.addLayer({
          id: LAYERS.buildings,
          type: 'fill-extrusion',
          source: SRC_BUILDINGS,
          paint: {
            'fill-extrusion-color': ['get', 'calc_color'],
            'fill-extrusion-height': ['get', 'calc_height'],
            'fill-extrusion-base': 0,
            'fill-extrusion-emissive-strength': 0.85,
            'fill-extrusion-opacity': 0.95
          }
        });

        bindBuildingHandlers();
      }

      // Ensure visible & on top
      safeSetVisibility(LAYERS.buildings, 'visible');
      safeMoveToTop(LAYERS.buildings);
    });

    return () => {
      // On unmount, clean up too
      safeRemoveBuildingHandlers();
      safeRemoveLayer(LAYERS.buildings);
      safeRemoveSource(SRC_BUILDINGS);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, showBuildings, preparedBuildings]);

  // --- Roads lifecycle ---
  useEffect(() => {
    if (!map) return;

    if (!showRoads) {
      stopRoadsAnimation();
      safeRemoveLayer(LAYERS.roadsFlow);
      safeRemoveLayer(LAYERS.roadsBase);
      safeRemoveLayer(LAYERS.roadsGlow);
      safeRemoveSource(SRC_ROADS);
      return;
    }

    if (!preparedRoads) return;

    runWhenStyleReady(() => {
      // Add/refresh source
      if (!map.getSource(SRC_ROADS)) {
        map.addSource(SRC_ROADS, {
          type: 'geojson',
          data: preparedRoads,
          maxzoom: 12,
          buffer: 64,
          tolerance: 0.5
        });
      } else {
        map.getSource(SRC_ROADS).setData(preparedRoads);
      }

      // Add layers if missing
      if (!map.getLayer(LAYERS.roadsGlow)) {
        initRoadLayers();
      }

      // Ensure visible & on top
      [LAYERS.roadsGlow, LAYERS.roadsBase, LAYERS.roadsFlow].forEach((id) => {
        safeSetVisibility(id, 'visible');
        safeMoveToTop(id);
      });

      startRoadsAnimation();
    });

    return () => {
      stopRoadsAnimation();
      safeRemoveLayer(LAYERS.roadsFlow);
      safeRemoveLayer(LAYERS.roadsBase);
      safeRemoveLayer(LAYERS.roadsGlow);
      safeRemoveSource(SRC_ROADS);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, showRoads, preparedRoads]);

  // --- Helpers (style readiness) ---
  const runWhenStyleReady = (fn) => {
    if (!map) return;
    if (map.isStyleLoaded()) {
      fn();
      return;
    }
    const onLoad = () => {
      try {
        fn();
      } finally {
        map.off('load', onLoad);
      }
    };
    map.on('load', onLoad);
  };

  // --- Data preprocessing ---
  function processBuildings(geojson) {
    const features = (geojson?.features ?? []).map((f) => {
      const p = { ...(f.properties ?? {}) };
      const type = p.building || 'yes';

      let color = '#FFFFFF';
      let baseHeight = 10;
      let multiplier = 1;

      if (['commercial', 'retail', 'office', 'hotel', 'mall', 'stadium'].includes(type)) {
        color = '#FF0055';
        baseHeight = 50;
        multiplier = 2.0;
      } else if (['residential', 'apartments', 'house'].includes(type)) {
        color = '#FFD700';
        baseHeight = 12;
        multiplier = 1.2;
      } else if (['industrial', 'warehouse', 'factory'].includes(type)) {
        color = '#7000FF';
        baseHeight = 20;
        multiplier = 1.0;
      } else if (['school', 'university', 'hospital'].includes(type)) {
        color = '#00FFFF';
        baseHeight = 25;
        multiplier = 1.5;
      } else if (type === 'mosque') {
        color = '#00FF99';
        baseHeight = 15;
        multiplier = 1.5;
      }

      const height = p.height
        ? Number.parseFloat(p.height) * 1.5
        : p['building:levels']
          ? Number.parseFloat(p['building:levels']) * 6
          : (baseHeight + Math.random() * baseHeight * 1.5) * multiplier;

      return {
        ...f,
        properties: {
          ...p,
          calc_height: Number.isFinite(height) ? height : baseHeight,
          calc_color: color
        }
      };
    });

    return { type: 'FeatureCollection', features };
  }

  function filterToLineStrings(geojson) {
    const features = (geojson?.features ?? []).filter((f) => {
      const t = f?.geometry?.type;
      return t === 'LineString' || t === 'MultiLineString';
    });

    return { type: 'FeatureCollection', features };
  }

  // --- Layers setup ---
  const initRoadLayers = () => {
    // glow
    map.addLayer({
      id: LAYERS.roadsGlow,
      type: 'line',
      source: SRC_ROADS,
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: {
        'line-color': ['match', ['get', 'highway'], 'primary', '#00F0FF', 'secondary', '#BC13FE', '#39FF14'],
        'line-width': ['match', ['get', 'highway'], 'primary', 8, 'secondary', 5, 2],
        'line-opacity': 0.4,
        'line-blur': 4,
        'line-emissive-strength': 1
      }
    });

    // base
    map.addLayer({
      id: LAYERS.roadsBase,
      type: 'line',
      source: SRC_ROADS,
      paint: { 'line-color': '#fff', 'line-width': 1.5, 'line-opacity': 0.8 }
    });

    // flow
    map.addLayer({
      id: LAYERS.roadsFlow,
      type: 'line',
      source: SRC_ROADS,
      paint: {
        'line-color': ['match', ['get', 'highway'], 'primary', '#00F0FF', 'secondary', '#BC13FE', '#39FF14'],
        'line-width': 2.5,
        'line-dasharray': [1, 3],
        'line-opacity': 0.95,
        'line-emissive-strength': 1
      }
    });
  };

  // --- Roads animation ---
  const startRoadsAnimation = () => {
    if (animationRef.current) return;

    const tick = () => {
      if (!map || !map.getLayer(LAYERS.roadsFlow)) {
        stopRoadsAnimation();
        return;
      }

      const t = performance.now() / 1000;
      const gap = 2 + ((Math.sin(t * 2) + 1) / 2) * 6; // 2..8

      try {
        map.setPaintProperty(LAYERS.roadsFlow, 'line-dasharray', [1, gap]);
      } catch {
        // ignore during style transitions
      }

      animationRef.current = requestAnimationFrame(tick);
    };

    tick();
  };

  const stopRoadsAnimation = () => {
    if (animationRef.current) {
      cancelAnimationFrame(animationRef.current);
      animationRef.current = null;
    }

    if (map && map.getLayer(LAYERS.roadsFlow)) {
      try {
        map.setPaintProperty(LAYERS.roadsFlow, 'line-dasharray', [1, 3]);
      } catch {
        // ignore
      }
    }
  };

  // --- Building interactions ---
  const bindBuildingHandlers = () => {
    if (!map) return;
    if (handlersRef.current.buildings.click) return;
    if (!map.getLayer(LAYERS.buildings)) return;

    const onClick = (e) => {
      if (!e.features?.[0]) return;
      const p = e.features[0].properties || {};
      new mapboxgl.Popup({ closeButton: false })
        .setLngLat(e.lngLat)
        .setHTML(
          `
          <div style="font-size:14px; font-weight:700; margin-bottom:8px; border-bottom:1px solid #333; color:${p.calc_color || '#fff'}">
            ${p.building || 'BUILDING'}
          </div>
          <div style="display:flex; justify-content:space-between; margin-bottom:6px; border-bottom:1px solid rgba(255,255,255,0.1); padding-bottom:4px;">
            <span style="color:#64748b; font-size:10px;">HEIGHT</span>
            <span style="color:#00F0FF; font-size:12px; font-weight:700;">
              ${Number(p.calc_height || 0).toFixed(1)} m
            </span>
          </div>
        `
        )
        .addTo(map);
    };

    const onEnter = () => {
      map.getCanvas().style.cursor = 'pointer';
    };

    const onLeave = () => {
      map.getCanvas().style.cursor = '';
    };

    handlersRef.current.buildings.click = onClick;
    handlersRef.current.buildings.enter = onEnter;
    handlersRef.current.buildings.leave = onLeave;

    map.on('click', LAYERS.buildings, onClick);
    map.on('mouseenter', LAYERS.buildings, onEnter);
    map.on('mouseleave', LAYERS.buildings, onLeave);
  };

  const safeRemoveBuildingHandlers = () => {
    if (!map) return;

    const { click, enter, leave } = handlersRef.current.buildings;
    if (click) {
      try {
        map.off('click', LAYERS.buildings, click);
      } catch {}
    }
    if (enter) {
      try {
        map.off('mouseenter', LAYERS.buildings, enter);
      } catch {}
    }
    if (leave) {
      try {
        map.off('mouseleave', LAYERS.buildings, leave);
      } catch {}
    }

    handlersRef.current.buildings.click = null;
    handlersRef.current.buildings.enter = null;
    handlersRef.current.buildings.leave = null;

    // Reset cursor if needed
    try {
      map.getCanvas().style.cursor = '';
    } catch {}
  };

  // --- Safe map operations ---
  const safeRemoveLayer = (layerId) => {
    if (!map) return;
    if (!map.getLayer(layerId)) return;
    try {
      map.removeLayer(layerId);
    } catch {}
  };

  const safeRemoveSource = (sourceId) => {
    if (!map) return;
    if (!map.getSource(sourceId)) return;
    try {
      map.removeSource(sourceId);
    } catch {}
  };

  const safeSetVisibility = (layerId, visibility) => {
    if (!map) return;
    if (!map.getLayer(layerId)) return;
    try {
      map.setLayoutProperty(layerId, 'visibility', visibility);
    } catch {}
  };

  const safeMoveToTop = (layerId) => {
    if (!map) return;
    if (!map.getLayer(layerId)) return;
    try {
      map.moveLayer(layerId);
    } catch {}
  };

  return null;
};

export default UrbanLayer;
