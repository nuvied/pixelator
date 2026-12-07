import React from 'react';
import { Download } from 'lucide-react';
import { ExportOptions, PixelatorSettings } from '../types/pixelator';

interface ExportBarProps {
  settings: PixelatorSettings;
  exportOptions: ExportOptions;
  hasAnimations: boolean;
  isExporting: boolean;
  onChangeExport: (patch: Partial<ExportOptions>) => void;
  onExport: () => void;
}

const SCALES: (1 | 2 | 4 | 8 | 16)[] = [1, 2, 4, 8, 16];
const TURNTABLE_COUNTS: (4 | 8 | 12 | 16)[] = [4, 8, 12, 16];
const ANIMATION_COUNTS: (4 | 8 | 12 | 16 | 24)[] = [4, 8, 12, 16, 24];

export const ExportBar: React.FC<ExportBarProps> = ({
  settings,
  exportOptions,
  hasAnimations,
  isExporting,
  onChangeExport,
  onExport,
}) => {
  const frameCount =
    exportOptions.mode === 'turntable'
      ? exportOptions.turntableFrames
      : exportOptions.mode === 'animation'
      ? exportOptions.animationFrames
      : 1;
  const outW = settings.pixelWidth * exportOptions.scale * frameCount;
  const outH = settings.pixelHeight * exportOptions.scale;

  return (
    <div className="export-footer">
      <div className="pill-grid">
        <button
          type="button"
          className={`btn ${exportOptions.mode === 'single' ? 'active' : ''}`}
          style={{ flex: 1 }}
          onClick={() => onChangeExport({ mode: 'single' })}
        >
          Single PNG
        </button>
        <button
          type="button"
          className={`btn ${exportOptions.mode === 'turntable' ? 'active' : ''}`}
          style={{ flex: 1 }}
          onClick={() => onChangeExport({ mode: 'turntable' })}
        >
          Turntable
        </button>
        {hasAnimations && (
          <button
            type="button"
            className={`btn ${exportOptions.mode === 'animation' ? 'active' : ''}`}
            style={{ flex: 1 }}
            onClick={() => onChangeExport({ mode: 'animation' })}
          >
            Anim Sheet
          </button>
        )}
      </div>

      {exportOptions.mode === 'turntable' && (
        <div className="control-header">
          <span>Frames</span>
          <div className="pill-grid">
            {TURNTABLE_COUNTS.map((count) => (
              <button
                key={count}
                type="button"
                className={`pill-btn ${exportOptions.turntableFrames === count ? 'active' : ''}`}
                onClick={() => onChangeExport({ turntableFrames: count })}
              >
                {count}
              </button>
            ))}
          </div>
        </div>
      )}

      {exportOptions.mode === 'animation' && (
        <div className="control-header">
          <span>Anim Frames</span>
          <div className="pill-grid">
            {ANIMATION_COUNTS.map((count) => (
              <button
                key={count}
                type="button"
                className={`pill-btn ${exportOptions.animationFrames === count ? 'active' : ''}`}
                onClick={() => onChangeExport({ animationFrames: count })}
              >
                {count}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="control-header">
        <span>Scale</span>
        <div className="pill-grid">
          {SCALES.map((s) => (
            <button
              key={s}
              type="button"
              className={`pill-btn ${exportOptions.scale === s ? 'active' : ''}`}
              onClick={() => onChangeExport({ scale: s })}
            >
              {s}×
            </button>
          ))}
        </div>
      </div>

      <button
        type="button"
        className="btn btn-primary"
        disabled={isExporting}
        onClick={onExport}
        style={{ width: '100%', padding: '9px 12px' }}
      >
        <Download size={15} />
        {isExporting
          ? 'Exporting...'
          : `Export Transparent PNG (${outW}×${outH})`}
      </button>
    </div>
  );
};
