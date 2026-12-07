import * as THREE from 'three';
import {
  AnimationClip2D,
  Bone2D,
  BonePose2D,
  WorldBoneTransform,
} from '../types/rig2d';
import { PixelatorSettings } from '../types/pixelator';
import { createPixelArtMaterial, MAX_PALETTE_SIZE } from './shaders/pixelArtShader';
import { hexToRgbNormalized, PALETTE_PRESETS } from './palettes';

export const DESIGN_SPACE_SIZE = 128;

function lerpAngleDeg(a: number, b: number, t: number): number {
  const diff = ((((b - a) % 360) + 540) % 360) - 180;
  return a + diff * t;
}

export function getQuantizedClipTime(
  rawTime: number,
  duration: number,
  quantizeFrames: number
): number {
  if (duration <= 0) return 0;
  const wrapped = ((rawTime % duration) + duration) % duration;
  if (quantizeFrames < 2) return wrapped;
  const step = Math.min(
    quantizeFrames - 1,
    Math.floor((wrapped / duration) * quantizeFrames)
  );
  return (step / quantizeFrames) * duration;
}

export function sampleClipPose(
  clip: AnimationClip2D,
  bones: Bone2D[],
  time: number,
  quantizeFrames = 0
): Record<string, BonePose2D> {
  const base: Record<string, BonePose2D> = {};
  for (const b of bones) {
    base[b.id] = { x: b.x, y: b.y, angle: b.angle };
  }

  if (clip.keyframes.length === 0) return base;

  const sorted = [...clip.keyframes].sort((a, b) => a.time - b.time);
  const t = getQuantizedClipTime(time, clip.duration, quantizeFrames);

  if (sorted.length === 1) {
    const kf = sorted[0];
    for (const b of bones) {
      if (kf.poses[b.id]) base[b.id] = { ...kf.poses[b.id] };
    }
    return base;
  }

  let prev = sorted[sorted.length - 1];
  let next = sorted[0];
  let span = clip.duration - prev.time + next.time;
  let localT = t >= prev.time ? t - prev.time : clip.duration - prev.time + t;

  for (let i = 0; i < sorted.length - 1; i++) {
    if (t >= sorted[i].time && t <= sorted[i + 1].time) {
      prev = sorted[i];
      next = sorted[i + 1];
      span = next.time - prev.time;
      localT = t - prev.time;
      break;
    }
  }

  const alpha = span > 0.0001 ? Math.max(0, Math.min(1, localT / span)) : 0;

  for (const b of bones) {
    const pA = prev.poses[b.id] ?? base[b.id];
    const pB = next.poses[b.id] ?? base[b.id];
    base[b.id] = {
      x: pA.x + (pB.x - pA.x) * alpha,
      y: pA.y + (pB.y - pA.y) * alpha,
      angle: lerpAngleDeg(pA.angle, pB.angle, alpha),
    };
  }

  return base;
}

export function computeWorldTransforms(
  bones: Bone2D[],
  poseOverride?: Record<string, BonePose2D>
): Map<string, WorldBoneTransform> {
  const map = new Map<string, WorldBoneTransform>();
  const remaining = [...bones];
  let guard = bones.length * bones.length + 10;

  while (remaining.length > 0 && guard-- > 0) {
    const bone = remaining.shift()!;
    const pose = poseOverride?.[bone.id];
    const lx = pose ? pose.x : bone.x;
    const ly = pose ? pose.y : bone.y;
    const lAngleDeg = pose ? pose.angle : bone.angle;

    if (bone.parentId === null) {
      const rad = THREE.MathUtils.degToRad(lAngleDeg);
      const tipX = lx + Math.cos(rad) * bone.length;
      const tipY = ly + Math.sin(rad) * bone.length;
      map.set(bone.id, { bone, wx: lx, wy: ly, worldAngle: rad, tipX, tipY });
    } else {
      const parent = map.get(bone.parentId);
      if (!parent) {
        // Parent not computed yet (if order is out-of-sync), requeue
        if (bones.some((b) => b.id === bone.parentId)) {
          remaining.push(bone);
          continue;
        }
        // Fallback as root
        const rad = THREE.MathUtils.degToRad(lAngleDeg);
        map.set(bone.id, {
          bone,
          wx: lx,
          wy: ly,
          worldAngle: rad,
          tipX: lx + Math.cos(rad) * bone.length,
          tipY: ly + Math.sin(rad) * bone.length,
        });
      } else {
        const cosP = Math.cos(parent.worldAngle);
        const sinP = Math.sin(parent.worldAngle);
        const wx = parent.tipX + lx * cosP - ly * sinP;
        const wy = parent.tipY + lx * sinP + ly * cosP;
        const rad = parent.worldAngle + THREE.MathUtils.degToRad(lAngleDeg);
        const tipX = wx + Math.cos(rad) * bone.length;
        const tipY = wy + Math.sin(rad) * bone.length;
        map.set(bone.id, { bone, wx, wy, worldAngle: rad, tipX, tipY });
      }
    }
  }

  return map;
}

function makeCapsuleSprite(
  w: number,
  h: number,
  fill: string,
  accent?: string
): string {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.roundRect(1, 1, w - 2, h - 2, Math.min(w, h) * 0.35);
  ctx.fill();
  if (accent) {
    ctx.fillStyle = accent;
    ctx.fillRect(Math.floor(w * 0.2), Math.floor(h * 0.25), Math.floor(w * 0.6), Math.max(3, Math.floor(h * 0.2)));
  }
  return c.toDataURL('image/png');
}

function makeHeadSprite(): string {
  const c = document.createElement('canvas');
  c.width = 28;
  c.height = 26;
  const ctx = c.getContext('2d')!;
  // Helmet
  ctx.fillStyle = '#41a6f6';
  ctx.beginPath();
  ctx.roundRect(1, 1, 26, 24, 6);
  ctx.fill();
  // Visor
  ctx.fillStyle = '#73eff7';
  ctx.fillRect(10, 8, 14, 7);
  // Highlight
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(12, 9, 5, 2);
  return c.toDataURL('image/png');
}

function makeSwordSprite(): string {
  const c = document.createElement('canvas');
  c.width = 14;
  c.height = 36;
  const ctx = c.getContext('2d')!;
  // Blade shadow
  ctx.fillStyle = '#94b0c2';
  ctx.fillRect(5, 4, 4, 21);
  // Blade highlight
  ctx.fillStyle = '#f4f4f4';
  ctx.fillRect(5, 4, 2, 21);
  // Tip
  ctx.beginPath();
  ctx.moveTo(7, 0);
  ctx.lineTo(9, 4);
  ctx.lineTo(5, 4);
  ctx.closePath();
  ctx.fillStyle = '#f4f4f4';
  ctx.fill();
  // Crossguard
  ctx.fillStyle = '#ffcd75';
  ctx.fillRect(2, 25, 10, 3);
  // Grip
  ctx.fillStyle = '#733e39';
  ctx.fillRect(6, 28, 2, 5);
  // Pommel
  ctx.fillStyle = '#ffcd75';
  ctx.fillRect(5, 33, 4, 3);
  return c.toDataURL('image/png');
}

export function createStarterCharacterRig(): {
  bones: Bone2D[];
  clips: AnimationClip2D[];
} {
  const torsoImg = makeCapsuleSprite(22, 28, '#3b5dc9', '#ef7d57');
  const headImg = makeHeadSprite();
  const upperArmImg = makeCapsuleSprite(10, 18, '#566c86');
  const forearmImg = makeCapsuleSprite(9, 16, '#ef7d57');
  const thighImg = makeCapsuleSprite(11, 18, '#333c57');
  const shinImg = makeCapsuleSprite(10, 18, '#94b0c2', '#ef7d57');
  const swordImg = makeSwordSprite();

  const bones: Bone2D[] = [
    {
      id: 'hip',
      name: 'Hip (Root)',
      parentId: null,
      x: 0,
      y: 4,
      angle: -90,
      length: 6,
      color: '#ffcd75',
      sprite: null,
    },
    {
      id: 'torso',
      name: 'Torso',
      parentId: 'hip',
      x: 0,
      y: 0,
      angle: 0,
      length: 22,
      color: '#41a6f6',
      sprite: {
        name: 'Torso',
        dataUrl: torsoImg,
        offsetX: 11,
        offsetY: 0,
        scale: 1,
        zIndex: 5,
        rotationOffset: 90,
      },
    },
    {
      id: 'head',
      name: 'Head',
      parentId: 'torso',
      x: 2,
      y: 0,
      angle: 0,
      length: 18,
      color: '#73eff7',
      sprite: {
        name: 'Head',
        dataUrl: headImg,
        offsetX: 10,
        offsetY: 0,
        scale: 1,
        zIndex: 7,
        rotationOffset: 90,
      },
    },
    {
      id: 'arm_l',
      name: 'Back Arm',
      parentId: 'torso',
      x: -3,
      y: 0,
      angle: 165,
      length: 14,
      color: '#a7f070',
      sprite: {
        name: 'Upper Arm',
        dataUrl: upperArmImg,
        offsetX: 7,
        offsetY: 0,
        scale: 1,
        zIndex: 1,
        rotationOffset: 90,
      },
    },
    {
      id: 'forearm_l',
      name: 'Back Forearm',
      parentId: 'arm_l',
      x: 0,
      y: 0,
      angle: -25,
      length: 13,
      color: '#a7f070',
      sprite: {
        name: 'Forearm',
        dataUrl: forearmImg,
        offsetX: 6,
        offsetY: 0,
        scale: 1,
        zIndex: 2,
        rotationOffset: 90,
      },
    },
    {
      id: 'arm_r',
      name: 'Front Arm',
      parentId: 'torso',
      x: -3,
      y: 0,
      angle: 195,
      length: 14,
      color: '#ef7d57',
      sprite: {
        name: 'Upper Arm',
        dataUrl: upperArmImg,
        offsetX: 7,
        offsetY: 0,
        scale: 1,
        zIndex: 8,
        rotationOffset: 90,
      },
    },
    {
      id: 'forearm_r',
      name: 'Front Forearm',
      parentId: 'arm_r',
      x: 0,
      y: 0,
      angle: -25,
      length: 13,
      color: '#ef7d57',
      sprite: {
        name: 'Forearm',
        dataUrl: forearmImg,
        offsetX: 6,
        offsetY: 0,
        scale: 1,
        zIndex: 9,
        rotationOffset: 90,
      },
    },
    {
      id: 'sword',
      name: 'Sword',
      parentId: 'forearm_r',
      x: 0,
      y: 0,
      angle: -65,
      length: 26,
      color: '#f4f4f4',
      sprite: {
        name: 'Sword',
        dataUrl: swordImg,
        offsetX: 13,
        offsetY: 0,
        scale: 1,
        zIndex: 10,
        rotationOffset: 90,
      },
    },
    {
      id: 'thigh_l',
      name: 'Back Thigh',
      parentId: 'hip',
      x: -4,
      y: 0,
      angle: 170,
      length: 15,
      color: '#b13e53',
      sprite: {
        name: 'Thigh',
        dataUrl: thighImg,
        offsetX: 7,
        offsetY: 0,
        scale: 1,
        zIndex: 3,
        rotationOffset: 90,
      },
    },
    {
      id: 'shin_l',
      name: 'Back Shin',
      parentId: 'thigh_l',
      x: 0,
      y: 0,
      angle: 15,
      length: 15,
      color: '#b13e53',
      sprite: {
        name: 'Shin',
        dataUrl: shinImg,
        offsetX: 7,
        offsetY: 0,
        scale: 1,
        zIndex: 3,
        rotationOffset: 90,
      },
    },
    {
      id: 'thigh_r',
      name: 'Front Thigh',
      parentId: 'hip',
      x: -4,
      y: 0,
      angle: 190,
      length: 15,
      color: '#ffcd75',
      sprite: {
        name: 'Thigh',
        dataUrl: thighImg,
        offsetX: 7,
        offsetY: 0,
        scale: 1,
        zIndex: 6,
        rotationOffset: 90,
      },
    },
    {
      id: 'shin_r',
      name: 'Front Shin',
      parentId: 'thigh_r',
      x: 0,
      y: 0,
      angle: 15,
      length: 15,
      color: '#ffcd75',
      sprite: {
        name: 'Shin',
        dataUrl: shinImg,
        offsetX: 7,
        offsetY: 0,
        scale: 1,
        zIndex: 6,
        rotationOffset: 90,
      },
    },
  ];

  const clips: AnimationClip2D[] = [
    {
      id: 'walk',
      name: 'Walk Cycle',
      duration: 0.8,
      keyframes: [
        {
          id: 'w1',
          time: 0.0,
          poses: {
            hip: { x: 0, y: 4, angle: -90 },
            torso: { x: 0, y: 0, angle: 6 },
            head: { x: 2, y: 0, angle: -4 },
            arm_l: { x: -3, y: 0, angle: 148 },
            forearm_l: { x: 0, y: 0, angle: -30 },
            arm_r: { x: -3, y: 0, angle: 212 },
            forearm_r: { x: 0, y: 0, angle: -20 },
            thigh_l: { x: -4, y: 0, angle: 210 },
            shin_l: { x: 0, y: 0, angle: 15 },
            thigh_r: { x: -4, y: 0, angle: 152 },
            shin_r: { x: 0, y: 0, angle: 8 },
          },
        },
        {
          id: 'w2',
          time: 0.2,
          poses: {
            hip: { x: 0, y: 1, angle: -90 },
            torso: { x: 0, y: 0, angle: 3 },
            head: { x: 2, y: 0, angle: -2 },
            arm_l: { x: -3, y: 0, angle: 180 },
            forearm_l: { x: 0, y: 0, angle: -25 },
            arm_r: { x: -3, y: 0, angle: 180 },
            forearm_r: { x: 0, y: 0, angle: -25 },
            thigh_l: { x: -4, y: 0, angle: 180 },
            shin_l: { x: 0, y: 0, angle: 30 },
            thigh_r: { x: -4, y: 0, angle: 180 },
            shin_r: { x: 0, y: 0, angle: 5 },
          },
        },
        {
          id: 'w3',
          time: 0.4,
          poses: {
            hip: { x: 0, y: 4, angle: -90 },
            torso: { x: 0, y: 0, angle: 6 },
            head: { x: 2, y: 0, angle: -4 },
            arm_l: { x: -3, y: 0, angle: 212 },
            forearm_l: { x: 0, y: 0, angle: -20 },
            arm_r: { x: -3, y: 0, angle: 148 },
            forearm_r: { x: 0, y: 0, angle: -30 },
            thigh_l: { x: -4, y: 0, angle: 152 },
            shin_l: { x: 0, y: 0, angle: 8 },
            thigh_r: { x: -4, y: 0, angle: 210 },
            shin_r: { x: 0, y: 0, angle: 15 },
          },
        },
        {
          id: 'w4',
          time: 0.6,
          poses: {
            hip: { x: 0, y: 1, angle: -90 },
            torso: { x: 0, y: 0, angle: 3 },
            head: { x: 2, y: 0, angle: -2 },
            arm_l: { x: -3, y: 0, angle: 180 },
            forearm_l: { x: 0, y: 0, angle: -25 },
            arm_r: { x: -3, y: 0, angle: 180 },
            forearm_r: { x: 0, y: 0, angle: -25 },
            thigh_l: { x: -4, y: 0, angle: 180 },
            shin_l: { x: 0, y: 0, angle: 5 },
            thigh_r: { x: -4, y: 0, angle: 180 },
            shin_r: { x: 0, y: 0, angle: 30 },
          },
        },
      ],
    },
    {
      id: 'idle',
      name: 'Idle',
      duration: 1.2,
      keyframes: [
        {
          id: 'i1',
          time: 0.0,
          poses: {
            hip: { x: 0, y: 4, angle: -90 },
            torso: { x: 0, y: 0, angle: 0 },
            head: { x: 2, y: 0, angle: 0 },
            arm_l: { x: -3, y: 0, angle: 165 },
            forearm_l: { x: 0, y: 0, angle: -20 },
            arm_r: { x: -3, y: 0, angle: 195 },
            forearm_r: { x: 0, y: 0, angle: -20 },
          },
        },
        {
          id: 'i2',
          time: 0.6,
          poses: {
            hip: { x: 0, y: 6, angle: -90 },
            torso: { x: 0, y: 0, angle: 2 },
            head: { x: 2, y: 0, angle: -3 },
            arm_l: { x: -3, y: 0, angle: 160 },
            forearm_l: { x: 0, y: 0, angle: -28 },
            arm_r: { x: -3, y: 0, angle: 200 },
            forearm_r: { x: 0, y: 0, angle: -28 },
          },
        },
      ],
    },
    {
      id: 'sword_attack',
      name: 'Sword Attack',
      duration: 0.65,
      keyframes: [
        {
          id: 'sa1',
          time: 0.0,
          poses: {
            hip: { x: 0, y: 4, angle: -90 },
            torso: { x: 0, y: 0, angle: 4 },
            head: { x: 2, y: 0, angle: -2 },
            arm_l: { x: -3, y: 0, angle: 165 },
            forearm_l: { x: 0, y: 0, angle: -25 },
            arm_r: { x: -3, y: 0, angle: 155 },
            forearm_r: { x: 0, y: 0, angle: -40 },
            sword: { x: 0, y: 0, angle: -55 },
            thigh_l: { x: -4, y: 0, angle: 185 },
            shin_l: { x: 0, y: 0, angle: 12 },
            thigh_r: { x: -4, y: 0, angle: 170 },
            shin_r: { x: 0, y: 0, angle: 12 },
          },
        },
        {
          id: 'sa2',
          time: 0.18,
          poses: {
            hip: { x: -3, y: 5, angle: -90 },
            torso: { x: 0, y: 0, angle: -14 },
            head: { x: 2, y: 0, angle: 8 },
            arm_l: { x: -3, y: 0, angle: 135 },
            forearm_l: { x: 0, y: 0, angle: -35 },
            arm_r: { x: -3, y: 0, angle: -35 },
            forearm_r: { x: 0, y: 0, angle: -45 },
            sword: { x: 0, y: 0, angle: -35 },
            thigh_l: { x: -4, y: 0, angle: 195 },
            shin_l: { x: 0, y: 0, angle: 18 },
            thigh_r: { x: -4, y: 0, angle: 165 },
            shin_r: { x: 0, y: 0, angle: 15 },
          },
        },
        {
          id: 'sa3',
          time: 0.32,
          poses: {
            hip: { x: 6, y: 6, angle: -90 },
            torso: { x: 0, y: 0, angle: 22 },
            head: { x: 2, y: 0, angle: -14 },
            arm_l: { x: -3, y: 0, angle: 210 },
            forearm_l: { x: 0, y: 0, angle: -15 },
            arm_r: { x: -3, y: 0, angle: 95 },
            forearm_r: { x: 0, y: 0, angle: 12 },
            sword: { x: 0, y: 0, angle: 18 },
            thigh_l: { x: -4, y: 0, angle: 215 },
            shin_l: { x: 0, y: 0, angle: 10 },
            thigh_r: { x: -4, y: 0, angle: 150 },
            shin_r: { x: 0, y: 0, angle: 28 },
          },
        },
        {
          id: 'sa4',
          time: 0.45,
          poses: {
            hip: { x: 5, y: 6, angle: -90 },
            torso: { x: 0, y: 0, angle: 16 },
            head: { x: 2, y: 0, angle: -10 },
            arm_l: { x: -3, y: 0, angle: 200 },
            forearm_l: { x: 0, y: 0, angle: -20 },
            arm_r: { x: -3, y: 0, angle: 165 },
            forearm_r: { x: 0, y: 0, angle: 20 },
            sword: { x: 0, y: 0, angle: 30 },
            thigh_l: { x: -4, y: 0, angle: 208 },
            shin_l: { x: 0, y: 0, angle: 12 },
            thigh_r: { x: -4, y: 0, angle: 156 },
            shin_r: { x: 0, y: 0, angle: 24 },
          },
        },
      ],
    },
  ];

  return { bones, clips };
}

export class Rig2DRenderer {
  public readonly renderer: THREE.WebGLRenderer;
  private readonly offscreen2d: HTMLCanvasElement;
  private readonly offscreenCtx: CanvasRenderingContext2D;
  private canvasTexture: THREE.CanvasTexture;
  private readonly postScene: THREE.Scene;
  private readonly postCamera: THREE.OrthographicCamera;
  private readonly postMaterial: THREE.ShaderMaterial;
  private postTarget: THREE.WebGLRenderTarget;
  private readonly imageCache = new Map<string, HTMLImageElement>();
  private readonly outlinedCache = new Map<string, HTMLCanvasElement>();

  private width = 96;
  private height = 96;

  constructor(canvas: HTMLCanvasElement, width = 96, height = 96) {
    this.width = width;
    this.height = height;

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

    this.offscreen2d = document.createElement('canvas');
    this.offscreen2d.width = width;
    this.offscreen2d.height = height;
    this.offscreenCtx = this.offscreen2d.getContext('2d')!;

    this.canvasTexture = new THREE.CanvasTexture(this.offscreen2d);
    this.canvasTexture.colorSpace = THREE.NoColorSpace;
    this.canvasTexture.minFilter = THREE.NearestFilter;
    this.canvasTexture.magFilter = THREE.NearestFilter;

    this.postTarget = this.createTarget(width, height);
    this.postScene = new THREE.Scene();
    this.postCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.postMaterial = createPixelArtMaterial();
    this.postMaterial.uniforms.tDiffuse.value = this.canvasTexture;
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

  private getImage(dataUrl: string, onLoad?: () => void): HTMLImageElement | null {
    const cached = this.imageCache.get(dataUrl);
    if (cached) {
      return cached.complete ? cached : null;
    }
    const img = new Image();
    img.onload = () => onLoad?.();
    img.src = dataUrl;
    this.imageCache.set(dataUrl, img);
    return img.complete ? img : null;
  }

  public resizeViewport(displayWidth: number, displayHeight: number): void {
    this.renderer.setSize(
      Math.max(1, Math.floor(displayWidth)),
      Math.max(1, Math.floor(displayHeight)),
      false
    );
  }

  private getOutlinedSpriteCanvas(
    img: HTMLImageElement,
    dataUrl: string,
    srcRect: { x: number; y: number; w: number; h: number } | undefined,
    outlineHex: string
  ): HTMLCanvasElement {
    const sx = srcRect && srcRect.w > 0 ? srcRect.x : 0;
    const sy = srcRect && srcRect.h > 0 ? srcRect.y : 0;
    const sw = srcRect && srcRect.w > 0 ? srcRect.w : img.width;
    const sh = srcRect && srcRect.h > 0 ? srcRect.h : img.height;
    const key = `${dataUrl}::${sx},${sy},${sw},${sh}::${outlineHex}`;
    const cached = this.outlinedCache.get(key);
    if (cached) return cached;

    const pw = sw + 2;
    const ph = sh + 2;
    const c = document.createElement('canvas');
    c.width = pw;
    c.height = ph;
    const ctx = c.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(img, sx, sy, sw, sh, 1, 1, sw, sh);

    const imgData = ctx.getImageData(0, 0, pw, ph);
    const data = imgData.data;
    const [nr, ng, nb] = hexToRgbNormalized(outlineHex);
    const or = Math.round(nr * 255);
    const og = Math.round(ng * 255);
    const ob = Math.round(nb * 255);

    const alphaCopy = new Uint8Array(pw * ph);
    for (let i = 0; i < pw * ph; i++) {
      alphaCopy[i] = data[i * 4 + 3];
    }

    for (let y = 0; y < ph; y++) {
      for (let x = 0; x < pw; x++) {
        const idx = y * pw + x;
        if (alphaCopy[idx] >= 128) continue;
        const hasNeighbor =
          (x > 0 && alphaCopy[idx - 1] >= 128) ||
          (x < pw - 1 && alphaCopy[idx + 1] >= 128) ||
          (y > 0 && alphaCopy[idx - pw] >= 128) ||
          (y < ph - 1 && alphaCopy[idx + pw] >= 128);
        if (hasNeighbor) {
          const p = idx * 4;
          data[p] = or;
          data[p + 1] = og;
          data[p + 2] = ob;
          data[p + 3] = 255;
        }
      }
    }

    ctx.putImageData(imgData, 0, 0);
    if (this.outlinedCache.size > 128) {
      this.outlinedCache.clear();
    }
    this.outlinedCache.set(key, c);
    return c;
  }

  private drawRigTo2DCanvas(
    bones: Bone2D[],
    poseOverride: Record<string, BonePose2D> | undefined,
    width: number,
    height: number,
    rigScale: number,
    smoothSprites: boolean,
    rigOffsetX: number,
    rigOffsetY: number,
    rigRotation: number,
    outlineEachPart: boolean,
    partOutlineColor: string,
    onAsyncImageLoad?: () => void
  ): void {
    if (this.offscreen2d.width !== width || this.offscreen2d.height !== height) {
      this.offscreen2d.width = width;
      this.offscreen2d.height = height;
      this.canvasTexture.dispose();
      this.canvasTexture = new THREE.CanvasTexture(this.offscreen2d);
      this.canvasTexture.colorSpace = THREE.NoColorSpace;
      this.canvasTexture.minFilter = THREE.NearestFilter;
      this.canvasTexture.magFilter = THREE.NearestFilter;
      this.postMaterial.uniforms.tDiffuse.value = this.canvasTexture;
    }

    const ctx = this.offscreenCtx;
    ctx.clearRect(0, 0, width, height);
    ctx.imageSmoothingEnabled = smoothSprites;

    const worldMap = computeWorldTransforms(bones, poseOverride);
    const baseScale = (Math.min(width, height) / DESIGN_SPACE_SIZE) * rigScale;

    // Sort bones with sprites by zIndex
    const drawList = Array.from(worldMap.values())
      .filter((t) => t.bone.sprite !== null)
      .sort((a, b) => (a.bone.sprite!.zIndex ?? 0) - (b.bone.sprite!.zIndex ?? 0));

    ctx.save();
    ctx.translate(width / 2 + rigOffsetX, height / 2 + rigOffsetY);
    if (rigRotation !== 0) {
      ctx.rotate(THREE.MathUtils.degToRad(rigRotation));
    }
    ctx.scale(baseScale, baseScale);

    for (const item of drawList) {
      const sp = item.bone.sprite!;
      const img = this.getImage(sp.dataUrl, onAsyncImageLoad);
      if (!img) continue;

      ctx.save();
      ctx.translate(item.wx, item.wy);
      ctx.rotate(item.worldAngle);
      ctx.translate(sp.offsetX, sp.offsetY);
      ctx.rotate(THREE.MathUtils.degToRad(sp.rotationOffset));
      ctx.scale(sp.scaleX ?? sp.scale, sp.scaleY ?? sp.scale);
      const px = sp.pivotX ?? 0.5;
      const py = sp.pivotY ?? 0.5;
      if (outlineEachPart) {
        const sw = sp.srcRect && sp.srcRect.w > 0 ? sp.srcRect.w : img.width;
        const sh = sp.srcRect && sp.srcRect.h > 0 ? sp.srcRect.h : img.height;
        const outlined = this.getOutlinedSpriteCanvas(img, sp.dataUrl, sp.srcRect, partOutlineColor);
        ctx.drawImage(outlined, -1 - sw * px, -1 - sh * py);
      } else if (sp.srcRect && sp.srcRect.w > 0 && sp.srcRect.h > 0) {
        const { x, y, w, h } = sp.srcRect;
        ctx.drawImage(img, x, y, w, h, -w * px, -h * py, w, h);
      } else {
        ctx.drawImage(img, -img.width * px, -img.height * py);
      }
      ctx.restore();
    }

    ctx.restore();
    this.canvasTexture.needsUpdate = true;
  }

  private applyShaderSettings(
    settings: PixelatorSettings,
    w: number,
    h: number,
    rawColors: boolean
  ): void {
    const u = this.postMaterial.uniforms;
    u.uResolution.value.set(w, h);
    u.uRawPassThrough.value = rawColors;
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
  }

  public render(
    bones: Bone2D[],
    poseOverride: Record<string, BonePose2D> | undefined,
    settings: PixelatorSettings,
    width: number,
    height: number,
    rigScale: number,
    smoothSprites: boolean,
    rawColors = false,
    rigOffsetX = 0,
    rigOffsetY = 0,
    rigRotation = 0,
    outlineEachPart = false,
    partOutlineColor = '#141013',
    onAsyncImageLoad?: () => void
  ): void {
    const w = Math.max(8, Math.min(512, Math.floor(width)));
    const h = Math.max(8, Math.min(512, Math.floor(height)));

    if (w !== this.width || h !== this.height) {
      this.width = w;
      this.height = h;
      this.postTarget.dispose();
      this.postTarget = this.createTarget(w, h);
    }

    this.drawRigTo2DCanvas(
      bones,
      poseOverride,
      w,
      h,
      rigScale,
      smoothSprites,
      rigOffsetX,
      rigOffsetY,
      rigRotation,
      outlineEachPart,
      partOutlineColor,
      onAsyncImageLoad
    );
    this.applyShaderSettings(settings, w, h, rawColors);

    this.renderer.setRenderTarget(null);
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.clear();
    this.renderer.render(this.postScene, this.postCamera);
  }

  private capturePixels(
    bones: Bone2D[],
    poseOverride: Record<string, BonePose2D> | undefined,
    settings: PixelatorSettings,
    width: number,
    height: number,
    rigScale: number,
    smoothSprites: boolean,
    rawColors: boolean,
    rigOffsetX: number,
    rigOffsetY: number,
    rigRotation: number,
    outlineEachPart: boolean,
    partOutlineColor: string
  ): Uint8Array {
    this.drawRigTo2DCanvas(
      bones,
      poseOverride,
      width,
      height,
      rigScale,
      smoothSprites,
      rigOffsetX,
      rigOffsetY,
      rigRotation,
      outlineEachPart,
      partOutlineColor
    );
    this.applyShaderSettings(settings, width, height, rawColors);

    this.renderer.setRenderTarget(this.postTarget);
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.clear();
    this.renderer.render(this.postScene, this.postCamera);

    const buffer = new Uint8Array(width * height * 4);
    this.renderer.readRenderTargetPixels(this.postTarget, 0, 0, width, height, buffer);
    this.renderer.setRenderTarget(null);

    const flipped = new Uint8Array(width * height * 4);
    const rowBytes = width * 4;
    for (let y = 0; y < height; y++) {
      const srcOffset = (height - 1 - y) * rowBytes;
      flipped.set(buffer.subarray(srcOffset, srcOffset + rowBytes), y * rowBytes);
    }
    return flipped;
  }

  public async exportPng(
    bones: Bone2D[],
    activeClip: AnimationClip2D | null,
    currentPose: Record<string, BonePose2D> | undefined,
    settings: PixelatorSettings,
    options: {
      width: number;
      height: number;
      scale: number;
      rigScale: number;
      smoothSprites: boolean;
      rawColors?: boolean;
      rigOffsetX?: number;
      rigOffsetY?: number;
      rigRotation?: number;
      outlineEachPart?: boolean;
      partOutlineColor?: string;
      mode: 'single' | 'sheet';
      frames: number;
    }
  ): Promise<void> {
    const w = Math.max(8, Math.min(512, Math.floor(options.width)));
    const h = Math.max(8, Math.min(512, Math.floor(options.height)));
    if (w !== this.width || h !== this.height) {
      this.width = w;
      this.height = h;
      this.postTarget.dispose();
      this.postTarget = this.createTarget(w, h);
    }

    const frameCount = options.mode === 'sheet' && activeClip ? options.frames : 1;
    const frameW = w * options.scale;
    const frameH = h * options.scale;

    const out = document.createElement('canvas');
    out.width = frameW * frameCount;
    out.height = frameH;
    const ctx = out.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;

    const tmp = document.createElement('canvas');
    tmp.width = w;
    tmp.height = h;
    const tmpCtx = tmp.getContext('2d')!;

    for (let i = 0; i < frameCount; i++) {
      const pose =
        options.mode === 'sheet' && activeClip
          ? sampleClipPose(activeClip, bones, (i / frameCount) * activeClip.duration, 0)
          : currentPose;

      const pixels = this.capturePixels(
        bones,
        pose,
        settings,
        w,
        h,
        options.rigScale,
        options.smoothSprites,
        Boolean(options.rawColors),
        options.rigOffsetX ?? 0,
        options.rigOffsetY ?? 0,
        options.rigRotation ?? 0,
        Boolean(options.outlineEachPart),
        options.partOutlineColor ?? '#141013'
      );
      const imgData = tmpCtx.createImageData(w, h);
      imgData.data.set(pixels);
      tmpCtx.putImageData(imgData, 0, 0);
      ctx.drawImage(tmp, i * frameW, 0, frameW, frameH);
    }

    const filename =
      options.mode === 'sheet' && activeClip
        ? `rig2d_${activeClip.name.replace(/[^a-zA-Z0-9_-]/g, '_')}_${frameCount}f_${frameW}x${frameH}.png`
        : `rig2d_${w}x${h}_${options.scale}x.png`;

    await new Promise<void>((resolve, reject) => {
      out.toBlob((blob) => {
        if (!blob) {
          reject(new Error('Failed to encode PNG.'));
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

  public dispose(): void {
    this.canvasTexture.dispose();
    this.postTarget.dispose();
    this.postMaterial.dispose();
    this.renderer.dispose();
  }
}
