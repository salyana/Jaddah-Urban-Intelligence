import { useEffect, useRef, useState } from 'react';
import mapboxgl from 'mapbox-gl';

const FloodLayer = ({ map, data, isActive }) => {
  const animationRef = useRef(null);
  const [intensity, setIntensity] = useState(0);

  useEffect(() => {
    if (!map || !data || !isActive) {
      cleanup();
      return;
    }

    setupTerrain();
    processData(data);
    startAnimation();

    return () => {
      cleanup();
    };
  }, [map, data, isActive]);

  const setupTerrain = () => {
    if (!map.getSource('mapbox-dem')) {
      map.addSource('mapbox-dem', {
        'type': 'raster-dem',
        'url': 'mapbox://mapbox.mapbox-terrain-dem-v1',
        'tileSize': 512,
        'maxzoom': 14
      });
      map.setTerrain({ 'source': 'mapbox-dem', 'exaggeration': 1.5 });
    }
  };

  const cleanup = () => {
    try {
      if (animationRef.current) {
        cancelAnimationFrame(animationRef.current);
        animationRef.current = null;
      }

      const layersToRemove = ['bgi-layer', 'basin-fill', 'wadi-water'];
      const sourcesToRemove = ['resilience-src'];

      layersToRemove.forEach(layerId => {
        if (map && map.getLayer(layerId)) {
          map.removeLayer(layerId);
        }
      });

      sourcesToRemove.forEach(sourceId => {
        if (map && map.getSource(sourceId)) {
          map.removeSource(sourceId);
        }
      });
    } catch (err) {
      console.warn('Error cleaning up FloodLayer:', err);
    }
  };

  const processData = (geojson) => {
    geojson.features.forEach(f => {
      const p = f.properties;
      if (p.waterway || p.natural === 'water' || p.landuse === 'basin') {
        f.properties.type = 'water';
      } else if (p.leisure === 'park' || p.landuse === 'grass' || p.landuse === 'recreation_ground') {
        f.properties.type = 'green';
      } else {
        f.properties.type = 'water';
      }
    });

    if (!map.getSource('resilience-src')) {
      map.addSource('resilience-src', { type: 'geojson', data: geojson });
    } else {
      map.getSource('resilience-src').setData(geojson);
    }

    if (!map.getLayer('bgi-layer')) {
      map.addLayer({
        'id': 'bgi-layer',
        'type': 'fill',
        'source': 'resilience-src',
        'filter': ['==', 'type', 'green'],
        'paint': {
          'fill-color': '#00FF99',
          'fill-opacity': 0.3,
          'fill-outline-color': '#00FF99'
        }
      });
    }

    if (!map.getLayer('basin-fill')) {
      map.addLayer({
        'id': 'basin-fill',
        'type': 'fill',
        'source': 'resilience-src',
        'filter': ['==', 'type', 'water'],
        'paint': {
          'fill-color': '#0044FF',
          'fill-opacity': 0.25
        }
      });
    }

    if (!map.getLayer('wadi-water')) {
      map.addLayer({
        'id': 'wadi-water',
        'type': 'line',
        'source': 'resilience-src',
        'filter': ['==', 'type', 'water'],
        'layout': { 'line-cap': 'round', 'line-join': 'round' },
        'paint': {
          'line-color': '#00A8FF',
          'line-width': 0,
          'line-opacity': 0.9,
          'line-blur': 1,
          'line-emissive-strength': 1
        }
      });
    }

    map.flyTo({ 
      center: [39.30, 21.55], 
      zoom: 12, 
      pitch: 70, 
      bearing: 70, 
      duration: 2500 
    });
  };

  const startAnimation = () => {
    const animate = () => {
      try {
        if (!map || !isActive) return;

        const time = performance.now() / 1000;
        
        if (map.getLayer('wadi-water')) {
          const speed = (intensity / 15) + 0.2;
          
          if (intensity > 5) {
            map.setPaintProperty('wadi-water', 'line-dasharray', [2, 1]);
            map.setPaintProperty('wadi-water', 'line-dashoffset', -time * speed);
          } else {
            map.setPaintProperty('wadi-water', 'line-width', 0);
          }
        }
        
        animationRef.current = requestAnimationFrame(animate);
      } catch (err) {
        console.warn('Animation error in FloodLayer:', err);
      }
    };
    animate();
  };

  const updateSimulation = (val) => {
    setIntensity(val);

    if (!map) return;

    if (map.getLayer('wadi-water')) {
      const width = (val / 100) * 40;
      const floodColor = val > 85 ? '#FF0055' : '#00A8FF';
      map.setPaintProperty('wadi-water', 'line-width', width);
      map.setPaintProperty('wadi-water', 'line-color', floodColor);
    }

    if (map.getLayer('basin-fill')) {
      map.setPaintProperty('basin-fill', 'fill-opacity', (val / 100) * 0.8);
    }

    if (map.getLayer('bgi-layer')) {
      map.setPaintProperty('bgi-layer', 'fill-opacity', 0.2 + (val / 150));
    }
  };

  return null;
};

export default FloodLayer;
