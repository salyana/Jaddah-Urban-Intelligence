import { useEffect, useRef } from 'react';
import mapboxgl from 'mapbox-gl';

const LogisticsLayer = ({ map, data, isActive }) => {
  const animationRef = useRef(null);
  const mountedRef = useRef(true);
  const handlersRef = useRef({});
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
      processData(data);
      setTimeout(() => {
        if (mountedRef.current) startAnimation();
      }, 100);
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
      // Cancel animation
      if (animationRef.current) {
        cancelAnimationFrame(animationRef.current);
        animationRef.current = null;
      }

      // Remove event handlers
      if (handlersRef.current.industryClick) {
        map.off('click', 'industry-fill', handlersRef.current.industryClick);
      }
      if (handlersRef.current.industryEnter) {
        map.off('mouseenter', 'industry-fill', handlersRef.current.industryEnter);
      }
      if (handlersRef.current.industryLeave) {
        map.off('mouseleave', 'industry-fill', handlersRef.current.industryLeave);
      }
      handlersRef.current = {};

      // Remove layers in reverse order
      const layersToRemove = ['rail-flow', 'rail-line', 'gateway-fill', 'industry-line', 'industry-fill'];
      layersToRemove.forEach(id => {
        try {
          if (map.getLayer && map.getLayer(id)) {
            map.removeLayer(id);
          }
        } catch (e) {
          console.warn(`[LogisticsLayer] Error removing layer ${id}:`, e);
        }
      });

      // Remove source
      try {
        if (map.getSource && map.getSource('logistics-src')) {
          map.removeSource('logistics-src');
        }
      } catch (e) {
        console.warn('[LogisticsLayer] Error removing source:', e);
      }
    } catch (err) {
      console.warn('[LogisticsLayer] Cleanup error:', err);
    }
  };

  const processData = (geojson) => {
    if (!map || !mountedRef.current || !geojson) return;

    // Clean up first to ensure fresh start
    cleanup();

    try {
      // Categorize logistics features
      const categorizedData = {
        type: 'FeatureCollection',
        features: geojson.features.map(f => {
          const feature = { ...f };
          const p = feature.properties;
          
          if (p.aeroway === 'aerodrome') {
            feature.properties.type = 'airport';
          } else if (p.industrial === 'port' || p.landuse === 'harbour') {
            feature.properties.type = 'port';
          } else if (p.railway) {
            feature.properties.type = 'rail';
          } else if (p.landuse === 'industrial') {
            feature.properties.type = 'industry';
          } else {
            feature.properties.type = 'other';
          }
          
          return feature;
        })
      };

      // Add source
      map.addSource('logistics-src', { 
        type: 'geojson', 
        data: categorizedData,
        generateId: true
      });

      // Industry fill layer
      map.addLayer({ 
        id: 'industry-fill', 
        type: 'fill', 
        source: 'logistics-src', 
        filter: ['==', 'type', 'industry'],
        minzoom: 8,
        maxzoom: 22,
        paint: { 
          'fill-color': '#ffae00', 
          'fill-opacity': 0.3, 
          'fill-outline-color': '#ffae00' 
        }
      });

      // Industry outline layer
      map.addLayer({ 
        id: 'industry-line', 
        type: 'line', 
        source: 'logistics-src', 
        filter: ['==', 'type', 'industry'],
        minzoom: 8,
        maxzoom: 22,
        paint: { 
          'line-color': '#ffae00', 
          'line-width': 1, 
          'line-opacity': 0.8 
        }
      });

      // Gateway (ports/airports) layer
      map.addLayer({ 
        id: 'gateway-fill', 
        type: 'fill', 
        source: 'logistics-src', 
        filter: ['in', 'type', 'port', 'airport'],
        minzoom: 8,
        maxzoom: 22,
        paint: { 
          'fill-color': '#00e5ff', 
          'fill-opacity': 0.4, 
          'fill-outline-color': '#00e5ff' 
        }
      });

      // Rail line layer
      map.addLayer({ 
        id: 'rail-line', 
        type: 'line', 
        source: 'logistics-src', 
        filter: ['==', 'type', 'rail'],
        minzoom: 8,
        maxzoom: 22,
        paint: { 
          'line-color': '#00e5ff', 
          'line-width': [
            'interpolate', ['exponential', 1.5], ['zoom'],
            8, 0.5,
            10, 1.5,
            16, 2
          ],
          'line-opacity': 0.6 
        }
      });

      // Animated rail flow layer
      map.addLayer({ 
        id: 'rail-flow', 
        type: 'line', 
        source: 'logistics-src', 
        filter: ['==', 'type', 'rail'],
        minzoom: 10, // Only show animation at higher zoom
        maxzoom: 22,
        paint: { 
          'line-color': '#ffffff', 
          'line-width': [
            'interpolate', ['exponential', 1.5], ['zoom'],
            10, 2,
            16, 3
          ],
          'line-dasharray': [0, 4, 3], 
          'line-opacity': 1,
          'line-emissive-strength': 1
        }
      });

      // Setup event handlers
      handlersRef.current.industryClick = (e) => {
        if (!e.features || !e.features[0]) return;
        const type = (e.features[0].properties.type || 'logistics').toUpperCase();
        
        new mapboxgl.Popup({ 
          closeButton: false,
          maxWidth: '250px'
        })
          .setLngLat(e.lngLat)
          .setHTML(`
            <div style="font-family:'Chakra Petch'; font-weight:700; color:#ffae00; font-size:16px; margin-bottom: 8px; border-bottom: 1px solid rgba(255,174,0,0.3); padding-bottom: 6px;">
              ${type} ZONE
            </div>
            <div style="font-size:10px; color:#aaa; margin-top:4px; text-transform: uppercase; letter-spacing: 1px;">
              Logistics Node
            </div>
          `)
          .addTo(map);
      };

      handlersRef.current.industryEnter = () => {
        if (map.getCanvas) map.getCanvas().style.cursor = 'pointer';
      };

      handlersRef.current.industryLeave = () => {
        if (map.getCanvas) map.getCanvas().style.cursor = '';
      };

      map.on('click', 'industry-fill', handlersRef.current.industryClick);
      map.on('mouseenter', 'industry-fill', handlersRef.current.industryEnter);
      map.on('mouseleave', 'industry-fill', handlersRef.current.industryLeave);

      console.log('[LogisticsLayer] Loaded successfully');
      errorCountRef.current = 0;
    } catch (err) {
      console.error('[LogisticsLayer] Error:', err);
      errorCountRef.current++;
      
      if (errorCountRef.current > 3) {
        console.error('[LogisticsLayer] Too many errors, cleaning up');
        cleanup();
      }
    }
  };

  const startAnimation = () => {
    if (animationRef.current) return;

    const animate = () => {
      if (!mountedRef.current || !isActive) {
        if (animationRef.current) {
          cancelAnimationFrame(animationRef.current);
          animationRef.current = null;
        }
        return;
      }
      
      try {
        const time = performance.now() / 1000;
        
        // Animate rail flow
        if (map && map.getLayer && map.getLayer('rail-flow') && map.setPaintProperty) {
          const offset = (time % 4) * 0.75;
          map.setPaintProperty('rail-flow', 'line-dasharray', [0, 4 - offset, 3]);
        }
        
        // Pulse industry zones
        if (map && map.getLayer && map.getLayer('industry-fill') && map.setPaintProperty) {
          const opacity = 0.3 + (Math.sin(time * 2) * 0.1);
          map.setPaintProperty('industry-fill', 'fill-opacity', opacity);
        }
        
        animationRef.current = requestAnimationFrame(animate);
      } catch (err) {
        console.warn('[LogisticsLayer] Animation error:', err);
        errorCountRef.current++;
        
        if (errorCountRef.current > 5) {
          console.error('[LogisticsLayer] Too many animation errors, stopping');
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

  return null;
};

export default LogisticsLayer;
