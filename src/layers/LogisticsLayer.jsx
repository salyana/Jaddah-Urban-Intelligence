import { useEffect, useRef } from 'react';
import mapboxgl from 'mapbox-gl';

const SRC = 'logistics-src';

const LAYERS = {
  industryFill: 'industry-fill',
  industryLine: 'industry-line',
  gatewayFill: 'gateway-fill',
  railLine: 'rail-line',
  railFlow: 'rail-flow'
};

const LogisticsLayer = ({ map, data, isActive }) => {
  const animationRef = useRef(null);
  const handlersRef = useRef({});

  useEffect(() => {
    if (!map || !isActive || !data) {
      cleanup();
      return;
    }

    const fc = classify(data);
    upsertSource(fc);
    ensureLayers();
    bindHandlers();
    startAnimation();

    return () => cleanup();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, data, isActive]);

  const cleanup = () => {
    if (!map) return;

    try {
      if (animationRef.current) {
        cancelAnimationFrame(animationRef.current);
        animationRef.current = null;
      }

      const h = handlersRef.current;
      if (h.clickIndustry) map.off('click', LAYERS.industryFill, h.clickIndustry);
      if (h.enterIndustry) map.off('mouseenter', LAYERS.industryFill, h.enterIndustry);
      if (h.leaveIndustry) map.off('mouseleave', LAYERS.industryFill, h.leaveIndustry);
      handlersRef.current = {};

      // Remove layers first, then sources
      Object.values(LAYERS).forEach((id) => {
        if (map.getLayer(id)) map.removeLayer(id);
      });

      if (map.getSource(SRC)) map.removeSource(SRC);
    } catch (err) {
      console.warn('[LogisticsLayer] Cleanup error:', err);
    }
  };

  const classify = (geojson) => {
    const fc = {
      type: 'FeatureCollection',
      features: (geojson?.features ?? []).map((f) => ({
        ...f,
        properties: { ...(f.properties ?? {}) }
      }))
    };

    fc.features.forEach((f) => {
      const p = f.properties;
      if (p.aeroway === 'aerodrome') p.type = 'airport';
      else if (p.industrial === 'port' || p.landuse === 'harbour') p.type = 'port';
      else if (p.railway) p.type = 'rail';
      else if (p.landuse === 'industrial') p.type = 'industry';
      else p.type = 'other';
    });

    return fc;
  };

  const upsertSource = (fc) => {
    if (!map) return;

    if (map.getSource(SRC)) map.getSource(SRC).setData(fc);
    else map.addSource(SRC, { type: 'geojson', data: fc });
  };

  const ensureLayers = () => {
    if (!map) return;

    if (!map.getLayer(LAYERS.industryFill)) {
      map.addLayer({
        id: LAYERS.industryFill,
        type: 'fill',
        source: SRC,
        filter: ['==', 'type', 'industry'],
        paint: { 'fill-color': '#ffae00', 'fill-opacity': 0.3, 'fill-outline-color': '#ffae00' }
      });
    }

    if (!map.getLayer(LAYERS.industryLine)) {
      map.addLayer({
        id: LAYERS.industryLine,
        type: 'line',
        source: SRC,
        filter: ['==', 'type', 'industry'],
        paint: { 'line-color': '#ffae00', 'line-width': 1, 'line-opacity': 0.8 }
      });
    }

    if (!map.getLayer(LAYERS.gatewayFill)) {
      map.addLayer({
        id: LAYERS.gatewayFill,
        type: 'fill',
        source: SRC,
        filter: ['in', 'type', 'port', 'airport'],
        paint: { 'fill-color': '#00e5ff', 'fill-opacity': 0.4, 'fill-outline-color': '#00e5ff' }
      });
    }

    if (!map.getLayer(LAYERS.railLine)) {
      map.addLayer({
        id: LAYERS.railLine,
        type: 'line',
        source: SRC,
        filter: ['==', 'type', 'rail'],
        paint: { 'line-color': '#00e5ff', 'line-width': 2, 'line-opacity': 0.6 }
      });
    }

    if (!map.getLayer(LAYERS.railFlow)) {
      map.addLayer({
        id: LAYERS.railFlow,
        type: 'line',
        source: SRC,
        filter: ['==', 'type', 'rail'],
        paint: { 'line-color': '#ffffff', 'line-width': 3, 'line-dasharray': [0, 4, 3], 'line-opacity': 1 }
      });
    }

    // Keep flow on top
    try {
      map.moveLayer(LAYERS.railFlow);
    } catch {
      // ignore
    }
  };

  const bindHandlers = () => {
    if (!map) return;
    if (handlersRef.current.clickIndustry) return;

    handlersRef.current.clickIndustry = (e) => {
      try {
        if (!e.features || !e.features[0]) return;
        const type = String(e.features[0].properties.type ?? 'industry').toUpperCase();
        new mapboxgl.Popup({ closeButton: false })
          .setLngLat(e.lngLat)
          .setHTML(
            `<div style="font-family:'Chakra Petch'; font-weight:700; color:#ffae00; font-size:16px;">${type} ZONE</div>` +
              `<div style="font-size:10px; color:#aaa; margin-top:4px;">Logistics Node</div>`
          )
          .addTo(map);
      } catch {
        // ignore
      }
    };

    handlersRef.current.enterIndustry = () => {
      try {
        map.getCanvas().style.cursor = 'pointer';
      } catch {
        // ignore
      }
    };

    handlersRef.current.leaveIndustry = () => {
      try {
        map.getCanvas().style.cursor = '';
      } catch {
        // ignore
      }
    };

    map.on('click', LAYERS.industryFill, handlersRef.current.clickIndustry);
    map.on('mouseenter', LAYERS.industryFill, handlersRef.current.enterIndustry);
    map.on('mouseleave', LAYERS.industryFill, handlersRef.current.leaveIndustry);
  };

  const startAnimation = () => {
    if (animationRef.current) return;

    const animate = () => {
      try {
        // If layer was toggled off, stop and let cleanup remove everything.
        if (!map || !isActive || !map.getLayer(LAYERS.railFlow)) {
          animationRef.current = null;
          return;
        }

        const time = performance.now() / 1000;

        // dash animation
        map.setPaintProperty(LAYERS.railFlow, 'line-dasharray', [0, 4 - (time % 1) * 3, 3]);

        // subtle pulse
        if (map.getLayer(LAYERS.industryFill)) {
          map.setPaintProperty(LAYERS.industryFill, 'fill-opacity', 0.3 + Math.sin(time * 2) * 0.1);
        }

        animationRef.current = requestAnimationFrame(animate);
      } catch {
        animationRef.current = requestAnimationFrame(animate);
      }
    };

    animationRef.current = requestAnimationFrame(animate);
  };

  return null;
};

export default LogisticsLayer;
