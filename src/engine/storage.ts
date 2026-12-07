import {
  CameraBookmark,
  DEFAULT_SETTINGS,
  PixelatorProjectFile,
  PixelatorSettings,
  RecentModelEntry,
  StylePreset,
} from '../types/pixelator';

const PRESETS_STORAGE_KEY = 'pixelator_custom_presets_v1';
const CAMERA_BOOKMARKS_KEY = 'pixelator_camera_bookmarks_v1';
const DB_NAME = 'pixelator_db';
const DB_VERSION = 1;
const MODELS_STORE = 'recent_models';
const MAX_RECENT_MODELS = 8;

interface StoredModelRecord extends RecentModelEntry {
  buffer: ArrayBuffer;
}

export function cloneSettings(settings: PixelatorSettings): PixelatorSettings {
  return {
    ...settings,
    lights: settings.lights.map((l) => ({ ...l })),
    customPalette: [...settings.customPalette],
  };
}

export const BUILTIN_STYLE_PRESETS: StylePreset[] = [
  {
    id: 'builtin-sweetie',
    name: 'Sweetie 16 Iso',
    builtin: true,
    settings: cloneSettings(DEFAULT_SETTINGS),
  },
  {
    id: 'builtin-gameboy',
    name: 'Game Boy 64px',
    builtin: true,
    settings: {
      ...cloneSettings(DEFAULT_SETTINGS),
      pixelWidth: 64,
      pixelHeight: 64,
      paletteId: 'gameboy',
      ditherMode: 'bayer4x4',
      ditherStrength: 0.45,
      shadingSteps: 3,
      outlineEnabled: true,
      outlineColor: '#0f380f',
      contrast: 1.15,
    },
  },
  {
    id: 'builtin-pico8',
    name: 'PICO-8 Crisp',
    builtin: true,
    settings: {
      ...cloneSettings(DEFAULT_SETTINGS),
      pixelWidth: 96,
      pixelHeight: 96,
      paletteId: 'pico8',
      ditherMode: 'bayer2x2',
      ditherStrength: 0.25,
      shadingSteps: 4,
      outlineEnabled: true,
      outlineColor: '#1d2b53',
    },
  },
  {
    id: 'builtin-torch',
    name: 'Torchlit 128px',
    builtin: true,
    settings: {
      ...cloneSettings(DEFAULT_SETTINGS),
      pixelWidth: 128,
      pixelHeight: 128,
      paletteId: 'endesga32',
      ditherMode: 'bayer4x4',
      ditherStrength: 0.3,
      shadingSteps: 5,
      ambientIntensity: 0.25,
      ambientColor: '#29366f',
      lights: [
        {
          id: 'torch-1',
          name: 'Torch Flame',
          type: 'point',
          enabled: true,
          color: '#ffaa5e',
          groundColor: '#1a1c2c',
          intensity: 12.0,
          azimuth: 45,
          elevation: 45,
          x: 1.4,
          y: 1.1,
          z: 1.4,
          distance: 12,
          angle: 40,
          penumbra: 0.4,
        },
        {
          id: 'torch-rim',
          name: 'Cool Rim',
          type: 'directional',
          enabled: true,
          color: '#41a6f6',
          groundColor: '#1a1c2c',
          intensity: 0.75,
          azimuth: 225,
          elevation: 25,
          x: -2,
          y: 1.5,
          z: -2,
          distance: 10,
          angle: 40,
          penumbra: 0.35,
        },
      ],
    },
  },
];

export function loadCustomPresets(): StylePreset[] {
  try {
    const raw = localStorage.getItem(PRESETS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCustomPresets(presets: StylePreset[]): void {
  try {
    localStorage.setItem(PRESETS_STORAGE_KEY, JSON.stringify(presets));
  } catch {
    // Ignore storage quota errors
  }
}

function openModelsDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(MODELS_STORE)) {
        db.createObjectStore(MODELS_STORE, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function listRecentModels(): Promise<RecentModelEntry[]> {
  try {
    const db = await openModelsDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(MODELS_STORE, 'readonly');
      const store = tx.objectStore(MODELS_STORE);
      const req = store.getAll();
      req.onsuccess = () => {
        const records = (req.result as StoredModelRecord[]) || [];
        const entries = records
          .map(({ id, name, size, loadedAt }) => ({ id, name, size, loadedAt }))
          .sort((a, b) => b.loadedAt - a.loadedAt);
        resolve(entries);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function saveRecentModel(file: File): Promise<RecentModelEntry[]> {
  try {
    const buffer = await file.arrayBuffer();
    const db = await openModelsDb();
    const id = `${file.name}::${file.size}`;
    const record: StoredModelRecord = {
      id,
      name: file.name,
      size: file.size,
      loadedAt: Date.now(),
      buffer,
    };

    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(MODELS_STORE, 'readwrite');
      const store = tx.objectStore(MODELS_STORE);
      store.put(record);
      const allReq = store.getAll();
      allReq.onsuccess = () => {
        const all = (allReq.result as StoredModelRecord[]) || [];
        all.sort((a, b) => b.loadedAt - a.loadedAt);
        for (const extra of all.slice(MAX_RECENT_MODELS)) {
          store.delete(extra.id);
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });

    return await listRecentModels();
  } catch {
    return await listRecentModels();
  }
}

export async function loadRecentModelFile(id: string): Promise<File | null> {
  try {
    const db = await openModelsDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(MODELS_STORE, 'readonly');
      const store = tx.objectStore(MODELS_STORE);
      const req = store.get(id);
      req.onsuccess = () => {
        const record = req.result as StoredModelRecord | undefined;
        if (!record) {
          resolve(null);
          return;
        }
        resolve(new File([record.buffer], record.name));
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function removeRecentModel(id: string): Promise<RecentModelEntry[]> {
  try {
    const db = await openModelsDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(MODELS_STORE, 'readwrite');
      tx.objectStore(MODELS_STORE).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore
  }
  return await listRecentModels();
}

export function loadCameraBookmarks(): CameraBookmark[] {
  try {
    const raw = localStorage.getItem(CAMERA_BOOKMARKS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCameraBookmarks(bookmarks: CameraBookmark[]): void {
  try {
    localStorage.setItem(CAMERA_BOOKMARKS_KEY, JSON.stringify(bookmarks));
  } catch {
    // Ignore storage quota errors
  }
}

export function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export function base64ToFile(base64: string, filename: string): File {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new File([bytes], filename);
}

export function downloadProjectFile(project: PixelatorProjectFile, baseName: string): void {
  const cleanName = baseName.replace(/\.[^/.]+$/, '').replace(/[^a-zA-Z0-9_-]/g, '_') || 'pixelator';
  const json = JSON.stringify(project, null, 2);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${cleanName}.pixelator.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
