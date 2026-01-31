import { useState, useRef, useEffect, useCallback } from 'react';
import mapboxgl from 'mapbox-gl';
import LayerPanel from './components/LayerPanel';
import MapControls from './components/MapControls';
import LiveabilityLayer from './layers/LiveabilityLayer';
import LogisticsLayer from './layers/LogisticsLayer';
import FloodLayer from './layers/FloodLayer';
import HotelsLayer from './layers/HotelsLayer';
import BuildingsLayer from './layers/BuildingsLayer';
import RoadsLayer from './layers/RoadsLayer';
import './App.css';

mapboxgl.accessToken = 'pk.eyJ1Ijoic2FseWFuYSIsImEiOiJjbWp5ZHpuNWEwZnBkM2VzY3U2eW1lMXkxIn0.qynU0X59dhIxieTOEkByug';

const MAP_STYLES = {
  dark: 'mapbox://styles/mapbox/dark-v11',
  light: 'mapbox://styles/mapbox/light-v11',
  satellite: 'mapbox://styles/mapbox/satellite-streets-v12'
};

function App() {
  const mapContainer = useRef(null);
  const map = useRef(null);
  const [mapLoaded, setMapLoaded] = useState(false);
  const [mapStyle, setMapStyle] = useState('dark');
  const [is3DMode, setIs3DMode] = useState(true);
  const [dataLoaded, setDataLoaded] = useState(false);
  const styleChangeInProgress = useRef(false);
  
  const [activeLayers, setActiveLayers] = useState({
    liveability: false,
    logistics: false,
    flood: false,
    hotels: false,
    buildings: false,
    roads: false
  });

  const [expandedLayer, setExpandedLayer] = useState(null);

  const [loadedData, setLoadedData] = useState({
    liveability: null,
    logistics: null,
    flood: null,
    hotels: null,
    buildings: null,
    roads: null
  });

  // Initialize map
  useEffect(() => {
    if (map.current) return;

    map.current = new mapboxgl.Map({
      container: mapContainer.current,
      style: MAP_STYLES[mapStyle],
      center: [39.19, 21.54],
      zoom: 11,
      pitch: is3DMode ? 45 : 0,
      bearing: -10,
      projection: 'globe',
      antialias: true,
      optimizeForTerrain: true
    });

    map.current.addControl(new mapboxgl.NavigationControl(), 'top-right');
    map.current.addControl(new mapboxgl.FullscreenControl(), 'top-right');
    map.current.addControl(
      new mapboxgl.ScaleControl({
        maxWidth: 100,
        unit: 'metric'
      }),
      'bottom-right'
    );

    let idleFired = false;
    const onIdle = () => {
      if (idleFired) return;
      idleFired = true;
      
      try {
        if (mapStyle === 'dark') {
          map.current.setFog({
            'range': [0.5, 10],
            'color': 'rgb(10, 15, 30)',
            'high-color': 'rgb(5, 10, 20)',
            'space-color': 'rgb(0, 0, 0)',
            'star-intensity': 0.4
          });
        }
      } catch (err) {
        console.warn('setFog failed:', err);
      }

      setMapLoaded(true);
      
      // Load data after map is ready
      loadDefaultData();

      setTimeout(() => { 
        try { 
          if (map.current) map.current.resize(); 
        } catch (e) {
          console.warn('Resize failed:', e);
        } 
      }, 200);
    };

    map.current.on('load', () => {
      map.current.once('idle', onIdle);
      const fallback = setTimeout(() => { if (!idleFired) onIdle(); }, 5000);
      map.current._idleFallback = fallback;
    });

    const ro = new ResizeObserver(() => {
      if (map.current) {
        try {
          map.current.resize();
        } catch (err) {
          console.warn('ResizeObserver error:', err);
        }
      }
    });
    if (mapContainer.current) ro.observe(mapContainer.current);

    return () => {
      try {
        if (map.current) {
          if (map.current._idleFallback) clearTimeout(map.current._idleFallback);
          ro.disconnect();
          map.current.remove();
          map.current = null;
        }
      } catch (err) {
        console.warn('Error during map cleanup:', err);
      }
    };
  }, []);

  // Load data once on mount
  const loadDefaultData = useCallback(async () => {
    console.log('[App] Starting data load...');
    
    const dataFiles = [
      { key: 'liveability', file: '/data/amenities.geojson' },
      { key: 'logistics', file: '/data/logictics.geojson' },
      { key: 'flood', file: '/data/resilience-simulator.geojson' },
      { key: 'hotels', file: '/data/hotels.geojson' },
      { key: 'buildings', file: '/data/export.geojson' },
      { key: 'roads', file: '/data/roads.geojson' }
    ];

    const results = await Promise.allSettled(
      dataFiles.map(({ file }) => 
        fetch(file).then(res => {
          if (!res.ok) throw new Error(`HTTP error! status: ${res.status}`);
          return res.json();
        })
      )
    );

    const newData = {};
    let loadedCount = 0;
    
    results.forEach((result, idx) => {
      const { key } = dataFiles[idx];
      if (result.status === 'fulfilled') {
        newData[key] = result.value;
        loadedCount++;
        console.log(`[App] Loaded ${key}:`, result.value.features?.length || 0, 'features');
      } else {
        console.error(`[App] Error loading ${key}:`, result.reason);
        newData[key] = null;
      }
    });

    setLoadedData(newData);
    setDataLoaded(true);
    console.log(`[App] Data loading complete: ${loadedCount}/${dataFiles.length} files loaded`);
  }, []);

  // Handle map style changes - WITH LAYER PERSISTENCE
  const handleStyleChange = useCallback((newStyle) => {
    if (!map.current || mapStyle === newStyle || styleChangeInProgress.current) return;
    
    console.log('[App] Changing map style from', mapStyle, 'to', newStyle);
    styleChangeInProgress.current = true;

    const currentCenter = map.current.getCenter();
    const currentZoom = map.current.getZoom();
    const currentPitch = map.current.getPitch();
    const currentBearing = map.current.getBearing();

    // Save the current active layers - this is what we'll restore
    const layersToRestore = { ...activeLayers };
    console.log('[App] Layers to restore after style change:', layersToRestore);

    // CRITICAL: Turn off all layers BEFORE changing style
    // This allows each layer component to clean up properly
    setActiveLayers({
      liveability: false,
      logistics: false,
      flood: false,
      hotels: false,
      buildings: false,
      roads: false
    });

    // Wait a moment for cleanup to complete
    setTimeout(() => {
      // Change the style
      map.current.setStyle(MAP_STYLES[newStyle]);
      setMapStyle(newStyle);

      // Wait for style to load, then restore everything
      map.current.once('style.load', () => {
        console.log('[App] New style loaded');

        // Restore camera position
        map.current.jumpTo({
          center: currentCenter,
          zoom: currentZoom,
          pitch: currentPitch,
          bearing: currentBearing
        });

        // Apply fog for dark mode
        if (newStyle === 'dark') {
          try {
            map.current.setFog({
              'range': [0.5, 10],
              'color': 'rgb(10, 15, 30)',
              'high-color': 'rgb(5, 10, 20)',
              'space-color': 'rgb(0, 0, 0)',
              'star-intensity': 0.4
            });
          } catch (err) {
            console.warn('setFog failed:', err);
          }
        }

        // Wait for the map to be idle, then restore the active layers
        map.current.once('idle', () => {
          console.log('[App] Map idle, restoring layers:', layersToRestore);
          
          // Restore the layers that were active before the style change
          setTimeout(() => {
            setActiveLayers(layersToRestore);
            styleChangeInProgress.current = false;
          }, 200);
        });
      });
    }, 100);
  }, [mapStyle, activeLayers]);

  // Handle 2D/3D toggle
  const handle3DToggle = useCallback(() => {
    if (!map.current) return;

    const newIs3D = !is3DMode;
    setIs3DMode(newIs3D);

    map.current.easeTo({
      pitch: newIs3D ? 45 : 0,
      duration: 800
    });
  }, [is3DMode]);

  const toggleLayer = useCallback((layerName) => {
    setActiveLayers(prev => {
      const newState = {
        ...prev,
        [layerName]: !prev[layerName]
      };
      
      console.log(`[App] Toggling ${layerName}:`, prev[layerName], '->', newState[layerName]);
      
      if (newState[layerName]) {
        setExpandedLayer(layerName);
      } else if (expandedLayer === layerName) {
        setExpandedLayer(null);
      }
      
      return newState;
    });
  }, [expandedLayer]);

  const handleLayerExpand = useCallback((layerName) => {
    if (activeLayers[layerName]) {
      setExpandedLayer(layerName);
    }
  }, [activeLayers]);

  const handleBackToMenu = useCallback(() => {
    setExpandedLayer(null);
  }, []);

  return (
    <div className="app">
      <div className="sidebar">
        <LayerPanel 
          activeLayers={activeLayers}
          toggleLayer={toggleLayer}
          expandedLayer={expandedLayer}
          onLayerExpand={handleLayerExpand}
          onBackToMenu={handleBackToMenu}
        />
      </div>

      <div className="map-container">
        <div ref={mapContainer} style={{ width: '100%', height: '100%' }} />

        {!mapLoaded && (
          <div className="map-loading-overlay">
            <div className="spinner" />
            <div className="loading-text">Loading Jeddah Urban Platform...</div>
          </div>
        )}

        {mapLoaded && (
          <MapControls
            mapStyle={mapStyle}
            onStyleChange={handleStyleChange}
            is3DMode={is3DMode}
            on3DToggle={handle3DToggle}
          />
        )}
      </div>

      {/* Only render layers when both map and data are loaded AND not in the middle of a style change */}
      {mapLoaded && dataLoaded && map.current && !styleChangeInProgress.current && (
        <>
          <LiveabilityLayer 
            map={map.current} 
            data={loadedData.liveability}
            isActive={activeLayers.liveability}
          />
          <LogisticsLayer 
            map={map.current} 
            data={loadedData.logistics}
            isActive={activeLayers.logistics}
          />
          <FloodLayer 
            map={map.current} 
            data={loadedData.flood}
            isActive={activeLayers.flood}
          />
          <HotelsLayer 
            map={map.current} 
            data={loadedData.hotels}
            isActive={activeLayers.hotels}
          />
          <BuildingsLayer 
            map={map.current} 
            data={loadedData.buildings}
            isActive={activeLayers.buildings}
          />
          <RoadsLayer 
            map={map.current} 
            data={loadedData.roads}
            isActive={activeLayers.roads}
          />
        </>
      )}
    </div>
  );
}

export default App;
