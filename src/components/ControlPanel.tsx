import React, { useRef, useState } from 'react';
import { BookmarkPlus, History, RotateCcw, Trash2, Upload, X } from 'lucide-react';
import {
  AnimationState,
  BuiltinModelId,
  CameraBookmark,
  MeshPartInfo,
  PixelatorSettings,
  RecentModelEntry,
  StylePreset,
} from '../types/pixelator';
import { AnimationSection } from './AnimationSection';
import { CollapsibleSection } from './CollapsibleSection';
import { LightsSection } from './LightsSection';
import { MeshPartsSection } from './MeshPartsSection';
import { PaletteSection } from './PaletteSection';
import { PresetsSection } from './PresetsSection';

interface ControlPanelProps {
  settings: PixelatorSettings;
  activeModelName: string;
  activeBuiltinId: BuiltinModelId | null;
  meshParts: MeshPartInfo[];
  animState: AnimationState;
  recentModels: RecentModelEntry[];
  stylePresets: StylePreset[];
  activePresetId: string | null;
  cameraBookmarks: CameraBookmark[];
  onChange: (patch: Partial<PixelatorSettings>) => void;
  onReset: () => void;
  onSelectBuiltin: (id: BuiltinModelId) => void;
  onUploadFile: (file: File) => void;
  onLoadRecentModel: (id: string) => void;
  onRemoveRecentModel: (id: string) => void;
  onApplyStylePreset: (preset: StylePreset) => void;
  onSaveStylePreset: (name: string) => void;
  onDeleteStylePreset: (id: string) => void;
  onSaveCameraBookmark: (name: string) => void;
  onApplyCameraBookmark: (bookmark: CameraBookmark) => void;
  onDeleteCameraBookmark: (id: string) => void;
  onUpdateMeshPart: (id: string, patch: Partial<MeshPartInfo>) => void;
  onAssignMeshTexture: (id: string, file: File) => void;
  onRemoveMeshTexture: (id: string) => void;
  onAssignMeshNormalMap: (id: string, file: File) => void;
  onRemoveMeshNormalMap: (id: string) => void;
  onSelectAnimClip: (index: number) => void;
  onToggleAnimPlay: (playing: boolean) => void;
  onSeekAnim: (time: number) => void;
  onChangeAnimSpeed: (speed: number) => void;
  onChangeAnimQuantizeFrames: (frames: number) => void;
}

const RESOLUTION_PRESETS = [32, 48, 64, 96, 128, 192, 256];
const BUILTIN_MODELS: { id: BuiltinModelId; label: string }[] = [
  { id: 'robot', label: 'Robot' },
  { id: 'sword', label: 'Sword' },
  { id: 'chest', label: 'Chest' },
  { id: 'crystal', label: 'Crystal' },
  { id: 'torusKnot', label: 'Knot' },
];

export const ControlPanel: React.FC<ControlPanelProps> = ({
  settings,
  activeModelName,
  activeBuiltinId,
  meshParts,
  animState,
  recentModels,
  stylePresets,
  activePresetId,
  cameraBookmarks,
  onChange,
  onReset,
  onSelectBuiltin,
  onUploadFile,
  onLoadRecentModel,
  onRemoveRecentModel,
  onApplyStylePreset,
  onSaveStylePreset,
  onDeleteStylePreset,
  onSaveCameraBookmark,
  onApplyCameraBookmark,
  onDeleteCameraBookmark,
  onUpdateMeshPart,
  onAssignMeshTexture,
  onRemoveMeshTexture,
  onAssignMeshNormalMap,
  onRemoveMeshNormalMap,
  onSelectAnimClip,
  onToggleAnimPlay,
  onSeekAnim,
  onChangeAnimSpeed,
  onChangeAnimQuantizeFrames,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [camBookmarkName, setCamBookmarkName] = useState('');

  const handleResolutionPreset = (size: number) => {
    if (settings.lockSquare) {
      onChange({ pixelWidth: size, pixelHeight: size });
    } else {
      onChange({ pixelWidth: size });
    }
  };

  return (
    <div className="sidebar-scroll">
      {/* Model Source */}
      <CollapsibleSection
        title="3D Object"
        right={<span className="control-value">{activeModelName}</span>}
      >

        <div className="pill-grid">
          {BUILTIN_MODELS.map((m) => (
            <button
              key={m.id}
              type="button"
              className={`pill-btn ${activeBuiltinId === m.id ? 'active' : ''}`}
              onClick={() => onSelectBuiltin(m.id)}
            >
              {m.label}
            </button>
          ))}
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept=".glb,.gltf,.obj,.fbx,.stl"
          style={{ display: 'none' }}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onUploadFile(file);
            e.target.value = '';
          }}
        />
        <button
          type="button"
          className="btn"
          onClick={() => fileInputRef.current?.click()}
        >
          <Upload size={14} />
          Load 3D File (.glb, .obj, .fbx, .stl)
        </button>

        {recentModels.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 5, paddingTop: 2 }}>
            <div className="control-header" style={{ color: 'var(--text-muted)', fontSize: 11 }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <History size={11} />
                Recent Loaded Models
              </span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {recentModels.map((entry) => (
                <div
                  key={entry.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    background: 'var(--bg-input)',
                    border: `1px solid ${
                      activeBuiltinId === null && activeModelName === entry.name
                        ? 'var(--accent)'
                        : 'var(--border)'
                    }`,
                    borderRadius: 5,
                    padding: '4px 6px',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => onLoadRecentModel(entry.id)}
                    style={{
                      flex: 1,
                      background: 'none',
                      border: 'none',
                      color: 'var(--text-main)',
                      fontSize: 11,
                      textAlign: 'left',
                      cursor: 'pointer',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                      padding: 0,
                    }}
                    title={`${entry.name} (${Math.round(entry.size / 1024)} KB)`}
                  >
                    {entry.name}
                  </button>
                  <span className="control-value" style={{ fontSize: 10 }}>
                    {Math.max(1, Math.round(entry.size / 1024))}KB
                  </span>
                  <button
                    type="button"
                    onClick={() => onRemoveRecentModel(entry.id)}
                    title="Remove from recent"
                    style={{
                      background: 'none',
                      border: 'none',
                      color: 'var(--text-muted)',
                      cursor: 'pointer',
                      padding: 0,
                      display: 'flex',
                    }}
                  >
                    <X size={11} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </CollapsibleSection>

      <AnimationSection
        animState={animState}
        onSelectClip={onSelectAnimClip}
        onTogglePlay={onToggleAnimPlay}
        onSeek={onSeekAnim}
        onChangeSpeed={onChangeAnimSpeed}
        onChangeQuantizeFrames={onChangeAnimQuantizeFrames}
      />

      <PresetsSection
        presets={stylePresets}
        activePresetId={activePresetId}
        onApplyPreset={onApplyStylePreset}
        onSavePreset={onSaveStylePreset}
        onDeletePreset={onDeleteStylePreset}
      />

      <MeshPartsSection
        parts={meshParts}
        onUpdatePart={onUpdateMeshPart}
        onAssignTexture={onAssignMeshTexture}
        onRemoveTexture={onRemoveMeshTexture}
        onAssignNormalMap={onAssignMeshNormalMap}
        onRemoveNormalMap={onRemoveMeshNormalMap}
      />

      {/* Pixel Grid */}
      <CollapsibleSection
        title="Pixel Resolution"
        right={
          <label style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 11, textTransform: 'none', fontWeight: 500 }}>
            <input
              type="checkbox"
              checked={settings.lockSquare}
              onChange={(e) => {
                const lock = e.target.checked;
                onChange(
                  lock
                    ? { lockSquare: true, pixelHeight: settings.pixelWidth }
                    : { lockSquare: false }
                );
              }}
            />
            Square
          </label>
        }
      >

        <div className="pill-grid">
          {RESOLUTION_PRESETS.map((size) => (
            <button
              key={size}
              type="button"
              className={`pill-btn ${
                settings.pixelWidth === size && settings.pixelHeight === size ? 'active' : ''
              }`}
              onClick={() => handleResolutionPreset(size)}
            >
              {size}px
            </button>
          ))}
        </div>

        <div className="grid-2">
          <div className="control-row">
            <span className="control-header">Width</span>
            <input
              type="number"
              min={16}
              max={512}
              value={settings.pixelWidth}
              onChange={(e) => {
                const v = Math.max(16, Math.min(512, Number(e.target.value) || 16));
                onChange(settings.lockSquare ? { pixelWidth: v, pixelHeight: v } : { pixelWidth: v });
              }}
            />
          </div>
          <div className="control-row">
            <span className="control-header">Height</span>
            <input
              type="number"
              min={16}
              max={512}
              disabled={settings.lockSquare}
              value={settings.pixelHeight}
              onChange={(e) => {
                const v = Math.max(16, Math.min(512, Number(e.target.value) || 16));
                onChange({ pixelHeight: v });
              }}
            />
          </div>
        </div>
      </CollapsibleSection>

      {/* Camera */}
      <CollapsibleSection title="Camera">
        <div className="grid-2">
          <button
            type="button"
            className={`btn ${settings.cameraMode === 'orthographic' ? 'active' : ''}`}
            onClick={() => onChange({ cameraMode: 'orthographic' })}
          >
            Orthographic
          </button>
          <button
            type="button"
            className={`btn ${settings.cameraMode === 'perspective' ? 'active' : ''}`}
            onClick={() => onChange({ cameraMode: 'perspective' })}
          >
            Perspective
          </button>
        </div>

        {settings.cameraMode === 'perspective' && (
          <div className="control-row">
            <div className="control-header">
              <span>FOV</span>
              <span className="control-value">{settings.fov}°</span>
            </div>
            <input
              type="range"
              min={15}
              max={90}
              step={1}
              value={settings.fov}
              onChange={(e) => onChange({ fov: Number(e.target.value) })}
            />
          </div>
        )}

        <div className="control-header">
          <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <input
              type="checkbox"
              checked={settings.autoRotate}
              onChange={(e) => onChange({ autoRotate: e.target.checked })}
            />
            Auto-Rotate
          </label>
          {settings.autoRotate && (
            <span className="control-value">{settings.autoRotateSpeed.toFixed(1)}x</span>
          )}
        </div>
        {settings.autoRotate && (
          <input
            type="range"
            min={0.2}
            max={4.0}
            step={0.1}
            value={settings.autoRotateSpeed}
            onChange={(e) => onChange({ autoRotateSpeed: Number(e.target.value) })}
          />
        )}

        {/* Saved Camera Positions */}
        <div
          style={{
            borderTop: '1px solid var(--border)',
            paddingTop: 8,
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
          }}
        >
          <div className="control-header">
            <span>Saved Camera Positions</span>
            <span className="control-value">{cameraBookmarks.length}</span>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              const trimmed = camBookmarkName.trim();
              if (!trimmed) return;
              onSaveCameraBookmark(trimmed);
              setCamBookmarkName('');
            }}
            style={{ display: 'flex', gap: 6 }}
          >
            <input
              type="text"
              placeholder="Angle name (e.g. Hero)..."
              value={camBookmarkName}
              onChange={(e) => setCamBookmarkName(e.target.value)}
            />
            <button
              type="submit"
              className="btn"
              disabled={!camBookmarkName.trim()}
              title="Save current camera position & zoom"
              style={{ whiteSpace: 'nowrap', padding: '5px 8px' }}
            >
              <BookmarkPlus size={13} />
              Save
            </button>
          </form>

          {cameraBookmarks.length > 0 && (
            <div className="pill-grid">
              {cameraBookmarks.map((bm) => (
                <div
                  key={bm.id}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 3,
                    borderRadius: 5,
                    border: '1px solid var(--border)',
                    background: 'var(--bg-input)',
                    paddingRight: 4,
                  }}
                >
                  <button
                    type="button"
                    className="pill-btn"
                    style={{ border: 'none', background: 'transparent' }}
                    onClick={() => onApplyCameraBookmark(bm)}
                    title={`${bm.mode} • zoom ${bm.zoom.toFixed(2)}x`}
                  >
                    {bm.name}
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteCameraBookmark(bm.id)}
                    title="Delete camera position"
                    style={{
                      background: 'none',
                      border: 'none',
                      color: 'var(--text-muted)',
                      cursor: 'pointer',
                      padding: 2,
                      display: 'flex',
                    }}
                  >
                    <Trash2 size={10} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </CollapsibleSection>

      <LightsSection settings={settings} onChange={onChange} />

      <PaletteSection settings={settings} onChange={onChange} />

      {/* Outlines & Color Adjustments */}
      <CollapsibleSection
        title="Outlines & Color"
        right={
          <button
            type="button"
            className="pill-btn"
            onClick={onReset}
            title="Reset all settings"
            style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
          >
            <RotateCcw size={11} />
            Reset
          </button>
        }
      >

        <div className="control-header">
          <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <input
              type="checkbox"
              checked={settings.outlineEnabled}
              onChange={(e) => onChange({ outlineEnabled: e.target.checked })}
            />
            1px Silhouette Outline
          </label>
          <input
            type="color"
            value={settings.outlineColor}
            disabled={!settings.outlineEnabled}
            onChange={(e) => onChange({ outlineColor: e.target.value })}
          />
        </div>

        <div className="control-row">
          <div className="control-header">
            <span>Brightness</span>
            <span className="control-value">{settings.brightness.toFixed(2)}</span>
          </div>
          <input
            type="range"
            min={-0.35}
            max={0.35}
            step={0.01}
            value={settings.brightness}
            onChange={(e) => onChange({ brightness: Number(e.target.value) })}
          />
        </div>

        <div className="control-row">
          <div className="control-header">
            <span>Contrast</span>
            <span className="control-value">{settings.contrast.toFixed(2)}</span>
          </div>
          <input
            type="range"
            min={0.5}
            max={2.0}
            step={0.05}
            value={settings.contrast}
            onChange={(e) => onChange({ contrast: Number(e.target.value) })}
          />
        </div>

        <div className="control-row">
          <div className="control-header">
            <span>Saturation</span>
            <span className="control-value">{settings.saturation.toFixed(2)}</span>
          </div>
          <input
            type="range"
            min={0}
            max={2.0}
            step={0.05}
            value={settings.saturation}
            onChange={(e) => onChange({ saturation: Number(e.target.value) })}
          />
        </div>
      </CollapsibleSection>

      {/* Effects: Ambient Occlusion & Edge Highlighting */}
      <CollapsibleSection title="Effects">

        <div className="control-header">
          <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <input
              type="checkbox"
              checked={settings.aoEnabled}
              onChange={(e) => onChange({ aoEnabled: e.target.checked })}
            />
            Ambient Occlusion (SSAO)
          </label>
        </div>

        {settings.aoEnabled && (
          <div className="grid-2">
            <div className="control-row">
              <div className="control-header">
                <span>AO Strength</span>
                <span className="control-value">{settings.aoStrength.toFixed(2)}</span>
              </div>
              <input
                type="range"
                min={0.1}
                max={1.5}
                step={0.05}
                value={settings.aoStrength}
                onChange={(e) => onChange({ aoStrength: Number(e.target.value) })}
              />
            </div>
            <div className="control-row">
              <div className="control-header">
                <span>Radius</span>
                <span className="control-value">{settings.aoRadius}px</span>
              </div>
              <input
                type="range"
                min={1}
                max={4}
                step={1}
                value={settings.aoRadius}
                onChange={(e) => onChange({ aoRadius: Number(e.target.value) })}
              />
            </div>
          </div>
        )}

        <div className="control-header" style={{ paddingTop: 4, borderTop: '1px solid var(--border)' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <input
              type="checkbox"
              checked={settings.edgeHighlightEnabled}
              onChange={(e) => onChange({ edgeHighlightEnabled: e.target.checked })}
            />
            Edge Highlighting
          </label>
          <input
            type="color"
            value={settings.edgeHighlightColor}
            disabled={!settings.edgeHighlightEnabled}
            onChange={(e) => onChange({ edgeHighlightColor: e.target.value })}
          />
        </div>

        {settings.edgeHighlightEnabled && (
          <div className="grid-2">
            <div className="control-row">
              <div className="control-header">
                <span>Strength</span>
                <span className="control-value">{settings.edgeHighlightStrength.toFixed(2)}</span>
              </div>
              <input
                type="range"
                min={0.05}
                max={1.2}
                step={0.05}
                value={settings.edgeHighlightStrength}
                onChange={(e) => onChange({ edgeHighlightStrength: Number(e.target.value) })}
              />
            </div>
            <div className="control-row">
              <div className="control-header">
                <span>Threshold</span>
                <span className="control-value">{settings.edgeHighlightThreshold.toFixed(2)}</span>
              </div>
              <input
                type="range"
                min={0.1}
                max={0.85}
                step={0.05}
                value={settings.edgeHighlightThreshold}
                onChange={(e) => onChange({ edgeHighlightThreshold: Number(e.target.value) })}
              />
            </div>
          </div>
        )}
      </CollapsibleSection>

      {/* Viewport Preview */}
      <CollapsibleSection title="Viewport Backdrop" defaultOpen={false}>
        <div className="control-header">
          <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <input
              type="checkbox"
              checked={settings.checkerboardPreview}
              onChange={(e) => onChange({ checkerboardPreview: e.target.checked })}
            />
            Transparency Checkerboard
          </label>
          {!settings.checkerboardPreview && (
            <input
              type="color"
              value={settings.previewBgColor}
              onChange={(e) => onChange({ previewBgColor: e.target.value })}
            />
          )}
        </div>
        <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
          Preview only — exported PNGs always have a transparent background.
        </span>
      </CollapsibleSection>
    </div>
  );
};
