import * as THREE from 'three';
import { PixelatorSettings } from '../types/pixelator';
import { createPixelArtMaterial, MAX_PALETTE_SIZE } from './shaders/pixelArtShader';
import { hexToRgbNormalized, PALETTE_PRESETS } from './palettes';

export interface ImagePixelatorOptions {
  pixelWidth: number;
  pixelHeight: number;
  smoothDownsample: boolean;
  chromaKeyEnabled: boolean;
  chromaKeyColor: string;
  chromaKeyTolerance: number;
}

const sourceVertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const sourceFragmentShader = /* glsl */ `
  precision highp float;
  uniform sampler2D tImage;
  uniform bool uChromaEnabled;
  uniform vec3 uChromaColor;
  uniform float uChromaTolerance;
  varying vec2 vUv;

  void main() {
    vec4 tex = texture2D(tImage, vUv);
    if (uChromaEnabled && tex.a > 0.01) {
      float dist = distance(tex.rgb, uChromaColor);
      if (dist <= uChromaTolerance) {
        gl_FragColor = vec4(0.0, 0.0, 0.0, 0.0);
        return;
      }
    }
    gl_FragColor = tex;
  }
`;

export class ImagePixelator {
  public readonly renderer: THREE.WebGLRenderer;
  private readonly srcScene: THREE.Scene;
  private readonly srcCamera: THREE.OrthographicCamera;
  private readonly srcMaterial: THREE.ShaderMaterial;

  private readonly postScene: THREE.Scene;
  private readonly postCamera: THREE.OrthographicCamera;
  private readonly postMaterial: THREE.ShaderMaterial;

  private lowResTarget: THREE.WebGLRenderTarget;
  private postTarget: THREE.WebGLRenderTarget;
  private sourceTexture: THREE.Texture | null = null;
  private width = 128;
  private height = 128;

  constructor(canvas: HTMLCanvasElement, initialWidth = 128, initialHeight = 128) {
    this.width = initialWidth;
    this.height = initialHeight;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: false,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(1);
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.lowResTarget = this.createTarget(this.width, this.height);
    this.postTarget = this.createTarget(this.width, this.height);

    this.srcScene = new THREE.Scene();
    this.srcCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.srcMaterial = new THREE.ShaderMaterial({
      vertexShader: sourceVertexShader,
      fragmentShader: sourceFragmentShader,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        tImage: { value: null },
        uChromaEnabled: { value: false },
        uChromaColor: { value: new THREE.Color('#00ff00') },
        uChromaTolerance: { value: 0.15 },
      },
    });
    this.srcScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.srcMaterial));

    this.postScene = new THREE.Scene();
    this.postCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.postMaterial = createPixelArtMaterial();
    this.postScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.postMaterial));
  }

  private createTarget(w: number, h: number): THREE.WebGLRenderTarget {
    return new THREE.WebGLRenderTarget(w, h, {
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      format: THREE.RGBAFormat,
      type: THREE.UnsignedByteType,
      depthBuffer: false,
      stencilBuffer: false,
    });
  }

  public async loadImageFile(file: File): Promise<{ width: number; height: number }> {
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Failed to decode image file.'));
        el.src = url;
      });

      const tex = new THREE.Texture(img);
      tex.colorSpace = THREE.NoColorSpace;
      tex.needsUpdate = true;

      this.sourceTexture?.dispose();
      this.sourceTexture = tex;
      this.srcMaterial.uniforms.tImage.value = tex;

      return { width: img.naturalWidth, height: img.naturalHeight };
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  public createSampleImage(): { width: number; height: number } {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d')!;

    // Draw a colorful layered orb / gem sample with transparent background
    ctx.clearRect(0, 0, 256, 256);
    const grad = ctx.createRadialGradient(100, 92, 16, 128, 128, 108);
    grad.addColorStop(0, '#fff5e4');
    grad.addColorStop(0.3, '#41a6f6');
    grad.addColorStop(0.75, '#3b5dc9');
    grad.addColorStop(1, '#1a1c2c');

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(128, 128, 104, 0, Math.PI * 2);
    ctx.fill();

    // Rim accent
    ctx.strokeStyle = '#73eff7';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(128, 128, 92, Math.PI * 1.1, Math.PI * 1.6);
    ctx.stroke();

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.NoColorSpace;
    tex.needsUpdate = true;

    this.sourceTexture?.dispose();
    this.sourceTexture = tex;
    this.srcMaterial.uniforms.tImage.value = tex;

    return { width: 256, height: 256 };
  }

  public resizeViewport(displayWidth: number, displayHeight: number): void {
    this.renderer.setSize(
      Math.max(1, Math.floor(displayWidth)),
      Math.max(1, Math.floor(displayHeight)),
      false
    );
  }

  public render(settings: PixelatorSettings, imgOpts: ImagePixelatorOptions): void {
    const w = Math.max(8, Math.min(512, Math.floor(imgOpts.pixelWidth)));
    const h = Math.max(8, Math.min(512, Math.floor(imgOpts.pixelHeight)));

    if (w !== this.width || h !== this.height) {
      this.width = w;
      this.height = h;
      this.lowResTarget.dispose();
      this.postTarget.dispose();
      this.lowResTarget = this.createTarget(w, h);
      this.postTarget = this.createTarget(w, h);
    }

    if (this.sourceTexture) {
      const filter = imgOpts.smoothDownsample ? THREE.LinearFilter : THREE.NearestFilter;
      if (this.sourceTexture.minFilter !== filter || this.sourceTexture.magFilter !== filter) {
        this.sourceTexture.minFilter = filter;
        this.sourceTexture.magFilter = filter;
        this.sourceTexture.needsUpdate = true;
      }
    }

    this.srcMaterial.uniforms.uChromaEnabled.value = imgOpts.chromaKeyEnabled;
    (this.srcMaterial.uniforms.uChromaColor.value as THREE.Color).set(imgOpts.chromaKeyColor);
    this.srcMaterial.uniforms.uChromaTolerance.value = imgOpts.chromaKeyTolerance;

    const u = this.postMaterial.uniforms;
    u.uResolution.value.set(w, h);
    u.uBrightness.value = settings.brightness;
    u.uContrast.value = settings.contrast;
    u.uSaturation.value = settings.saturation;
    u.uShadingSteps.value = settings.shadingSteps;
    u.uDitherMode.value = settings.ditherMode === 'none' ? 0 : settings.ditherMode === 'bayer2x2' ? 1 : 2;
    u.uDitherStrength.value = settings.ditherStrength;
    u.uColorLevels.value = settings.colorLevels;
    u.uOutlineEnabled.value = settings.outlineEnabled;
    (u.uOutlineColor.value as THREE.Color).set(settings.outlineColor);
    u.uAoEnabled.value = false;
    u.uEdgeHighlightEnabled.value = false;

    let activeColors: string[] = [];
    if (settings.paletteId === 'custom') {
      activeColors = settings.customPalette;
    } else if (settings.paletteId !== 'none') {
      const preset = PALETTE_PRESETS.find((p) => p.id === settings.paletteId);
      if (preset) activeColors = preset.colors;
    }
    const count = Math.min(activeColors.length, MAX_PALETTE_SIZE);
    u.uPaletteSize.value = count;
    const paletteUniform = u.uPalette.value as THREE.Vector3[];
    for (let i = 0; i < count; i++) {
      const [cr, cg, cb] = hexToRgbNormalized(activeColors[i]);
      paletteUniform[i].set(cr, cg, cb);
    }

    if (!this.sourceTexture) {
      this.renderer.setRenderTarget(null);
      this.renderer.setClearColor(0x000000, 0);
      this.renderer.clear();
      return;
    }

    // 1. Downsample + chroma key into lowResTarget
    this.renderer.setRenderTarget(this.lowResTarget);
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.clear();
    this.renderer.render(this.srcScene, this.srcCamera);

    // 2. Apply pixel-art shader to screen
    this.postMaterial.uniforms.tDiffuse.value = this.lowResTarget.texture;
    this.renderer.setRenderTarget(null);
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.clear();
    this.renderer.render(this.postScene, this.postCamera);
  }

  public async exportPng(scale: number, baseName: string): Promise<void> {
    if (!this.sourceTexture) return;

    this.renderer.setRenderTarget(this.lowResTarget);
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.clear();
    this.renderer.render(this.srcScene, this.srcCamera);

    this.postMaterial.uniforms.tDiffuse.value = this.lowResTarget.texture;
    this.renderer.setRenderTarget(this.postTarget);
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.clear();
    this.renderer.render(this.postScene, this.postCamera);

    const w = this.width;
    const h = this.height;
    const buffer = new Uint8Array(w * h * 4);
    this.renderer.readRenderTargetPixels(this.postTarget, 0, 0, w, h, buffer);
    this.renderer.setRenderTarget(null);

    const flipped = new Uint8Array(w * h * 4);
    const rowBytes = w * 4;
    for (let y = 0; y < h; y++) {
      const srcOffset = (h - 1 - y) * rowBytes;
      flipped.set(buffer.subarray(srcOffset, srcOffset + rowBytes), y * rowBytes);
    }

    const native = document.createElement('canvas');
    native.width = w;
    native.height = h;
    const nCtx = native.getContext('2d')!;
    const imgData = nCtx.createImageData(w, h);
    imgData.data.set(flipped);
    nCtx.putImageData(imgData, 0, 0);

    const out = document.createElement('canvas');
    out.width = w * scale;
    out.height = h * scale;
    const oCtx = out.getContext('2d')!;
    oCtx.imageSmoothingEnabled = false;
    oCtx.drawImage(native, 0, 0, out.width, out.height);

    const cleanName = baseName.replace(/\.[^/.]+$/, '').replace(/[^a-zA-Z0-9_-]/g, '_') || 'pixel_image';
    await new Promise<void>((resolve, reject) => {
      out.toBlob((blob) => {
        if (!blob) {
          reject(new Error('Failed to encode PNG.'));
          return;
        }
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${cleanName}_${w}x${h}_${scale}x.png`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        resolve();
      }, 'image/png');
    });
  }

  public dispose(): void {
    this.sourceTexture?.dispose();
    this.lowResTarget.dispose();
    this.postTarget.dispose();
    this.srcMaterial.dispose();
    this.postMaterial.dispose();
    this.renderer.dispose();
  }
}
