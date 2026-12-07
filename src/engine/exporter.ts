import { ExportOptions } from '../types/pixelator';
import { PixelRenderer } from './PixelRenderer';

function rgbaToCanvas(width: number, height: number, data: Uint8Array): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  const imgData = ctx.createImageData(width, height);
  imgData.data.set(data);
  ctx.putImageData(imgData, 0, 0);
  return canvas;
}

function scaleCanvasNearest(src: HTMLCanvasElement, scale: number): HTMLCanvasElement {
  if (scale === 1) return src;
  const dst = document.createElement('canvas');
  dst.width = src.width * scale;
  dst.height = src.height * scale;
  const ctx = dst.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(src, 0, 0, dst.width, dst.height);
  return dst;
}

function downloadCanvasAsPng(canvas: HTMLCanvasElement, filename: string): Promise<void> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error('Failed to encode PNG'));
        return;
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      resolve();
    }, 'image/png');
  });
}

export async function exportTransparentPng(
  pixelRenderer: PixelRenderer,
  options: ExportOptions,
  baseName = 'pixelator'
): Promise<void> {
  const cleanName = baseName.replace(/\.[^/.]+$/, '').replace(/[^a-zA-Z0-9_-]/g, '_') || 'pixelator';

  if (options.mode === 'single') {
    const { width, height, data } = pixelRenderer.captureRgbaPixels();
    const nativeCanvas = rgbaToCanvas(width, height, data);
    const scaled = scaleCanvasNearest(nativeCanvas, options.scale);
    await downloadCanvasAsPng(
      scaled,
      `${cleanName}_${width}x${height}_${options.scale}x.png`
    );
    return;
  }

  if (options.mode === 'animation') {
    const animState = pixelRenderer.getAnimationState();
    const frames = options.animationFrames;
    const duration = animState.duration || 1;
    const wasPlaying = animState.playing;
    const originalTime = animState.time;

    pixelRenderer.setAnimationPlaying(false);

    const first = pixelRenderer.captureRgbaPixels();
    const frameW = first.width * options.scale;
    const frameH = first.height * options.scale;

    const sheet = document.createElement('canvas');
    sheet.width = frameW * frames;
    sheet.height = frameH;
    const ctx = sheet.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;

    for (let i = 0; i < frames; i++) {
      const t = (i / frames) * duration;
      pixelRenderer.seekAnimation(t);
      const { width, height, data } = pixelRenderer.captureRgbaPixels();
      const nativeCanvas = rgbaToCanvas(width, height, data);
      ctx.drawImage(nativeCanvas, i * frameW, 0, frameW, frameH);
    }

    pixelRenderer.seekAnimation(originalTime);
    pixelRenderer.setAnimationPlaying(wasPlaying);

    await downloadCanvasAsPng(
      sheet,
      `${cleanName}_anim_${frames}frames_${frameW}x${frameH}.png`
    );
    return;
  }

  // Turntable sprite sheet export (rotates entire scene: model + lights + shadows)
  const originalRotY = pixelRenderer.getSceneRotationY();
  const frames = options.turntableFrames;

  const first = pixelRenderer.captureRgbaPixels();
  const frameW = first.width * options.scale;
  const frameH = first.height * options.scale;

  const sheet = document.createElement('canvas');
  sheet.width = frameW * frames;
  sheet.height = frameH;
  const ctx = sheet.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  for (let i = 0; i < frames; i++) {
    pixelRenderer.setSceneRotationY(originalRotY + (i / frames) * Math.PI * 2);
    const { width, height, data } = pixelRenderer.captureRgbaPixels();
    const nativeCanvas = rgbaToCanvas(width, height, data);
    ctx.drawImage(nativeCanvas, i * frameW, 0, frameW, frameH);
  }

  pixelRenderer.setSceneRotationY(originalRotY);

  await downloadCanvasAsPng(
    sheet,
    `${cleanName}_sheet_${frames}frames_${frameW}x${frameH}.png`
  );
}
