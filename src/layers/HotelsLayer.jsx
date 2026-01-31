import { useEffect, useRef } from 'react';
import mapboxgl from 'mapbox-gl';

const SRC = 'hotels';
const LAYERS = {
  heat: 'hotel-heat',
  clusters: 'clusters',
  clusterCount: 'cluster-count',
  unclusterGlow: 'unclustered-point-glow',
  uncluster: 'unclustered-point'
};

const HotelsLayer = ({ map, data, isActive }) => {
  const handlersRef = useRef({});

  useEffect(() => {
    if (!map || !data) return;

    // Persist Source
    if (!map.getSource(SRC)) {
      map.addSource(SRC, {
        type: 'geojson',
        data: data,
        cluster: true,
        clusterMaxZoom: 14,
        clusterRadius: 50
      });
    } else {
      map.getSource(SRC).setData(data);
    }

    ensureLayers();
    bindHandlers();

    // Toggle Visibility
    const visibility = isActive ? 'visible' : 'none';
    Object.values(LAYERS).forEach(id => {
      if (map.getLayer(id)) {
        map.setLayoutProperty(id, 'visibility', visibility);
      }
    });

  }, [map, data, isActive]);

  const ensureLayers = () => {
    if (!map.getLayer(LAYERS.heat)) {
      map.addLayer({
        id: LAYERS.heat,
        type: 'heatmap',
        source: SRC,
        paint: {
          'heatmap-weight': 1,
          'heatmap-intensity': 1,
          'heatmap-color': [
            'interpolate', ['linear'], ['heatmap-density'],
            0, 'rgba(0,0,0,0)', 0.2, '#20B2AA', 0.8, '#D4AF37'
          ],
          'heatmap-opacity': 0.6
        }
      });
    }

    if (!map.getLayer(LAYERS.clusters)) {
      map.addLayer({
        id: LAYERS.clusters,
        type: 'circle',
        source: SRC,
        filter: ['has', 'point_count'],
        paint: {
          'circle-color': '#D4AF37',
          'circle-radius': 20,
          'circle-stroke-width': 2,
          'circle-stroke-color': '#fff'
        }
      });
    }

    if (!map.getLayer(LAYERS.clusterCount)) {
      map.addLayer({
        id: LAYERS.clusterCount,
        type: 'symbol',
        source: SRC,
        filter: ['has', 'point_count'],
        layout: {
          'text-field': '{point_count_abbreviated}',
          'text-font': ['Open Sans Bold'],
          'text-size': 12
        },
        paint: { 'text-color': '#fff' }
      });
    }

    if (!map.getLayer(LAYERS.uncluster)) {
      map.addLayer({
        id: LAYERS.uncluster,
        type: 'circle',
        source: SRC,
        filter: ['!', ['has', 'point_count']],
        paint: { 
          'circle-color': '#D4AF37', 
          'circle-radius': 6, 
          'circle-stroke-width': 2, 
          'circle-stroke-color': '#fff' 
        }
      });
    }
  };

  const bindHandlers = () => {
    if (handlersRef.current.bound) return;
    
    map.on('click', LAYERS.uncluster, (e) => {
      const p = e.features[0].properties;
      new mapboxgl.Popup()
        .setLngLat(e.lngLat)
        .setHTML(`<div style="color:#D4AF37; font-weight:bold;">${p.name || 'Hotel'}</div>`)
        .addTo(map);
    });

    handlersRef.current.bound = true;
  };

  return null;
};

export default HotelsLayer;