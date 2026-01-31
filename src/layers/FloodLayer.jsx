import { useEffect, useRef } from 'react';

const SOURCE_ID = 'resilience-src';

const LAYER_IDS = {
  bgi: 'bgi-layer',
  basin: 'basin-fill',
  wadi: 'wadi-water'
};

const FloodLayer = ({ map, data, isActive }) => {
  const animationRef = useRef(null);

  useEffect(() => {
    if (!map) return;

    // If toggled OFF: fully remove layers + source (so nothing can "stick")
    if (!isActive) {
      stopAnimation();
      removeLayersAndSource();
      return;
    }

    // Toggled ON but no data yet
    if (!data) return;

    // If style isn't loaded yet, wait and then initialize
    if (!map.isStyleLoaded()) {
      const onLoad = () => initialize();
      map.once('load', onLoad);
      return () => {
        map.off('load', onLoad);
        stopAnimation();
        // If component unmounts while active, clean up too
        removeLayersAndSource();
      };
    }

    initialize();

    // Cleanup on unmount
    return () => {
      stopAnimation();
      removeLayersAndSource();
    };

    function initialize() {
      setupTerrain();

      // Add / refresh source
      const processedData = processGeoJSON(data);
      if (!map.getSource(SOURCE_ID)) {
        map.addSource(SOURCE_ID, { type: 'geojson', data: processedData });
      } else {
        // Update existing source data
        map.getSource(SOURCE_ID).setData(processedData);
      }

      ensureLayers();

      // Make sure they're visible (freshly added)
      [LAYER_IDS.bgi, LAYER_IDS.basin, LAYER_IDS.wadi].forEach((id) => {
        if (map.getLayer(id)) {
          map.setLayoutProperty(id, 'visibility', 'visible');
        }
      });

      startAnimation();

      map.flyTo({
        center: [39.30, 21.55],
        zoom: 12,
        pitch: 70,
        bearing: 70,
        duration: 2500
      });
    }

    function removeLayersAndSource() {
      // Remove layers first (Mapbox requires this order)
      [LAYER_IDS.wadi, LAYER_IDS.basin, LAYER_IDS.bgi].forEach((id) => {
        if (map.getLayer(id)) {
          try {
            map.removeLayer(id);
          } catch {
            // ignore if style is mid-change
          }
        }
      });

      // Then remove source
      if (map.getSource(SOURCE_ID)) {
        try {
          map.removeSource(SOURCE_ID);
        } catch {
          // ignore if style is mid-change
        }
      }
    }
  }, [map, data, isActive]);

  const setupTerrain = () => {
    // Terrain isn't part of the flood overlay. Keep it once added.
    if (!map.getSource('mapbox-dem')) {
      map.addSource('mapbox-dem', {
        type: 'raster-dem',
        url: 'mapbox://mapbox.mapbox-terrain-dem-v1',
        tileSize: 512,
        maxzoom: 14
      });
      map.setTerrain({ source: 'mapbox-dem', exaggeration: 1.5 });
    }
  };

  const processGeoJSON = (geojson) => {
    // Clone to avoid mutating props
    const cloned = JSON.parse(JSON.stringify(geojson));

    cloned.features.forEach((f) => {
      const p = f.properties || (f.properties = {});

      // Your file may not have these fields; keep it robust.
      // Default everything to water so it shows up.
      if (p.waterway || p.natural === 'water' || p.landuse === 'basin') {
        p.type = 'water';
      } else if (p.leisure === 'park' || p.landuse === 'grass') {
        p.type = 'green';
      } else {
        p.type = 'water';
      }
    });

    return cloned;
  };

  const ensureLayers = () => {
    if (!map.getLayer(LAYER_IDS.bgi)) {
      map.addLayer({
        id: LAYER_IDS.bgi,
        type: 'fill',
        source: SOURCE_ID,
        filter: ['==', ['get', 'type'], 'green'],
        paint: {
          'fill-color': '#00FF99',
          'fill-opacity': 0.3,
          'fill-outline-color': '#00FF99'
        }
      });
    }

    if (!map.getLayer(LAYER_IDS.basin)) {
      map.addLayer({
        id: LAYER_IDS.basin,
        type: 'fill',
        source: SOURCE_ID,
        filter: ['==', ['get', 'type'], 'water'],
        paint: {
          'fill-color': '#0044FF',
          'fill-opacity': 0.25
        }
      });
    }

    if (!map.getLayer(LAYER_IDS.wadi)) {
      map.addLayer({
        id: LAYER_IDS.wadi,
        type: 'line',
        source: SOURCE_ID,
        filter: ['==', ['get', 'type'], 'water'],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#00A8FF',
          'line-width': 2,
          'line-opacity': 0.9,
          'line-emissive-strength': 1,
          // we'll animate dasharray
          'line-dasharray': [2, 1]
        }
      });
    }
  };

  const startAnimation = () => {
    if (animationRef.current) return;

    const animate = () => {
      if (!map || !map.getLayer(LAYER_IDS.wadi)) {
        stopAnimation();
        return;
      }

      const t = performance.now() / 1000;

      // Animate supported properties only
      const gap = 0.8 + ((Math.sin(t * 2) + 1) / 2) * 2.2; // 0.8..3.0
      const opacity = 0.55 + ((Math.sin(t * 1.5) + 1) / 2) * 0.35; // 0.55..0.90

      try {
        map.setPaintProperty(LAYER_IDS.wadi, 'line-dasharray', [2, gap]);
        map.setPaintProperty(LAYER_IDS.wadi, 'line-opacity', opacity);
      } catch {
        // style might be changing during toggle
      }

      animationRef.current = requestAnimationFrame(animate);
    };

    animate();
  };

  const stopAnimation = () => {
    if (animationRef.current) {
      cancelAnimationFrame(animationRef.current);
      animationRef.current = null;
    }

    if (map && map.getLayer(LAYER_IDS.wadi)) {
      try {
        map.setPaintProperty(LAYER_IDS.wadi, 'line-dasharray', [2, 1]);
        map.setPaintProperty(LAYER_IDS.wadi, 'line-opacity', 0.9);
      } catch {
        // ignore
      }
    }
  };

  return null;
};

export default FloodLayer;
