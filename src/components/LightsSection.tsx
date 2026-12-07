import React, { useState } from 'react';
import { ChevronDown, ChevronRight, Eye, EyeOff, Plus, Trash2 } from 'lucide-react';
import { LightType, PixelatorSettings, SceneLight } from '../types/pixelator';
import { CollapsibleSection } from './CollapsibleSection';

interface LightsSectionProps {
  settings: PixelatorSettings;
  onChange: (patch: Partial<PixelatorSettings>) => void;
}

function createNewLight(type: LightType, count: number): SceneLight {
  const labelMap: Record<LightType, string> = {
    directional: 'Directional',
    point: 'Point',
    spot: 'Spot',
    hemisphere: 'Hemisphere',
  };
  const colorMap: Record<LightType, string> = {
    directional: '#fff5e4',
    point: '#ffaa5e',
    spot: '#73eff7',
    hemisphere: '#8be9fd',
  };

  return {
    id: `light-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: `${labelMap[type]} ${count + 1}`,
    type,
    enabled: true,
    color: colorMap[type],
    groundColor: '#262b44',
    intensity: type === 'point' || type === 'spot' ? 6.0 : 1.5,
    azimuth: 45,
    elevation: 45,
    x: 1.5,
    y: 1.8,
    z: 1.5,
    distance: 10,
    angle: 35,
    penumbra: 0.4,
  };
}

const LIGHT_RIG_PRESETS: {
  id: string;
  label: string;
  ambientIntensity: number;
  ambientColor: string;
  lights: SceneLight[];
}[] = [
  {
    id: 'studio',
    label: '3-Point',
    ambientIntensity: 0.55,
    ambientColor: '#9fb4d8',
    lights: [
      { ...createNewLight('directional', 0), id: 'p-key', name: 'Key Light', color: '#fff5e4', intensity: 2.3, azimuth: 45, elevation: 50 },
      { ...createNewLight('directional', 1), id: 'p-fill', name: 'Fill Light', color: '#94b0c2', intensity: 0.85, azimuth: 300, elevation: 20 },
      { ...createNewLight('directional', 2), id: 'p-rim', name: 'Rim Light', color: '#73eff7', intensity: 1.1, azimuth: 205, elevation: 25 },
    ],
  },
  {
    id: 'torch',
    label: 'Torch',
    ambientIntensity: 0.25,
    ambientColor: '#29366f',
    lights: [
      { ...createNewLight('point', 0), id: 'p-torch', name: 'Torch Flame', color: '#ff944d', intensity: 11.0, x: 1.4, y: 1.1, z: 1.4, distance: 12 },
      { ...createNewLight('hemisphere', 1), id: 'p-hemi', name: 'Cave Bounce', color: '#3b5dc9', groundColor: '#1a1c2c', intensity: 0.65 },
    ],
  },
  {
    id: 'dramatic',
    label: 'Dramatic',
    ambientIntensity: 0.2,
    ambientColor: '#333c57',
    lights: [
      { ...createNewLight('spot', 0), id: 'p-spot', name: 'Overhead Spot', color: '#fff1e8', intensity: 14.0, x: 1.2, y: 2.8, z: 1.2, distance: 14, angle: 34, penumbra: 0.45 },
      { ...createNewLight('point', 1), id: 'p-glow', name: 'Accent Glow', color: '#ff004d', intensity: 5.5, x: -1.6, y: -0.4, z: -1.2, distance: 8 },
    ],
  },
  {
    id: 'flat',
    label: 'Flat',
    ambientIntensity: 2.1,
    ambientColor: '#ffffff',
    lights: [],
  },
];

export const LightsSection: React.FC<LightsSectionProps> = ({ settings, onChange }) => {
  const [expandedId, setExpandedId] = useState<string | null>(settings.lights[0]?.id ?? null);

  const updateLight = (id: string, patch: Partial<SceneLight>) => {
    onChange({
      lights: settings.lights.map((l) => (l.id === id ? { ...l, ...patch } : l)),
    });
  };

  const removeLight = (id: string) => {
    onChange({
      lights: settings.lights.filter((l) => l.id !== id),
    });
  };

  const addLight = (type: LightType) => {
    const newLight = createNewLight(type, settings.lights.length);
    onChange({ lights: [...settings.lights, newLight] });
    setExpandedId(newLight.id);
  };

  const applyRigPreset = (preset: (typeof LIGHT_RIG_PRESETS)[number]) => {
    onChange({
      ambientIntensity: preset.ambientIntensity,
      ambientColor: preset.ambientColor,
      lights: preset.lights.map((l) => ({ ...l })),
    });
    setExpandedId(preset.lights[0]?.id ?? null);
  };

  return (
    <CollapsibleSection
      title="Lights & Shading"
      right={<span className="control-value">{settings.lights.length} active</span>}
    >

      <div className="control-row">
        <div className="control-header">
          <span>Toon Shading Bands</span>
          <span className="control-value">
            {settings.shadingSteps <= 1 ? 'Smooth' : `${settings.shadingSteps} bands`}
          </span>
        </div>
        <input
          type="range"
          min={1}
          max={8}
          step={1}
          value={settings.shadingSteps}
          onChange={(e) => onChange({ shadingSteps: Number(e.target.value) })}
        />
      </div>

      <div className="control-row">
        <div className="control-header">
          <span>Ambient Fill</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span className="control-value">{settings.ambientIntensity.toFixed(2)}</span>
            <input
              type="color"
              value={settings.ambientColor}
              onChange={(e) => onChange({ ambientColor: e.target.value })}
            />
          </div>
        </div>
        <input
          type="range"
          min={0}
          max={2.5}
          step={0.05}
          value={settings.ambientIntensity}
          onChange={(e) => onChange({ ambientIntensity: Number(e.target.value) })}
        />
      </div>

      {/* Quick Presets */}
      <div className="control-row">
        <span className="control-header">Light Rigs</span>
        <div className="pill-grid">
          {LIGHT_RIG_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              className="pill-btn"
              onClick={() => applyRigPreset(preset)}
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>

      {/* Add Light Buttons */}
      <div className="control-row">
        <span className="control-header">Add Light</span>
        <div className="pill-grid">
          {(['directional', 'point', 'spot', 'hemisphere'] as LightType[]).map((type) => (
            <button
              key={type}
              type="button"
              className="pill-btn"
              style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}
              onClick={() => addLight(type)}
            >
              <Plus size={10} />
              {type === 'directional'
                ? 'Dir'
                : type === 'point'
                ? 'Point'
                : type === 'spot'
                ? 'Spot'
                : 'Hemi'}
            </button>
          ))}
        </div>
      </div>

      {/* Shadows & Helpers */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
          <input
            type="checkbox"
            checked={settings.shadowsEnabled}
            onChange={(e) => onChange({ shadowsEnabled: e.target.checked })}
          />
          Cast Shadows
        </label>

        {settings.shadowsEnabled && (
          <div className="pill-grid">
            <button
              type="button"
              className={`pill-btn ${settings.shadowSoftness === 'crisp' ? 'active' : ''}`}
              onClick={() => onChange({ shadowSoftness: 'crisp' })}
            >
              Crisp
            </button>
            <button
              type="button"
              className={`pill-btn ${settings.shadowSoftness === 'soft' ? 'active' : ''}`}
              onClick={() => onChange({ shadowSoftness: 'soft' })}
            >
              Soft
            </button>
          </div>
        )}
      </div>

      <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
        <input
          type="checkbox"
          checked={settings.showLightHelpers}
          onChange={(e) => onChange({ showLightHelpers: e.target.checked })}
        />
        Show light markers in viewport
      </label>

      {/* Individual Light Cards */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {settings.lights.map((light) => {
          const isOpen = expandedId === light.id;
          return (
            <div
              key={light.id}
              style={{
                background: 'var(--bg-input)',
                border: '1px solid var(--border)',
                borderRadius: 6,
                padding: '6px 8px',
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
                opacity: light.enabled ? 1 : 0.6,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <button
                  type="button"
                  onClick={() => setExpandedId(isOpen ? null : light.id)}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: 'var(--text-muted)',
                    padding: 0,
                    cursor: 'pointer',
                    display: 'flex',
                  }}
                >
                  {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                </button>

                <button
                  type="button"
                  onClick={() => updateLight(light.id, { enabled: !light.enabled })}
                  title={light.enabled ? 'Disable light' : 'Enable light'}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: light.enabled ? 'var(--accent)' : 'var(--text-muted)',
                    padding: 0,
                    cursor: 'pointer',
                    display: 'flex',
                  }}
                >
                  {light.enabled ? <Eye size={13} /> : <EyeOff size={13} />}
                </button>

                <span
                  onClick={() => setExpandedId(isOpen ? null : light.id)}
                  style={{ flex: 1, fontSize: 12, fontWeight: 600, cursor: 'pointer' }}
                >
                  {light.name}
                </span>

                <span className="control-value" style={{ textTransform: 'uppercase', fontSize: 10 }}>
                  {light.type.slice(0, 3)}
                </span>

                <input
                  type="color"
                  value={light.color}
                  onChange={(e) => updateLight(light.id, { color: e.target.value })}
                  style={{ width: 22, height: 20 }}
                />

                <button
                  type="button"
                  onClick={() => removeLight(light.id)}
                  title="Remove light"
                  style={{
                    background: 'none',
                    border: 'none',
                    color: 'var(--text-muted)',
                    padding: 0,
                    cursor: 'pointer',
                    display: 'flex',
                  }}
                >
                  <Trash2 size={13} />
                </button>
              </div>

              {isOpen && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 7, paddingTop: 2 }}>
                  {light.type !== 'hemisphere' && (
                    <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11 }}>
                      <input
                        type="checkbox"
                        checked={Boolean(light.castShadow)}
                        disabled={!settings.shadowsEnabled}
                        onChange={(e) =>
                          updateLight(light.id, { castShadow: e.target.checked })
                        }
                      />
                      Cast Shadow from this light
                    </label>
                  )}

                  <div className="control-row">
                    <div className="control-header">
                      <span>Intensity</span>
                      <span className="control-value">{light.intensity.toFixed(1)}</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={light.type === 'point' || light.type === 'spot' ? 20 : 5}
                      step={0.1}
                      value={light.intensity}
                      onChange={(e) =>
                        updateLight(light.id, { intensity: Number(e.target.value) })
                      }
                    />
                  </div>

                  {light.type === 'directional' && (
                    <div className="grid-2">
                      <div className="control-row">
                        <div className="control-header">
                          <span>Azimuth</span>
                          <span className="control-value">{light.azimuth}°</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={360}
                          step={5}
                          value={light.azimuth}
                          onChange={(e) =>
                            updateLight(light.id, { azimuth: Number(e.target.value) })
                          }
                        />
                      </div>
                      <div className="control-row">
                        <div className="control-header">
                          <span>Elevation</span>
                          <span className="control-value">{light.elevation}°</span>
                        </div>
                        <input
                          type="range"
                          min={-90}
                          max={90}
                          step={5}
                          value={light.elevation}
                          onChange={(e) =>
                            updateLight(light.id, { elevation: Number(e.target.value) })
                          }
                        />
                      </div>
                    </div>
                  )}

                  {(light.type === 'point' || light.type === 'spot') && (
                    <>
                      <div className="grid-2">
                        <div className="control-row">
                          <div className="control-header">
                            <span>Pos X</span>
                            <span className="control-value">{light.x.toFixed(1)}</span>
                          </div>
                          <input
                            type="range"
                            min={-4}
                            max={4}
                            step={0.1}
                            value={light.x}
                            onChange={(e) => updateLight(light.id, { x: Number(e.target.value) })}
                          />
                        </div>
                        <div className="control-row">
                          <div className="control-header">
                            <span>Pos Y</span>
                            <span className="control-value">{light.y.toFixed(1)}</span>
                          </div>
                          <input
                            type="range"
                            min={-4}
                            max={4}
                            step={0.1}
                            value={light.y}
                            onChange={(e) => updateLight(light.id, { y: Number(e.target.value) })}
                          />
                        </div>
                      </div>

                      <div className="grid-2">
                        <div className="control-row">
                          <div className="control-header">
                            <span>Pos Z</span>
                            <span className="control-value">{light.z.toFixed(1)}</span>
                          </div>
                          <input
                            type="range"
                            min={-4}
                            max={4}
                            step={0.1}
                            value={light.z}
                            onChange={(e) => updateLight(light.id, { z: Number(e.target.value) })}
                          />
                        </div>
                        <div className="control-row">
                          <div className="control-header">
                            <span>Range</span>
                            <span className="control-value">{light.distance}</span>
                          </div>
                          <input
                            type="range"
                            min={1}
                            max={25}
                            step={1}
                            value={light.distance}
                            onChange={(e) =>
                              updateLight(light.id, { distance: Number(e.target.value) })
                            }
                          />
                        </div>
                      </div>
                    </>
                  )}

                  {light.type === 'spot' && (
                    <div className="grid-2">
                      <div className="control-row">
                        <div className="control-header">
                          <span>Cone Angle</span>
                          <span className="control-value">{light.angle}°</span>
                        </div>
                        <input
                          type="range"
                          min={10}
                          max={80}
                          step={1}
                          value={light.angle}
                          onChange={(e) =>
                            updateLight(light.id, { angle: Number(e.target.value) })
                          }
                        />
                      </div>
                      <div className="control-row">
                        <div className="control-header">
                          <span>Softness</span>
                          <span className="control-value">{light.penumbra.toFixed(2)}</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={1}
                          step={0.05}
                          value={light.penumbra}
                          onChange={(e) =>
                            updateLight(light.id, { penumbra: Number(e.target.value) })
                          }
                        />
                      </div>
                    </div>
                  )}

                  {light.type === 'hemisphere' && (
                    <div className="control-header">
                      <span>Ground Bounce Color</span>
                      <input
                        type="color"
                        value={light.groundColor}
                        onChange={(e) => updateLight(light.id, { groundColor: e.target.value })}
                      />
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </CollapsibleSection>
  );
};
