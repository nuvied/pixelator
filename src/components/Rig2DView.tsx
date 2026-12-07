import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  BookmarkPlus,
  Crop,
  Download,
  FolderOpen,
  Image as ImageIcon,
  Layers,
  Pause,
  Play,
  Plus,
  Redo2,
  RotateCcw,
  Save,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import * as THREE from 'three';
import { PixelatorSettings } from '../types/pixelator';
import {
  Anim2DClipFile,
  AnimationClip2D,
  Bone2D,
  BonePose2D,
  Rig2DProjectFile,
  SpriteRect,
} from '../types/rig2d';
import {
  computeWorldTransforms,
  createStarterCharacterRig,
  DESIGN_SPACE_SIZE,
  Rig2DRenderer,
  sampleClipPose,
} from '../engine/Rig2DEngine';
import {
  convertExternalAnimations,
  convertExternalRigJson,
  isExternalAnimOnlyJson,
  isExternalRigJson,
} from '../engine/externalRigImporter';
import { CollapsibleSection } from './CollapsibleSection';
import { PaletteSection } from './PaletteSection';
import { PackedSpriteModal, PackedSpriteSheet } from './PackedSpriteModal';

interface Rig2DViewProps {
  settings: PixelatorSettings;
  onChangeSettings: (patch: Partial<PixelatorSettings>) => void;
}

const RESOLUTION_PRESETS = [32, 48, 64, 96, 128, 192, 256];
const SCALES: (1 | 2 | 4 | 8 | 16)[] = [1, 2, 4, 8, 16];
const QUANTIZE_PRESETS = [0, 4, 6, 8, 12, 16];
const SHEET_FRAME_COUNTS = [4, 6, 8, 12, 16, 24];

export const Rig2DView: React.FC<Rig2DViewProps> = ({ settings, onChangeSettings }) => {
  const starter = useMemo(() => createStarterCharacterRig(), []);

  const [bones, setBones] = useState<Bone2D[]>(starter.bones);
  const [clips, setClips] = useState<AnimationClip2D[]>(starter.clips);
  const [activeClipId, setActiveClipId] = useState<string>(starter.clips[0].id);
  const [selectedBoneId, setSelectedBoneId] = useState<string>('torso');

  const [playing, setPlaying] = useState(true);
  const [time, setTime] = useState(0);
  const [speed, setSpeed] = useState(1.0);
  const [quantizeFrames, setQuantizeFrames] = useState(8);

  // Output size & pixelation
  const [pixelWidth, setPixelWidth] = useState(96);
  const [pixelHeight, setPixelHeight] = useState(96);
  const [lockSquare, setLockSquare] = useState(true);
  const [rigScale, setRigScale] = useState(1.1);
  const [rigOffsetX, setRigOffsetX] = useState(0);
  const [rigOffsetY, setRigOffsetY] = useState(0);
  const [rigRotation, setRigRotation] = useState(0);
  const [smoothSprites, setSmoothSprites] = useState(false);
  const [rawColors, setRawColors] = useState(false);
  const [outlineEachPart, setOutlineEachPart] = useState(false);
  const [partOutlineColor, setPartOutlineColor] = useState('#141013');
  const [showBones, setShowBones] = useState(true);

  // Export options
  const [exportMode, setExportMode] = useState<'single' | 'sheet'>('sheet');
  const [sheetFrames, setSheetFrames] = useState(8);
  const [exportScale, setExportScale] = useState<1 | 2 | 4 | 8 | 16>(4);
  const [isExporting, setIsExporting] = useState(false);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<Rig2DRenderer | null>(null);
  const spriteInputRef = useRef<HTMLInputElement | null>(null);
  const packedInputRef = useRef<HTMLInputElement | null>(null);
  const rigFileInputRef = useRef<HTMLInputElement | null>(null);
  const animFileInputRef = useRef<HTMLInputElement | null>(null);
  const [packedSheet, setPackedSheet] = useState<PackedSpriteSheet | null>(null);
  const [showAtlasModal, setShowAtlasModal] = useState(false);
  const [rigError, setRigError] = useState<string | null>(null);
  const [toolMode, setToolMode] = useState<'pose' | 'create'>('pose');
  const [undoStack, setUndoStack] = useState<{ bones: Bone2D[]; selectedBoneId: string }[]>([]);
  const [redoStack, setRedoStack] = useState<{ bones: Bone2D[]; selectedBoneId: string }[]>([]);
  const [createDraft, setCreateDraft] = useState<{
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    altRoot: boolean;
  } | null>(null);
  const [frameSize, setFrameSize] = useState({ width: 512, height: 512 });

  // Dragging state for bone gizmos
  const dragRef = useRef<{
    boneId: string;
    mode: 'rotate' | 'move';
    parentWorldAngle: number;
    startMouseX: number;
    startMouseY: number;
    startBoneX: number;
    startBoneY: number;
  } | null>(null);

  const activeClip = useMemo(
    () => clips.find((c) => c.id === activeClipId) ?? clips[0] ?? null,
    [clips, activeClipId]
  );

  // Compute current pose: if playing or clip has keyframes, sample from clip;
  // allow direct bone edits when paused by storing manual pose override or editing bone directly
  const [manualPose, setManualPose] = useState<Record<string, BonePose2D> | null>(null);

  const currentPose = useMemo(() => {
    if (manualPose) return manualPose;
    if (activeClip && activeClip.keyframes.length > 0) {
      return sampleClipPose(activeClip, bones, time, quantizeFrames);
    }
    const base: Record<string, BonePose2D> = {};
    for (const b of bones) {
      base[b.id] = { x: b.x, y: b.y, angle: b.angle };
    }
    return base;
  }, [manualPose, activeClip, bones, time, quantizeFrames]);

  const worldTransforms = useMemo(
    () => computeWorldTransforms(bones, currentPose),
    [bones, currentPose]
  );

  // Init WebGL renderer
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const engine = new Rig2DRenderer(canvas, pixelWidth, pixelHeight);
    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Playback loop
  useEffect(() => {
    if (!playing || !activeClip || activeClip.duration <= 0) return;
    setManualPose(null);
    let rafId = 0;
    let last = performance.now();

    const tick = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.1);
      last = now;
      setTime((prev) => (prev + dt * speed) % activeClip.duration);
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [playing, speed, activeClip]);

  const triggerRender = useCallback(() => {
    engineRef.current?.render(
      bones,
      currentPose,
      settings,
      pixelWidth,
      pixelHeight,
      rigScale,
      smoothSprites,
      rawColors,
      rigOffsetX,
      rigOffsetY,
      rigRotation,
      outlineEachPart,
      partOutlineColor,
      () => {
        engineRef.current?.render(
          bones,
          currentPose,
          settings,
          pixelWidth,
          pixelHeight,
          rigScale,
          smoothSprites,
          rawColors,
          rigOffsetX,
          rigOffsetY,
          rigRotation,
          outlineEachPart,
          partOutlineColor
        );
      }
    );
  }, [
    bones,
    currentPose,
    settings,
    pixelWidth,
    pixelHeight,
    rigScale,
    smoothSprites,
    rawColors,
    rigOffsetX,
    rigOffsetY,
    rigRotation,
    outlineEachPart,
    partOutlineColor,
  ]);

  useEffect(() => {
    triggerRender();
  }, [triggerRender]);

  const triggerRenderRef = useRef(triggerRender);
  triggerRenderRef.current = triggerRender;

  // Resize viewport to fit aspect ratio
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
      const targetAspect = pixelWidth / Math.max(1, pixelHeight);

      let w = availW;
      let h = w / targetAspect;
      if (h > availH) {
        h = availH;
        w = h * targetAspect;
      }

      const rw = Math.floor(w);
      const rh = Math.floor(h);
      setFrameSize((prev) =>
        prev.width === rw && prev.height === rh ? prev : { width: rw, height: rh }
      );
      engineRef.current?.resizeViewport(rw, rh);
      triggerRenderRef.current();
    };

    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(stage);
    return () => observer.disconnect();
  }, [pixelWidth, pixelHeight]);

  const engineBaseScale = (Math.min(pixelWidth, pixelHeight) / DESIGN_SPACE_SIZE) * rigScale;
  const scaleX = frameSize.width / Math.max(1, pixelWidth);
  const scaleY = frameSize.height / Math.max(1, pixelHeight);

  const rigRotRad = THREE.MathUtils.degToRad(rigRotation);

  const worldToSvg = useCallback(
    (wx: number, wy: number) => {
      const cosR = Math.cos(rigRotRad);
      const sinR = Math.sin(rigRotRad);
      const rx = wx * cosR - wy * sinR;
      const ry = wx * sinR + wy * cosR;
      return {
        x: (pixelWidth / 2 + rigOffsetX + rx * engineBaseScale) * scaleX,
        y: (pixelHeight / 2 + rigOffsetY + ry * engineBaseScale) * scaleY,
      };
    },
    [pixelWidth, pixelHeight, rigOffsetX, rigOffsetY, rigRotRad, engineBaseScale, scaleX, scaleY]
  );

  const clientToWorld = useCallback(
    (clientX: number, clientY: number) => {
      const canvasEl = canvasRef.current;
      if (!canvasEl) return { x: 0, y: 0 };
      const rect = canvasEl.getBoundingClientRect();
      const rx = ((clientX - rect.left) / scaleX - pixelWidth / 2 - rigOffsetX) / engineBaseScale;
      const ry = ((clientY - rect.top) / scaleY - pixelHeight / 2 - rigOffsetY) / engineBaseScale;
      const cosR = Math.cos(-rigRotRad);
      const sinR = Math.sin(-rigRotRad);
      return {
        x: rx * cosR - ry * sinR,
        y: rx * sinR + ry * cosR,
      };
    },
    [pixelWidth, pixelHeight, rigOffsetX, rigOffsetY, rigRotRad, engineBaseScale, scaleX, scaleY]
  );

  const updateActiveBonePose = useCallback(
    (boneId: string, patch: Partial<BonePose2D>) => {
      setPlaying(false);
      setManualPose((prev) => {
        const base = prev ? { ...prev } : { ...currentPose };
        const existing = base[boneId] ?? { x: 0, y: 0, angle: 0 };
        base[boneId] = { ...existing, ...patch };
        return base;
      });
    },
    [currentPose]
  );

  // SVG Bone Drag & Create Handlers
  useEffect(() => {
    const handleMove = (e: PointerEvent) => {
      if (createDraft) {
        const pt = clientToWorld(e.clientX, e.clientY);
        setCreateDraft((prev) => (prev ? { ...prev, x2: pt.x, y2: pt.y } : null));
        return;
      }

      const drag = dragRef.current;
      if (!drag) return;
      const pt = clientToWorld(e.clientX, e.clientY);

      if (drag.mode === 'move') {
        const startPt = clientToWorld(drag.startMouseX, drag.startMouseY);
        const dx = pt.x - startPt.x;
        const dy = pt.y - startPt.y;
        updateActiveBonePose(drag.boneId, {
          x: Math.round((drag.startBoneX + dx) * 10) / 10,
          y: Math.round((drag.startBoneY + dy) * 10) / 10,
        });
      } else {
        const wt = worldTransforms.get(drag.boneId);
        if (!wt) return;
        const worldRad = Math.atan2(pt.y - wt.wy, pt.x - wt.wx);
        const localDeg = THREE.MathUtils.radToDeg(worldRad - drag.parentWorldAngle);
        updateActiveBonePose(drag.boneId, { angle: Math.round(localDeg * 10) / 10 });
      }
    };

    const handleUp = () => {
      if (createDraft) {
        const dx = createDraft.x2 - createDraft.x1;
        const dy = createDraft.y2 - createDraft.y1;
        const length = Math.max(5, Math.round(Math.hypot(dx, dy)));
        const worldAngle = Math.atan2(dy, dx);

        const parentWt =
          !createDraft.altRoot && selectedBoneId
            ? worldTransforms.get(selectedBoneId)
            : undefined;

        let localX = Math.round(createDraft.x1 * 10) / 10;
        let localY = Math.round(createDraft.y1 * 10) / 10;
        let localAngleDeg = Math.round(THREE.MathUtils.radToDeg(worldAngle) * 10) / 10;

        if (parentWt) {
          const relX = createDraft.x1 - parentWt.tipX;
          const relY = createDraft.y1 - parentWt.tipY;
          const cosP = Math.cos(-parentWt.worldAngle);
          const sinP = Math.sin(-parentWt.worldAngle);
          localX = Math.round((relX * cosP - relY * sinP) * 10) / 10;
          localY = Math.round((relX * sinP + relY * cosP) * 10) / 10;
          localAngleDeg =
            Math.round(THREE.MathUtils.radToDeg(worldAngle - parentWt.worldAngle) * 10) / 10;
        }

        const newId = `bone-${Date.now()}`;
        const newBone: Bone2D = {
          id: newId,
          name: `Bone ${bones.length + 1}`,
          parentId: parentWt ? parentWt.bone.id : null,
          x: localX,
          y: localY,
          angle: localAngleDeg,
          length,
          color: '#73eff7',
          sprite: null,
        };
        setBones((prev) => {
          setUndoStack((u) => [...u.slice(-29), { bones: prev, selectedBoneId }]);
          setRedoStack([]);
          return [...prev, newBone];
        });
        setManualPose((prev) => {
          const base = prev ? { ...prev } : { ...currentPose };
          base[newId] = { x: localX, y: localY, angle: localAngleDeg };
          return base;
        });
        setSelectedBoneId(newId);
        setCreateDraft(null);
      }
      dragRef.current = null;
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
    };
  }, [
    bones.length,
    clientToWorld,
    createDraft,
    currentPose,
    selectedBoneId,
    updateActiveBonePose,
    worldTransforms,
  ]);

  const selectedBone = bones.find((b) => b.id === selectedBoneId) ?? bones[0] ?? null;
  const selectedPose = selectedBone ? currentPose[selectedBone.id] : null;

  const handleSetKeyframe = () => {
    if (!activeClip) return;
    const snappedTime = Math.round(time * 100) / 100;
    const poseCopy: Record<string, BonePose2D> = {};
    for (const b of bones) {
      const p = currentPose[b.id] ?? { x: b.x, y: b.y, angle: b.angle };
      poseCopy[b.id] = { ...p };
    }

    setClips((prev) =>
      prev.map((c) => {
        if (c.id !== activeClip.id) return c;
        const existingIdx = c.keyframes.findIndex((k) => Math.abs(k.time - snappedTime) < 0.02);
        const nextKfs = [...c.keyframes];
        if (existingIdx >= 0) {
          nextKfs[existingIdx] = { ...nextKfs[existingIdx], poses: poseCopy };
        } else {
          nextKfs.push({ id: `kf-${Date.now()}`, time: snappedTime, poses: poseCopy });
        }
        return { ...c, keyframes: nextKfs };
      })
    );
    setManualPose(null);
  };

  const handleDeleteKeyframe = (kfId: string) => {
    if (!activeClip) return;
    setClips((prev) =>
      prev.map((c) =>
        c.id === activeClip.id
          ? { ...c, keyframes: c.keyframes.filter((k) => k.id !== kfId) }
          : c
      )
    );
  };

  const handleUndo = useCallback(() => {
    if (undoStack.length === 0) return;
    const prevSnap = undoStack[undoStack.length - 1];
    setRedoStack((r) => [...r, { bones, selectedBoneId }]);
    setUndoStack((u) => u.slice(0, -1));
    setBones(prevSnap.bones);
    setSelectedBoneId(prevSnap.selectedBoneId);
    setManualPose(null);
  }, [undoStack, bones, selectedBoneId]);

  const handleRedo = useCallback(() => {
    if (redoStack.length === 0) return;
    const nextSnap = redoStack[redoStack.length - 1];
    setUndoStack((u) => [...u, { bones, selectedBoneId }]);
    setRedoStack((r) => r.slice(0, -1));
    setBones(nextSnap.bones);
    setSelectedBoneId(nextSnap.selectedBoneId);
    setManualPose(null);
  }, [redoStack, bones, selectedBoneId]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          handleRedo();
        } else {
          handleUndo();
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, handleRedo]);

  const handleAddChildBone = () => {
    const parentId = selectedBone?.id ?? null;
    const id = `bone-${Date.now()}`;
    const newBone: Bone2D = {
      id,
      name: `Bone ${bones.length + 1}`,
      parentId,
      x: 0,
      y: 0,
      angle: 0,
      length: 14,
      color: '#73eff7',
      sprite: null,
    };
    setUndoStack((u) => [...u.slice(-29), { bones, selectedBoneId }]);
    setRedoStack([]);
    setBones((prev) => [...prev, newBone]);
    setSelectedBoneId(id);
  };

  const handleDeleteBone = (id: string) => {
    if (bones.length <= 1) return;
    // Also remove descendants
    const toRemove = new Set<string>([id]);
    let added = true;
    while (added) {
      added = false;
      for (const b of bones) {
        if (b.parentId && toRemove.has(b.parentId) && !toRemove.has(b.id)) {
          toRemove.add(b.id);
          added = true;
        }
      }
    }
    const next = bones.filter((b) => !toRemove.has(b.id));
    if (next.length === 0) return;
    setUndoStack((u) => [...u.slice(-29), { bones, selectedBoneId }]);
    setRedoStack([]);
    setBones(next);
    if (toRemove.has(selectedBoneId)) {
      setSelectedBoneId(next[0]?.id ?? '');
    }
  };

  const handleAttachSprite = async (file: File) => {
    if (!selectedBone) return;
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error('Failed to read image'));
      reader.readAsDataURL(file);
    });

    setBones((prev) =>
      prev.map((b) =>
        b.id === selectedBone.id
          ? {
              ...b,
              sprite: {
                name: file.name,
                dataUrl,
                offsetX: b.length * 0.5,
                offsetY: 0,
                scale: 0.5,
                zIndex: b.sprite?.zIndex ?? 5,
                rotationOffset: 90,
              },
            }
          : b
      )
    );
  };

  const handleLoadPackedSheet = async (file: File) => {
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error('Failed to read packed sprite'));
      reader.readAsDataURL(file);
    });

    const dims = await new Promise<{ width: number; height: number }>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
      img.onerror = () => reject(new Error('Failed to decode packed sprite'));
      img.src = dataUrl;
    });

    setPackedSheet({ name: file.name, dataUrl, width: dims.width, height: dims.height });
    setShowAtlasModal(true);
  };

  const handleAssignAtlasRect = (boneId: string, rect: SpriteRect) => {
    if (!packedSheet) return;
    setBones((prev) =>
      prev.map((b) =>
        b.id === boneId
          ? {
              ...b,
              sprite: {
                name: `${packedSheet.name} [${rect.x},${rect.y} ${rect.w}×${rect.h}]`,
                dataUrl: packedSheet.dataUrl,
                srcRect: rect,
                offsetX: b.sprite?.offsetX ?? b.length * 0.5,
                offsetY: b.sprite?.offsetY ?? 0,
                scale: b.sprite?.scale ?? 1.0,
                zIndex: b.sprite?.zIndex ?? 5,
                rotationOffset: b.sprite?.rotationOffset ?? 90,
              },
            }
          : b
      )
    );
  };

  const downloadJson = (data: unknown, filename: string) => {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleSaveRigProject = () => {
    setRigError(null);
    const project: Rig2DProjectFile = {
      version: 1,
      kind: 'rig2d-project',
      savedAt: new Date().toISOString(),
      bones,
      clips,
      activeClipId: activeClip?.id ?? '',
      packedSheet,
      pixelWidth,
      pixelHeight,
      lockSquare,
      rigScale,
      smoothSprites,
      quantizeFrames,
    };
    downloadJson(project, 'character.rig2d.json');
  };

  const handleLoadRigProject = async (file: File) => {
    setRigError(null);
    try {
      const text = await file.text();
      const raw = JSON.parse(text) as unknown;
      const data: Partial<Rig2DProjectFile> = isExternalRigJson(raw)
        ? convertExternalRigJson(raw)
        : (raw as Partial<Rig2DProjectFile>);

      if (!Array.isArray(data.bones) || data.bones.length === 0) {
        throw new Error('Invalid 2D rig file: missing skeleton bones.');
      }
      setUndoStack((u) => [...u.slice(-29), { bones, selectedBoneId }]);
      setRedoStack([]);
      setPlaying(false);
      setManualPose(null);
      setBones(data.bones);
      setSelectedBoneId(data.bones[0].id);
      if (Array.isArray(data.clips) && data.clips.length > 0) {
        setClips(data.clips);
        setActiveClipId(
          data.activeClipId && data.clips.some((c) => c.id === data.activeClipId)
            ? data.activeClipId
            : data.clips[0].id
        );
      } else {
        setClips([]);
        setActiveClipId('');
      }
      setPackedSheet(data.packedSheet ?? null);
      if (typeof data.pixelWidth === 'number') setPixelWidth(data.pixelWidth);
      if (typeof data.pixelHeight === 'number') setPixelHeight(data.pixelHeight);
      if (typeof data.lockSquare === 'boolean') setLockSquare(data.lockSquare);
      if (typeof data.rigScale === 'number') setRigScale(data.rigScale);
      if (typeof data.smoothSprites === 'boolean') setSmoothSprites(data.smoothSprites);
      if (typeof data.quantizeFrames === 'number') setQuantizeFrames(data.quantizeFrames);
      setTime(0);
    } catch (err) {
      setRigError(err instanceof Error ? err.message : 'Failed to load 2D rig file.');
    }
  };

  const handleSaveAnimClips = () => {
    setRigError(null);
    const payload: Anim2DClipFile = {
      version: 1,
      kind: 'rig2d-clips',
      savedAt: new Date().toISOString(),
      clips,
    };
    downloadJson(payload, 'animations.anim2d.json');
  };

  const handleLoadAnimClips = async (file: File) => {
    setRigError(null);
    try {
      const text = await file.text();
      const raw = JSON.parse(text) as unknown;
      let loadedClips: AnimationClip2D[] | undefined;

      if (isExternalRigJson(raw)) {
        loadedClips = convertExternalRigJson(raw).clips;
      } else if (isExternalAnimOnlyJson(raw)) {
        loadedClips = convertExternalAnimations(raw.Animations, bones);
      } else {
        loadedClips = (raw as { clips?: AnimationClip2D[] }).clips;
      }

      if (!Array.isArray(loadedClips) || loadedClips.length === 0) {
        throw new Error('Invalid animation file: no clips found.');
      }
      setPlaying(false);
      setManualPose(null);
      setClips(loadedClips);
      setActiveClipId(loadedClips[0].id);
      setTime(0);
    } catch (err) {
      setRigError(err instanceof Error ? err.message : 'Failed to load animation clips.');
    }
  };

  // Build ordered skeleton hierarchy tree with indentation depth
  const skeletonTree = useMemo(() => {
    const childrenMap = new Map<string | null, Bone2D[]>();
    for (const b of bones) {
      const key = b.parentId && bones.some((p) => p.id === b.parentId) ? b.parentId : null;
      const list = childrenMap.get(key) ?? [];
      list.push(b);
      childrenMap.set(key, list);
    }
    const result: { bone: Bone2D; depth: number }[] = [];
    const visited = new Set<string>();
    const walk = (parentId: string | null, depth: number) => {
      const kids = childrenMap.get(parentId) ?? [];
      for (const b of kids) {
        if (visited.has(b.id)) continue;
        visited.add(b.id);
        result.push({ bone: b, depth });
        walk(b.id, depth + 1);
      }
    };
    walk(null, 0);
    for (const b of bones) {
      if (!visited.has(b.id)) result.push({ bone: b, depth: 0 });
    }
    return result;
  }, [bones]);

  // Descendants of selected bone (cannot be chosen as its own parent)
  const invalidParentIds = useMemo(() => {
    if (!selectedBone) return new Set<string>();
    const set = new Set<string>([selectedBone.id]);
    let changed = true;
    while (changed) {
      changed = false;
      for (const b of bones) {
        if (b.parentId && set.has(b.parentId) && !set.has(b.id)) {
          set.add(b.id);
          changed = true;
        }
      }
    }
    return set;
  }, [bones, selectedBone]);

  const handleNewSkeleton = () => {
    setRigError(null);
    setPlaying(false);
    setManualPose(null);
    setUndoStack((u) => [...u.slice(-29), { bones, selectedBoneId }]);
    setRedoStack([]);
    const rootBone: Bone2D = {
      id: 'root',
      name: 'Root',
      parentId: null,
      x: 0,
      y: 0,
      angle: -90,
      length: 16,
      color: '#ffcd75',
      sprite: null,
    };
    const emptyClip: AnimationClip2D = {
      id: `clip-${Date.now()}`,
      name: 'Idle',
      duration: 1.0,
      keyframes: [],
    };
    setBones([rootBone]);
    setSelectedBoneId('root');
    setClips([emptyClip]);
    setActiveClipId(emptyClip.id);
    setTime(0);
    setToolMode('create');
  };

  const handleExport = async () => {
    if (!engineRef.current || isExporting) return;
    setIsExporting(true);
    try {
      await engineRef.current.exportPng(bones, activeClip, currentPose, settings, {
        width: pixelWidth,
        height: pixelHeight,
        scale: exportScale,
        rigScale,
        smoothSprites,
        rawColors,
        rigOffsetX,
        rigOffsetY,
        rigRotation,
        outlineEachPart,
        partOutlineColor,
        mode: exportMode,
        frames: sheetFrames,
      });
    } finally {
      setIsExporting(false);
    }
  };

  const outW = pixelWidth * exportScale * (exportMode === 'sheet' ? sheetFrames : 1);
  const outH = pixelHeight * exportScale;

  return (
    <>
      <div className="viewport-column">
        {rigError && <div className="error-banner">{rigError}</div>}
        <div ref={stageRef} className="viewport-stage">
          {/* Top-left Mode Switcher */}
          <div
            style={{
              position: 'absolute',
              top: 12,
              left: 16,
              zIndex: 15,
              display: 'flex',
              gap: 6,
              background: 'rgba(21, 24, 33, 0.9)',
              padding: 4,
              borderRadius: 8,
              border: '1px solid var(--border)',
            }}
          >
            <button
              type="button"
              className={`btn ${toolMode === 'pose' ? 'active' : ''}`}
              style={{ padding: '4px 10px', fontSize: 11 }}
              onClick={() => setToolMode('pose')}
            >
              Pose / Rotate
            </button>
            <button
              type="button"
              className={`btn ${toolMode === 'create' ? 'active' : ''}`}
              style={{ padding: '4px 10px', fontSize: 11 }}
              onClick={() => {
                setPlaying(false);
                setToolMode('create');
              }}
            >
              + Create Bone
            </button>
            <span style={{ width: 1, height: 18, background: 'var(--border)', margin: '0 2px' }} />
            <button
              type="button"
              className="btn"
              style={{ padding: '4px 8px', fontSize: 11 }}
              disabled={undoStack.length === 0}
              onClick={handleUndo}
              title="Undo bone edit (Ctrl+Z)"
            >
              <Undo2 size={12} />
            </button>
            <button
              type="button"
              className="btn"
              style={{ padding: '4px 8px', fontSize: 11 }}
              disabled={redoStack.length === 0}
              onClick={handleRedo}
              title="Redo bone edit (Ctrl+Y)"
            >
              <Redo2 size={12} />
            </button>
          </div>

          {/* Top-right Save / Load 2D Rig */}
          <div
            style={{
              position: 'absolute',
              top: 12,
              right: 16,
              zIndex: 15,
              display: 'flex',
              gap: 6,
              background: 'rgba(21, 24, 33, 0.9)',
              padding: 4,
              borderRadius: 8,
              border: '1px solid var(--border)',
            }}
          >
            <input
              ref={rigFileInputRef}
              type="file"
              accept=".json,.rig2d.json"
              style={{ display: 'none' }}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleLoadRigProject(f);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              className="btn"
              style={{ padding: '4px 10px', fontSize: 11 }}
              onClick={handleNewSkeleton}
              title="Start a blank new skeleton with a single Root bone"
            >
              <Plus size={12} />
              New Skeleton
            </button>
            <button
              type="button"
              className="btn"
              style={{ padding: '4px 10px', fontSize: 11 }}
              onClick={handleSaveRigProject}
              title="Save skeleton structure, sprites, and animations (.rig2d.json)"
            >
              <Save size={12} />
              Save Rig
            </button>
            <button
              type="button"
              className="btn"
              style={{ padding: '4px 10px', fontSize: 11 }}
              onClick={() => rigFileInputRef.current?.click()}
              title="Open saved 2D skeleton & animations (.rig2d.json)"
            >
              <FolderOpen size={12} />
              Open Rig
            </button>
          </div>

          <div
            className={`canvas-frame ${settings.checkerboardPreview ? 'checkerboard-bg' : ''}`}
            style={{
              width: frameSize.width,
              height: frameSize.height,
              backgroundColor: settings.checkerboardPreview ? undefined : settings.previewBgColor,
            }}
          >
            <canvas ref={canvasRef} className="pixel-canvas" style={{ cursor: 'default' }} />

            {(showBones || toolMode === 'create') && (
              <svg
                width={frameSize.width}
                height={frameSize.height}
                style={{
                  position: 'absolute',
                  inset: 0,
                  pointerEvents: 'all',
                  overflow: 'visible',
                  cursor: toolMode === 'create' ? 'crosshair' : 'default',
                }}
                onContextMenu={(e) => e.preventDefault()}
                onPointerDown={(e) => {
                  if (toolMode !== 'create' || e.button !== 0) return;
                  e.stopPropagation();
                  setPlaying(false);
                  const pt = clientToWorld(e.clientX, e.clientY);
                  setCreateDraft({
                    x1: pt.x,
                    y1: pt.y,
                    x2: pt.x,
                    y2: pt.y,
                    altRoot: e.altKey,
                  });
                }}
              >
                {Array.from(worldTransforms.values()).map((wt) => {
                  const s = worldToSvg(wt.wx, wt.wy);
                  const t = worldToSvg(wt.tipX, wt.tipY);
                  const sx = s.x;
                  const sy = s.y;
                  const tx = t.x;
                  const ty = t.y;
                  const isSel = wt.bone.id === selectedBoneId;
                  const parentWt = wt.bone.parentId
                    ? worldTransforms.get(wt.bone.parentId)
                    : undefined;
                  const parentAngle = parentWt ? parentWt.worldAngle : 0;

                  return (
                    <g
                      key={wt.bone.id}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        handleDeleteBone(wt.bone.id);
                      }}
                    >
                      {/* Bone segment */}
                      <line
                        x1={sx}
                        y1={sy}
                        x2={tx}
                        y2={ty}
                        stroke={isSel ? '#ffffff' : wt.bone.color}
                        strokeWidth={isSel ? 4 : 2.5}
                        strokeLinecap="round"
                        style={{ cursor: toolMode === 'create' ? 'crosshair' : 'grab' }}
                        onPointerDown={(e) => {
                          if (toolMode === 'create' || e.button !== 0) return;
                          e.stopPropagation();
                          setSelectedBoneId(wt.bone.id);
                          const p = currentPose[wt.bone.id] ?? wt.bone;
                          dragRef.current = {
                            boneId: wt.bone.id,
                            mode: e.shiftKey || wt.bone.parentId === null ? 'move' : 'rotate',
                            parentWorldAngle: parentAngle,
                            startMouseX: e.clientX,
                            startMouseY: e.clientY,
                            startBoneX: p.x,
                            startBoneY: p.y,
                          };
                        }}
                      />
                      {/* Root/Joint circle (drag to move if root or Shift) */}
                      <circle
                        cx={sx}
                        cy={sy}
                        r={isSel ? 5.5 : 4}
                        fill={isSel ? '#41a6f6' : '#0d0f14'}
                        stroke={wt.bone.color}
                        strokeWidth={2}
                        style={{
                          cursor:
                            toolMode === 'create'
                              ? 'crosshair'
                              : wt.bone.parentId === null
                              ? 'move'
                              : 'pointer',
                        }}
                        onPointerDown={(e) => {
                          if (toolMode === 'create' || e.button !== 0) return;
                          e.stopPropagation();
                          setSelectedBoneId(wt.bone.id);
                          const p = currentPose[wt.bone.id] ?? wt.bone;
                          dragRef.current = {
                            boneId: wt.bone.id,
                            mode: wt.bone.parentId === null || e.shiftKey ? 'move' : 'rotate',
                            parentWorldAngle: parentAngle,
                            startMouseX: e.clientX,
                            startMouseY: e.clientY,
                            startBoneX: p.x,
                            startBoneY: p.y,
                          };
                        }}
                      />
                      {/* Tip handle (drag to rotate) */}
                      <circle
                        cx={tx}
                        cy={ty}
                        r={isSel ? 4.5 : 3}
                        fill={wt.bone.color}
                        stroke="#0d0f14"
                        strokeWidth={1.5}
                        style={{ cursor: 'crosshair' }}
                        onPointerDown={(e) => {
                          if (toolMode === 'create' || e.button !== 0) return;
                          e.stopPropagation();
                          setSelectedBoneId(wt.bone.id);
                          const p = currentPose[wt.bone.id] ?? wt.bone;
                          dragRef.current = {
                            boneId: wt.bone.id,
                            mode: 'rotate',
                            parentWorldAngle: parentAngle,
                            startMouseX: e.clientX,
                            startMouseY: e.clientY,
                            startBoneX: p.x,
                            startBoneY: p.y,
                          };
                        }}
                      />
                    </g>
                  );
                })}

                {/* Live Create Bone Preview */}
                {createDraft && (() => {
                  const p1 = worldToSvg(createDraft.x1, createDraft.y1);
                  const p2 = worldToSvg(createDraft.x2, createDraft.y2);
                  return (
                    <g pointerEvents="none">
                      <line
                        x1={p1.x}
                        y1={p1.y}
                        x2={p2.x}
                        y2={p2.y}
                        stroke="#73eff7"
                        strokeWidth={3}
                        strokeDasharray="5 4"
                      />
                      <circle cx={p1.x} cy={p1.y} r={5} fill="#73eff7" />
                      <circle cx={p2.x} cy={p2.y} r={4} fill="#ffffff" />
                    </g>
                  );
                })()}
              </svg>
            )}
          </div>

          <div className="viewport-hint">
            {toolMode === 'create'
              ? 'Drag on canvas to draw new child bone (Alt+drag for root bone)'
              : `Click bone to select • Drag tip to rotate • Drag root (or Shift+drag) to move • ${pixelWidth}×${pixelHeight} px`}
          </div>
        </div>
      </div>

      <aside className="sidebar">
        <div className="sidebar-scroll">
          {/* Output Size & Pixelation */}
          <CollapsibleSection
            title="Output Size & Pixel"
            right={
              <label style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 11, textTransform: 'none', fontWeight: 500 }}>
                <input
                  type="checkbox"
                  checked={lockSquare}
                  onChange={(e) => {
                    const lock = e.target.checked;
                    setLockSquare(lock);
                    if (lock) setPixelHeight(pixelWidth);
                  }}
                />
                Square
              </label>
            }
          >

            <div className="pill-grid">
              {RESOLUTION_PRESETS.map((size) => (
                <button
                  key={size}
                  type="button"
                  className={`pill-btn ${pixelWidth === size && pixelHeight === size ? 'active' : ''}`}
                  onClick={() => {
                    setPixelWidth(size);
                    if (lockSquare) setPixelHeight(size);
                  }}
                >
                  {size}px
                </button>
              ))}
            </div>

            <div className="grid-2">
              <div className="control-row">
                <span className="control-header">Width</span>
                <input
                  type="number"
                  min={16}
                  max={512}
                  value={pixelWidth}
                  onChange={(e) => {
                    const v = Math.max(16, Math.min(512, Number(e.target.value) || 16));
                    setPixelWidth(v);
                    if (lockSquare) setPixelHeight(v);
                  }}
                />
              </div>
              <div className="control-row">
                <span className="control-header">Height</span>
                <input
                  type="number"
                  min={16}
                  max={512}
                  disabled={lockSquare}
                  value={pixelHeight}
                  onChange={(e) => setPixelHeight(Math.max(16, Math.min(512, Number(e.target.value) || 16)))}
                />
              </div>
            </div>

            <div className="control-row">
              <div className="control-header">
                <span>Character Scale</span>
                <span className="control-value">{rigScale.toFixed(2)}×</span>
              </div>
              <input
                type="range"
                min={0.1}
                max={6.0}
                step={0.05}
                value={rigScale}
                onChange={(e) => setRigScale(Number(e.target.value))}
              />
            </div>

            <div className="control-row">
              <div className="control-header">
                <span>Rig Rotation</span>
                <span className="control-value">{rigRotation}°</span>
              </div>
              <input
                type="range"
                min={-180}
                max={180}
                step={1}
                value={rigRotation}
                onChange={(e) => setRigRotation(Number(e.target.value))}
              />
            </div>

            <div className="grid-2">
              <div className="control-row">
                <div className="control-header">
                  <span>Rig Offset X</span>
                  <span className="control-value">{rigOffsetX}px</span>
                </div>
                <input
                  type="range"
                  min={-128}
                  max={128}
                  step={1}
                  value={rigOffsetX}
                  onChange={(e) => setRigOffsetX(Number(e.target.value))}
                />
              </div>
              <div className="control-row">
                <div className="control-header">
                  <span>Rig Offset Y</span>
                  <span className="control-value">{rigOffsetY}px</span>
                </div>
                <input
                  type="range"
                  min={-128}
                  max={128}
                  step={1}
                  value={rigOffsetY}
                  onChange={(e) => setRigOffsetY(Number(e.target.value))}
                />
              </div>
            </div>

            {(rigOffsetX !== 0 || rigOffsetY !== 0 || rigRotation !== 0) && (
              <button
                type="button"
                className="pill-btn"
                onClick={() => {
                  setRigOffsetX(0);
                  setRigOffsetY(0);
                  setRigRotation(0);
                }}
              >
                Reset Rig Transform
              </button>
            )}

            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 11 }}>
                <input
                  type="checkbox"
                  checked={showBones}
                  onChange={(e) => setShowBones(e.target.checked)}
                />
                Show Bones
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 11 }}>
                <input
                  type="checkbox"
                  checked={smoothSprites}
                  onChange={(e) => setSmoothSprites(e.target.checked)}
                />
                Smooth Sprites
              </label>
            </div>

            <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11 }}>
              <input
                type="checkbox"
                checked={rawColors}
                onChange={(e) => setRawColors(e.target.checked)}
              />
              Exact Sprite Colors (No Quantization)
            </label>
          </CollapsibleSection>

          {/* 2D Bone Animation Timeline */}
          <CollapsibleSection
            title="2D Animation"
            right={
              <button
                type="button"
                className="pill-btn"
                onClick={() => {
                  const id = `clip-${Date.now()}`;
                  const newClip: AnimationClip2D = {
                    id,
                    name: `Clip ${clips.length + 1}`,
                    duration: 1.0,
                    keyframes: [],
                  };
                  setClips((prev) => [...prev, newClip]);
                  setActiveClipId(id);
                  setTime(0);
                  setPlaying(false);
                }}
              >
                + New Clip
              </button>
            }
          >

            <input
              ref={animFileInputRef}
              type="file"
              accept=".json,.anim2d.json,.rig2d.json"
              style={{ display: 'none' }}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleLoadAnimClips(f);
                e.target.value = '';
              }}
            />

            <div className="grid-2">
              <button
                type="button"
                className="btn"
                style={{ fontSize: 11, padding: '4px 8px' }}
                onClick={handleSaveAnimClips}
                title="Save animation clips (.anim2d.json)"
              >
                <Save size={11} />
                Save Anims
              </button>
              <button
                type="button"
                className="btn"
                style={{ fontSize: 11, padding: '4px 8px' }}
                onClick={() => animFileInputRef.current?.click()}
                title="Load animation clips onto current skeleton"
              >
                <FolderOpen size={11} />
                Load Anims
              </button>
            </div>

            <div className="control-row">
              <select
                value={activeClip?.id ?? ''}
                onChange={(e) => {
                  setActiveClipId(e.target.value);
                  setManualPose(null);
                  setTime(0);
                }}
              >
                {clips.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.duration.toFixed(2)}s • {c.keyframes.length} keys)
                  </option>
                ))}
              </select>
            </div>

            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                className={`btn ${playing ? 'active' : ''}`}
                style={{ flex: 1 }}
                onClick={() => {
                  setManualPose(null);
                  setPlaying((p) => !p);
                }}
              >
                {playing ? <Pause size={13} /> : <Play size={13} />}
                {playing ? 'Pause' : 'Play'}
              </button>
              <button
                type="button"
                className="btn"
                title="Reset to 0.00s"
                onClick={() => {
                  setPlaying(false);
                  setManualPose(null);
                  setTime(0);
                }}
              >
                <RotateCcw size={13} />
              </button>
              <button
                type="button"
                className="btn btn-primary"
                title="Save current pose as keyframe at current time"
                onClick={handleSetKeyframe}
              >
                <BookmarkPlus size={13} />
                Key
              </button>
            </div>

            {activeClip && (
              <>
                <div className="control-row">
                  <div className="control-header">
                    <span>Timeline</span>
                    <span className="control-value">
                      {time.toFixed(2)}s / {activeClip.duration.toFixed(2)}s
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={Math.max(0.1, activeClip.duration)}
                    step={0.01}
                    value={time}
                    onChange={(e) => {
                      setPlaying(false);
                      setManualPose(null);
                      setTime(Number(e.target.value));
                    }}
                  />
                </div>

                {activeClip.keyframes.length > 0 && (
                  <div className="pill-grid">
                    {[...activeClip.keyframes]
                      .sort((a, b) => a.time - b.time)
                      .map((kf) => (
                        <div
                          key={kf.id}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 3,
                            border: `1px solid ${
                              Math.abs(kf.time - time) < 0.03 ? 'var(--accent)' : 'var(--border)'
                            }`,
                            borderRadius: 4,
                            background: 'var(--bg-input)',
                            paddingRight: 3,
                          }}
                        >
                          <button
                            type="button"
                            className="pill-btn"
                            style={{ border: 'none', background: 'transparent' }}
                            onClick={() => {
                              setPlaying(false);
                              setManualPose(null);
                              setTime(kf.time);
                            }}
                          >
                            {kf.time.toFixed(2)}s
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteKeyframe(kf.id)}
                            title="Delete keyframe"
                            style={{
                              background: 'none',
                              border: 'none',
                              color: 'var(--text-muted)',
                              cursor: 'pointer',
                              padding: 1,
                              display: 'flex',
                            }}
                          >
                            <X size={10} />
                          </button>
                        </div>
                      ))}
                  </div>
                )}

                <div className="grid-2">
                  <div className="control-row">
                    <div className="control-header">
                      <span>Speed</span>
                      <span className="control-value">{speed.toFixed(2)}×</span>
                    </div>
                    <input
                      type="range"
                      min={0.25}
                      max={2.5}
                      step={0.05}
                      value={speed}
                      onChange={(e) => setSpeed(Number(e.target.value))}
                    />
                  </div>
                  <div className="control-row">
                    <div className="control-header">
                      <span>Duration</span>
                      <span className="control-value">{activeClip.duration.toFixed(1)}s</span>
                    </div>
                    <input
                      type="range"
                      min={0.2}
                      max={4.0}
                      step={0.1}
                      value={activeClip.duration}
                      onChange={(e) => {
                        const d = Number(e.target.value);
                        setClips((prev) =>
                          prev.map((c) => (c.id === activeClip.id ? { ...c, duration: d } : c))
                        );
                      }}
                    />
                  </div>
                </div>

                <div className="control-row">
                  <div className="control-header">
                    <span>Quantize Frames</span>
                    <span className="control-value">
                      {quantizeFrames >= 2 ? `${quantizeFrames}f` : 'Smooth'}
                    </span>
                  </div>
                  <div className="pill-grid">
                    {QUANTIZE_PRESETS.map((q) => (
                      <button
                        key={q}
                        type="button"
                        className={`pill-btn ${quantizeFrames === q ? 'active' : ''}`}
                        onClick={() => setQuantizeFrames(q)}
                      >
                        {q === 0 ? 'Smooth' : `${q}f`}
                      </button>
                    ))}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 2 }}>
                    <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>Custom (0=Smooth):</span>
                    <input
                      type="number"
                      min={0}
                      max={64}
                      value={quantizeFrames}
                      onChange={(e) => {
                        const v = Math.max(0, Math.min(64, Math.floor(Number(e.target.value) || 0)));
                        setQuantizeFrames(v === 1 ? 2 : v);
                      }}
                      style={{ width: 64, padding: '3px 6px', fontSize: 11 }}
                    />
                  </div>
                </div>
              </>
            )}
          </CollapsibleSection>

          {/* Bones & Sprites Editor */}
          <CollapsibleSection
            title="Bones & Sprites"
            right={
              <button
                type="button"
                className="pill-btn"
                style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}
                onClick={handleAddChildBone}
              >
                <Plus size={10} />
                Add Bone
              </button>
            }
          >

            {/* Packed Sprite Atlas Loader */}
            <input
              ref={packedInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              style={{ display: 'none' }}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleLoadPackedSheet(f);
                e.target.value = '';
              }}
            />
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                className="btn"
                style={{ flex: 1, fontSize: 11, padding: '5px 8px' }}
                onClick={() => packedInputRef.current?.click()}
              >
                <Layers size={12} />
                {packedSheet ? `Sheet: ${packedSheet.name}` : 'Load Packed Sprite'}
              </button>
              {packedSheet && (
                <button
                  type="button"
                  className="btn btn-primary"
                  style={{ fontSize: 11, padding: '5px 8px' }}
                  onClick={() => setShowAtlasModal(true)}
                  title="Pick rect region from packed sprite for selected bone"
                >
                  <Crop size={12} />
                  Pick Rect
                </button>
              )}
            </div>

            {/* Skeleton Hierarchy Tree */}
            <div
              style={{
                maxHeight: 155,
                overflowY: 'auto',
                background: 'var(--bg-input)',
                border: '1px solid var(--border)',
                borderRadius: 6,
                padding: 4,
                display: 'flex',
                flexDirection: 'column',
                gap: 2,
              }}
            >
              {skeletonTree.map(({ bone: b, depth }) => {
                const isSel = b.id === selectedBoneId;
                return (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => setSelectedBoneId(b.id)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                      padding: '4px 6px',
                      paddingLeft: 6 + depth * 14,
                      borderRadius: 4,
                      border: 'none',
                      background: isSel ? 'rgba(65, 166, 246, 0.22)' : 'transparent',
                      color: isSel ? '#fff' : 'var(--text-main)',
                      fontSize: 11,
                      fontWeight: isSel ? 600 : 400,
                      cursor: 'pointer',
                      textAlign: 'left',
                    }}
                  >
                    {depth > 0 && (
                      <span style={{ color: 'var(--text-muted)', fontSize: 10 }}>└</span>
                    )}
                    <span
                      style={{
                        width: 8,
                        height: 8,
                        borderRadius: '50%',
                        backgroundColor: b.color,
                        flexShrink: 0,
                      }}
                    />
                    <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {b.name}
                    </span>
                    {b.sprite && (
                      <ImageIcon size={11} color="#8b95ab" />
                    )}
                  </button>
                );
              })}
            </div>

            {selectedBone && selectedPose && (
              <div
                style={{
                  background: 'var(--bg-input)',
                  border: '1px solid var(--border)',
                  borderRadius: 6,
                  padding: 8,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <input
                    type="text"
                    value={selectedBone.name}
                    onChange={(e) => {
                      const val = e.target.value;
                      setBones((prev) =>
                        prev.map((b) => (b.id === selectedBone.id ? { ...b, name: val } : b))
                      );
                    }}
                    style={{ flex: 1, fontSize: 12 }}
                  />
                  <input
                    type="color"
                    value={selectedBone.color}
                    onChange={(e) => {
                      const val = e.target.value;
                      setBones((prev) =>
                        prev.map((b) => (b.id === selectedBone.id ? { ...b, color: val } : b))
                      );
                    }}
                  />
                  <button
                    type="button"
                    className="btn"
                    style={{ padding: '4px 6px' }}
                    disabled={bones.length <= 1}
                    title="Delete bone"
                    onClick={() => handleDeleteBone(selectedBone.id)}
                  >
                    <Trash2 size={12} />
                  </button>
                </div>

                <div className="control-row">
                  <span className="control-header">Parent Bone</span>
                  <select
                    value={selectedBone.parentId ?? ''}
                    onChange={(e) => {
                      const nextParent = e.target.value || null;
                      setBones((prev) =>
                        prev.map((b) =>
                          b.id === selectedBone.id ? { ...b, parentId: nextParent } : b
                        )
                      );
                    }}
                  >
                    <option value="">None (Root Bone)</option>
                    {bones
                      .filter((b) => !invalidParentIds.has(b.id))
                      .map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                  </select>
                </div>

                <div className="control-row">
                  <div className="control-header">
                    <span>Angle</span>
                    <span className="control-value">{selectedPose.angle.toFixed(1)}°</span>
                  </div>
                  <input
                    type="range"
                    min={-180}
                    max={180}
                    step={1}
                    value={selectedPose.angle}
                    onChange={(e) =>
                      updateActiveBonePose(selectedBone.id, { angle: Number(e.target.value) })
                    }
                  />
                </div>

                <div className="grid-2">
                  <div className="control-row">
                    <div className="control-header">
                      <span>Pos X</span>
                      <span className="control-value">{selectedPose.x.toFixed(1)}</span>
                    </div>
                    <input
                      type="range"
                      min={-150}
                      max={150}
                      step={0.5}
                      value={selectedPose.x}
                      onChange={(e) =>
                        updateActiveBonePose(selectedBone.id, { x: Number(e.target.value) })
                      }
                    />
                  </div>
                  <div className="control-row">
                    <div className="control-header">
                      <span>Pos Y</span>
                      <span className="control-value">{selectedPose.y.toFixed(1)}</span>
                    </div>
                    <input
                      type="range"
                      min={-150}
                      max={150}
                      step={0.5}
                      value={selectedPose.y}
                      onChange={(e) =>
                        updateActiveBonePose(selectedBone.id, { y: Number(e.target.value) })
                      }
                    />
                  </div>
                </div>

                <div className="control-row">
                  <div className="control-header">
                    <span>Bone Length</span>
                    <span className="control-value">{selectedBone.length}</span>
                  </div>
                  <input
                    type="range"
                    min={4}
                    max={45}
                    step={1}
                    value={selectedBone.length}
                    onChange={(e) => {
                      const len = Number(e.target.value);
                      setBones((prev) =>
                        prev.map((b) => (b.id === selectedBone.id ? { ...b, length: len } : b))
                      );
                    }}
                  />
                </div>

                {/* Sprite Attachment */}
                <input
                  ref={spriteInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleAttachSprite(f);
                    e.target.value = '';
                  }}
                />
                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    type="button"
                    className="btn"
                    style={{ flex: 1, fontSize: 11, padding: '4px 8px' }}
                    onClick={() => spriteInputRef.current?.click()}
                  >
                    <ImageIcon size={12} />
                    {selectedBone.sprite ? `Sprite: ${selectedBone.sprite.name}` : 'Attach Sprite (.png)'}
                  </button>
                  {selectedBone.sprite && (
                    <button
                      type="button"
                      className="btn"
                      style={{ padding: '4px 7px' }}
                      title="Remove sprite"
                      onClick={() =>
                        setBones((prev) =>
                          prev.map((b) =>
                            b.id === selectedBone.id ? { ...b, sprite: null } : b
                          )
                        )
                      }
                    >
                      <X size={12} />
                    </button>
                  )}
                </div>

                {selectedBone.sprite && (
                  <div className="grid-2">
                    <div className="control-row">
                      <div className="control-header">
                        <span>Sprite Scale</span>
                        <span className="control-value">{selectedBone.sprite.scale.toFixed(2)}</span>
                      </div>
                      <input
                        type="range"
                        min={0.1}
                        max={2.5}
                        step={0.05}
                        value={selectedBone.sprite.scale}
                        onChange={(e) => {
                          const s = Number(e.target.value);
                          setBones((prev) =>
                            prev.map((b) =>
                              b.id === selectedBone.id && b.sprite
                                ? { ...b, sprite: { ...b.sprite, scale: s } }
                                : b
                            )
                          );
                        }}
                      />
                    </div>
                    <div className="control-row">
                      <div className="control-header">
                        <span>Z-Order</span>
                        <span className="control-value">{selectedBone.sprite.zIndex}</span>
                      </div>
                      <input
                        type="range"
                        min={-10}
                        max={20}
                        step={1}
                        value={selectedBone.sprite.zIndex}
                        onChange={(e) => {
                          const z = Number(e.target.value);
                          setBones((prev) =>
                            prev.map((b) =>
                              b.id === selectedBone.id && b.sprite
                                ? { ...b, sprite: { ...b.sprite, zIndex: z } }
                                : b
                            )
                          );
                        }}
                      />
                    </div>
                  </div>
                )}
              </div>
            )}
          </CollapsibleSection>

          {/* Palette, Dithering & Outline */}
          <PaletteSection settings={settings} onChange={onChangeSettings} />

          <CollapsibleSection title="Outline & Color">
            <div className="control-header">
              <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <input
                  type="checkbox"
                  checked={settings.outlineEnabled}
                  onChange={(e) => onChangeSettings({ outlineEnabled: e.target.checked })}
                />
                1px Silhouette Outline
              </label>
              <input
                type="color"
                value={settings.outlineColor}
                disabled={!settings.outlineEnabled}
                onChange={(e) => onChangeSettings({ outlineColor: e.target.value })}
              />
            </div>

            <div className="control-header">
              <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <input
                  type="checkbox"
                  checked={outlineEachPart}
                  onChange={(e) => setOutlineEachPart(e.target.checked)}
                />
                Outline Each Sprite Part
              </label>
              <input
                type="color"
                value={partOutlineColor}
                disabled={!outlineEachPart}
                onChange={(e) => setPartOutlineColor(e.target.value)}
              />
            </div>

            {!rawColors && (
              <>
                <div className="control-row">
                  <div className="control-header">
                    <span>Brightness</span>
                    <span className="control-value">{settings.brightness.toFixed(2)}</span>
                  </div>
                  <input
                    type="range"
                    min={-0.35}
                    max={0.35}
                    step={0.01}
                    value={settings.brightness}
                    onChange={(e) => onChangeSettings({ brightness: Number(e.target.value) })}
                  />
                </div>

                <div className="control-row">
                  <div className="control-header">
                    <span>Contrast</span>
                    <span className="control-value">{settings.contrast.toFixed(2)}</span>
                  </div>
                  <input
                    type="range"
                    min={0.5}
                    max={2.0}
                    step={0.05}
                    value={settings.contrast}
                    onChange={(e) => onChangeSettings({ contrast: Number(e.target.value) })}
                  />
                </div>

                <div className="control-row">
                  <div className="control-header">
                    <span>Saturation</span>
                    <span className="control-value">{settings.saturation.toFixed(2)}</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={2.0}
                    step={0.05}
                    value={settings.saturation}
                    onChange={(e) => onChangeSettings({ saturation: Number(e.target.value) })}
                  />
                </div>
              </>
            )}
          </CollapsibleSection>
        </div>

        {/* Export Footer */}
        <div className="export-footer">
          <div className="grid-2">
            <button
              type="button"
              className={`btn ${exportMode === 'single' ? 'active' : ''}`}
              onClick={() => setExportMode('single')}
            >
              Single PNG
            </button>
            <button
              type="button"
              className={`btn ${exportMode === 'sheet' ? 'active' : ''}`}
              onClick={() => setExportMode('sheet')}
            >
              Anim Sheet
            </button>
          </div>

          {exportMode === 'sheet' && (
            <div className="control-header">
              <span>Frames</span>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <div className="pill-grid">
                  {SHEET_FRAME_COUNTS.map((count) => (
                    <button
                      key={count}
                      type="button"
                      className={`pill-btn ${sheetFrames === count ? 'active' : ''}`}
                      onClick={() => setSheetFrames(count)}
                    >
                      {count}
                    </button>
                  ))}
                </div>
                <input
                  type="number"
                  min={1}
                  max={64}
                  value={sheetFrames}
                  onChange={(e) =>
                    setSheetFrames(Math.max(1, Math.min(64, Math.floor(Number(e.target.value) || 1))))
                  }
                  style={{ width: 46, padding: '3px 5px', fontSize: 11 }}
                  title="Custom export frame count"
                />
              </div>
            </div>
          )}

          <div className="control-header">
            <span>Scale</span>
            <div className="pill-grid">
              {SCALES.map((s) => (
                <button
                  key={s}
                  type="button"
                  className={`pill-btn ${exportScale === s ? 'active' : ''}`}
                  onClick={() => setExportScale(s)}
                >
                  {s}×
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            className="btn btn-primary"
            disabled={isExporting}
            onClick={handleExport}
            style={{ width: '100%', padding: '9px 12px' }}
          >
            <Download size={15} />
            {isExporting ? 'Exporting...' : `Export Transparent PNG (${outW}×${outH})`}
          </button>
        </div>
      </aside>

      {showAtlasModal && packedSheet && (
        <PackedSpriteModal
          sheet={packedSheet}
          bones={bones}
          selectedBoneId={selectedBoneId}
          onSelectBone={setSelectedBoneId}
          onAssignRect={handleAssignAtlasRect}
          onClose={() => setShowAtlasModal(false)}
        />
      )}
    </>
  );
};
