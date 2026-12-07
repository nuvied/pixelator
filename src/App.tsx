import { useCallback, useEffect, useRef, useState } from 'react';
import { Bone, Box, Camera, FolderOpen, Image as ImageIcon, Save } from 'lucide-react';
import {
  AnimationState,
  BuiltinModelId,
  CameraBookmark,
  CameraPreset,
  DEFAULT_SETTINGS,
  ExportOptions,
  MeshPartInfo,
  PixelatorProjectFile,
  PixelatorSettings,
  RecentModelEntry,
  StylePreset,
} from './types/pixelator';
import { PixelRenderer } from './engine/PixelRenderer';
import { createBuiltinModel, loadModelFromFile } from './engine/ModelLoader';
import { exportTransparentPng } from './engine/exporter';
import {
  arrayBufferToBase64,
  base64ToFile,
  BUILTIN_STYLE_PRESETS,
  cloneSettings,
  downloadProjectFile,
  listRecentModels,
  loadCameraBookmarks,
  loadCustomPresets,
  loadRecentModelFile,
  removeRecentModel,
  saveCameraBookmarks,
  saveCustomPresets,
  saveRecentModel,
} from './engine/storage';
import { Viewport } from './components/Viewport';
import { ControlPanel } from './components/ControlPanel';
import { ExportBar } from './components/ExportBar';
import { ImagePixelatorView } from './components/ImagePixelatorView';
import { Rig2DView } from './components/Rig2DView';

const CAMERA_PRESETS: { id: CameraPreset; label: string }[] = [
  { id: 'isometric', label: 'Iso' },
  { id: 'front', label: 'Front' },
  { id: 'right', label: 'Side' },
  { id: 'top', label: 'Top' },
];

export function App() {
  const [activeTab, setActiveTab] = useState<'3d' | 'image' | 'rig2d'>('3d');
  const [settings, setSettings] = useState<PixelatorSettings>(DEFAULT_SETTINGS);
  const [settingsImage, setSettingsImage] = useState<PixelatorSettings>(() => ({
    ...cloneSettings(DEFAULT_SETTINGS),
    brightness: 0,
    contrast: 1,
    saturation: 1,
    shadingSteps: 1,
  }));
  const [settings2D, setSettings2D] = useState<PixelatorSettings>(() => ({
    ...cloneSettings(DEFAULT_SETTINGS),
    brightness: 0,
    contrast: 1,
    saturation: 1,
    shadingSteps: 1,
  }));
  const [exportOptions, setExportOptions] = useState<ExportOptions>({
    scale: 4,
    mode: 'single',
    turntableFrames: 8,
    animationFrames: 8,
  });
  const [activeBuiltinId, setActiveBuiltinId] = useState<BuiltinModelId | null>('robot');
  const [activeModelName, setActiveModelName] = useState<string>('Robot');
  const [meshParts, setMeshParts] = useState<MeshPartInfo[]>([]);
  const [animState, setAnimState] = useState<AnimationState>({
    clips: [],
    activeClipIndex: 0,
    playing: true,
    time: 0,
    duration: 0,
    speed: 1,
    quantizeFrames: 0,
  });
  const [recentModels, setRecentModels] = useState<RecentModelEntry[]>([]);
  const [customPresets, setCustomPresets] = useState<StylePreset[]>(() => loadCustomPresets());
  const [activePresetId, setActivePresetId] = useState<string | null>('builtin-sweetie');
  const [cameraBookmarks, setCameraBookmarks] = useState<CameraBookmark[]>(() =>
    loadCameraBookmarks()
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);

  const allStylePresets = [...BUILTIN_STYLE_PRESETS, ...customPresets];

  const rendererRef = useRef<PixelRenderer | null>(null);
  const currentModelFileRef = useRef<File | null>(null);
  const projectInputRef = useRef<HTMLInputElement | null>(null);
  const settingsRef = useRef<PixelatorSettings>(settings);
  settingsRef.current = settings;

  const handleCanvasReady = useCallback((canvas: HTMLCanvasElement) => {
    if (rendererRef.current) return;
    const pr = new PixelRenderer(canvas, settingsRef.current);
    pr.setModel(createBuiltinModel('robot'));
    pr.start();
    rendererRef.current = pr;
    setMeshParts(pr.getMeshParts());
  }, []);

  useEffect(() => {
    listRecentModels().then(setRecentModels);
    return () => {
      rendererRef.current?.dispose();
      rendererRef.current = null;
    };
  }, []);

  useEffect(() => {
    rendererRef.current?.applySettings(settings);
  }, [settings]);

  const handleViewportResize = useCallback((width: number, height: number) => {
    rendererRef.current?.resizeViewport(width, height);
  }, []);

  const handleSettingsChange = useCallback((patch: Partial<PixelatorSettings>) => {
    setActivePresetId(null);
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleReset = useCallback(() => {
    setActivePresetId('builtin-sweetie');
    setSettings(cloneSettings(DEFAULT_SETTINGS));
  }, []);

  const handleApplyStylePreset = useCallback((preset: StylePreset) => {
    setActivePresetId(preset.id);
    setSettings(cloneSettings(preset.settings));
  }, []);

  const handleSaveStylePreset = useCallback(
    (name: string) => {
      const newPreset: StylePreset = {
        id: `custom-${Date.now()}`,
        name,
        builtin: false,
        settings: cloneSettings(settings),
      };
      const updated = [...customPresets, newPreset];
      setCustomPresets(updated);
      saveCustomPresets(updated);
      setActivePresetId(newPreset.id);
    },
    [customPresets, settings]
  );

  const handleDeleteStylePreset = useCallback(
    (id: string) => {
      const updated = customPresets.filter((p) => p.id !== id);
      setCustomPresets(updated);
      saveCustomPresets(updated);
      if (activePresetId === id) {
        setActivePresetId(null);
      }
    },
    [customPresets, activePresetId]
  );

  const handleSelectBuiltin = useCallback((id: BuiltinModelId) => {
    setErrorMsg(null);
    currentModelFileRef.current = null;
    setActiveBuiltinId(id);
    const labelMap: Record<BuiltinModelId, string> = {
      robot: 'Robot',
      sword: 'Sword',
      chest: 'Chest',
      crystal: 'Crystal',
      torusKnot: 'Torus Knot',
    };
    setActiveModelName(labelMap[id]);
    if (rendererRef.current) {
      rendererRef.current.setModel(createBuiltinModel(id));
      setMeshParts(rendererRef.current.getMeshParts());
      setAnimState(rendererRef.current.getAnimationState());
      setExportOptions((prev) => (prev.mode === 'animation' ? { ...prev, mode: 'single' } : prev));
    }
  }, []);

  const handleLoadFile = useCallback(async (file: File) => {
    setErrorMsg(null);
    try {
      const { model, animations } = await loadModelFromFile(file);
      currentModelFileRef.current = file;
      if (rendererRef.current) {
        rendererRef.current.setModel(model, animations);
        setMeshParts(rendererRef.current.getMeshParts());
        setAnimState(rendererRef.current.getAnimationState());
        if (animations.length === 0) {
          setExportOptions((prev) =>
            prev.mode === 'animation' ? { ...prev, mode: 'single' } : prev
          );
        }
      }
      setActiveBuiltinId(null);
      setActiveModelName(file.name);
      const updatedRecent = await saveRecentModel(file);
      setRecentModels(updatedRecent);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load 3D model.');
    }
  }, []);

  useEffect(() => {
    if (animState.clips.length === 0 || !animState.playing) return;
    const id = window.setInterval(() => {
      if (rendererRef.current) {
        setAnimState(rendererRef.current.getAnimationState());
      }
    }, 80);
    return () => window.clearInterval(id);
  }, [animState.clips.length, animState.playing]);

  const handleSelectAnimClip = useCallback((index: number) => {
    rendererRef.current?.selectAnimationClip(index);
    if (rendererRef.current) setAnimState(rendererRef.current.getAnimationState());
  }, []);

  const handleToggleAnimPlay = useCallback((playing: boolean) => {
    rendererRef.current?.setAnimationPlaying(playing);
    if (rendererRef.current) setAnimState(rendererRef.current.getAnimationState());
  }, []);

  const handleSeekAnim = useCallback((time: number) => {
    rendererRef.current?.seekAnimation(time);
    if (rendererRef.current) setAnimState(rendererRef.current.getAnimationState());
  }, []);

  const handleChangeAnimSpeed = useCallback((speed: number) => {
    rendererRef.current?.setAnimationSpeed(speed);
    if (rendererRef.current) setAnimState(rendererRef.current.getAnimationState());
  }, []);

  const handleChangeAnimQuantizeFrames = useCallback((frames: number) => {
    rendererRef.current?.setAnimationQuantizeFrames(frames);
    if (rendererRef.current) setAnimState(rendererRef.current.getAnimationState());
  }, []);

  const handleLoadRecentModel = useCallback(async (id: string) => {
    setErrorMsg(null);
    const file = await loadRecentModelFile(id);
    if (!file) {
      setErrorMsg('Cached model file is no longer available.');
      return;
    }
    await handleLoadFile(file);
  }, [handleLoadFile]);

  const handleRemoveRecentModel = useCallback(async (id: string) => {
    const updated = await removeRecentModel(id);
    setRecentModels(updated);
  }, []);

  const handleUpdateMeshPart = useCallback((id: string, patch: Partial<MeshPartInfo>) => {
    rendererRef.current?.updateMeshPart(id, patch);
    setMeshParts((prev) =>
      prev.map((part) => (part.id === id ? { ...part, ...patch } : part))
    );
  }, []);

  const handleAssignMeshTexture = useCallback(async (id: string, file: File) => {
    if (!rendererRef.current) return;
    setErrorMsg(null);
    try {
      await rendererRef.current.assignMeshTexture(id, file);
      setMeshParts(rendererRef.current.getMeshParts());
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load texture image.');
    }
  }, []);

  const handleRemoveMeshTexture = useCallback((id: string) => {
    if (!rendererRef.current) return;
    rendererRef.current.removeMeshTexture(id);
    setMeshParts(rendererRef.current.getMeshParts());
  }, []);

  const handleAssignMeshNormalMap = useCallback(async (id: string, file: File) => {
    if (!rendererRef.current) return;
    setErrorMsg(null);
    try {
      await rendererRef.current.assignMeshNormalMap(id, file);
      setMeshParts(rendererRef.current.getMeshParts());
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load normal map image.');
    }
  }, []);

  const handleRemoveMeshNormalMap = useCallback((id: string) => {
    if (!rendererRef.current) return;
    rendererRef.current.removeMeshNormalMap(id);
    setMeshParts(rendererRef.current.getMeshParts());
  }, []);

  const handleSaveCameraBookmark = useCallback(
    (name: string) => {
      if (!rendererRef.current) return;
      const cam = rendererRef.current.getCameraState();
      const bm: CameraBookmark = {
        id: `cam-${Date.now()}`,
        name,
        ...cam,
      };
      const updated = [...cameraBookmarks, bm];
      setCameraBookmarks(updated);
      saveCameraBookmarks(updated);
    },
    [cameraBookmarks]
  );

  const handleApplyCameraBookmark = useCallback((bm: CameraBookmark) => {
    setSettings((prev) => ({ ...prev, cameraMode: bm.mode }));
    rendererRef.current?.applyCameraState(bm);
  }, []);

  const handleDeleteCameraBookmark = useCallback(
    (id: string) => {
      const updated = cameraBookmarks.filter((b) => b.id !== id);
      setCameraBookmarks(updated);
      saveCameraBookmarks(updated);
    },
    [cameraBookmarks]
  );

  const handleSaveProject = useCallback(async () => {
    if (!rendererRef.current) return;
    setErrorMsg(null);
    try {
      let modelData: PixelatorProjectFile['model'];
      if (activeBuiltinId) {
        modelData = { kind: 'builtin', builtinId: activeBuiltinId };
      } else if (currentModelFileRef.current) {
        const buf = await currentModelFileRef.current.arrayBuffer();
        modelData = {
          kind: 'file',
          name: currentModelFileRef.current.name,
          dataBase64: arrayBufferToBase64(buf),
        };
      } else {
        modelData = { kind: 'builtin', builtinId: 'robot' };
      }

      const curAnim = rendererRef.current.getAnimationState();
      const project: PixelatorProjectFile = {
        version: 1,
        savedAt: new Date().toISOString(),
        model: modelData,
        settings: cloneSettings(settings),
        exportOptions: { ...exportOptions },
        camera: rendererRef.current.getCameraState(),
        cameraBookmarks: [...cameraBookmarks],
        animation: {
          activeClipIndex: curAnim.activeClipIndex,
          time: curAnim.time,
          playing: curAnim.playing,
          speed: curAnim.speed,
          quantizeFrames: curAnim.quantizeFrames,
        },
        meshParts: rendererRef.current.serializeMeshParts(),
      };

      downloadProjectFile(project, activeModelName);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save project file.');
    }
  }, [activeBuiltinId, activeModelName, cameraBookmarks, exportOptions, settings]);

  const handleLoadProject = useCallback(async (file: File) => {
    if (!rendererRef.current) return;
    setErrorMsg(null);
    try {
      const text = await file.text();
      const project = JSON.parse(text) as PixelatorProjectFile;
      if (project.version !== 1 || !project.settings || !project.model) {
        throw new Error('Invalid Pixelator project file.');
      }

      if (project.model.kind === 'builtin') {
        const id = project.model.builtinId;
        currentModelFileRef.current = null;
        setActiveBuiltinId(id);
        const labelMap: Record<BuiltinModelId, string> = {
          robot: 'Robot',
          sword: 'Sword',
          chest: 'Chest',
          crystal: 'Crystal',
          torusKnot: 'Torus Knot',
        };
        setActiveModelName(labelMap[id] ?? id);
        rendererRef.current.setModel(createBuiltinModel(id));
      } else {
        const restoredFile = base64ToFile(project.model.dataBase64, project.model.name);
        const { model, animations } = await loadModelFromFile(restoredFile);
        currentModelFileRef.current = restoredFile;
        setActiveBuiltinId(null);
        setActiveModelName(restoredFile.name);
        rendererRef.current.setModel(model, animations);
        const updatedRecent = await saveRecentModel(restoredFile);
        setRecentModels(updatedRecent);
      }

      if (project.meshParts?.length) {
        await rendererRef.current.applyMeshPartOverrides(project.meshParts);
      }
      setMeshParts(rendererRef.current.getMeshParts());

      const restoredSettings = cloneSettings(project.settings);
      setSettings(restoredSettings);
      setActivePresetId(null);
      if (project.exportOptions) {
        setExportOptions(project.exportOptions);
      }
      if (Array.isArray(project.cameraBookmarks)) {
        setCameraBookmarks(project.cameraBookmarks);
        saveCameraBookmarks(project.cameraBookmarks);
      }

      rendererRef.current.applySettings(restoredSettings);
      if (project.camera) {
        rendererRef.current.applyCameraState(project.camera);
      }

      if (project.animation) {
        rendererRef.current.selectAnimationClip(project.animation.activeClipIndex ?? 0);
        rendererRef.current.setAnimationSpeed(project.animation.speed ?? 1);
        rendererRef.current.setAnimationQuantizeFrames(project.animation.quantizeFrames ?? 0);
        rendererRef.current.seekAnimation(project.animation.time ?? 0);
        rendererRef.current.setAnimationPlaying(project.animation.playing ?? true);
      }
      setAnimState(rendererRef.current.getAnimationState());
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load project file.');
    }
  }, []);

  const handleExport = useCallback(async () => {
    if (!rendererRef.current || isExporting) return;
    setIsExporting(true);
    setErrorMsg(null);
    try {
      await exportTransparentPng(rendererRef.current, exportOptions, activeModelName);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Export failed.');
    } finally {
      setIsExporting(false);
    }
  }, [exportOptions, activeModelName, isExporting]);

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="toolbar-group">
          <div className="brand" style={{ marginRight: 8 }}>
            <Box size={18} color="#41a6f6" />
            <span>PIXELATOR</span>
          </div>

          <button
            type="button"
            className={`btn ${activeTab === '3d' ? 'active' : ''}`}
            onClick={() => setActiveTab('3d')}
          >
            <Box size={13} />
            3D → Pixel Art
          </button>
          <button
            type="button"
            className={`btn ${activeTab === 'image' ? 'active' : ''}`}
            onClick={() => setActiveTab('image')}
          >
            <ImageIcon size={13} />
            Image → Pixel Art
          </button>
          <button
            type="button"
            className={`btn ${activeTab === 'rig2d' ? 'active' : ''}`}
            onClick={() => setActiveTab('rig2d')}
          >
            <Bone size={13} />
            2D Bone Anim
          </button>
        </div>

        {activeTab === '3d' ? (
          <div className="toolbar-group">
            <input
              ref={projectInputRef}
              type="file"
              accept=".json,.pixelator.json"
              style={{ display: 'none' }}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleLoadProject(file);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              className="btn"
              onClick={handleSaveProject}
              title="Save complete project (.pixelator.json)"
            >
              <Save size={13} />
              Save Project
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => projectInputRef.current?.click()}
              title="Load saved project (.pixelator.json)"
            >
              <FolderOpen size={13} />
              Load Project
            </button>

            <span style={{ width: 1, height: 18, background: 'var(--border)', margin: '0 2px' }} />

            <Camera size={14} color="#8b95ab" />
            {CAMERA_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                className="btn"
                onClick={() => rendererRef.current?.setCameraPreset(preset.id)}
              >
                {preset.label}
              </button>
            ))}
          </div>
        ) : (
          <span className="brand-badge">2D Image → Pixel Art Studio</span>
        )}
      </header>

      <div className="app-layout" style={{ display: activeTab === '3d' ? 'grid' : 'none' }}>
        <div className="viewport-column">
          {errorMsg && <div className="error-banner">{errorMsg}</div>}

          <Viewport
            settings={settings}
            onCanvasReady={handleCanvasReady}
            onViewportResize={handleViewportResize}
            onDropFile={handleLoadFile}
          />
        </div>

      <aside className="sidebar">
        <ControlPanel
          settings={settings}
          activeModelName={activeModelName}
          activeBuiltinId={activeBuiltinId}
          meshParts={meshParts}
          animState={animState}
          recentModels={recentModels}
          stylePresets={allStylePresets}
          activePresetId={activePresetId}
          cameraBookmarks={cameraBookmarks}
          onChange={handleSettingsChange}
          onReset={handleReset}
          onSelectBuiltin={handleSelectBuiltin}
          onUploadFile={handleLoadFile}
          onLoadRecentModel={handleLoadRecentModel}
          onRemoveRecentModel={handleRemoveRecentModel}
          onApplyStylePreset={handleApplyStylePreset}
          onSaveStylePreset={handleSaveStylePreset}
          onDeleteStylePreset={handleDeleteStylePreset}
          onSaveCameraBookmark={handleSaveCameraBookmark}
          onApplyCameraBookmark={handleApplyCameraBookmark}
          onDeleteCameraBookmark={handleDeleteCameraBookmark}
          onUpdateMeshPart={handleUpdateMeshPart}
          onAssignMeshTexture={handleAssignMeshTexture}
          onRemoveMeshTexture={handleRemoveMeshTexture}
          onAssignMeshNormalMap={handleAssignMeshNormalMap}
          onRemoveMeshNormalMap={handleRemoveMeshNormalMap}
          onSelectAnimClip={handleSelectAnimClip}
          onToggleAnimPlay={handleToggleAnimPlay}
          onSeekAnim={handleSeekAnim}
          onChangeAnimSpeed={handleChangeAnimSpeed}
          onChangeAnimQuantizeFrames={handleChangeAnimQuantizeFrames}
        />
        <ExportBar
          settings={settings}
          exportOptions={exportOptions}
          hasAnimations={animState.clips.length > 0}
          isExporting={isExporting}
          onChangeExport={(patch) => setExportOptions((prev) => ({ ...prev, ...patch }))}
          onExport={handleExport}
        />
      </aside>
      </div>

      {activeTab === 'image' && (
        <div className="app-layout">
          <ImagePixelatorView
            settings={settingsImage}
            onChangeSettings={(patch) => setSettingsImage((prev) => ({ ...prev, ...patch }))}
          />
        </div>
      )}

      {activeTab === 'rig2d' && (
        <div className="app-layout">
          <Rig2DView
            settings={settings2D}
            onChangeSettings={(patch) => setSettings2D((prev) => ({ ...prev, ...patch }))}
          />
        </div>
      )}
    </div>
  );
}

export default App;
