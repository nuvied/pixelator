export type CameraMode = 'orthographic' | 'perspective';
export type CameraPreset = 'isometric' | 'front' | 'back' | 'left' | 'right' | 'top';
export type DitherMode = 'none' | 'bayer2x2' | 'bayer4x4';
export type BuiltinModelId = 'robot' | 'sword' | 'chest' | 'torusKnot' | 'crystal';
export type LightType = 'directional' | 'point' | 'spot' | 'hemisphere';

export interface SceneLight {
  id: string;
  name: string;
  type: LightType;
  enabled: boolean;
  color: string;
  groundColor: string;
  intensity: number;
  azimuth: number;
  elevation: number;
  x: number;
  y: number;
  z: number;
  distance: number;
  angle: number; // degrees, for spot light
  penumbra: number; // 0..1, for spot light
  castShadow?: boolean;
}

export interface PalettePreset {
  id: string;
  name: string;
  colors: string[];
}

export interface MeshPartInfo {
  id: string;
  name: string;
  visible: boolean;
  color: string;
  emissive: string;
  emissiveIntensity: number;
  roughness: number;
  metalness: number;
  flatShading: boolean;
  hasTexture: boolean;
  useTexture: boolean;
  textureName: string | null;
  texturePixelated: boolean;
  textureBoost: number;
  hasNormalMap: boolean;
  useNormalMap: boolean;
  normalMapName: string | null;
  normalScale: number;
}

export interface StylePreset {
  id: string;
  name: string;
  builtin?: boolean;
  settings: PixelatorSettings;
}

export interface RecentModelEntry {
  id: string;
  name: string;
  size: number;
  loadedAt: number;
}

export interface PixelatorSettings {
  // Pixel Grid
  pixelWidth: number;
  pixelHeight: number;
  lockSquare: boolean;

  // Camera
  cameraMode: CameraMode;
  fov: number;
  autoRotate: boolean;
  autoRotateSpeed: number;

  // Lighting & Shading
  lights: SceneLight[];
  showLightHelpers: boolean;
  shadowsEnabled: boolean;
  shadowSoftness: 'crisp' | 'soft';
  ambientIntensity: number;
  ambientColor: string;
  shadingSteps: number; // 1 = smooth, 2..8 = cel/toon bands

  // Color & Palette
  paletteId: string; // 'none' | preset id | 'custom'
  colorLevels: number; // used when paletteId === 'none' (0 = unquantized, 2..16 = levels per channel)
  customPalette: string[];
  ditherMode: DitherMode;
  ditherStrength: number; // 0..1

  // Post Adjustments
  brightness: number; // -0.5..0.5
  contrast: number; // 0.5..2.0
  saturation: number; // 0..2.0

  // Outlines & Effects
  outlineEnabled: boolean;
  outlineColor: string;
  aoEnabled: boolean;
  aoStrength: number; // 0..1.5
  aoRadius: number; // 1..4 px
  edgeHighlightEnabled: boolean;
  edgeHighlightStrength: number; // 0..1.5
  edgeHighlightThreshold: number; // 0.1..0.9
  edgeHighlightColor: string;

  // Viewport Preview (never affects transparent PNG export)
  checkerboardPreview: boolean;
  previewBgColor: string;
}

export interface AnimationClipInfo {
  index: number;
  name: string;
  duration: number;
}

export interface AnimationState {
  clips: AnimationClipInfo[];
  activeClipIndex: number;
  playing: boolean;
  time: number;
  duration: number;
  speed: number;
  quantizeFrames: number; // 0 = smooth, >= 2 = stepped discrete frames
}

export interface ExportOptions {
  scale: 1 | 2 | 4 | 8 | 16;
  mode: 'single' | 'turntable' | 'animation';
  turntableFrames: 4 | 8 | 12 | 16;
  animationFrames: 4 | 8 | 12 | 16 | 24;
}

export interface CameraBookmark {
  id: string;
  name: string;
  mode: CameraMode;
  position: [number, number, number];
  target: [number, number, number];
  zoom: number;
}

export interface SerializedMeshPartOverride {
  index: number;
  name: string;
  visible: boolean;
  color: string;
  emissive: string;
  emissiveIntensity: number;
  roughness: number;
  metalness: number;
  flatShading: boolean;
  useTexture: boolean;
  textureName: string | null;
  texturePixelated: boolean;
  textureBoost: number;
  textureDataUrl?: string | null;
  useNormalMap: boolean;
  normalMapName: string | null;
  normalScale: number;
  normalMapDataUrl?: string | null;
}

export interface PixelatorProjectFile {
  version: 1;
  savedAt: string;
  model:
    | { kind: 'builtin'; builtinId: BuiltinModelId }
    | { kind: 'file'; name: string; dataBase64: string };
  settings: PixelatorSettings;
  exportOptions: ExportOptions;
  camera: Omit<CameraBookmark, 'id' | 'name'>;
  cameraBookmarks: CameraBookmark[];
  animation: {
    activeClipIndex: number;
    time: number;
    playing: boolean;
    speed: number;
    quantizeFrames: number;
  };
  meshParts: SerializedMeshPartOverride[];
}

export const DEFAULT_LIGHTS: SceneLight[] = [
  {
    id: 'key-1',
    name: 'Key Light',
    type: 'directional',
    enabled: true,
    color: '#fff5e4',
    groundColor: '#29366f',
    intensity: 2.2,
    azimuth: 45,
    elevation: 50,
    x: 2.0,
    y: 2.5,
    z: 2.0,
    distance: 10,
    angle: 40,
    penumbra: 0.35,
    castShadow: true,
  },
  {
    id: 'rim-1',
    name: 'Rim Light',
    type: 'directional',
    enabled: true,
    color: '#73eff7',
    groundColor: '#1a1c2c',
    intensity: 0.9,
    azimuth: 215,
    elevation: 25,
    x: -2.0,
    y: 1.5,
    z: -2.0,
    distance: 10,
    angle: 40,
    penumbra: 0.35,
    castShadow: false,
  },
];

export const DEFAULT_SETTINGS: PixelatorSettings = {
  pixelWidth: 128,
  pixelHeight: 128,
  lockSquare: true,

  cameraMode: 'orthographic',
  fov: 45,
  autoRotate: false,
  autoRotateSpeed: 1.2,

  lights: DEFAULT_LIGHTS,
  showLightHelpers: false,
  shadowsEnabled: true,
  shadowSoftness: 'crisp',
  ambientIntensity: 0.65,
  ambientColor: '#9fb4d8',
  shadingSteps: 4,

  paletteId: 'sweetie16',
  colorLevels: 8,
  customPalette: ['#1a1c2c', '#5d275d', '#b13e53', '#ef7d57', '#ffcd75', '#a7f070', '#38b764', '#257179', '#29366f', '#3b5dc9', '#41a6f6', '#73eff7', '#f4f4f4', '#94b0c2', '#566c86', '#333c57'],
  ditherMode: 'bayer4x4',
  ditherStrength: 0.25,

  brightness: 0,
  contrast: 1.05,
  saturation: 1.05,

  outlineEnabled: true,
  outlineColor: '#141013',
  aoEnabled: false,
  aoStrength: 0.7,
  aoRadius: 2,
  edgeHighlightEnabled: false,
  edgeHighlightStrength: 0.45,
  edgeHighlightThreshold: 0.35,
  edgeHighlightColor: '#ffffff',

  checkerboardPreview: true,
  previewBgColor: '#1e222d',
};
