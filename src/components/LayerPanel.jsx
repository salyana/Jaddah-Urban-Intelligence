import { useState, useMemo } from 'react';
import './LayerPanel.css';

const LayerPanel = ({ activeLayers, toggleLayer, expandedLayer, onLayerExpand, onBackToMenu }) => {
  const layers = useMemo(() => [
    {
      id: 'liveability',
      name: 'Liveability Analytics',
      icon: '🏙️',
      color: '#66FCF1',
      description: 'Infrastructure & Amenity Analysis',
      details: 'Analyze walkability, amenity density, and quality of life indicators across 1km hexagonal zones. Visualize schools, healthcare, parks, and places of worship with interactive 3D scoring.'
    },
    {
      id: 'buildings',
      name: 'Building Structures',
      icon: '🏢',
      color: '#FF0055',
      description: '3D Building Typologies',
      details: 'Explore detailed 3D building models color-coded by type: commercial, residential, industrial, educational, and religious. Interactive height visualization with property details and real-time classification.'
    },
    {
      id: 'roads',
      name: 'Road Network',
      icon: '🛣️',
      color: '#00F0FF',
      description: 'Traffic Flow Visualization',
      details: 'View the complete road network with animated traffic flow. Primary and secondary roads are highlighted with dynamic flow animations showing traffic patterns and connectivity across the city.'
    },
    {
      id: 'logistics',
      name: 'Logistics Grid',
      icon: '⚙️',
      color: '#ffae00',
      description: 'Supply Chain Digital Twin',
      details: 'Monitor industrial zones, ports, airports, and rail networks. Animated freight flow visualization with gateway analytics and real-time logistics node monitoring.'
    },
    {
      id: 'flood',
      name: 'Flood Resilience',
      icon: '🌊',
      color: '#00A8FF',
      description: 'Hydro Infrastructure Simulator',
      details: 'Simulate storm scenarios from dry season to extreme floods. Test wadi drainage, retention basins, and green infrastructure capacity with interactive rainfall intensity controls.'
    },
    {
      id: 'hotels',
      name: 'Hospitality',
      icon: '🏨',
      color: '#D4AF37',
      description: 'Hotels & Tourism Network',
      details: 'View hotel distribution with heatmap clustering. Analyze tourism density and hospitality infrastructure across the city with intelligent clustering at multiple zoom levels.'
    }
  ], []);

  const currentLayer = expandedLayer ? layers.find(l => l.id === expandedLayer) : null;
  const activeCount = useMemo(() => 
    Object.values(activeLayers).filter(Boolean).length,
    [activeLayers]
  );

  if (currentLayer) {
    // Show detailed view for the expanded layer
    return (
      <div className="layer-panel layer-panel-detail">
        <div className="panel-header">
          <button className="back-button" onClick={onBackToMenu} aria-label="Back to layers menu">
            <span className="back-arrow">←</span>
            <span>Back to Layers</span>
          </button>
        </div>

        <div className="detail-content">
          <div className="detail-icon" style={{ color: currentLayer.color }}>
            {currentLayer.icon}
          </div>
          <h2 className="detail-title" style={{ color: currentLayer.color }}>
            {currentLayer.name}
          </h2>
          <p className="detail-subtitle">{currentLayer.description}</p>
          
          <div className="detail-divider"></div>
          
          <p className="detail-description">{currentLayer.details}</p>

          <div className="detail-status">
            <div className="status-row">
              <span className="status-label">Layer Status</span>
              <span className="status-value active">ACTIVE</span>
            </div>
            <div className="status-row">
              <span className="status-label">Visualization</span>
              <span className="status-value">Real-time</span>
            </div>
            <div className="status-row">
              <span className="status-label">Data Quality</span>
              <span className="status-value">High Fidelity</span>
            </div>
          </div>

          <div className="detail-actions">
            <button 
              className="action-button deactivate"
              onClick={() => toggleLayer(currentLayer.id)}
              aria-label={`Deactivate ${currentLayer.name}`}
            >
              Deactivate Layer
            </button>
          </div>
        </div>

        <div className="panel-footer">
          <div className="status-indicator">
            <div 
              className="status-dot" 
              style={{ 
                background: currentLayer.color, 
                boxShadow: `0 0 10px ${currentLayer.color}` 
              }}
            ></div>
            <span>Layer Active</span>
          </div>
        </div>
      </div>
    );
  }

  // Show main layer selection menu
  return (
    <div className="layer-panel">
      <div className="panel-header">
        <h1>Jeddah Urban Platform</h1>
        <p className="panel-subtitle">Multi-Layer Analysis System</p>
      </div>

      <div className="layers-container">
        {layers.map((layer) => (
          <div 
            key={layer.id} 
            className={`layer-card ${activeLayers[layer.id] ? 'active' : ''}`}
            style={{ borderLeftColor: layer.color }}
          >
            <div 
              className="layer-header"
              onClick={() => activeLayers[layer.id] && onLayerExpand(layer.id)}
              style={{ cursor: activeLayers[layer.id] ? 'pointer' : 'default' }}
              role={activeLayers[layer.id] ? 'button' : 'presentation'}
              tabIndex={activeLayers[layer.id] ? 0 : -1}
              onKeyPress={(e) => {
                if (activeLayers[layer.id] && (e.key === 'Enter' || e.key === ' ')) {
                  e.preventDefault();
                  onLayerExpand(layer.id);
                }
              }}
              aria-label={activeLayers[layer.id] ? `View details for ${layer.name}` : layer.name}
            >
              <div className="layer-info">
                <span className="layer-icon" style={{ color: layer.color }} aria-hidden="true">
                  {layer.icon}
                </span>
                <div className="layer-text">
                  <h3 className="layer-name">{layer.name}</h3>
                  <p className="layer-desc">{layer.description}</p>
                </div>
              </div>
              <div className="layer-controls" onClick={(e) => e.stopPropagation()}>
                <label className="toggle-switch" aria-label={`Toggle ${layer.name}`}>
                  <input
                    type="checkbox"
                    checked={activeLayers[layer.id]}
                    onChange={() => toggleLayer(layer.id)}
                    aria-label={`${activeLayers[layer.id] ? 'Deactivate' : 'Activate'} ${layer.name}`}
                  />
                  <span 
                    className="toggle-slider" 
                    style={{ 
                      backgroundColor: activeLayers[layer.id] ? layer.color : 'rgba(255,255,255,0.08)'
                    }}
                  ></span>
                </label>
              </div>
            </div>
            
            {activeLayers[layer.id] && (
              <div className="layer-hint">
                <span className="hint-icon" aria-hidden="true">ℹ</span>
                <span className="hint-text">Click to view details</span>
              </div>
            )}
          </div>
        ))}
      </div>

      <div className="panel-footer">
        <div className="status-indicator">
          <div className="status-dot" aria-hidden="true"></div>
          <span>System Live · {activeCount} Active</span>
        </div>
      </div>
    </div>
  );
};

export default LayerPanel;
