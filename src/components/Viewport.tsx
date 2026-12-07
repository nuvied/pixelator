import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Upload } from 'lucide-react';
import { PixelatorSettings } from '../types/pixelator';

interface ViewportProps {
  settings: PixelatorSettings;
  onCanvasReady: (canvas: HTMLCanvasElement) => void;
  onViewportResize: (width: number, height: number) => void;
  onDropFile: (file: File) => void;
}

export const Viewport: React.FC<ViewportProps> = ({
  settings,
  onCanvasReady,
  onViewportResize,
  onDropFile,
}) => {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [frameSize, setFrameSize] = useState({ width: 512, height: 512 });
  const [isDragging, setIsDragging] = useState(false);

  useEffect(() => {
    if (canvasRef.current) {
      onCanvasReady(canvasRef.current);
    }
  }, [onCanvasReady]);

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
      const targetAspect = settings.pixelWidth / settings.pixelHeight;

      let w = availW;
      let h = w / targetAspect;
      if (h > availH) {
        h = availH;
        w = h * targetAspect;
      }

      const roundedW = Math.floor(w);
      const roundedH = Math.floor(h);
      setFrameSize((prev) =>
        prev.width === roundedW && prev.height === roundedH
          ? prev
          : { width: roundedW, height: roundedH }
      );
      onViewportResize(roundedW, roundedH);
    };

    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(stage);
    return () => observer.disconnect();
  }, [settings.pixelWidth, settings.pixelHeight, onViewportResize]);

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      onDropFile(file);
    }
  };

  return (
    <div
      ref={stageRef}
      className="viewport-stage"
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <div
        className={`canvas-frame ${settings.checkerboardPreview ? 'checkerboard-bg' : ''}`}
        style={{
          width: frameSize.width,
          height: frameSize.height,
          backgroundColor: settings.checkerboardPreview ? undefined : settings.previewBgColor,
        }}
      >
        <canvas ref={canvasRef} className="pixel-canvas" />
      </div>

      {isDragging && (
        <div className="drop-overlay">
          <Upload size={28} />
          <span>Drop 3D Model (.glb, .gltf, .obj, .fbx, .stl)</span>
        </div>
      )}

      <div className="viewport-hint">
        Drag to orbit • Right-drag to pan • Scroll to zoom • Drop .glb/.obj/.fbx/.stl
      </div>
    </div>
  );
};
