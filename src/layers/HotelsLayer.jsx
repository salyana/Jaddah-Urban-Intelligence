import { useEffect, useRef } from 'react';
import mapboxgl from 'mapbox-gl';

const HotelsLayer = ({ map, data, isActive }) => {
  const handlersRef = useRef({});

  useEffect(() => {
    if (!map || !data || !isActive) {
      cleanup();
      return;
    }

    processData(data);

    return () => cleanup();
  }, [map, data, isActive]);

  const cleanup = () => {
    try {
      // remove registered handlers first
      if (map && handlersRef.current.clusterClick) map.off('click', 'clusters', handlersRef.current.clusterClick);
      if (map && handlersRef.current.clusterCountClick) map.off('click', 'cluster-count', handlersRef.current.clusterCountClick);
      if (map && handlersRef.current.unclusterClick) map.off('click', 'unclustered-point', handlersRef.current.unclusterClick);
      if (map && handlersRef.current.enterLeave) {
        map.off('mouseenter', 'clusters', handlersRef.current.enterLeave);
        map.off('mouseleave', 'clusters', handlersRef.current.enterLeave);
        map.off('mouseenter', 'unclustered-point', handlersRef.current.enterLeave);
        map.off('mouseleave', 'unclustered-point', handlersRef.current.enterLeave);
      }

      ['hotel-heat', 'clusters', 'cluster-count', 'unclustered-point-glow', 'unclustered-point'].forEach(id => {
        if (map && map.getLayer(id)) map.removeLayer(id);
      });
      if (map && map.getSource('hotels')) map.removeSource('hotels');
    } catch (err) {
      console.warn('Cleanup error:', err);
    }
  };

  const processData = (geojson) => {
    map.addSource('hotels', { type: 'geojson', data: geojson, cluster: true, clusterMaxZoom: 14, clusterRadius: 50 });

    map.addLayer({ id: 'hotel-heat', type: 'heatmap', source: 'hotels', maxzoom: 15,
      paint: {
        'heatmap-weight': 1,
        'heatmap-intensity': ['interpolate', ['linear'], ['zoom'], 0, 1, 15, 3],
        'heatmap-color': ['interpolate', ['linear'], ['heatmap-density'], 0, 'rgba(0,0,0,0)', 0.2, 'rgba(32, 178, 170, 0.5)', 0.6, 'rgba(255, 160, 122, 0.7)', 1, 'rgba(212, 175, 55, 0.9)'],
        'heatmap-radius': ['interpolate', ['linear'], ['zoom'], 0, 2, 15, 20],
        'heatmap-opacity': 0.6
      }
    });

    map.addLayer({ id: 'clusters', type: 'circle', source: 'hotels', filter: ['has', 'point_count'],
      paint: {
        'circle-color': ['step', ['get', 'point_count'], '#20B2AA', 10, '#FFA07A', 30, '#D4AF37'],
        'circle-radius': ['step', ['get', 'point_count'], 20, 10, 30, 30, 40],
        'circle-opacity': 0.8, 'circle-stroke-width': 2, 'circle-stroke-color': '#fff', 'circle-stroke-opacity': 0.5
      }
    });

    map.addLayer({ id: 'cluster-count', type: 'symbol', source: 'hotels', filter: ['has', 'point_count'],
      layout: { 'text-field': '{point_count_abbreviated}', 'text-font': ['DIN Offc Pro Medium', 'Arial Unicode MS Bold'], 'text-size': 14 },
      paint: { 'text-color': '#ffffff' }
    });

    map.addLayer({ id: 'unclustered-point-glow', type: 'circle', source: 'hotels', filter: ['!', ['has', 'point_count']],
      paint: { 'circle-color': '#D4AF37', 'circle-radius': 12, 'circle-blur': 1, 'circle-opacity': 0.6 }
    });

    map.addLayer({ id: 'unclustered-point', type: 'circle', source: 'hotels', filter: ['!', ['has', 'point_count']],
      paint: { 'circle-color': '#000', 'circle-radius': 4, 'circle-stroke-width': 2, 'circle-stroke-color': '#D4AF37' }
    });

    // Robust cluster click handling: support both the circle and the symbol, handle missing features, and ensure we zoom in far enough to expand
    handlersRef.current.clusterClick = (e) => {
      const features = map.queryRenderedFeatures(e.point, { layers: ['clusters'] });
      if (!features || !features.length) return;
      const clusterFeature = features[0];
      const clusterId = clusterFeature.properties.cluster_id ?? clusterFeature.properties.cluster;
      if (clusterId == null) return;

      map.getSource('hotels').getClusterExpansionZoom(clusterId, (err, expansionZoom) => {
        if (err || expansionZoom == null) {
          // fallback: zoom in a couple of levels
          const fallbackZoom = Math.min((map.getZoom ? map.getZoom() : 0) + 2, 20);
          map.easeTo({ center: clusterFeature.geometry.coordinates, zoom: fallbackZoom, duration: 600 });
          return;
        }

        // ensure we zoom one level further than expansion (to guarantee cluster breaks apart)
        const targetZoom = Math.min(expansionZoom + 1, 20);
        map.easeTo({ center: clusterFeature.geometry.coordinates, zoom: targetZoom, duration: 500 });
      });
    };

    handlersRef.current.clusterCountClick = (e) => handlersRef.current.clusterClick(e);

    handlersRef.current.unclusterClick = (e) => {
      const coords = e.features[0].geometry.coordinates.slice();
      const p = e.features[0].properties;
      const name = p.name || p['name:en'] || p['name:ar'] || 'Hotel';
      const extra = p.amenity || p.tourism || 'Hospitality';
      new mapboxgl.Popup({ closeButton: true }).setLngLat(coords).setHTML(`
        <div style="font-family:'Cinzel',serif; color:#D4AF37; font-size:16px; margin-bottom:5px; border-bottom:1px solid #333; padding-bottom:5px;">${name}</div>
        <div style="font-size:11px; color:#888; margin-bottom:2px;">TYPE: <span style="color:#fff">${extra.toUpperCase()}</span></div>
        <div style="font-size:11px; color:#888;">STATUS: <span style="color:#4ADE80">OPEN</span></div>
      `).addTo(map);
    };

    handlersRef.current.enterLeave = (e) => {
      if (e && e.type && e.type.startsWith('mouseenter')) map.getCanvas().style.cursor = 'pointer';
      else map.getCanvas().style.cursor = '';
    };

    map.on('click', 'clusters', handlersRef.current.clusterClick);
    map.on('click', 'cluster-count', handlersRef.current.clusterCountClick);
    map.on('click', 'unclustered-point', handlersRef.current.unclusterClick);

    ['clusters', 'unclustered-point'].forEach(layer => {
      map.on('mouseenter', layer, handlersRef.current.enterLeave);
      map.on('mouseleave', layer, handlersRef.current.enterLeave);
    });
  };

  return null;
};

export default HotelsLayer;
