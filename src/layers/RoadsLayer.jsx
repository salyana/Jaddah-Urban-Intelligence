import { useEffect, useRef } from 'react';

const RoadsLayer = ({ map, data, isActive }) => {
  const animationRef = useRef(null);
  const handlersRef = useRef({});
  const mountedRef = useRef(true);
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
      processRoadsData(data);
      setTimeout(() => {
        if (mountedRef.current && map.getLayer && map.getLayer('roads-flow')) {
          startAnimation();
        }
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
      if (handlersRef.current.roadsEnter) {
        map.off('mouseenter', 'roads-base', handlersRef.current.roadsEnter);
      }
      if (handlersRef.current.roadsLeave) {
        map.off('mouseleave', 'roads-base', handlersRef.current.roadsLeave);
      }
      handlersRef.current = {};

      // Remove layers in reverse order
      const layersToRemove = ['roads-flow', 'roads-base', 'roads-glow'];
      layersToRemove.forEach(id => {
        try {
          if (map.getLayer && map.getLayer(id)) {
            map.removeLayer(id);
          }
        } catch (e) {
          console.warn(`[RoadsLayer] Error removing layer ${id}:`, e);
        }
      });

      // Remove source
      try {
        if (map.getSource && map.getSource('roads-src')) {
          map.removeSource('roads-src');
        }
      } catch (e) {
        console.warn('[RoadsLayer] Error removing source:', e);
      }
    } catch (err) {
      console.warn('[RoadsLayer] Cleanup error:', err);
    }
  };

  const processRoadsData = (geojson) => {
    if (!map || !mountedRef.current || !geojson) return;

    // Clean up first to ensure fresh start
    cleanup();

    try {
      // Add source
      map.addSource('roads-src', { 
        type: 'geojson', 
        data: geojson,
        lineMetrics: true,
        tolerance: 0.375 // Simplify at lower zoom levels
      });

      // Add glow layer with proper zoom bounds
      map.addLayer({
        id: 'roads-glow', 
        type: 'line', 
        source: 'roads-src',
        minzoom: 8, // Don't render below zoom 8
        maxzoom: 22,
        layout: { 
          'line-join': 'round', 
          'line-cap': 'round' 
        },
        paint: {
          'line-color': [
            'match', 
            ['get', 'highway'], 
            'primary', '#00F0FF', 
            'secondary', '#BC13FE', 
            '#39FF14'
          ],
          'line-width': [
            'interpolate', ['exponential', 1.5], ['zoom'],
            8, ['match', ['get', 'highway'], 'primary', 1, 'secondary', 0.5, 0.3],
            10, ['match', ['get', 'highway'], 'primary', 4, 'secondary', 2.5, 1],
            16, ['match', ['get', 'highway'], 'primary', 8, 'secondary', 5, 2]
          ],
          'line-opacity': [
            'interpolate', ['linear'], ['zoom'],
            8, 0.2,
            10, 0.4
          ], 
          'line-blur': 4, 
          'line-emissive-strength': 1
        }
      });

      // Add base layer with proper zoom bounds
      map.addLayer({
        id: 'roads-base', 
        type: 'line', 
        source: 'roads-src',
        minzoom: 8,
        maxzoom: 22,
        paint: { 
          'line-color': '#fff', 
          'line-width': [
            'interpolate', ['exponential', 1.5], ['zoom'],
            8, 0.3,
            10, 0.8,
            16, 1.2
          ],
          'line-opacity': [
            'interpolate', ['linear'], ['zoom'],
            8, 0.3,
            10, 0.6
          ]
        }
      });

      // Add animated flow layer with proper zoom bounds
      map.addLayer({
        id: 'roads-flow', 
        type: 'line', 
        source: 'roads-src',
        minzoom: 10, // Only show animation at higher zoom levels
        maxzoom: 22,
        paint: {
          'line-color': [
            'match', 
            ['get', 'highway'], 
            'primary', '#00F0FF', 
            'secondary', '#BC13FE', 
            '#39FF14'
          ],
          'line-width': [
            'interpolate', ['exponential', 1.5], ['zoom'],
            10, 1.5,
            16, 2.5
          ],
          'line-dasharray': [1, 3], 
          'line-emissive-strength': 1.2
        }
      });

      // Setup hover handlers
      handlersRef.current.roadsEnter = () => {
        if (map.getCanvas) map.getCanvas().style.cursor = 'pointer';
      };
      handlersRef.current.roadsLeave = () => {
        if (map.getCanvas) map.getCanvas().style.cursor = '';
      };

      map.on('mouseenter', 'roads-base', handlersRef.current.roadsEnter);
      map.on('mouseleave', 'roads-base', handlersRef.current.roadsLeave);

      console.log('[RoadsLayer] Loaded successfully');
      errorCountRef.current = 0; // Reset error count on success
    } catch (err) {
      console.error('[RoadsLayer] Error:', err);
      errorCountRef.current++;
      
      // If too many errors, try to cleanup and prevent further issues
      if (errorCountRef.current > 3) {
        console.error('[RoadsLayer] Too many errors, cleaning up');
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
        
        // Check if layer still exists before trying to update it
        if (map && map.getLayer && map.getLayer('roads-flow') && map.setPaintProperty) {
          const offset = (time % 4) * 0.5;
          map.setPaintProperty('roads-flow', 'line-dasharray', [1, 3 - offset]);
        }
        
        animationRef.current = requestAnimationFrame(animate);
      } catch (err) {
        console.warn('[RoadsLayer] Animation error:', err);
        errorCountRef.current++;
        
        // Stop animation if too many errors
        if (errorCountRef.current > 5) {
          console.error('[RoadsLayer] Too many animation errors, stopping');
          if (animationRef.current) {
            cancelAnimationFrame(animationRef.current);
            animationRef.current = null;
          }
        } else {
          // Try to continue animation despite error
          animationRef.current = requestAnimationFrame(animate);
        }
      }
    };
    
    animationRef.current = requestAnimationFrame(animate);
  };

  return null;
};

export default RoadsLayer;
