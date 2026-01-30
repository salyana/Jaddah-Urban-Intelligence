import { useState, useRef, useEffect } from 'react';
import mapboxgl from 'mapbox-gl';
import LayerPanel from './components/LayerPanel';
import LiveabilityLayer from './layers/LiveabilityLayer';
import LogisticsLayer from './layers/LogisticsLayer';
import FloodLayer from './layers/FloodLayer';
import HotelsLayer from './layers/HotelsLayer';
import UrbanLayer from './layers/UrbanLayer';
import './App.css';

mapboxgl.accessToken = 'pk.eyJ1Ijoic2FseWFuYSIsImEiOiJjbWp5ZHpuNWEwZnBkM2VzY3U2eW1lMXkxIn0.qynU0X59dhIxieTOEkByug';

function App() {
  const mapContainer = useRef(null);
  const map = useRef(null);
  const [mapLoaded, setMapLoaded] = useState(false);
  
  const [activeLayers, setActiveLayers] = useState({
    liveability: false,
    logistics: false,
    flood: false,
    hotels: false,
    urban: false
  });

  const [expandedLayer, setExpandedLayer] = useState(null);

  const [loadedData, setLoadedData] = useState({
    liveability: null,
    logistics: null,
    flood: null,
    hotels: null,
    urban: { buildings: null, roads: null }
  });

  useEffect(() => {
    if (map.current) return;

    map.current = new mapboxgl.Map({
      container: mapContainer.current,
      style: 'mapbox://styles/mapbox/dark-v11',
      center: [39.19, 21.54],
      zoom: 11,
      pitch: 45,
      bearing: -10,
      projection: 'globe'
    });

    map.current.addControl(new mapboxgl.NavigationControl(), 'top-right');

    let idleFired = false;
    const onIdle = () => {
      idleFired = true;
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

      setMapLoaded(true);
      loadDefaultData();

      setTimeout(() => { try { map.current && map.current.resize(); } catch (e) {} }, 200);
    };

    map.current.on('load', () => {
      map.current.once('idle', onIdle);
      const fallback = setTimeout(() => { if (!idleFired) onIdle(); }, 5000);
      map.current._idleFallback = fallback;
    });

    const ro = new ResizeObserver(() => {
      if (map.current) map.current.resize();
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

  const loadDefaultData = async () => {
    try {
      const amenitiesRes = await fetch('/src/assets/data/amenities.geojson');
      const amenitiesData = await amenitiesRes.json();
      setLoadedData(prev => ({ ...prev, liveability: amenitiesData }));
      
      const logisticsRes = await fetch('/src/assets/data/logictics.geojson');
      const logisticsData = await logisticsRes.json();
      setLoadedData(prev => ({ ...prev, logistics: logisticsData }));
      
      const floodRes = await fetch('/src/assets/data/resilience-simulator.geojson');
      const floodData = await floodRes.json();
      setLoadedData(prev => ({ ...prev, flood: floodData }));
      
      const hotelsRes = await fetch('/src/assets/data/hotels.geojson');
      const hotelsData = await hotelsRes.json();
      setLoadedData(prev => ({ ...prev, hotels: hotelsData }));
      
      const buildingsRes = await fetch('/src/assets/data/export.geojson');
      const buildingsData = await buildingsRes.json();
      
      const roadsRes = await fetch('/src/assets/data/roads.geojson');
      const roadsData = await roadsRes.json();
      
      setLoadedData(prev => ({ ...prev, urban: { buildings: buildingsData, roads: roadsData } }));
    } catch (err) {
      console.error('Error loading default data:', err);
    }
  };

  const toggleLayer = (layerName) => {
    setActiveLayers(prev => {
      const newState = {
        ...prev,
        [layerName]: !prev[layerName]
      };
      
      if (newState[layerName]) {
        setExpandedLayer(layerName);
      } else if (expandedLayer === layerName) {
        setExpandedLayer(null);
      }
      
      return newState;
    });
  };

  const handleLayerExpand = (layerName) => {
    if (activeLayers[layerName]) {
      setExpandedLayer(layerName);
    }
  };

  const handleBackToMenu = () => {
    setExpandedLayer(null);
  };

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
          </div>
        )}
      </div>

      {mapLoaded && (
        <>
          {activeLayers.liveability && loadedData.liveability && (
            <LiveabilityLayer 
              map={map.current} 
              data={loadedData.liveability}
              isActive={activeLayers.liveability}
            />
          )}
          {activeLayers.logistics && loadedData.logistics && (
            <LogisticsLayer 
              map={map.current} 
              data={loadedData.logistics}
              isActive={activeLayers.logistics}
            />
          )}
          {activeLayers.flood && loadedData.flood && (
            <FloodLayer 
              map={map.current} 
              data={loadedData.flood}
              isActive={activeLayers.flood}
            />
          )}
          {activeLayers.hotels && loadedData.hotels && (
            <HotelsLayer 
              map={map.current} 
              data={loadedData.hotels}
              isActive={activeLayers.hotels}
            />
          )}
          {activeLayers.urban && (
            <UrbanLayer 
              map={map.current} 
              buildingsData={loadedData.urban.buildings}
              roadsData={loadedData.urban.roads}
              isActive={activeLayers.urban}
            />
          )}
        </>
      )}
    </div>
  );
}

export default App;
