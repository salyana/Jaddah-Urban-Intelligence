import { useEffect, useRef } from 'react';
import mapboxgl from 'mapbox-gl';
import * as turf from '@turf/turf';

const LiveabilityLayer = ({ map, data, isActive }) => {
  const mountedRef = useRef(true);
  const handlersRef = useRef({});
  const hoverTimeoutRef = useRef(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (hoverTimeoutRef.current) {
        clearTimeout(hoverTimeoutRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!map || !data) return;

    if (isActive) {
      processData(data);
    } else {
      cleanup();
    }

    return () => {
      cleanup();
    };
  }, [map, data, isActive]);

  const cleanup = () => {
    if (!map) return;

    try {
      // Clear any pending timeouts
      if (hoverTimeoutRef.current) {
        clearTimeout(hoverTimeoutRef.current);
        hoverTimeoutRef.current = null;
      }

      // Remove event handlers
      if (handlersRef.current.hexMove) {
        map.off('mousemove', 'hex-3d', handlersRef.current.hexMove);
      }
      if (handlersRef.current.hexLeave) {
        map.off('mouseleave', 'hex-3d', handlersRef.current.hexLeave);
      }
      if (handlersRef.current.hexClick) {
        map.off('click', 'hex-3d', handlersRef.current.hexClick);
      }
      handlersRef.current = {};

      // Remove layers
      const layersToRemove = ['hex-3d', 'walk-radius'];
      layersToRemove.forEach(layerId => {
        if (map.getLayer && map.getLayer(layerId)) {
          map.removeLayer(layerId);
        }
      });

      // Remove sources
      const sourcesToRemove = ['hex-data', 'hover-radius'];
      sourcesToRemove.forEach(sourceId => {
        if (map.getSource && map.getSource(sourceId)) {
          map.removeSource(sourceId);
        }
      });
    } catch (err) {
      console.warn('[LiveabilityLayer] Cleanup error:', err);
    }
  };

  const processData = (geojson) => {
    if (!map || !mountedRef.current || !geojson) return;

    // Clean up first to ensure fresh start
    cleanup();

    try {
      // Categorize amenities
      const categorizedData = {
        type: 'FeatureCollection',
        features: geojson.features.map(f => {
          const feature = { ...f };
          const p = feature.properties;
          
          if (p.amenity === 'school' || p.amenity === 'university' || p.amenity === 'college') {
            feature.properties.category = 'education';
          } else if (p.amenity === 'hospital' || p.amenity === 'clinic' || p.amenity === 'pharmacy') {
            feature.properties.category = 'health';
          } else if (p.leisure === 'park' || p.landuse === 'grass') {
            feature.properties.category = 'environment';
          } else if (p.amenity === 'place_of_worship' || p.building === 'mosque') {
            feature.properties.category = 'worship';
          } else {
            feature.properties.category = 'other';
          }
          
          return feature;
        })
      };

      // Create hexagonal grid
      const bbox = turf.bbox(categorizedData);
      const grid = turf.hexGrid(bbox, 1, { units: 'kilometers' });

      // Process hexagons
      const processedHexes = grid.features
        .map(hex => {
          const contained = turf.pointsWithinPolygon(categorizedData, hex);
          const types = contained.features.map(f => f.properties.category);
          
          const counts = {
            education: types.filter(t => t === 'education').length,
            health: types.filter(t => t === 'health').length,
            environment: types.filter(t => t === 'environment').length,
            worship: types.filter(t => t === 'worship').length,
            other: types.filter(t => t === 'other').length
          };

          const total = types.length;
          if (total === 0) return null;

          let dominant = 'other';
          let max = 0;
          for (const [key, val] of Object.entries(counts)) {
            if (val > max) { 
              max = val; 
              dominant = key; 
            }
          }

          const score = (counts.health * 3) + (counts.education * 2) + counts.environment + counts.worship;

          return {
            ...hex,
            properties: { 
              ...counts, 
              total, 
              score, 
              dominant, 
              height: Math.min(score * 100, 500)
            }
          };
        })
        .filter(h => h !== null);

      renderHexes(turf.featureCollection(processedHexes));
    } catch (err) {
      console.error('[LiveabilityLayer] Error processing data:', err);
    }
  };

  const renderHexes = (grid) => {
    if (!grid || !map || !mountedRef.current) return;

    try {
      // Add sources
      map.addSource('hex-data', { 
        type: 'geojson', 
        data: grid,
        generateId: true
      });
      
      map.addSource('hover-radius', { 
        type: 'geojson', 
        data: { type: 'FeatureCollection', features: [] } 
      });

      // Add 3D hexagon layer
      map.addLayer({
        id: 'hex-3d',
        type: 'fill-extrusion',
        source: 'hex-data',
        minzoom: 9, // Don't render below zoom 9
        maxzoom: 22,
        paint: {
          'fill-extrusion-color': [
            'case',
            ['==', ['get', 'dominant'], 'education'], '#00F0FF',
            ['==', ['get', 'dominant'], 'health'], '#FF0055',
            ['==', ['get', 'dominant'], 'environment'], '#39FF14',
            ['==', ['get', 'dominant'], 'worship'], '#FFD700',
            '#888888'
          ],
          'fill-extrusion-height': [
            'interpolate', 
            ['linear'], 
            ['zoom'], 
            9, ['*', ['get', 'height'], 0.3],
            10, ['get', 'height'], 
            15, ['*', ['get', 'height'], 0.4]
          ],
          'fill-extrusion-opacity': 0.8,
          'fill-extrusion-base': 0,
          'fill-extrusion-emissive-strength': 0.6
        }
      });

      // Add walkability radius layer
      map.addLayer({
        id: 'walk-radius',
        type: 'line',
        source: 'hover-radius',
        paint: { 
          'line-color': '#fff', 
          'line-width': 2, 
          'line-dasharray': [2, 2], 
          'line-opacity': 0.7 
        }
      });

      // Mouse interaction handlers
      handlersRef.current.hexMove = (e) => {
        if (!e.features || !e.features[0] || !mountedRef.current) return;
        
        if (map.getCanvas) map.getCanvas().style.cursor = 'pointer';
        
        if (hoverTimeoutRef.current) clearTimeout(hoverTimeoutRef.current);
        hoverTimeoutRef.current = setTimeout(() => {
          try {
            const center = turf.centroid(e.features[0]);
            const circle = turf.circle(center, 1, { steps: 32, units: 'kilometers' });
            if (map.getSource && map.getSource('hover-radius')) {
              map.getSource('hover-radius').setData(circle);
            }
          } catch (err) {
            console.warn('[LiveabilityLayer] Hover error:', err);
          }
        }, 50);
      };

      handlersRef.current.hexLeave = () => {
        if (map.getCanvas) map.getCanvas().style.cursor = '';
        if (hoverTimeoutRef.current) clearTimeout(hoverTimeoutRef.current);
        try {
          if (map.getSource && map.getSource('hover-radius')) {
            map.getSource('hover-radius').setData({ 
              type: 'FeatureCollection', 
              features: [] 
            });
          }
        } catch (err) {
          console.warn('[LiveabilityLayer] Mouse leave error:', err);
        }
      };

      handlersRef.current.hexClick = (e) => {
        if (!e.features || !e.features[0]) return;
        const p = e.features[0].properties;
        
        new mapboxgl.Popup({ maxWidth: '280px' })
          .setLngLat(e.lngLat)
          .setHTML(`
            <div style="font-family:'Space Grotesk'; font-size:20px; font-weight:700; color:#66FCF1; margin-bottom:8px;">
              Zone Score: ${p.score}
            </div>
            <div style="font-size:10px; color:#666; margin-bottom:10px; text-transform: uppercase; letter-spacing: 1px;">
              1KM RADIUS ANALYSIS
            </div>
            <div style="display:flex; justify-content:space-between; margin-bottom:6px; font-size:11px; padding: 4px 0; border-bottom: 1px solid rgba(255,255,255,0.1);">
              <span>Education</span><span style="color:#00F0FF; font-weight:600">${p.education}</span>
            </div>
            <div style="display:flex; justify-content:space-between; margin-bottom:6px; font-size:11px; padding: 4px 0; border-bottom: 1px solid rgba(255,255,255,0.1);">
              <span>Healthcare</span><span style="color:#FF0055; font-weight:600">${p.health}</span>
            </div>
            <div style="display:flex; justify-content:space-between; margin-bottom:6px; font-size:11px; padding: 4px 0; border-bottom: 1px solid rgba(255,255,255,0.1);">
              <span>Parks</span><span style="color:#39FF14; font-weight:600">${p.environment}</span>
            </div>
            <div style="display:flex; justify-content:space-between; font-size:11px; padding: 4px 0;">
              <span>Mosques</span><span style="color:#FFD700; font-weight:600">${p.worship}</span>
            </div>
          `)
          .addTo(map);
      };

      map.on('mousemove', 'hex-3d', handlersRef.current.hexMove);
      map.on('mouseleave', 'hex-3d', handlersRef.current.hexLeave);
      map.on('click', 'hex-3d', handlersRef.current.hexClick);

      console.log('[LiveabilityLayer] Loaded successfully');
    } catch (err) {
      console.error('[LiveabilityLayer] Render error:', err);
    }
  };

  return null;
};

export default LiveabilityLayer;
