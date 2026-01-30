import { useEffect, useState } from 'react';
import mapboxgl from 'mapbox-gl';
import * as turf from '@turf/turf';

const LiveabilityLayer = ({ map, data, isActive }) => {
  const [hexGrid, setHexGrid] = useState(null);

  useEffect(() => {
    if (!map || !data || !isActive) {
      cleanup();
      return;
    }

    processData(data);

    return () => {
      cleanup();
    };
  }, [map, data, isActive]);

  const cleanup = () => {
    try {
      ['hex-3d', 'walk-radius'].forEach(layerId => {
        if (map && map.getLayer(layerId)) map.removeLayer(layerId);
      });

      ['hex-data', 'hover-radius'].forEach(sourceId => {
        if (map && map.getSource(sourceId)) map.removeSource(sourceId);
      });
    } catch (err) {
      console.warn('Cleanup error:', err);
    }
  };

  const processData = (geojson) => {
    geojson.features.forEach(f => {
      const p = f.properties;
      if (p.amenity === 'school' || p.amenity === 'university' || p.amenity === 'college') {
        f.properties.category = 'education';
      } else if (p.amenity === 'hospital' || p.amenity === 'clinic' || p.amenity === 'pharmacy') {
        f.properties.category = 'health';
      } else if (p.leisure === 'park' || p.landuse === 'grass') {
        f.properties.category = 'environment';
      } else if (p.amenity === 'place_of_worship' || p.building === 'mosque') {
        f.properties.category = 'worship';
      } else {
        f.properties.category = 'other';
      }
    });

    const bbox = turf.bbox(geojson);
    const grid = turf.hexGrid(bbox, 1, { units: 'kilometers' });

    const processedHexes = grid.features.map(hex => {
      const contained = turf.pointsWithinPolygon(geojson, hex);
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
        if (val > max) { max = val; dominant = key; }
      }

      const score = (counts.health * 3) + (counts.education * 2) + counts.environment + counts.worship;

      hex.properties = { ...counts, total, score, dominant, height: score * 100 };
      return hex;
    }).filter(h => h !== null);

    renderHexes(turf.featureCollection(processedHexes));
  };

  const renderHexes = (grid) => {
    if (!grid || !map) return;

    map.addSource('hex-data', { type: 'geojson', data: grid });
    map.addSource('hover-radius', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });

    map.addLayer({
      id: 'hex-3d',
      type: 'fill-extrusion',
      source: 'hex-data',
      paint: {
        'fill-extrusion-color': [
          'case',
          ['==', ['get', 'dominant'], 'education'], '#00F0FF',
          ['==', ['get', 'dominant'], 'health'], '#FF0055',
          ['==', ['get', 'dominant'], 'environment'], '#39FF14',
          ['==', ['get', 'dominant'], 'worship'], '#FFD700',
          '#888888'
        ],
        'fill-extrusion-height': ['interpolate', ['linear'], ['zoom'], 10, ['get', 'height'], 15, ['*', ['get', 'height'], 0.4]],
        'fill-extrusion-opacity': 0.8,
        'fill-extrusion-base': 0
      }
    });

    map.addLayer({
      id: 'walk-radius',
      type: 'line',
      source: 'hover-radius',
      paint: { 'line-color': '#fff', 'line-width': 2, 'line-dasharray': [2, 2], 'line-opacity': 0.7 }
    });

    map.on('mousemove', 'hex-3d', (e) => {
      if (!e.features || !e.features[0]) return;
      map.getCanvas().style.cursor = 'pointer';
      const center = turf.centroid(e.features[0]);
      const circle = turf.circle(center, 1, {steps: 64, units: 'kilometers'});
      map.getSource('hover-radius').setData(circle);
    });

    map.on('mouseleave', 'hex-3d', () => {
      map.getCanvas().style.cursor = '';
      map.getSource('hover-radius').setData({ type: 'FeatureCollection', features: [] });
    });

    map.on('click', 'hex-3d', (e) => {
      if (!e.features || !e.features[0]) return;
      const p = e.features[0].properties;
      new mapboxgl.Popup().setLngLat(e.lngLat).setHTML(`
        <div style="font-family:'Space Grotesk'; font-size:20px; font-weight:700; color:#66FCF1; margin-bottom:8px;">
          Zone Score: ${p.score}
        </div>
        <div style="font-size:10px; color:#666; margin-bottom:10px;">1KM RADIUS ANALYSIS</div>
        <div style="display:flex; justify-content:space-between; margin-bottom:4px; font-size:11px;">
          <span>Education</span><span style="color:#00F0FF; font-weight:600">${p.education}</span>
        </div>
        <div style="display:flex; justify-content:space-between; margin-bottom:4px; font-size:11px;">
          <span>Healthcare</span><span style="color:#FF0055; font-weight:600">${p.health}</span>
        </div>
        <div style="display:flex; justify-content:space-between; margin-bottom:4px; font-size:11px;">
          <span>Parks</span><span style="color:#39FF14; font-weight:600">${p.environment}</span>
        </div>
        <div style="display:flex; justify-content:space-between; margin-bottom:4px; font-size:11px;">
          <span>Mosques</span><span style="color:#FFD700; font-weight:600">${p.worship}</span>
        </div>
      `).addTo(map);
    });
  };

  return null;
};

export default LiveabilityLayer;
