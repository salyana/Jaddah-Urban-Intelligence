import './MapControls.css';

const MapControls = ({ mapStyle, onStyleChange, is3DMode, on3DToggle }) => {
  return (
    <div className="map-controls">
      <div className="control-group">
        <div className="control-label">Map Style</div>
        <div className="style-buttons">
          <button
            className={`style-btn ${mapStyle === 'dark' ? 'active' : ''}`}
            onClick={() => onStyleChange('dark')}
            title="Dark Mode"
          >
            <span className="style-icon">🌙</span>
            <span className="style-name">Dark</span>
          </button>
          <button
            className={`style-btn ${mapStyle === 'light' ? 'active' : ''}`}
            onClick={() => onStyleChange('light')}
            title="Light Mode"
          >
            <span className="style-icon">☀️</span>
            <span className="style-name">Light</span>
          </button>
          <button
            className={`style-btn ${mapStyle === 'satellite' ? 'active' : ''}`}
            onClick={() => onStyleChange('satellite')}
            title="Satellite View"
          >
            <span className="style-icon">🛰️</span>
            <span className="style-name">Satellite</span>
          </button>
        </div>
      </div>

      <div className="control-divider"></div>

      <div className="control-group">
        <div className="control-label">View Mode</div>
        <button
          className={`dimension-toggle ${is3DMode ? 'active-3d' : 'active-2d'}`}
          onClick={on3DToggle}
          title={is3DMode ? 'Switch to 2D' : 'Switch to 3D'}
        >
          <span className="dimension-icon">{is3DMode ? '🎯' : '🗺️'}</span>
          <span className="dimension-text">{is3DMode ? '3D' : '2D'}</span>
        </button>
      </div>
    </div>
  );
};

export default MapControls;
