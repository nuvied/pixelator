import {
  AnimationClip2D,
  Bone2D,
  BonePose2D,
  Keyframe2D,
  Rig2DProjectFile,
} from '../types/rig2d';
import { computeWorldTransforms, DESIGN_SPACE_SIZE } from './Rig2DEngine';

interface ExtBone {
  Id: string;
  Name: string;
  ParentId: string | null;
  X: number;
  Y: number;
  Rotation: number;
  Length: number;
  ColorHex?: string;
}

interface ExtSprite {
  Id: string;
  Name: string;
  BoneId: string;
  ImageBase64: string;
  OffsetX?: number;
  OffsetY?: number;
  Rotation?: number;
  ScaleX?: number;
  ScaleY?: number;
  PivotX?: number;
  PivotY?: number;
  ZOrder?: number;
  Visible?: boolean;
}

interface ExtTrackKeyframe {
  Time: number;
  X: number;
  Y: number;
  Rotation: number;
}

interface ExtTrack {
  BoneId: string;
  Keyframes: ExtTrackKeyframe[];
}

interface ExtAnimation {
  Id: string;
  Name: string;
  Duration: number;
  Tracks: ExtTrack[];
}

export interface ExtRigJson {
  Version?: string;
  Name?: string;
  Bones: ExtBone[];
  Sprites?: ExtSprite[];
  Animations?: ExtAnimation[];
  ExportSettings?: {
    FrameWidth?: number;
    FrameHeight?: number;
    CameraX?: number;
    CameraY?: number;
    Zoom?: number;
  };
}

function lerpAngleDeg(a: number, b: number, t: number): number {
  const diff = ((((b - a) % 360) + 540) % 360) - 180;
  return a + diff * t;
}

function sampleExtTrack(
  keyframes: ExtTrackKeyframe[],
  time: number,
  fallback: { x: number; y: number; rot: number }
): { x: number; y: number; rot: number } {
  if (!keyframes || keyframes.length === 0) return fallback;
  const sorted = [...keyframes].sort((a, b) => a.Time - b.Time);
  if (time <= sorted[0].Time) {
    return { x: sorted[0].X, y: sorted[0].Y, rot: sorted[0].Rotation };
  }
  const last = sorted[sorted.length - 1];
  if (time >= last.Time) {
    return { x: last.X, y: last.Y, rot: last.Rotation };
  }

  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i];
    const b = sorted[i + 1];
    if (time >= a.Time && time <= b.Time) {
      const span = b.Time - a.Time;
      const alpha = span > 0.0001 ? (time - a.Time) / span : 0;
      return {
        x: a.X + (b.X - a.X) * alpha,
        y: a.Y + (b.Y - a.Y) * alpha,
        rot: lerpAngleDeg(a.Rotation, b.Rotation, alpha),
      };
    }
  }
  return fallback;
}

export function isExternalRigJson(data: unknown): data is ExtRigJson {
  return (
    typeof data === 'object' &&
    data !== null &&
    Array.isArray((data as ExtRigJson).Bones)
  );
}

export function isExternalAnimOnlyJson(data: unknown): data is { Animations: ExtAnimation[] } {
  return (
    typeof data === 'object' &&
    data !== null &&
    Array.isArray((data as { Animations?: unknown }).Animations) &&
    !Array.isArray((data as ExtRigJson).Bones)
  );
}

export function convertExternalRigJson(ext: ExtRigJson): Rig2DProjectFile {
  const boneLenMap = new Map<string, number>();
  for (const b of ext.Bones) {
    boneLenMap.set(b.Id, b.Length ?? 10);
  }

  const spriteByBone = new Map<string, ExtSprite>();
  for (const sp of ext.Sprites ?? []) {
    if (sp.Visible === false || !sp.ImageBase64) continue;
    if (!spriteByBone.has(sp.BoneId)) {
      spriteByBone.set(sp.BoneId, sp);
    }
  }

  // Build unshifted bones first so we can auto-center the skeleton bounding box
  const rawBones: Bone2D[] = ext.Bones.map((b) => {
    const isRoot = b.ParentId === null;
    const parentLen = b.ParentId ? boneLenMap.get(b.ParentId) ?? 0 : 0;
    const sp = spriteByBone.get(b.Id);

    const dataUrl = sp
      ? sp.ImageBase64.startsWith('data:')
        ? sp.ImageBase64
        : `data:image/png;base64,${sp.ImageBase64}`
      : '';

    return {
      id: b.Id,
      name: b.Name || b.Id,
      parentId: b.ParentId,
      x: isRoot ? b.X : b.X - parentLen,
      y: b.Y,
      angle: b.Rotation,
      length: b.Length || 10,
      color: b.ColorHex || '#4A9EFF',
      sprite: sp
        ? {
            name: sp.Name || `${b.Name}.png`,
            dataUrl,
            offsetX: sp.OffsetX ?? 0,
            offsetY: sp.OffsetY ?? 0,
            pivotX: sp.PivotX ?? 0.5,
            pivotY: sp.PivotY ?? 0.5,
            scale: sp.ScaleX ?? 1,
            scaleX: sp.ScaleX ?? 1,
            scaleY: sp.ScaleY ?? sp.ScaleX ?? 1,
            zIndex: sp.ZOrder ?? 0,
            rotationOffset: sp.Rotation ?? 0,
          }
        : null,
    };
  });

  // Compute skeleton bounding box to center root at (0, 0) and auto-fit scale
  const worldMap = computeWorldTransforms(rawBones);
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const wt of worldMap.values()) {
    minX = Math.min(minX, wt.wx, wt.tipX);
    maxX = Math.max(maxX, wt.wx, wt.tipX);
    minY = Math.min(minY, wt.wy, wt.tipY);
    maxY = Math.max(maxY, wt.wy, wt.tipY);
  }
  const camOffsetX = Number.isFinite(minX) ? -((minX + maxX) / 2) : 0;
  const camOffsetY = Number.isFinite(minY) ? -((minY + maxY) / 2) : 0;
  const span = Number.isFinite(minX) ? Math.max(maxX - minX, maxY - minY, 20) : 100;
  const autoScale = Math.round(Math.max(0.25, Math.min(3.0, (DESIGN_SPACE_SIZE * 0.72) / span)) * 100) / 100;

  const bones: Bone2D[] = rawBones.map((b) =>
    b.parentId === null ? { ...b, x: b.x + camOffsetX, y: b.y + camOffsetY } : b
  );

  const clips: AnimationClip2D[] = convertExternalAnimations(
    ext.Animations ?? [],
    bones,
    boneLenMap,
    camOffsetX,
    camOffsetY
  );

  return {
    version: 1,
    kind: 'rig2d-project',
    savedAt: new Date().toISOString(),
    bones,
    clips,
    activeClipId: clips[0]?.id ?? '',
    packedSheet: null,
    pixelWidth: 96,
    pixelHeight: 96,
    lockSquare: true,
    rigScale: autoScale,
    smoothSprites: false,
    quantizeFrames: 0,
  };
}

export function convertExternalAnimations(
  extAnims: ExtAnimation[],
  bones: Bone2D[],
  boneLenMap?: Map<string, number>,
  camOffsetX = 0,
  camOffsetY = 0
): AnimationClip2D[] {
  const lenMap = boneLenMap ?? new Map(bones.map((b) => [b.id, b.length]));
  const boneMap = new Map(bones.map((b) => [b.id, b]));

  return extAnims.map((anim, idx) => {
    const timeSet = new Set<number>();
    const trackMap = new Map<string, ExtTrackKeyframe[]>();

    for (const tr of anim.Tracks ?? []) {
      trackMap.set(tr.BoneId, tr.Keyframes ?? []);
      for (const kf of tr.Keyframes ?? []) {
        timeSet.add(Math.round(kf.Time * 10000) / 10000);
      }
    }

    const times = Array.from(timeSet).sort((a, b) => a - b);
    const keyframes: Keyframe2D[] = times.map((t, kIdx) => {
      const poses: Record<string, BonePose2D> = {};
      for (const b of bones) {
        const trKfs = trackMap.get(b.id);
        const isRoot = b.parentId === null;
        const parentLen = b.parentId ? lenMap.get(b.parentId) ?? 0 : 0;
        const rest = boneMap.get(b.id) ?? b;

        if (trKfs && trKfs.length > 0) {
          const sampled = sampleExtTrack(trKfs, t, {
            x: isRoot ? rest.x - camOffsetX : rest.x + parentLen,
            y: isRoot ? rest.y - camOffsetY : rest.y,
            rot: rest.angle,
          });
          poses[b.id] = {
            x: isRoot ? sampled.x + camOffsetX : sampled.x - parentLen,
            y: isRoot ? sampled.y + camOffsetY : sampled.y,
            angle: sampled.rot,
          };
        } else {
          poses[b.id] = { x: rest.x, y: rest.y, angle: rest.angle };
        }
      }
      return {
        id: `ext-kf-${idx}-${kIdx}`,
        time: t,
        poses,
      };
    });

    return {
      id: anim.Id || `ext-clip-${idx}`,
      name: anim.Name || `Animation ${idx + 1}`,
      duration: anim.Duration || 1.0,
      keyframes,
    };
  });
}
