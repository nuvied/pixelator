import React, { useState } from 'react';
import { Copy, Plus, Trash2 } from 'lucide-react';
import { DitherMode, PixelatorSettings } from '../types/pixelator';
import { PALETTE_PRESETS } from '../engine/palettes';
import { CollapsibleSection } from './CollapsibleSection';

interface PaletteSectionProps {
  settings: PixelatorSettings;
  onChange: (patch: Partial<PixelatorSettings>) => void;
}

const MAX_CUSTOM_COLORS = 64;

function parseHexList(input: string): string[] {
  const matches = input.match(/#?[0-9a-fA-F]{6}\b/g) ?? [];
  return matches
    .slice(0, MAX_CUSTOM_COLORS)
    .map((m) => (m.startsWith('#') ? m.toLowerCase() : `#${m.toLowerCase()}`));
}

export const PaletteSection: React.FC<PaletteSectionProps> = ({ settings, onChange }) => {
  const [selectedIdx, setSelectedIdx] = useState<number>(0);
  const [showHexImport, setShowHexImport] = useState(false);
  const [hexInput, setHexInput] = useState('');

  const selectedPreset = PALETTE_PRESETS.find((p) => p.id === settings.paletteId);
  const activeSwatches =
    settings.paletteId === 'custom'
      ? settings.customPalette
      : selectedPreset?.colors ?? [];

  const isCustom = settings.paletteId === 'custom';
  const clampedIdx = Math.min(selectedIdx, Math.max(0, settings.customPalette.length - 1));

  const handleCustomizeCopy = () => {
    if (!selectedPreset) return;
    onChange({
      paletteId: 'custom',
      customPalette: [...selectedPreset.colors],
    });
    setSelectedIdx(0);
  };

  const handleUpdateSwatch = (idx: number, hex: string) => {
    const next = [...settings.customPalette];
    next[idx] = hex;
    onChange({ customPalette: next });
  };

  const handleAddColor = () => {
    if (settings.customPalette.length >= MAX_CUSTOM_COLORS) return;
    const next = [...settings.customPalette, '#ffffff'];
    onChange({ customPalette: next });
    setSelectedIdx(next.length - 1);
  };

  const handleRemoveColor = (idx: number) => {
    if (settings.customPalette.length <= 1) return;
    const next = settings.customPalette.filter((_, i) => i !== idx);
    onChange({ customPalette: next });
    setSelectedIdx(Math.max(0, Math.min(idx, next.length - 1)));
  };

  const handleApplyHexImport = () => {
    const parsed = parseHexList(hexInput);
    if (parsed.length === 0) return;
    onChange({ paletteId: 'custom', customPalette: parsed });
    setSelectedIdx(0);
    setShowHexImport(false);
    setHexInput('');
  };

  return (
    <CollapsibleSection
      title="Palette & Dithering"
      right={
        activeSwatches.length > 0 ? (
          <span className="control-value">{activeSwatches.length} colors</span>
        ) : undefined
      }
    >

      <div className="control-row">
        <span className="control-header">Color Palette</span>
        <select
          value={settings.paletteId}
          onChange={(e) => onChange({ paletteId: e.target.value })}
        >
          <option value="none">RGB Quantization (No Palette)</option>
          <option value="custom">Custom Palette ({settings.customPalette.length})</option>
          {PALETTE_PRESETS.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </div>

      {/* Built-in palette preview + Customize Copy button */}
      {!isCustom && activeSwatches.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div className="palette-swatches">
            {activeSwatches.map((hex, i) => (
              <div
                key={`${hex}-${i}`}
                className="swatch"
                style={{ backgroundColor: hex }}
                title={hex}
              />
            ))}
          </div>
          <button
            type="button"
            className="btn"
            style={{ padding: '4px 8px', fontSize: 11 }}
            onClick={handleCustomizeCopy}
          >
            <Copy size={12} />
            Customize This Palette
          </button>
        </div>
      )}

      {/* Custom Palette Editor */}
      {isCustom && (
        <div
          style={{
            background: 'var(--bg-input)',
            border: '1px solid var(--border)',
            borderRadius: 6,
            padding: 8,
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
          }}
        >
          <div className="palette-swatches" style={{ gap: 4 }}>
            {settings.customPalette.map((hex, i) => (
              <button
                key={i}
                type="button"
                onClick={() => setSelectedIdx(i)}
                title={`${hex} (click to edit)`}
                style={{
                  width: 18,
                  height: 18,
                  borderRadius: 3,
                  backgroundColor: hex,
                  border:
                    clampedIdx === i
                      ? '2px solid #ffffff'
                      : '1px solid rgba(255,255,255,0.2)',
                  cursor: 'pointer',
                  padding: 0,
                }}
              />
            ))}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <input
              type="color"
              value={settings.customPalette[clampedIdx] ?? '#ffffff'}
              onChange={(e) => handleUpdateSwatch(clampedIdx, e.target.value)}
            />
            <input
              type="text"
              value={settings.customPalette[clampedIdx] ?? '#ffffff'}
              onChange={(e) => {
                const v = e.target.value;
                if (/^#[0-9a-fA-F]{6}$/.test(v)) {
                  handleUpdateSwatch(clampedIdx, v.toLowerCase());
                }
              }}
              style={{ flex: 1, fontFamily: 'monospace', fontSize: 11 }}
              placeholder="#ffffff"
            />
            <button
              type="button"
              className="btn"
              style={{ padding: '4px 7px' }}
              disabled={settings.customPalette.length >= MAX_CUSTOM_COLORS}
              title="Add color"
              onClick={handleAddColor}
            >
              <Plus size={12} />
            </button>
            <button
              type="button"
              className="btn"
              style={{ padding: '4px 7px' }}
              disabled={settings.customPalette.length <= 1}
              title="Remove selected color"
              onClick={() => handleRemoveColor(clampedIdx)}
            >
              <Trash2 size={12} />
            </button>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <button
              type="button"
              className="pill-btn"
              onClick={() => setShowHexImport((v) => !v)}
            >
              {showHexImport ? 'Cancel Hex Import' : 'Paste Hex List'}
            </button>
            <span className="control-value">{settings.customPalette.length} / {MAX_CUSTOM_COLORS}</span>
          </div>

          {showHexImport && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <textarea
                rows={3}
                value={hexInput}
                onChange={(e) => setHexInput(e.target.value)}
                placeholder="#1a1c2c #5d275d #b13e53 #ef7d57 ..."
                style={{
                  width: '100%',
                  background: 'var(--bg-card)',
                  color: 'var(--text-main)',
                  border: '1px solid var(--border)',
                  borderRadius: 6,
                  padding: 6,
                  fontSize: 11,
                  fontFamily: 'monospace',
                  resize: 'vertical',
                }}
              />
              <button
                type="button"
                className="btn btn-primary"
                style={{ padding: '5px 8px', fontSize: 11 }}
                onClick={handleApplyHexImport}
              >
                Apply Hex Colors
              </button>
            </div>
          )}
        </div>
      )}

      {settings.paletteId === 'none' && (
        <div className="control-row">
          <div className="control-header">
            <span>Color Levels / Channel</span>
            <span className="control-value">
              {settings.colorLevels < 2 ? 'Full RGB' : `${settings.colorLevels}`}
            </span>
          </div>
          <input
            type="range"
            min={1}
            max={16}
            step={1}
            value={settings.colorLevels}
            onChange={(e) => onChange({ colorLevels: Number(e.target.value) })}
          />
        </div>
      )}

      <div className="control-row">
        <span className="control-header">Dithering</span>
        <div className="pill-grid">
          {(['none', 'bayer2x2', 'bayer4x4'] as DitherMode[]).map((mode) => (
            <button
              key={mode}
              type="button"
              className={`pill-btn ${settings.ditherMode === mode ? 'active' : ''}`}
              onClick={() => onChange({ ditherMode: mode })}
            >
              {mode === 'none' ? 'None' : mode === 'bayer2x2' ? 'Bayer 2×2' : 'Bayer 4×4'}
            </button>
          ))}
        </div>
      </div>

      {settings.ditherMode !== 'none' && (
        <div className="control-row">
          <div className="control-header">
            <span>Dither Strength</span>
            <span className="control-value">{Math.round(settings.ditherStrength * 100)}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={settings.ditherStrength}
            onChange={(e) => onChange({ ditherStrength: Number(e.target.value) })}
          />
        </div>
      )}
    </CollapsibleSection>
  );
};
