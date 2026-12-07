export interface SpriteRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface SpriteAttachment2D {
  name: string;
  dataUrl: string;
  srcRect?: SpriteRect;
  offsetX: number; // local pixels along bone or X
  offsetY: number;
  pivotX?: number; // 0..1 (default 0.5)
  pivotY?: number; // 0..1 (default 0.5)
  scale: number;
  scaleX?: number;
  scaleY?: number;
  zIndex: number;
  rotationOffset: number; // degrees
}

export interface Bone2D {
  id: string;
  name: string;
  parentId: string | null;
  x: number; // local offset from parent tip (or canvas center if root) in normalized 128-unit space
  y: number;
  angle: number; // local rotation in degrees
  length: number;
  color: string;
  sprite: SpriteAttachment2D | null;
}

export interface BonePose2D {
  x: number;
  y: number;
  angle: number;
}

export interface Keyframe2D {
  id: string;
  time: number; // seconds
  poses: Record<string, BonePose2D>; // boneId -> local pose
}

export interface AnimationClip2D {
  id: string;
  name: string;
  duration: number;
  keyframes: Keyframe2D[];
}

export interface WorldBoneTransform {
  bone: Bone2D;
  wx: number;
  wy: number;
  worldAngle: number; // radians
  tipX: number;
  tipY: number;
}

export interface Rig2DProjectFile {
  version: 1;
  kind: 'rig2d-project';
  savedAt: string;
  bones: Bone2D[];
  clips: AnimationClip2D[];
  activeClipId: string;
  packedSheet: { name: string; dataUrl: string; width: number; height: number } | null;
  pixelWidth: number;
  pixelHeight: number;
  lockSquare: boolean;
  rigScale: number;
  smoothSprites: boolean;
  quantizeFrames: number;
}

export interface Anim2DClipFile {
  version: 1;
  kind: 'rig2d-clips';
  savedAt: string;
  clips: AnimationClip2D[];
}
