import { useEffect, useRef } from 'react';
import mapboxgl from 'mapbox-gl';

const UrbanLayer = ({ map, buildingsData, roadsData, isActive }) => {
  const animationRef = useRef(null);
  const handlersRef = useRef({});

  useEffect(() => {
    if (!map || !isActive) return;

    // Ensure a clean slate so add/remove order is deterministic
    cleanup();

    // process whichever data is available; re-run when data changes
    if (buildingsData) {
      console.debug('[UrbanLayer] Adding buildings');
      processBuildingData(buildingsData);
    }

    if (roadsData) {
      console.debug('[UrbanLayer] Adding roads');
      processRoadsData(roadsData);
    }

    // If roads layers are present, ensure they are rendered above buildings for visibility
    try {
      if (map.getLayer && map.getLayer('roads-flow')) {
        // move to top to guarantee visibility
        map.moveLayer('roads-flow');
        map.moveLayer('roads-glow');
        map.moveLayer('roads-base');
      }
    } catch (err) {
      console.warn('[UrbanLayer] Could not reorder road layers:', err);
    }

    // Start animation if not already running and roads exist
    if (map.getLayer && map.getLayer('roads-flow')) {
      startAnimation();
    }

    return () => {
      if (animationRef.current) cancelAnimationFrame(animationRef.current);
      cleanup();
    };
  }, [map, buildingsData, roadsData, isActive]);

  const cleanup = () => {
    try {
      // remove event handlers first
      if (map && handlersRef.current.buildingClick) {
        map.off('click', 'buildings-3d', handlersRef.current.buildingClick);
      }
      if (map && handlersRef.current.buildingEnter) {
        map.off('mouseenter', 'buildings-3d', handlersRef.current.buildingEnter);
        map.off('mouseleave', 'buildings-3d', handlersRef.current.buildingLeave);
      }
      if (map && handlersRef.current.roadsEnter) {
        map.off('mouseenter', 'roads-base', handlersRef.current.roadsEnter);
        map.off('mouseleave', 'roads-base', handlersRef.current.roadsLeave);
      }

      ['buildings-3d', 'roads-glow', 'roads-base', 'roads-flow'].forEach(id => {
        if (map.getLayer(id)) map.removeLayer(id);
      });
      ['buildings-src', 'roads-src'].forEach(id => {
        if (map.getSource(id)) map.removeSource(id);
      });
    } catch (err) {
      console.warn('Cleanup error:', err);
    }
  };

  const processBuildingData = (geojson) => {
    geojson.features.forEach(f => {
      const type = f.properties.building || 'yes';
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

      let height = f.properties.height ? parseFloat(f.properties.height) * 1.5 
        : f.properties['building:levels'] ? parseFloat(f.properties['building:levels']) * 6 
        : (baseHeight + (Math.random() * baseHeight * 1.5)) * multiplier;

      f.properties.calc_height = height;
      f.properties.calc_color = color;
    });

    // add or update source
    if (map.getSource('buildings-src')) {
      map.getSource('buildings-src').setData(geojson);
    } else {
      map.addSource('buildings-src', { type: 'geojson', data: geojson });
    }

    if (!map.getLayer('buildings-3d')) {
      map.addLayer({
        id: 'buildings-3d', type: 'fill-extrusion', source: 'buildings-src',
        paint: {
          'fill-extrusion-color': ['get', 'calc_color'],
          'fill-extrusion-height': ['get', 'calc_height'],
          'fill-extrusion-base': 0,
          'fill-extrusion-emissive-strength': 0.85,
          'fill-extrusion-opacity': 0.95
        }
      });
    }

    // register handlers so they can be removed later
    handlersRef.current.buildingClick = (e) => {
      if (!e.features[0]) return;
      const p = e.features[0].properties;
      new mapboxgl.Popup({ closeButton: false }).setLngLat(e.lngLat).setHTML(`
        <div style="font-size:14px; font-weight:700; margin-bottom:8px; border-bottom:1px solid #333; color:${p.calc_color}">${p.building || 'ZONE UNIT'}</div>
        <div style="display:flex; justify-content:space-between; margin-bottom:6px; border-bottom:1px solid rgba(255,255,255,0.1); padding-bottom:4px;">
          <span style="color:#64748b; font-size:10px;">HEIGHT</span>
          <span style="color:#00F0FF; font-size:12px; font-weight:700;">${Math.round(p.calc_height)}m</span>
        </div>
        <div style="display:flex; justify-content:space-between;">
          <span style="color:#64748b; font-size:10px;">STATUS</span>
          <span style="color:#00F0FF; font-size:12px; font-weight:700;">ACTIVE</span>
        </div>
      `).addTo(map);
    };
    map.on('click', 'buildings-3d', handlersRef.current.buildingClick);

    handlersRef.current.buildingEnter = () => map.getCanvas().style.cursor = 'pointer';
    handlersRef.current.buildingLeave = () => map.getCanvas().style.cursor = '';
    map.on('mouseenter', 'buildings-3d', handlersRef.current.buildingEnter);
    map.on('mouseleave', 'buildings-3d', handlersRef.current.buildingLeave);

    const bounds = new mapboxgl.LngLatBounds();
    let valid = false;
    geojson.features.forEach(f => {
      if (f.geometry.type === 'Polygon') {
        f.geometry.coordinates[0].forEach(c => {
          if (c[0] > 35 && c[0] < 50) { bounds.extend(c); valid = true; }
        });
      }
    });
    if (valid) map.fitBounds(bounds, { padding: 100, pitch: 60, duration: 2000 });
  };

  const processRoadsData = (geojson) => {
    if (map.getSource('roads-src')) {
      map.getSource('roads-src').setData(geojson);
    } else {
      map.addSource('roads-src', { type: 'geojson', data: geojson });
    }

    if (!map.getLayer('roads-glow')) {
      map.addLayer({
        id: 'roads-glow', type: 'line', source: 'roads-src',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': ['match', ['get', 'highway'], 'primary', '#00F0FF', 'secondary', '#BC13FE', '#39FF14'],
          'line-width': ['match', ['get', 'highway'], 'primary', 8, 'secondary', 5, 2],
          'line-opacity': 0.4, 'line-blur': 4, 'line-emissive-strength': 1
        }
      });
    }

    if (!map.getLayer('roads-base')) {
      map.addLayer({
        id: 'roads-base', type: 'line', source: 'roads-src',
        paint: { 'line-color': '#fff', 'line-width': 1.5, 'line-opacity': 0.8 }
      });
    }

    if (!map.getLayer('roads-flow')) {
      map.addLayer({
        id: 'roads-flow', type: 'line', source: 'roads-src',
        paint: {
          'line-color': ['match', ['get', 'highway'], 'primary', '#00F0FF', 'secondary', '#BC13FE', '#39FF14'],
          'line-width': 2.5, 'line-dasharray': [1, 3], 'line-emissive-strength': 1
        }
      });
    }

    handlersRef.current.roadsEnter = () => map.getCanvas().style.cursor = 'pointer';
    handlersRef.current.roadsLeave = () => map.getCanvas().style.cursor = '';
    map.on('mouseenter', 'roads-base', handlersRef.current.roadsEnter);
    map.on('mouseleave', 'roads-base', handlersRef.current.roadsLeave);
  };

  const startAnimation = () => {
    // avoid starting multiple concurrent loops
    if (animationRef.current) return;

    const animate = () => {
      try {
        const time = performance.now() / 1000;
        if (map.getLayer && map.getLayer('roads-flow')) {
          map.setPaintProperty('roads-flow', 'line-dasharray', [1, 3 - (time % 1) * 2]);
        }
        animationRef.current = requestAnimationFrame(animate);
      } catch (err) {
        console.warn('Animation error:', err);
      }
    };
    animationRef.current = requestAnimationFrame(animate);
  };

  return null;
};

export default UrbanLayer;
