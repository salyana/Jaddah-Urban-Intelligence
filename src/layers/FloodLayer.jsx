import { useEffect, useRef, useState } from 'react';
import mapboxgl from 'mapbox-gl';
import './FloodLayer.css';

const FloodLayer = ({ map, data, isActive }) => {
  const animationRef = useRef(null);
  const mountedRef = useRef(true);
  const [intensity, setIntensity] = useState(0);
  const errorCountRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    errorCountRef.current = 0;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!map || !data) return;

    if (isActive) {
      setupTerrain();
      processData(data);
      startAnimation();
    } else {
      cleanup();
    }

    return () => {
      cleanup();
    };
  }, [map, data, isActive]);

  const setupTerrain = () => {
    if (!map || !mountedRef.current) return;

    try {
      if (!map.getSource('mapbox-dem')) {
        map.addSource('mapbox-dem', {
          'type': 'raster-dem',
          'url': 'mapbox://mapbox.mapbox-terrain-dem-v1',
          'tileSize': 512,
          'maxzoom': 14
        });
        map.setTerrain({ 'source': 'mapbox-dem', 'exaggeration': 1.5 });
      }
    } catch (err) {
      console.warn('[FloodLayer] Terrain setup error:', err);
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
        if (map && map.getLayer && map.getLayer(layerId)) {
          map.removeLayer(layerId);
        }
      });

      sourcesToRemove.forEach(sourceId => {
        if (map && map.getSource && map.getSource(sourceId)) {
          map.removeSource(sourceId);
        }
      });

      // Reset terrain
      if (map && map.setTerrain) {
        try {
          map.setTerrain(null);
        } catch (err) {
          console.warn('[FloodLayer] Terrain cleanup error:', err);
        }
      }

      // Reset intensity when layer is turned off
      setIntensity(0);
    } catch (err) {
      console.warn('[FloodLayer] Cleanup error:', err);
    }
  };

  const processData = (geojson) => {
    if (!map || !mountedRef.current) return;

    // Clean up first to ensure fresh start
    cleanup();

    // Re-setup terrain after cleanup
    setupTerrain();

    try {
      // Categorize features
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

      // Add source
      map.addSource('resilience-src', { 
        type: 'geojson', 
        data: geojson,
        generateId: true
      });

      // Blue-Green Infrastructure layer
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

      // Basin fill layer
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

      // Wadi water flow layer
      map.addLayer({
        'id': 'wadi-water',
        'type': 'line',
        'source': 'resilience-src',
        'filter': ['==', 'type', 'water'],
        'layout': { 
          'line-cap': 'round', 
          'line-join': 'round' 
        },
        'paint': {
          'line-color': '#00A8FF',
          'line-width': 0,
          'line-opacity': 0.9,
          'line-blur': 1,
          'line-emissive-strength': 1
        }
      });

      // Fly to flood zone
      if (mountedRef.current) {
        setTimeout(() => {
          if (map && mountedRef.current) {
            map.flyTo({ 
              center: [39.30, 21.55], 
              zoom: 12, 
              pitch: 70, 
              bearing: 70, 
              duration: 2500 
            });
          }
        }, 300);
      }

      console.log('[FloodLayer] Loaded successfully');
    } catch (err) {
      console.error('[FloodLayer] Error processing data:', err);
    }
  };

  const startAnimation = () => {
    if (animationRef.current) return;

    const animate = () => {
      if (!mountedRef.current || !isActive) return;

      try {
        const time = performance.now() / 1000;
        
        if (map && map.getLayer && map.getLayer('wadi-water') && map.setPaintProperty) {
          const speed = (intensity / 15) + 0.2;
          
          if (intensity > 5) {
            map.setPaintProperty('wadi-water', 'line-dasharray', [2, 1]);
            const offset = -time * speed;
            map.setPaintProperty('wadi-water', 'line-dashoffset', offset);
          } else {
            map.setPaintProperty('wadi-water', 'line-width', 0);
          }
        }
        
        animationRef.current = requestAnimationFrame(animate);
      } catch (err) {
        console.warn('[FloodLayer] Animation error:', err);
        errorCountRef.current++;
        
        if (errorCountRef.current > 5) {
          console.error('[FloodLayer] Too many animation errors, stopping');
          if (animationRef.current) {
            cancelAnimationFrame(animationRef.current);
            animationRef.current = null;
          }
        } else {
          animationRef.current = requestAnimationFrame(animate);
        }
      }
    };
    
    animationRef.current = requestAnimationFrame(animate);
  };

  const updateSimulation = (val) => {
    setIntensity(val);

    if (!map || !mountedRef.current) return;

    try {
      // Update wadi water width and color
      if (map.getLayer && map.getLayer('wadi-water') && map.setPaintProperty) {
        const width = (val / 100) * 40;
        const floodColor = val > 85 ? '#FF0055' : '#00A8FF';
        map.setPaintProperty('wadi-water', 'line-width', width);
        map.setPaintProperty('wadi-water', 'line-color', floodColor);
      }

      // Update basin opacity
      if (map.getLayer && map.getLayer('basin-fill') && map.setPaintProperty) {
        map.setPaintProperty('basin-fill', 'fill-opacity', (val / 100) * 0.8);
      }

      // Update green infrastructure
      if (map.getLayer && map.getLayer('bgi-layer') && map.setPaintProperty) {
        map.setPaintProperty('bgi-layer', 'fill-opacity', 0.2 + (val / 150));
      }
    } catch (err) {
      console.warn('[FloodLayer] Update simulation error:', err);
    }
  };

  if (!isActive) return null;

  return (
    <>
      <div className="flood-hud-panel">
        <div className="flood-panel-header">
          <h2 className="flood-title">Flood Resilience</h2>
          <p className="flood-subtitle">Storm Water Simulator</p>
        </div>

        <div className="flood-sim-control">
          <div className="flood-control-header">
            <span className="flood-control-label">Rainfall Intensity</span>
            <span className="flood-control-val">{intensity}%</span>
          </div>
          <input
            type="range"
            min="0"
            max="100"
            value={intensity}
            onChange={(e) => updateSimulation(Number(e.target.value))}
            className="flood-slider"
          />
        </div>

        <div style={{ marginTop: '20px' }}>
          <div className="flood-legend-row">
            <div className="flood-bar" style={{ background: '#00FF99' }}></div>
            <span>Blue-Green Infrastructure</span>
          </div>
          <div className="flood-legend-row">
            <div className="flood-bar" style={{ background: '#00A8FF' }}></div>
            <span>Wadi Drainage System</span>
          </div>
          <div className="flood-legend-row">
            <div className="flood-bar" style={{ background: '#0044FF' }}></div>
            <span>Retention Basins</span>
          </div>
        </div>

        <div className="flood-status-grid">
          <div className="flood-stat-box">
            <div className="flood-stat-val" style={{ color: intensity > 50 ? '#FF0055' : '#00FF99' }}>
              {intensity > 70 ? 'HIGH' : intensity > 40 ? 'MED' : 'LOW'}
            </div>
            <div className="flood-stat-lbl">Risk Level</div>
          </div>
          <div className="flood-stat-box">
            <div className="flood-stat-val" style={{ color: '#00A8FF' }}>
              {Math.round(intensity * 0.8)}%
            </div>
            <div className="flood-stat-lbl">Capacity</div>
          </div>
        </div>
      </div>

      {intensity > 85 && (
        <div className="flood-warning-alert">
          ⚠ EXTREME FLOOD WARNING
        </div>
      )}
    </>
  );
};

export default FloodLayer;
