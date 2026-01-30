import { useEffect, useRef } from 'react';
import mapboxgl from 'mapbox-gl';

const LogisticsLayer = ({ map, data, isActive }) => {
  const animationRef = useRef(null);

  useEffect(() => {
    if (!map || !data || !isActive) {
      cleanup();
      return;
    }

    processData(data);
    const timer = setTimeout(() => startAnimation(), 100);

    return () => {
      clearTimeout(timer);
      if (animationRef.current) cancelAnimationFrame(animationRef.current);
      cleanup();
    };
  }, [map, data, isActive]);

  const cleanup = () => {
    try {
      ['industry-fill', 'industry-line', 'gateway-fill', 'rail-line', 'rail-flow'].forEach(id => {
        if (map && map.getLayer(id)) map.removeLayer(id);
      });
      if (map && map.getSource('logistics-src')) map.removeSource('logistics-src');
    } catch (err) {
      console.warn('Cleanup error:', err);
    }
  };

  const processData = (geojson) => {
    geojson.features.forEach(f => {
      const p = f.properties;
      if (p.aeroway === 'aerodrome') f.properties.type = 'airport';
      else if (p.industrial === 'port' || p.landuse === 'harbour') f.properties.type = 'port';
      else if (p.railway) f.properties.type = 'rail';
      else if (p.landuse === 'industrial') f.properties.type = 'industry';
      else f.properties.type = 'other';
    });

    map.addSource('logistics-src', { type: 'geojson', data: geojson });

    map.addLayer({ id: 'industry-fill', type: 'fill', source: 'logistics-src', filter: ['==', 'type', 'industry'],
      paint: { 'fill-color': '#ffae00', 'fill-opacity': 0.3, 'fill-outline-color': '#ffae00' }
    });

    map.addLayer({ id: 'industry-line', type: 'line', source: 'logistics-src', filter: ['==', 'type', 'industry'],
      paint: { 'line-color': '#ffae00', 'line-width': 1, 'line-opacity': 0.8 }
    });

    map.addLayer({ id: 'gateway-fill', type: 'fill', source: 'logistics-src', filter: ['in', 'type', 'port', 'airport'],
      paint: { 'fill-color': '#00e5ff', 'fill-opacity': 0.4, 'fill-outline-color': '#00e5ff' }
    });

    map.addLayer({ id: 'rail-line', type: 'line', source: 'logistics-src', filter: ['==', 'type', 'rail'],
      paint: { 'line-color': '#00e5ff', 'line-width': 2, 'line-opacity': 0.6 }
    });

    map.addLayer({ id: 'rail-flow', type: 'line', source: 'logistics-src', filter: ['==', 'type', 'rail'],
      paint: { 'line-color': '#ffffff', 'line-width': 3, 'line-dasharray': [0, 4, 3], 'line-opacity': 1 }
    });

    map.on('click', 'industry-fill', (e) => {
      if (!e.features[0]) return;
      const type = e.features[0].properties.type.toUpperCase();
      new mapboxgl.Popup({ closeButton: false }).setLngLat(e.lngLat).setHTML(`
        <div style="font-family:'Chakra Petch'; font-weight:700; color:#ffae00; font-size:16px;">${type} ZONE</div>
        <div style="font-size:10px; color:#aaa; margin-top:4px;">Logistics Node</div>
      `).addTo(map);
    });

    map.on('mouseenter', 'industry-fill', () => map.getCanvas().style.cursor = 'pointer');
    map.on('mouseleave', 'industry-fill', () => map.getCanvas().style.cursor = '');

    map.flyTo({ center: [39.16, 21.48], zoom: 11.5, pitch: 60, bearing: 20, duration: 2000 });
  };

  const startAnimation = () => {
    const animate = () => {
      try {
        if (!isActive) return;
        
        const time = performance.now() / 1000;
        if (map && map.getLayer('rail-flow')) {
          map.setPaintProperty('rail-flow', 'line-dasharray', [0, 4 - (time % 1) * 3, 3]);
        }
        if (map && map.getLayer('industry-fill')) {
          map.setPaintProperty('industry-fill', 'fill-opacity', 0.3 + (Math.sin(time * 2) * 0.1));
        }
        animationRef.current = requestAnimationFrame(animate);
      } catch (err) {
        console.warn('Animation error:', err);
      }
    };
    animate();
  };

  return null;
};

export default LogisticsLayer;
