import { useEffect, useRef } from 'react';
import mapboxgl from 'mapbox-gl';

const HotelsLayer = ({ map, data, isActive }) => {
  const handlersRef = useRef({});
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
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
    try {
      // Remove registered handlers
      if (map && handlersRef.current.clusterClick) {
        map.off('click', 'clusters', handlersRef.current.clusterClick);
      }
      if (map && handlersRef.current.clusterCountClick) {
        map.off('click', 'cluster-count', handlersRef.current.clusterCountClick);
      }
      if (map && handlersRef.current.unclusterClick) {
        map.off('click', 'unclustered-point', handlersRef.current.unclusterClick);
      }
      if (map && handlersRef.current.enterLeave) {
        map.off('mouseenter', 'clusters', handlersRef.current.enterLeave);
        map.off('mouseleave', 'clusters', handlersRef.current.exitLeave);
        map.off('mouseenter', 'unclustered-point', handlersRef.current.enterLeave);
        map.off('mouseleave', 'unclustered-point', handlersRef.current.exitLeave);
      }

      // Remove layers
      const layersToRemove = [
        'hotel-heat', 
        'clusters', 
        'cluster-count', 
        'unclustered-point-glow', 
        'unclustered-point'
      ];
      
      layersToRemove.forEach(id => {
        if (map && map.getLayer && map.getLayer(id)) {
          map.removeLayer(id);
        }
      });

      // Remove source
      if (map && map.getSource && map.getSource('hotels')) {
        map.removeSource('hotels');
      }

      handlersRef.current = {};
    } catch (err) {
      console.warn('[HotelsLayer] Cleanup error:', err);
    }
  };

  const processData = (geojson) => {
    if (!map || !mountedRef.current) return;

    // Clean up first to ensure fresh start
    cleanup();

    try {
      // Add clustered source
      map.addSource('hotels', { 
        type: 'geojson', 
        data: geojson, 
        cluster: true, 
        clusterMaxZoom: 14, 
        clusterRadius: 50,
        clusterProperties: {
          'avgRating': ['+', ['get', 'rating']]
        }
      });

      // Heatmap layer
      map.addLayer({ 
        id: 'hotel-heat', 
        type: 'heatmap', 
        source: 'hotels', 
        minzoom: 8,
        maxzoom: 15,
        paint: {
          'heatmap-weight': 1,
          'heatmap-intensity': [
            'interpolate', 
            ['linear'], 
            ['zoom'], 
            0, 1, 
            15, 3
          ],
          'heatmap-color': [
            'interpolate', 
            ['linear'], 
            ['heatmap-density'], 
            0, 'rgba(0,0,0,0)', 
            0.2, 'rgba(32, 178, 170, 0.5)', 
            0.6, 'rgba(255, 160, 122, 0.7)', 
            1, 'rgba(212, 175, 55, 0.9)'
          ],
          'heatmap-radius': [
            'interpolate', 
            ['linear'], 
            ['zoom'], 
            0, 2, 
            15, 20
          ],
          'heatmap-opacity': 0.6
        }
      });

      // Cluster circles
      map.addLayer({ 
        id: 'clusters', 
        type: 'circle', 
        source: 'hotels', 
        filter: ['has', 'point_count'],
        minzoom: 8,
        maxzoom: 22,
        paint: {
          'circle-color': [
            'step', 
            ['get', 'point_count'], 
            '#20B2AA', 
            10, '#FFA07A', 
            30, '#D4AF37'
          ],
          'circle-radius': [
            'step', 
            ['get', 'point_count'], 
            20, 
            10, 30, 
            30, 40
          ],
          'circle-opacity': 0.8, 
          'circle-stroke-width': 2, 
          'circle-stroke-color': '#fff', 
          'circle-stroke-opacity': 0.5
        }
      });

      // Cluster count labels
      map.addLayer({ 
        id: 'cluster-count', 
        type: 'symbol', 
        source: 'hotels', 
        filter: ['has', 'point_count'],
        layout: { 
          'text-field': ['get', 'point_count_abbreviated'], 
          'text-font': ['DIN Offc Pro Medium', 'Arial Unicode MS Bold'], 
          'text-size': 14 
        },
        paint: { 
          'text-color': '#ffffff' 
        }
      });

      // Unclustered point glow
      map.addLayer({ 
        id: 'unclustered-point-glow', 
        type: 'circle', 
        source: 'hotels', 
        filter: ['!', ['has', 'point_count']],
        paint: { 
          'circle-color': '#D4AF37', 
          'circle-radius': 12, 
          'circle-blur': 1, 
          'circle-opacity': 0.6 
        }
      });

      // Unclustered points
      map.addLayer({ 
        id: 'unclustered-point', 
        type: 'circle', 
        source: 'hotels', 
        filter: ['!', ['has', 'point_count']],
        paint: { 
          'circle-color': '#000', 
          'circle-radius': 4, 
          'circle-stroke-width': 2, 
          'circle-stroke-color': '#D4AF37' 
        }
      });

      // Cluster click handler - zooms into cluster
      handlersRef.current.clusterClick = (e) => {
        if (!mountedRef.current) return;
        
        const features = map.queryRenderedFeatures(e.point, { layers: ['clusters'] });
        if (!features || !features.length) return;
        
        const clusterFeature = features[0];
        const clusterId = clusterFeature.properties.cluster_id;
        
        if (clusterId == null) return;

        const source = map.getSource('hotels');
        if (!source || !source.getClusterExpansionZoom) return;

        source.getClusterExpansionZoom(clusterId, (err, expansionZoom) => {
          if (err || expansionZoom == null) {
            const fallbackZoom = Math.min((map.getZoom ? map.getZoom() : 10) + 2, 20);
            map.easeTo({ 
              center: clusterFeature.geometry.coordinates, 
              zoom: fallbackZoom, 
              duration: 600 
            });
            return;
          }

          const targetZoom = Math.min(expansionZoom + 1, 20);
          map.easeTo({ 
            center: clusterFeature.geometry.coordinates, 
            zoom: targetZoom, 
            duration: 500 
          });
        });
      };

      handlersRef.current.clusterCountClick = (e) => {
        handlersRef.current.clusterClick(e);
      };

      // Unclustered point click handler - shows popup
      handlersRef.current.unclusterClick = (e) => {
        if (!e.features || !e.features[0]) return;
        
        const coords = e.features[0].geometry.coordinates.slice();
        const p = e.features[0].properties;
        const name = p.name || p['name:en'] || p['name:ar'] || 'Hotel';
        const extra = p.amenity || p.tourism || 'Hospitality';
        const rating = p.rating ? `⭐ ${p.rating}` : '';
        
        new mapboxgl.Popup({ 
          closeButton: true,
          maxWidth: '280px'
        })
          .setLngLat(coords)
          .setHTML(`
            <div style="font-family:'Cinzel',serif; color:#D4AF37; font-size:16px; margin-bottom:8px; border-bottom:1px solid #333; padding-bottom:6px;">
              ${name}
            </div>
            <div style="font-size:11px; color:#888; margin-bottom:4px;">
              TYPE: <span style="color:#fff">${extra.toUpperCase()}</span>
            </div>
            ${rating ? `<div style="font-size:11px; color:#888; margin-bottom:4px;">RATING: <span style="color:#FFD700">${rating}</span></div>` : ''}
            <div style="font-size:11px; color:#888;">
              STATUS: <span style="color:#4ADE80">OPEN</span>
            </div>
          `)
          .addTo(map);
      };

      // Hover handlers
      handlersRef.current.enterLeave = () => {
        if (map.getCanvas) map.getCanvas().style.cursor = 'pointer';
      };
      handlersRef.current.exitLeave = () => {
        if (map.getCanvas) map.getCanvas().style.cursor = '';
      };

      // Register event listeners
      map.on('click', 'clusters', handlersRef.current.clusterClick);
      map.on('click', 'cluster-count', handlersRef.current.clusterCountClick);
      map.on('click', 'unclustered-point', handlersRef.current.unclusterClick);

      ['clusters', 'unclustered-point'].forEach(layer => {
        map.on('mouseenter', layer, handlersRef.current.enterLeave);
        map.on('mouseleave', layer, handlersRef.current.exitLeave);
      });

      console.log('[HotelsLayer] Loaded successfully');
    } catch (err) {
      console.error('[HotelsLayer] Error processing data:', err);
    }
  };

  return null;
};

export default HotelsLayer;
