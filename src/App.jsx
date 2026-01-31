import { useState, useRef, useEffect, useCallback } from 'react';
import mapboxgl from 'mapbox-gl';
import 'mapbox-gl/dist/mapbox-gl.css';

import LayerPanel from './components/LayerPanel';
import LiveabilityLayer from './layers/LiveabilityLayer';
import LogisticsLayer from './layers/LogisticsLayer';
import FloodLayer from './layers/FloodLayer';
import HotelsLayer from './layers/HotelsLayer';
import UrbanLayer from './layers/UrbanLayer';
import './App.css';

mapboxgl.accessToken =
  'pk.eyJ1Ijoic2FseWFuYSIsImEiOiJjbWp5ZHpuNWEwZnBkM2VzY3U2eW1lMXkxIn0.qynU0X59dhIxieTOEkByug';

function App() {
  const mapContainer = useRef(null);
  const mapRef = useRef(null);
  const timerRef = useRef(null);

  const [mapLoaded, setMapLoaded] = useState(false);

  const [activeLayers, setActiveLayers] = useState({
    social_infrastructure: false,
    economy: false,
    utilities_infrastructure: false,
    waterfront: false,
    urban_buildings: false,
    urban_roads: false
  });

  const [loadedData, setLoadedData] = useState({
    social_infrastructure: null,
    economy: null,
    utilities_infrastructure: null,
    waterfront: null,
    urban: { buildings: null, roads: null }
  });

  // Load data once on component mount
  useEffect(() => {
    loadDefaultData();
  }, []);

  const loadDefaultData = async () => {
    const safeJson = async (url) => {
      try {
        const res = await fetch(url);
        if (!res.ok) {
          console.warn(`File not found: ${url}`);
          return null;
        }
        return await res.json();
      } catch (e) {
        console.error(`Error fetching ${url}:`, e);
        return null;
      }
    };

    const [amenities, logistics, flood, hotels, buildings, roads] = await Promise.all([
      safeJson('/data/amenities.geojson'),
      safeJson('/data/logistics.geojson'),
      safeJson('/data/resilience-simulator.geojson'),
      safeJson('/data/hotels.geojson'),
      safeJson('/data/export.geojson'),
      safeJson('/data/roads.geojson')
    ]);

    setLoadedData({
      social_infrastructure: amenities,
      economy: logistics,
      utilities_infrastructure: flood,
      waterfront: hotels,
      urban: { buildings, roads }
    });
  };

  useEffect(() => {
    // IMPORTANT: guard against StrictMode double-mount + missing container
    if (!mapContainer.current) return;
    if (mapRef.current) return;

    setMapLoaded(false);

    const map = new mapboxgl.Map({
      container: mapContainer.current,
      style: 'mapbox://styles/mapbox/dark-v11',
      center: [39.19, 21.54],
      zoom: 11,
      pitch: 45,
      bearing: -10,
      projection: 'globe'
    });

    map.addControl(new mapboxgl.NavigationControl(), 'top-right');
    mapRef.current = map;

    const onLoad = () => {
      try {
        map.setFog({
          range: [0.5, 10],
          color: 'rgb(10, 15, 30)',
          'high-color': 'rgb(5, 10, 20)',
          'space-color': 'rgb(0, 0, 0)',
          'star-intensity': 0.4
        });
      } catch (e) {
        console.warn('Fog setup failed:', e);
      }
      setMapLoaded(true);
    };

    const onError = (e) => {
      console.error('Mapbox error:', e);
      // Stop spinner so you are never stuck
      setMapLoaded(true);
    };

    map.on('load', onLoad);
    map.on('error', onError);

    // Safety: never keep the loader forever
    timerRef.current = window.setTimeout(() => {
      setMapLoaded(true);
    }, 6000);

    return () => {
      if (timerRef.current) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }

      map.off('load', onLoad);
      map.off('error', onError);

      map.remove();

      // ✅ CRITICAL FIX for React 18 StrictMode:
      // cleanup runs in dev immediately, so reset the ref
      mapRef.current = null;
    };
  }, []);

  const toggleLayer = useCallback((layerId) => {
    setActiveLayers((prev) => ({ ...prev, [layerId]: !prev[layerId] }));
  }, []);

  const setLayerState = useCallback((layerId, value) => {
    setActiveLayers((prev) => ({ ...prev, [layerId]: value }));
  }, []);

  const toggleGroup = useCallback((childIds) => {
    setActiveLayers((prev) => {
      const shouldEnable = childIds.some((id) => !prev[id]);
      const next = { ...prev };
      childIds.forEach((id) => {
        next[id] = shouldEnable;
      });
      return next;
    });
  }, []);

  return (
    <div className="app">
      <div className="sidebar">
        <LayerPanel
          activeLayers={activeLayers}
          toggleLayer={toggleLayer}
          setLayerState={setLayerState}
          toggleGroup={toggleGroup}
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

      {mapLoaded && mapRef.current && (
        <>
          <LiveabilityLayer
            map={mapRef.current}
            data={loadedData.social_infrastructure}
            isActive={activeLayers.social_infrastructure}
          />
          <LogisticsLayer
            map={mapRef.current}
            data={loadedData.economy}
            isActive={activeLayers.economy}
          />
          <FloodLayer
            map={mapRef.current}
            data={loadedData.utilities_infrastructure}
            isActive={activeLayers.utilities_infrastructure}
          />
          <HotelsLayer
            map={mapRef.current}
            data={loadedData.waterfront}
            isActive={activeLayers.waterfront}
          />
          <UrbanLayer
            map={mapRef.current}
            buildingsData={loadedData.urban.buildings}
            roadsData={loadedData.urban.roads}
            showBuildings={activeLayers.urban_buildings}
            showRoads={activeLayers.urban_roads}
          />
        </>
      )}
    </div>
  );
}

export default App;
