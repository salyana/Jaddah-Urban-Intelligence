import { useEffect, useRef } from 'react';
import mapboxgl from 'mapbox-gl';

const BuildingsLayer = ({ map, data, isActive }) => {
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
      processBuildingData(data);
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
      // Remove event handlers first
      if (handlersRef.current.buildingClick) {
        map.off('click', 'buildings-3d', handlersRef.current.buildingClick);
      }
      if (handlersRef.current.buildingEnter) {
        map.off('mouseenter', 'buildings-3d', handlersRef.current.buildingEnter);
      }
      if (handlersRef.current.buildingLeave) {
        map.off('mouseleave', 'buildings-3d', handlersRef.current.buildingLeave);
      }
      handlersRef.current = {};

      // Remove layer
      if (map.getLayer && map.getLayer('buildings-3d')) {
        map.removeLayer('buildings-3d');
      }

      // Remove source
      if (map.getSource && map.getSource('buildings-src')) {
        map.removeSource('buildings-src');
      }
    } catch (err) {
      console.warn('[BuildingsLayer] Cleanup error:', err);
    }
  };

  const processBuildingData = (geojson) => {
    if (!map || !mountedRef.current || !geojson) return;

    // Clean up first to ensure fresh start
    cleanup();

    try {
      // Process building properties
      const processedData = {
        type: 'FeatureCollection',
        features: geojson.features.map(f => {
          const feature = { ...f };
          const type = feature.properties.building || 'yes';
          let color = '#FFFFFF', baseHeight = 10, multiplier = 1;

          if (['commercial', 'retail', 'office', 'hotel', 'mall', 'stadium'].includes(type)) {
            color = '#FF0055'; baseHeight = 50; multiplier = 2.0;
          } else if (['residential', 'apartments', 'house'].includes(type)) {
            color = '#FFD700'; baseHeight = 12; multiplier = 1.2;
          } else if (['industrial', 'warehouse', 'factory'].includes(type)) {
            color = '#7000FF'; baseHeight = 20; multiplier = 1.0;
          } else if (['school', 'university', 'hospital'].includes(type)) {
            color = '#00FFFF'; baseHeight = 25; multiplier = 1.5;
          } else if (type === 'mosque') {
            color = '#00FF99'; baseHeight = 15; multiplier = 1.5;
          }

          let height = feature.properties.height ? parseFloat(feature.properties.height) * 1.5 
            : feature.properties['building:levels'] ? parseFloat(feature.properties['building:levels']) * 6 
            : (baseHeight + (Math.random() * baseHeight * 1.5)) * multiplier;

          feature.properties = {
            ...feature.properties,
            calc_height: Math.max(height, 5),
            calc_color: color
          };

          return feature;
        })
      };

      // Add source
      map.addSource('buildings-src', { 
        type: 'geojson', 
        data: processedData,
        generateId: true
      });

      // Add layer
      map.addLayer({
        id: 'buildings-3d', 
        type: 'fill-extrusion', 
        source: 'buildings-src',
        minzoom: 10, // Don't render below zoom 10
        maxzoom: 22,
        paint: {
          'fill-extrusion-color': ['get', 'calc_color'],
          'fill-extrusion-height': ['get', 'calc_height'],
          'fill-extrusion-base': 0,
          'fill-extrusion-emissive-strength': 0.85,
          'fill-extrusion-opacity': 0.95
        }
      });

      // Setup event handlers
      handlersRef.current.buildingClick = (e) => {
        if (!e.features || !e.features[0]) return;
        const p = e.features[0].properties;
        new mapboxgl.Popup({ closeButton: false, maxWidth: '300px' })
          .setLngLat(e.lngLat)
          .setHTML(`
            <div style="font-size:14px; font-weight:700; margin-bottom:8px; border-bottom:1px solid #333; color:${p.calc_color}; padding-bottom:6px;">
              ${p.building || 'ZONE UNIT'}
            </div>
            <div style="display:flex; justify-content:space-between; margin-bottom:6px; border-bottom:1px solid rgba(255,255,255,0.1); padding-bottom:4px;">
              <span style="color:#64748b; font-size:10px;">HEIGHT</span>
              <span style="color:#00F0FF; font-size:12px; font-weight:700;">${Math.round(p.calc_height)}m</span>
            </div>
            <div style="display:flex; justify-content:space-between;">
              <span style="color:#64748b; font-size:10px;">STATUS</span>
              <span style="color:#00F0FF; font-size:12px; font-weight:700;">ACTIVE</span>
            </div>
          `)
          .addTo(map);
      };

      handlersRef.current.buildingEnter = () => {
        if (map.getCanvas) map.getCanvas().style.cursor = 'pointer';
      };

      handlersRef.current.buildingLeave = () => {
        if (map.getCanvas) map.getCanvas().style.cursor = '';
      };

      map.on('click', 'buildings-3d', handlersRef.current.buildingClick);
      map.on('mouseenter', 'buildings-3d', handlersRef.current.buildingEnter);
      map.on('mouseleave', 'buildings-3d', handlersRef.current.buildingLeave);

      console.log('[BuildingsLayer] Loaded successfully');
      errorCountRef.current = 0;
    } catch (err) {
      console.error('[BuildingsLayer] Error:', err);
      errorCountRef.current++;
      
      if (errorCountRef.current > 3) {
        console.error('[BuildingsLayer] Too many errors, cleaning up');
        cleanup();
      }
    }
  };

  return null;
};

export default BuildingsLayer;
