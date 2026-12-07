import React, { useRef, useState } from 'react';
import { ChevronDown, ChevronRight, Eye, EyeOff, Image as ImageIcon, X } from 'lucide-react';
import { MeshPartInfo } from '../types/pixelator';
import { CollapsibleSection } from './CollapsibleSection';

interface MeshPartsSectionProps {
  parts: MeshPartInfo[];
  onUpdatePart: (id: string, patch: Partial<MeshPartInfo>) => void;
  onAssignTexture: (id: string, file: File) => void;
  onRemoveTexture: (id: string) => void;
  onAssignNormalMap: (id: string, file: File) => void;
  onRemoveNormalMap: (id: string) => void;
}

export const MeshPartsSection: React.FC<MeshPartsSectionProps> = ({
  parts,
  onUpdatePart,
  onAssignTexture,
  onRemoveTexture,
  onAssignNormalMap,
  onRemoveNormalMap,
}) => {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const textureInputRef = useRef<HTMLInputElement | null>(null);
  const pendingPartIdRef = useRef<string | null>(null);
  const pendingMapKindRef = useRef<'diffuse' | 'normal'>('diffuse');

  if (parts.length === 0) return null;

  return (
    <CollapsibleSection
      title="Sub-Mesh Parts"
      right={<span className="control-value">{parts.length} meshes</span>}
    >
      <input
        ref={textureInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif,image/bmp"
        style={{ display: 'none' }}
        onChange={(e) => {
          const file = e.target.files?.[0];
          const partId = pendingPartIdRef.current;
          if (file && partId) {
            if (pendingMapKindRef.current === 'normal') {
              onAssignNormalMap(partId, file);
            } else {
              onAssignTexture(partId, file);
            }
          }
          pendingPartIdRef.current = null;
          e.target.value = '';
        }}
      />

      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 280, overflowY: 'auto' }}>
        {parts.map((part) => {
          const isOpen = expandedId === part.id;
          return (
            <div
              key={part.id}
              style={{
                background: 'var(--bg-input)',
                border: '1px solid var(--border)',
                borderRadius: 6,
                padding: '6px 8px',
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
                opacity: part.visible ? 1 : 0.55,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <button
                  type="button"
                  onClick={() => setExpandedId(isOpen ? null : part.id)}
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
                  onClick={() => onUpdatePart(part.id, { visible: !part.visible })}
                  title={part.visible ? 'Hide part' : 'Show part'}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: part.visible ? 'var(--accent)' : 'var(--text-muted)',
                    padding: 0,
                    cursor: 'pointer',
                    display: 'flex',
                  }}
                >
                  {part.visible ? <Eye size={13} /> : <EyeOff size={13} />}
                </button>

                <span
                  onClick={() => setExpandedId(isOpen ? null : part.id)}
                  style={{
                    flex: 1,
                    fontSize: 12,
                    fontWeight: 500,
                    cursor: 'pointer',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                  title={part.name}
                >
                  {part.name}
                </span>

                <input
                  type="color"
                  value={part.color}
                  title="Base color"
                  onChange={(e) => onUpdatePart(part.id, { color: e.target.value })}
                  style={{ width: 22, height: 20 }}
                />
              </div>

              {isOpen && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 7, paddingTop: 2 }}>
                  <div className="control-row">
                    <div className="control-header">
                      <span>Roughness</span>
                      <span className="control-value">{part.roughness.toFixed(2)}</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={part.roughness}
                      onChange={(e) =>
                        onUpdatePart(part.id, { roughness: Number(e.target.value) })
                      }
                    />
                  </div>

                  <div className="control-row">
                    <div className="control-header">
                      <span>Metalness</span>
                      <span className="control-value">{part.metalness.toFixed(2)}</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={part.metalness}
                      onChange={(e) =>
                        onUpdatePart(part.id, { metalness: Number(e.target.value) })
                      }
                    />
                  </div>

                  <div className="control-row">
                    <div className="control-header">
                      <span>Emissive Glow</span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <span className="control-value">{part.emissiveIntensity.toFixed(1)}</span>
                        <input
                          type="color"
                          value={part.emissive}
                          onChange={(e) => onUpdatePart(part.id, { emissive: e.target.value })}
                          style={{ width: 22, height: 20 }}
                        />
                      </div>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={3}
                      step={0.1}
                      value={part.emissiveIntensity}
                      onChange={(e) =>
                        onUpdatePart(part.id, { emissiveIntensity: Number(e.target.value) })
                      }
                    />
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
                      <input
                        type="checkbox"
                        checked={part.flatShading}
                        onChange={(e) =>
                          onUpdatePart(part.id, { flatShading: e.target.checked })
                        }
                      />
                      Flat Shading
                    </label>
                  </div>

                  {/* Texture Assignment */}
                  <div
                    style={{
                      borderTop: '1px solid var(--border)',
                      paddingTop: 7,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 6,
                    }}
                  >
                    <div className="control-header">
                      <span>Texture</span>
                      <span
                        className="control-value"
                        style={{
                          maxWidth: 130,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                        title={part.textureName ?? 'None'}
                      >
                        {part.textureName ?? 'None'}
                      </span>
                    </div>

                    <div style={{ display: 'flex', gap: 6 }}>
                      <button
                        type="button"
                        className="btn"
                        style={{ flex: 1, padding: '4px 8px', fontSize: 11 }}
                        onClick={() => {
                          pendingPartIdRef.current = part.id;
                          pendingMapKindRef.current = 'diffuse';
                          textureInputRef.current?.click();
                        }}
                      >
                        <ImageIcon size={12} />
                        {part.hasTexture ? 'Change Texture' : 'Assign Texture'}
                      </button>

                      {part.hasTexture && (
                        <button
                          type="button"
                          className="btn"
                          style={{ padding: '4px 8px', fontSize: 11 }}
                          title="Remove texture"
                          onClick={() => onRemoveTexture(part.id)}
                        >
                          <X size={12} />
                        </button>
                      )}
                    </div>

                    {part.hasTexture && (
                      <>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                          <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 11 }}>
                            <input
                              type="checkbox"
                              checked={part.useTexture}
                              onChange={(e) =>
                                onUpdatePart(part.id, { useTexture: e.target.checked })
                              }
                            />
                            Use Texture
                          </label>
                          <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 11 }}>
                            <input
                              type="checkbox"
                              checked={part.texturePixelated}
                              onChange={(e) =>
                                onUpdatePart(part.id, { texturePixelated: e.target.checked })
                              }
                            />
                            Crisp (Nearest)
                          </label>
                        </div>

                        <div className="control-row">
                          <div className="control-header">
                            <span>Texture Boost</span>
                            <span className="control-value">{part.textureBoost.toFixed(1)}×</span>
                          </div>
                          <input
                            type="range"
                            min={0.5}
                            max={3.0}
                            step={0.1}
                            value={part.textureBoost}
                            onChange={(e) =>
                              onUpdatePart(part.id, { textureBoost: Number(e.target.value) })
                            }
                          />
                        </div>
                      </>
                    )}
                  </div>

                  {/* Normal Map Assignment */}
                  <div
                    style={{
                      borderTop: '1px solid var(--border)',
                      paddingTop: 7,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 6,
                    }}
                  >
                    <div className="control-header">
                      <span>Normal Map</span>
                      <span
                        className="control-value"
                        style={{
                          maxWidth: 130,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                        title={part.normalMapName ?? 'None'}
                      >
                        {part.normalMapName ?? 'None'}
                      </span>
                    </div>

                    <div style={{ display: 'flex', gap: 6 }}>
                      <button
                        type="button"
                        className="btn"
                        style={{ flex: 1, padding: '4px 8px', fontSize: 11 }}
                        onClick={() => {
                          pendingPartIdRef.current = part.id;
                          pendingMapKindRef.current = 'normal';
                          textureInputRef.current?.click();
                        }}
                      >
                        <ImageIcon size={12} />
                        {part.hasNormalMap ? 'Change Normal Map' : 'Assign Normal Map'}
                      </button>

                      {part.hasNormalMap && (
                        <button
                          type="button"
                          className="btn"
                          style={{ padding: '4px 8px', fontSize: 11 }}
                          title="Remove normal map"
                          onClick={() => onRemoveNormalMap(part.id)}
                        >
                          <X size={12} />
                        </button>
                      )}
                    </div>

                    {part.hasNormalMap && (
                      <>
                        <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 11 }}>
                          <input
                            type="checkbox"
                            checked={part.useNormalMap}
                            onChange={(e) =>
                              onUpdatePart(part.id, { useNormalMap: e.target.checked })
                            }
                          />
                          Use Normal Map
                        </label>
                        <div className="control-row">
                          <div className="control-header">
                            <span>Normal Strength</span>
                            <span className="control-value">{part.normalScale.toFixed(1)}</span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={3}
                            step={0.1}
                            value={part.normalScale}
                            onChange={(e) =>
                              onUpdatePart(part.id, { normalScale: Number(e.target.value) })
                            }
                          />
                        </div>
                      </>
                    )}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </CollapsibleSection>
  );
};
