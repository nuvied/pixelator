import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Download, Image as ImageIcon, Upload } from 'lucide-react';
import { PixelatorSettings } from '../types/pixelator';
import { ImagePixelator, ImagePixelatorOptions } from '../engine/ImagePixelator';
import { CollapsibleSection } from './CollapsibleSection';
import { PaletteSection } from './PaletteSection';

interface ImagePixelatorViewProps {
  settings: PixelatorSettings;
  onChangeSettings: (patch: Partial<PixelatorSettings>) => void;
}

const RESOLUTION_PRESETS = [32, 48, 64, 96, 128, 192, 256];
const SCALES: (1 | 2 | 4 | 8 | 16)[] = [1, 2, 4, 8, 16];

export const ImagePixelatorView: React.FC<ImagePixelatorViewProps> = ({
  settings,
  onChangeSettings,
}) => {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const engineRef = useRef<ImagePixelator | null>(null);

  const [imageName, setImageName] = useState('Sample Orb');
  const [naturalSize, setNaturalSize] = useState({ width: 256, height: 256 });
  const [lockAspect, setLockAspect] = useState(true);
  const [imgOpts, setImgOpts] = useState<ImagePixelatorOptions>({
    pixelWidth: 96,
    pixelHeight: 96,
    smoothDownsample: true,
    chromaKeyEnabled: false,
    chromaKeyColor: '#00ff00',
    chromaKeyTolerance: 0.18,
  });
  const [exportScale, setExportScale] = useState<1 | 2 | 4 | 8 | 16>(4);
  const [frameSize, setFrameSize] = useState({ width: 512, height: 512 });
  const [isDragging, setIsDragging] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const engine = new ImagePixelator(canvas, imgOpts.pixelWidth, imgOpts.pixelHeight);
    const size = engine.createSampleImage();
    setNaturalSize(size);
    engineRef.current = engine;
    engine.render(settings, imgOpts);

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    engineRef.current?.render(settings, imgOpts);
  }, [settings, imgOpts]);

  const latestRenderRef = useRef(() => {});
  latestRenderRef.current = () => {
    engineRef.current?.render(settings, imgOpts);
  };

  useLayoutEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;

    const updateSize = () => {
      const cw = stage.clientWidth;
      const ch = stage.clientHeight;
      if (cw < 10 || ch < 10) return;
      const pad = 48;
      const availW = Math.max(120, cw - pad);
      const availH = Math.max(120, ch - pad);
      const targetAspect = imgOpts.pixelWidth / Math.max(1, imgOpts.pixelHeight);

      let w = availW;
      let h = w / targetAspect;
      if (h > availH) {
        h = availH;
        w = h * targetAspect;
      }

      const rw = Math.floor(w);
      const rh = Math.floor(h);
      setFrameSize((prev) =>
        prev.width === rw && prev.height === rh ? prev : { width: rw, height: rh }
      );
      engineRef.current?.resizeViewport(rw, rh);
      latestRenderRef.current();
    };

    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(stage);
    return () => observer.disconnect();
  }, [imgOpts.pixelWidth, imgOpts.pixelHeight]);

  const handleLoadImage = useCallback(
    async (file: File) => {
      if (!engineRef.current) return;
      setErrorMsg(null);
      try {
        const size = await engineRef.current.loadImageFile(file);
        setNaturalSize(size);
        setImageName(file.name);
        if (lockAspect && size.width > 0 && size.height > 0) {
          const nextH = Math.max(
            8,
            Math.min(512, Math.round((imgOpts.pixelWidth * size.height) / size.width))
          );
          setImgOpts((prev) => ({ ...prev, pixelHeight: nextH }));
        }
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Failed to load image.');
      }
    },
    [lockAspect, imgOpts.pixelWidth]
  );

  const handleSetWidth = (w: number) => {
    const clampedW = Math.max(8, Math.min(512, w));
    if (lockAspect && naturalSize.width > 0) {
      const nextH = Math.max(
        8,
        Math.min(512, Math.round((clampedW * naturalSize.height) / naturalSize.width))
      );
      setImgOpts((prev) => ({ ...prev, pixelWidth: clampedW, pixelHeight: nextH }));
    } else {
      setImgOpts((prev) => ({ ...prev, pixelWidth: clampedW }));
    }
  };

  const handleExport = async () => {
    if (!engineRef.current || isExporting) return;
    setIsExporting(true);
    try {
      await engineRef.current.exportPng(exportScale, imageName);
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <>
      <div className="viewport-column">
        {errorMsg && <div className="error-banner">{errorMsg}</div>}
        <div
          ref={stageRef}
          className="viewport-stage"
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={(e) => {
            e.preventDefault();
            setIsDragging(false);
          }}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            const file = e.dataTransfer.files?.[0];
            if (file) handleLoadImage(file);
          }}
        >
          <div
            className={`canvas-frame ${settings.checkerboardPreview ? 'checkerboard-bg' : ''}`}
            style={{
              width: frameSize.width,
              height: frameSize.height,
              backgroundColor: settings.checkerboardPreview ? undefined : settings.previewBgColor,
            }}
          >
            <canvas ref={canvasRef} className="pixel-canvas" style={{ cursor: 'default' }} />
          </div>

          {isDragging && (
            <div className="drop-overlay">
              <Upload size={28} />
              <span>Drop Image (.png, .jpg, .webp, .bmp)</span>
            </div>
          )}

          <div className="viewport-hint">
            Drop an image anywhere • {naturalSize.width}×{naturalSize.height} → {imgOpts.pixelWidth}×
            {imgOpts.pixelHeight} px
          </div>
        </div>
      </div>

      <aside className="sidebar">
        <div className="sidebar-scroll">
          {/* Image Source */}
          <CollapsibleSection
            title="Source Image"
            right={<span className="control-value">{imageName}</span>}
          >

            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif,image/bmp"
              style={{ display: 'none' }}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleLoadImage(file);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              className="btn"
              onClick={() => fileInputRef.current?.click()}
            >
              <ImageIcon size={14} />
              Load Image (.png, .jpg, .webp)
            </button>

            <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
              <input
                type="checkbox"
                checked={imgOpts.smoothDownsample}
                onChange={(e) =>
                  setImgOpts((prev) => ({ ...prev, smoothDownsample: e.target.checked }))
                }
              />
              Smooth downsample before quantize
            </label>
          </CollapsibleSection>

          {/* Pixel Resolution */}
          <CollapsibleSection
            title="Pixel Resolution"
            right={
              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 4,
                  fontSize: 11,
                  textTransform: 'none',
                  fontWeight: 500,
                }}
              >
                <input
                  type="checkbox"
                  checked={lockAspect}
                  onChange={(e) => {
                    const lock = e.target.checked;
                    setLockAspect(lock);
                    if (lock && naturalSize.width > 0) {
                      const nextH = Math.max(
                        8,
                        Math.min(
                          512,
                          Math.round((imgOpts.pixelWidth * naturalSize.height) / naturalSize.width)
                        )
                      );
                      setImgOpts((prev) => ({ ...prev, pixelHeight: nextH }));
                    }
                  }}
                />
                Keep Aspect
              </label>
            }
          >

            <div className="pill-grid">
              {RESOLUTION_PRESETS.map((size) => (
                <button
                  key={size}
                  type="button"
                  className={`pill-btn ${imgOpts.pixelWidth === size ? 'active' : ''}`}
                  onClick={() => handleSetWidth(size)}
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
                  min={8}
                  max={512}
                  value={imgOpts.pixelWidth}
                  onChange={(e) => handleSetWidth(Number(e.target.value) || 16)}
                />
              </div>
              <div className="control-row">
                <span className="control-header">Height</span>
                <input
                  type="number"
                  min={8}
                  max={512}
                  disabled={lockAspect}
                  value={imgOpts.pixelHeight}
                  onChange={(e) => {
                    const v = Math.max(8, Math.min(512, Number(e.target.value) || 16));
                    setImgOpts((prev) => ({ ...prev, pixelHeight: v }));
                  }}
                />
              </div>
            </div>
          </CollapsibleSection>

          {/* Palette & Dithering */}
          <PaletteSection settings={settings} onChange={onChangeSettings} />

          {/* Color, Outlines & Background Removal */}
          <CollapsibleSection title="Style & Background">

            <div className="control-row">
              <div className="control-header">
                <span>Posterize Bands</span>
                <span className="control-value">
                  {settings.shadingSteps <= 1 ? 'Off' : `${settings.shadingSteps} bands`}
                </span>
              </div>
              <input
                type="range"
                min={1}
                max={12}
                step={1}
                value={settings.shadingSteps}
                onChange={(e) => onChangeSettings({ shadingSteps: Number(e.target.value) })}
              />
            </div>

            <div className="control-header">
              <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <input
                  type="checkbox"
                  checked={settings.outlineEnabled}
                  onChange={(e) => onChangeSettings({ outlineEnabled: e.target.checked })}
                />
                1px Silhouette Outline
              </label>
              <input
                type="color"
                value={settings.outlineColor}
                disabled={!settings.outlineEnabled}
                onChange={(e) => onChangeSettings({ outlineColor: e.target.value })}
              />
            </div>

            <div
              className="control-header"
              style={{ paddingTop: 4, borderTop: '1px solid var(--border)' }}
            >
              <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <input
                  type="checkbox"
                  checked={imgOpts.chromaKeyEnabled}
                  onChange={(e) =>
                    setImgOpts((prev) => ({ ...prev, chromaKeyEnabled: e.target.checked }))
                  }
                />
                Remove BG Color
              </label>
              <input
                type="color"
                value={imgOpts.chromaKeyColor}
                disabled={!imgOpts.chromaKeyEnabled}
                onChange={(e) =>
                  setImgOpts((prev) => ({ ...prev, chromaKeyColor: e.target.value }))
                }
              />
            </div>

            {imgOpts.chromaKeyEnabled && (
              <div className="control-row">
                <div className="control-header">
                  <span>BG Tolerance</span>
                  <span className="control-value">
                    {Math.round(imgOpts.chromaKeyTolerance * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0.02}
                  max={0.6}
                  step={0.02}
                  value={imgOpts.chromaKeyTolerance}
                  onChange={(e) =>
                    setImgOpts((prev) => ({
                      ...prev,
                      chromaKeyTolerance: Number(e.target.value),
                    }))
                  }
                />
              </div>
            )}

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
                onChange={(e) => onChangeSettings({ brightness: Number(e.target.value) })}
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
                onChange={(e) => onChangeSettings({ contrast: Number(e.target.value) })}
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
                onChange={(e) => onChangeSettings({ saturation: Number(e.target.value) })}
              />
            </div>
          </CollapsibleSection>
        </div>

        {/* Export Footer */}
        <div className="export-footer">
          <div className="control-header">
            <span>Scale</span>
            <div className="pill-grid">
              {SCALES.map((s) => (
                <button
                  key={s}
                  type="button"
                  className={`pill-btn ${exportScale === s ? 'active' : ''}`}
                  onClick={() => setExportScale(s)}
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
            onClick={handleExport}
            style={{ width: '100%', padding: '9px 12px' }}
          >
            <Download size={15} />
            {isExporting
              ? 'Exporting...'
              : `Export Transparent PNG (${imgOpts.pixelWidth * exportScale}×${
                  imgOpts.pixelHeight * exportScale
                })`}
          </button>
        </div>
      </aside>
    </>
  );
};
