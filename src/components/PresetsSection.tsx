import React, { useState } from 'react';
import { BookmarkPlus, Trash2 } from 'lucide-react';
import { StylePreset } from '../types/pixelator';
import { CollapsibleSection } from './CollapsibleSection';

interface PresetsSectionProps {
  presets: StylePreset[];
  activePresetId: string | null;
  onApplyPreset: (preset: StylePreset) => void;
  onSavePreset: (name: string) => void;
  onDeletePreset: (id: string) => void;
}

export const PresetsSection: React.FC<PresetsSectionProps> = ({
  presets,
  activePresetId,
  onApplyPreset,
  onSavePreset,
  onDeletePreset,
}) => {
  const [presetName, setPresetName] = useState('');

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = presetName.trim();
    if (!trimmed) return;
    onSavePreset(trimmed);
    setPresetName('');
  };

  return (
    <CollapsibleSection
      title="Lights & Style Presets"
      right={<span className="control-value">{presets.length}</span>}
    >

      <form onSubmit={handleSave} style={{ display: 'flex', gap: 6 }}>
        <input
          type="text"
          placeholder="New preset name..."
          value={presetName}
          onChange={(e) => setPresetName(e.target.value)}
        />
        <button
          type="submit"
          className="btn btn-primary"
          disabled={!presetName.trim()}
          title="Save current lights & settings as preset"
          style={{ whiteSpace: 'nowrap', padding: '6px 10px' }}
        >
          <BookmarkPlus size={14} />
          Save
        </button>
      </form>

      <div className="pill-grid">
        {presets.map((preset) => (
          <div
            key={preset.id}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              borderRadius: 5,
              border: `1px solid ${activePresetId === preset.id ? 'var(--accent)' : 'var(--border)'}`,
              background:
                activePresetId === preset.id ? 'rgba(65, 166, 246, 0.2)' : 'var(--bg-input)',
              paddingRight: preset.builtin ? 0 : 4,
            }}
          >
            <button
              type="button"
              className="pill-btn"
              style={{
                border: 'none',
                background: 'transparent',
                color: activePresetId === preset.id ? '#fff' : 'var(--text-muted)',
                fontWeight: activePresetId === preset.id ? 600 : 400,
              }}
              onClick={() => onApplyPreset(preset)}
            >
              {preset.name}
            </button>
            {!preset.builtin && (
              <button
                type="button"
                onClick={() => onDeletePreset(preset.id)}
                title="Delete preset"
                style={{
                  background: 'none',
                  border: 'none',
                  color: 'var(--text-muted)',
                  cursor: 'pointer',
                  padding: 2,
                  display: 'flex',
                }}
              >
                <Trash2 size={11} />
              </button>
            )}
          </div>
        ))}
      </div>
    </CollapsibleSection>
  );
};
