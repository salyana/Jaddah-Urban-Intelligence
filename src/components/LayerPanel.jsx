import { useState } from 'react';
import './LayerPanel.css';

// Group titles are taken from the PDF presentation (exact casing/spelling).
const GROUPS = [
  {
    id: 'urban_planning',
    title: 'Urban Planning',
    icon: '🏙️',
    color: '#00F0FF',
    children: [
      { id: 'urban_buildings', title: 'Buildings' },
      { id: 'urban_roads', title: 'Roads' }
    ]
  },
  {
    id: 'social_infrastructure',
    title: 'Social Infrastructure',
    icon: '🏘️',
    color: '#66FCF1',
    children: [{ id: 'social_infrastructure', title: 'Amenities' }]
  },
  {
    id: 'economy',
    title: 'Economy',
    icon: '⚙️',
    color: '#ffae00',
    children: [{ id: 'economy', title: 'Logistics & Industrial Assets' }]
  },
  {
    id: 'utilities_infrastructure',
    title: 'Utilities & Infrastructure',
    icon: '🌊',
    color: '#00A8FF',
    children: [{ id: 'utilities_infrastructure', title: 'Flood Resilience' }]
  },
  {
    id: 'waterfront',
    title: 'Waterfront',
    icon: '🏨',
    color: '#D4AF37',
    children: [{ id: 'waterfront', title: 'Hospitality' }]
  }
];

const LayerPanel = ({ activeLayers, toggleLayer, setLayerState, toggleGroup }) => {
  const [openGroupId, setOpenGroupId] = useState('urban_planning');

  const isGroupActive = (group) => group.children.some((c) => !!activeLayers[c.id]);

  const onGroupToggle = (group) => {
    // If group is a real group (Urban Planning), toggle all its children.
    // For single-child groups, just toggle that child.
    const childIds = group.children.map((c) => c.id);
    if (childIds.length <= 1) {
      toggleLayer(childIds[0]);
      return;
    }
    toggleGroup(childIds);
  };

  const onChildToggle = (childId) => {
    toggleLayer(childId);
  };

  return (
    <div className="layer-panel">
      <div className="panel-header">
        <h1>Jeddah Structure Plan 2050</h1>
        <p className="panel-subtitle">Layer Catalogue</p>
      </div>

      <div className="layers-container">
        {GROUPS.map((group) => {
          const active = isGroupActive(group);
          const expanded = openGroupId === group.id;

          return (
            <div
              key={group.id}
              className={`layer-card ${active ? 'active' : ''}`}
              style={{ borderLeftColor: group.color }}
            >
              <div className="layer-header" onClick={() => setOpenGroupId(expanded ? null : group.id)}>
                <div className="layer-info">
                  <span className="layer-icon" style={{ color: group.color }}>
                    {group.icon}
                  </span>
                  <div className="layer-text">
                    <h3 className="layer-name">{group.title}</h3>
                    <p className="layer-desc">
                      {group.children.length > 1 ? `${group.children.length} sublayers` : group.children[0].title}
                    </p>
                  </div>
                </div>

                <div className="layer-controls" onClick={(e) => e.stopPropagation()}>
                  <label className="toggle-switch" title={active ? 'Deactivate' : 'Activate'}>
                    <input type="checkbox" checked={active} onChange={() => onGroupToggle(group)} />
                    <span
                      className="toggle-slider"
                      style={{ backgroundColor: active ? group.color : '#334' }}
                    ></span>
                  </label>
                  <button className={`chevron ${expanded ? 'open' : ''}`} aria-label="Expand">▾</button>
                </div>
              </div>

              {expanded && (
                <div className="sublayers">
                  {group.children.map((child) => (
                    <div key={child.id} className="sublayer-row">
                      <span className="sublayer-name">{child.title}</span>
                      <label className="toggle-switch small">
                        <input
                          type="checkbox"
                          checked={!!activeLayers[child.id]}
                          onChange={() => onChildToggle(child.id)}
                        />
                        <span
                          className="toggle-slider"
                          style={{ backgroundColor: activeLayers[child.id] ? group.color : '#334' }}
                        ></span>
                      </label>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="panel-footer">
        <div className="status-indicator">
          <div className="status-dot"></div>
          <span>{Object.values(activeLayers).filter(Boolean).length} Active</span>
        </div>
      </div>
    </div>
  );
};

export default LayerPanel;
