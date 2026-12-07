import React, { useEffect, useRef, useState } from 'react';
import { Check, RotateCcw, X } from 'lucide-react';
import { Bone2D, SpriteRect } from '../types/rig2d';

export interface PackedSpriteSheet {
  name: string;
  dataUrl: string;
  width: number;
  height: number;
}

interface PackedSpriteModalProps {
  sheet: PackedSpriteSheet;
  bones: Bone2D[];
  selectedBoneId: string;
  onSelectBone: (boneId: string) => void;
  onAssignRect: (boneId: string, rect: SpriteRect) => void;
  onClose: () => void;
}

export const PackedSpriteModal: React.FC<PackedSpriteModalProps> = ({
  sheet,
  bones,
  selectedBoneId,
  onSelectBone,
  onAssignRect,
  onClose,
}) => {
  const activeBone = bones.find((b) => b.id === selectedBoneId) ?? bones[0];
  const initialRect: SpriteRect = activeBone?.sprite?.srcRect ?? {
    x: 0,
    y: 0,
    w: Math.min(32, sheet.width),
    h: Math.min(32, sheet.height),
  };

  const [rect, setRect] = useState<SpriteRect>(initialRect);
  const [zoom, setZoom] = useState<number>(() => {
    if (sheet.width <= 128 && sheet.height <= 128) return 3;
    if (sheet.width <= 256 && sheet.height <= 256) return 2;
    return 1;
  });
  const [pan, setPan] = useState({ x: 0, y: 0 });

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const imgContainerRef = useRef<HTMLDivElement | null>(null);
  const dragModeRef = useRef<
    | { kind: 'select'; startX: number; startY: number }
    | { kind: 'pan'; startClientX: number; startClientY: number; startPanX: number; startPanY: number }
    | null
  >(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const b = bones.find((item) => item.id === selectedBoneId);
    if (b?.sprite?.srcRect) {
      setRect(b.sprite.srcRect);
    }
  }, [selectedBoneId, bones]);

  useEffect(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const img = new Image();
    img.onload = () => {
      canvas.width = Math.max(1, rect.w);
      canvas.height = Math.max(1, rect.h);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(
        img,
        rect.x,
        rect.y,
        Math.max(1, rect.w),
        Math.max(1, rect.h),
        0,
        0,
        canvas.width,
        canvas.height
      );
    };
    img.src = sheet.dataUrl;
  }, [sheet.dataUrl, rect]);

  const toSheetCoords = (clientX: number, clientY: number) => {
    const el = imgContainerRef.current;
    if (!el) return { x: 0, y: 0 };
    const bounds = el.getBoundingClientRect();
    const x = Math.max(0, Math.min(sheet.width, Math.floor((clientX - bounds.left) / zoom)));
    const y = Math.max(0, Math.min(sheet.height, Math.floor((clientY - bounds.top) / zoom)));
    return { x, y };
  };

  useEffect(() => {
    const handleMove = (e: PointerEvent) => {
      const drag = dragModeRef.current;
      if (!drag) return;
      if (drag.kind === 'pan') {
        setPan({
          x: drag.startPanX + (e.clientX - drag.startClientX),
          y: drag.startPanY + (e.clientY - drag.startClientY),
        });
      } else {
        const cur = toSheetCoords(e.clientX, e.clientY);
        const x = Math.min(drag.startX, cur.x);
        const y = Math.min(drag.startY, cur.y);
        const w = Math.max(1, Math.abs(cur.x - drag.startX));
        const h = Math.max(1, Math.abs(cur.y - drag.startY));
        setRect({ x, y, w, h });
      }
    };
    const handleUp = () => {
      dragModeRef.current = null;
    };
    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
    };
  });

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const vp = viewportRef.current;
    if (!vp) return;
    const factor = e.deltaY < 0 ? 1.2 : 1 / 1.2;
    const nextZoom = Math.max(0.5, Math.min(12, Math.round(zoom * factor * 100) / 100));
    if (nextZoom === zoom) return;

    // Zoom around mouse cursor
    const vpRect = vp.getBoundingClientRect();
    const cx = e.clientX - vpRect.left - vpRect.width / 2;
    const cy = e.clientY - vpRect.top - vpRect.height / 2;
    const ratio = nextZoom / zoom;
    setPan((p) => ({
      x: cx - (cx - p.x) * ratio,
      y: cy - (cy - p.y) * ratio,
    }));
    setZoom(nextZoom);
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(6, 8, 12, 0.78)',
        zIndex: 100,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 24,
      }}
      onClick={onClose}
    >
      <div
        style={{
          background: 'var(--bg-panel)',
          border: '1px solid var(--border)',
          borderRadius: 10,
          width: 'min(960px, 95vw)',
          height: 'min(680px, 90vh)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          boxShadow: '0 24px 60px rgba(0,0,0,0.65)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '10px 14px',
            borderBottom: '1px solid var(--border)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <strong style={{ fontSize: 13 }}>Packed Sprite Region Picker</strong>
            <span className="control-value">
              {sheet.name} ({sheet.width}×{sheet.height}) • {zoom.toFixed(1)}×
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <div className="pill-grid">
              {[1, 2, 4, 8].map((z) => (
                <button
                  key={z}
                  type="button"
                  className={`pill-btn ${Math.abs(zoom - z) < 0.05 ? 'active' : ''}`}
                  onClick={() => setZoom(z)}
                >
                  {z}×
                </button>
              ))}
            </div>
            <button
              type="button"
              className="btn"
              title="Reset view"
              onClick={() => {
                setPan({ x: 0, y: 0 });
                setZoom(2);
              }}
              style={{ padding: '4px 8px' }}
            >
              <RotateCcw size={13} />
            </button>
            <button type="button" className="btn" onClick={onClose} style={{ padding: '4px 8px' }}>
              <X size={14} />
            </button>
          </div>
        </div>

        {/* Body */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 250px', minHeight: 0, flex: 1 }}>
          {/* Interactive Pan/Zoom Viewport */}
          <div
            ref={viewportRef}
            onWheel={handleWheel}
            onContextMenu={(e) => e.preventDefault()}
            onPointerDown={(e) => {
              if (e.button === 1 || e.button === 2) {
                e.preventDefault();
                dragModeRef.current = {
                  kind: 'pan',
                  startClientX: e.clientX,
                  startClientY: e.clientY,
                  startPanX: pan.x,
                  startPanY: pan.y,
                };
              }
            }}
            style={{
              position: 'relative',
              overflow: 'hidden',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              background: '#0a0c10',
              cursor: 'grab',
            }}
          >
            <div
              ref={imgContainerRef}
              className="checkerboard-bg"
              style={{
                position: 'relative',
                width: sheet.width * zoom,
                height: sheet.height * zoom,
                transform: `translate(${pan.x}px, ${pan.y}px)`,
                border: '1px solid var(--border)',
                cursor: 'crosshair',
                userSelect: 'none',
                flexShrink: 0,
              }}
              onPointerDown={(e) => {
                if (e.button === 1 || e.button === 2) return;
                e.stopPropagation();
                const pt = toSheetCoords(e.clientX, e.clientY);
                dragModeRef.current = { kind: 'select', startX: pt.x, startY: pt.y };
                setRect({ x: pt.x, y: pt.y, w: 1, h: 1 });
              }}
            >
              <img
                src={sheet.dataUrl}
                alt={sheet.name}
                draggable={false}
                style={{
                  width: sheet.width * zoom,
                  height: sheet.height * zoom,
                  imageRendering: 'pixelated',
                  display: 'block',
                  pointerEvents: 'none',
                }}
              />

              {/* Existing bone rects */}
              {bones.map((b) =>
                b.sprite?.srcRect && b.id !== selectedBoneId ? (
                  <div
                    key={b.id}
                    style={{
                      position: 'absolute',
                      left: b.sprite.srcRect.x * zoom,
                      top: b.sprite.srcRect.y * zoom,
                      width: b.sprite.srcRect.w * zoom,
                      height: b.sprite.srcRect.h * zoom,
                      border: '1px dashed rgba(255,255,255,0.35)',
                      pointerEvents: 'none',
                    }}
                  />
                ) : null
              )}

              {/* Active Selection Rect */}
              <div
                style={{
                  position: 'absolute',
                  left: rect.x * zoom,
                  top: rect.y * zoom,
                  width: rect.w * zoom,
                  height: rect.h * zoom,
                  border: '2px solid #41a6f6',
                  background: 'rgba(65, 166, 246, 0.18)',
                  pointerEvents: 'none',
                }}
              />
            </div>

            <div className="viewport-hint">
              Left-drag: select rect • Wheel: zoom • Middle/Right-drag: pan
            </div>
          </div>

          {/* Right Controls */}
          <div
            style={{
              padding: 12,
              borderLeft: '1px solid var(--border)',
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
              overflowY: 'auto',
            }}
          >
            <div className="control-row">
              <span className="control-header">Target Bone</span>
              <select
                value={selectedBoneId}
                onChange={(e) => onSelectBone(e.target.value)}
              >
                {bones.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid-2">
              <div className="control-row">
                <span className="control-header">X</span>
                <input
                  type="number"
                  min={0}
                  max={sheet.width - 1}
                  value={rect.x}
                  onChange={(e) =>
                    setRect((r) => ({ ...r, x: Math.max(0, Number(e.target.value) || 0) }))
                  }
                />
              </div>
              <div className="control-row">
                <span className="control-header">Y</span>
                <input
                  type="number"
                  min={0}
                  max={sheet.height - 1}
                  value={rect.y}
                  onChange={(e) =>
                    setRect((r) => ({ ...r, y: Math.max(0, Number(e.target.value) || 0) }))
                  }
                />
              </div>
            </div>

            <div className="grid-2">
              <div className="control-row">
                <span className="control-header">Width</span>
                <input
                  type="number"
                  min={1}
                  max={sheet.width}
                  value={rect.w}
                  onChange={(e) =>
                    setRect((r) => ({ ...r, w: Math.max(1, Number(e.target.value) || 1) }))
                  }
                />
              </div>
              <div className="control-row">
                <span className="control-header">Height</span>
                <input
                  type="number"
                  min={1}
                  max={sheet.height}
                  value={rect.h}
                  onChange={(e) =>
                    setRect((r) => ({ ...r, h: Math.max(1, Number(e.target.value) || 1) }))
                  }
                />
              </div>
            </div>

            <div className="control-row">
              <span className="control-header">Preview ({rect.w}×{rect.h})</span>
              <div
                className="checkerboard-bg"
                style={{
                  height: 110,
                  borderRadius: 6,
                  border: '1px solid var(--border)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  overflow: 'hidden',
                }}
              >
                <canvas
                  ref={previewCanvasRef}
                  style={{
                    maxWidth: '90%',
                    maxHeight: '90%',
                    imageRendering: 'pixelated',
                  }}
                />
              </div>
            </div>

            <button
              type="button"
              className="btn btn-primary"
              style={{ width: '100%', padding: '8px 10px' }}
              onClick={() => onAssignRect(selectedBoneId, rect)}
            >
              <Check size={14} />
              Assign Rect to {activeBone?.name}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
