import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  AnimationState,
  CameraBookmark,
  CameraPreset,
  MeshPartInfo,
  PixelatorSettings,
  SceneLight,
  SerializedMeshPartOverride,
} from '../types/pixelator';
import { createPixelArtMaterial, MAX_PALETTE_SIZE } from './shaders/pixelArtShader';
import { hexToRgbNormalized, PALETTE_PRESETS } from './palettes';
import { disposeObject } from './ModelLoader';

export class PixelRenderer {
  public readonly renderer: THREE.WebGLRenderer;
  public readonly scene: THREE.Scene;
  public readonly perspCamera: THREE.PerspectiveCamera;
  public readonly orthoCamera: THREE.OrthographicCamera;
  public activeCamera: THREE.PerspectiveCamera | THREE.OrthographicCamera;
  public readonly controls: OrbitControls;

  private readonly scenePivotGroup: THREE.Group;
  private readonly lightsGroup: THREE.Group;
  private readonly helpersGroup: THREE.Group;
  private readonly ambientLight: THREE.AmbientLight;
  private readonly postScene: THREE.Scene;
  private readonly postCamera: THREE.OrthographicCamera;
  private readonly postMaterial: THREE.ShaderMaterial;

  private lowResTarget: THREE.WebGLRenderTarget;
  private normalTarget: THREE.WebGLRenderTarget;
  private postTarget: THREE.WebGLRenderTarget;
  private readonly normalOverrideMaterial: THREE.MeshNormalMaterial;
  private modelGroup: THREE.Group | null = null;
  private mixer: THREE.AnimationMixer | null = null;
  private clips: THREE.AnimationClip[] = [];
  private activeAction: THREE.AnimationAction | null = null;
  private activeClipIndex = 0;
  private animPlaying = true;
  private animSpeed = 1.0;
  private animTime = 0;
  private animQuantizeFrames = 0; // 0 = smooth, >= 2 = stepped frames
  private settings: PixelatorSettings;
  private animFrameId: number | null = null;
  private lastTime = performance.now();

  constructor(canvas: HTMLCanvasElement, initialSettings: PixelatorSettings) {
    this.settings = initialSettings;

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
    this.renderer.shadowMap.enabled = initialSettings.shadowsEnabled;
    this.renderer.shadowMap.type =
      initialSettings.shadowSoftness === 'soft' ? THREE.PCFShadowMap : THREE.BasicShadowMap;
    this.resizeViewport(canvas.clientWidth || 512, canvas.clientHeight || 512);

    this.scene = new THREE.Scene();
    this.scene.background = null;

    const aspect = initialSettings.pixelWidth / initialSettings.pixelHeight;
    this.perspCamera = new THREE.PerspectiveCamera(initialSettings.fov, aspect, 0.1, 100);
    this.perspCamera.position.set(2.8, 2.1, 2.8);
    this.perspCamera.lookAt(0, 0, 0);

    const frustumHalf = 1.6;
    this.orthoCamera = new THREE.OrthographicCamera(
      -frustumHalf * aspect,
      frustumHalf * aspect,
      frustumHalf,
      -frustumHalf,
      0.1,
      100
    );
    this.orthoCamera.position.copy(this.perspCamera.position);
    this.orthoCamera.lookAt(0, 0, 0);

    this.activeCamera =
      initialSettings.cameraMode === 'orthographic' ? this.orthoCamera : this.perspCamera;

    this.controls = new OrbitControls(this.activeCamera, canvas);
    this.controls.enableDamping = false;
    this.controls.target.set(0, 0, 0);
    this.controls.update();
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;

    this.scenePivotGroup = new THREE.Group();
    this.scene.add(this.scenePivotGroup);

    this.lightsGroup = new THREE.Group();
    this.scenePivotGroup.add(this.lightsGroup);

    this.helpersGroup = new THREE.Group();
    this.scenePivotGroup.add(this.helpersGroup);

    this.ambientLight = new THREE.AmbientLight(0xffffff, initialSettings.ambientIntensity);
    this.scene.add(this.ambientLight);

    this.lowResTarget = this.createRenderTarget(
      initialSettings.pixelWidth,
      initialSettings.pixelHeight,
      true
    );
    this.normalTarget = this.createRenderTarget(
      initialSettings.pixelWidth,
      initialSettings.pixelHeight,
      false
    );
    this.postTarget = this.createRenderTarget(
      initialSettings.pixelWidth,
      initialSettings.pixelHeight,
      false
    );
    this.normalOverrideMaterial = new THREE.MeshNormalMaterial();

    this.postScene = new THREE.Scene();
    this.postCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.postMaterial = createPixelArtMaterial();
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.postMaterial);
    this.postScene.add(quad);

    this.applySettings(initialSettings);
  }

  private createRenderTarget(
    width: number,
    height: number,
    withDepth: boolean
  ): THREE.WebGLRenderTarget {
    const rt = new THREE.WebGLRenderTarget(width, height, {
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      format: THREE.RGBAFormat,
      type: THREE.UnsignedByteType,
      depthBuffer: true,
      stencilBuffer: false,
    });
    if (withDepth) {
      const depthTex = new THREE.DepthTexture(width, height, THREE.UnsignedIntType);
      depthTex.minFilter = THREE.NearestFilter;
      depthTex.magFilter = THREE.NearestFilter;
      rt.depthTexture = depthTex;
    }
    return rt;
  }

  public setModel(group: THREE.Group, animations: THREE.AnimationClip[] = []): void {
    if (this.mixer) {
      this.mixer.stopAllAction();
      if (this.modelGroup) {
        this.mixer.uncacheRoot(this.modelGroup);
      }
      this.mixer = null;
      this.activeAction = null;
    }

    if (this.modelGroup) {
      this.scenePivotGroup.remove(this.modelGroup);
      disposeObject(this.modelGroup);
    }

    let partIdx = 1;
    group.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        if (!child.name) {
          child.name = `Part ${partIdx}`;
        }
        partIdx++;

        const srcMat = Array.isArray(child.material) ? child.material[0] : child.material;
        let stdMat: THREE.MeshStandardMaterial;

        if (srcMat instanceof THREE.MeshStandardMaterial) {
          stdMat = srcMat.clone();
        } else {
          const color =
            srcMat && 'color' in srcMat && srcMat.color instanceof THREE.Color
              ? srcMat.color.clone()
              : new THREE.Color(0xd0d7e2);
          const map =
            srcMat && 'map' in srcMat && srcMat.map instanceof THREE.Texture
              ? srcMat.map
              : null;
          stdMat = new THREE.MeshStandardMaterial({
            color,
            map,
            roughness: 0.55,
            metalness: 0.15,
          });
        }

        if (stdMat.map) {
          child.userData.originalMap = stdMat.map;
          child.userData.textureName = stdMat.map.name || 'Embedded Texture';
        }
        if (stdMat.normalMap) {
          child.userData.originalNormalMap = stdMat.normalMap;
          child.userData.normalMapName = stdMat.normalMap.name || 'Embedded Normal Map';
        }

        // Generate fallback planar UVs if mesh has none (e.g. STL files)
        if (!child.geometry.attributes.uv && child.geometry.attributes.position) {
          child.geometry.computeBoundingBox();
          const bbox = child.geometry.boundingBox;
          const pos = child.geometry.attributes.position;
          const uvs = new Float32Array(pos.count * 2);
          if (bbox) {
            const dx = Math.max(bbox.max.x - bbox.min.x, 0.0001);
            const dy = Math.max(bbox.max.y - bbox.min.y, 0.0001);
            for (let i = 0; i < pos.count; i++) {
              uvs[i * 2] = (pos.getX(i) - bbox.min.x) / dx;
              uvs[i * 2 + 1] = (pos.getY(i) - bbox.min.y) / dy;
            }
          }
          child.geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
        }

        child.userData.baseColor = `#${stdMat.color.getHexString()}`;
        child.userData.textureBoost = 1.0;
        child.material = stdMat;
        child.castShadow = true;
        child.receiveShadow = true;
      }
    });

    this.modelGroup = group;
    this.scenePivotGroup.rotation.y = 0;
    this.scenePivotGroup.add(group);

    this.clips = animations;
    this.activeClipIndex = 0;
    this.animPlaying = true;

    if (animations.length > 0) {
      this.mixer = new THREE.AnimationMixer(group);
      this.selectAnimationClip(0);
    }
  }

  public selectAnimationClip(index: number): void {
    if (!this.mixer || index < 0 || index >= this.clips.length) return;
    if (this.activeAction) {
      this.activeAction.stop();
    }
    this.activeClipIndex = index;
    this.animTime = 0;
    const clip = this.clips[index];
    const action = this.mixer.clipAction(clip);
    action.reset();
    action.setLoop(THREE.LoopRepeat, Infinity);
    action.play();
    this.activeAction = action;
    this.mixer.update(0);
  }

  public setAnimationPlaying(playing: boolean): void {
    this.animPlaying = playing;
  }

  public setAnimationSpeed(speed: number): void {
    this.animSpeed = speed;
  }

  public setAnimationQuantizeFrames(frames: number): void {
    this.animQuantizeFrames = frames < 2 ? 0 : Math.floor(frames);
    if (this.mixer && this.activeAction) {
      this.seekAnimation(this.animTime);
    }
  }

  private getQuantizedTime(rawTime: number, duration: number): number {
    if (duration <= 0) return 0;
    const wrapped = ((rawTime % duration) + duration) % duration;
    if (this.animQuantizeFrames < 2) return wrapped;
    const step = Math.floor((wrapped / duration) * this.animQuantizeFrames);
    const clampedStep = Math.min(step, this.animQuantizeFrames - 1);
    return (clampedStep / this.animQuantizeFrames) * duration;
  }

  public seekAnimation(time: number): void {
    if (!this.mixer || !this.activeAction) return;
    const duration = this.clips[this.activeClipIndex]?.duration ?? 0;
    const clamped = Math.max(0, Math.min(time, duration));
    this.animTime = clamped;
    this.activeAction.time =
      this.animQuantizeFrames >= 2 ? this.getQuantizedTime(clamped, duration) : clamped;
    this.mixer.update(0);
  }

  public getAnimationState(): AnimationState {
    const duration = this.clips[this.activeClipIndex]?.duration ?? 0;
    const rawTime = this.activeAction?.time ?? 0;
    const time = duration > 0 ? rawTime % duration : 0;
    return {
      clips: this.clips.map((c, index) => ({
        index,
        name: c.name || `Animation ${index + 1}`,
        duration: c.duration,
      })),
      activeClipIndex: this.activeClipIndex,
      playing: this.animPlaying,
      time,
      duration,
      speed: this.animSpeed,
      quantizeFrames: this.animQuantizeFrames,
    };
  }

  public getMeshParts(): MeshPartInfo[] {
    if (!this.modelGroup) return [];
    const parts: MeshPartInfo[] = [];
    this.modelGroup.traverse((child) => {
      if (child instanceof THREE.Mesh && child.material instanceof THREE.MeshStandardMaterial) {
        const mat = child.material;
        const originalMap = child.userData.originalMap as THREE.Texture | undefined;
        const activeMap = originalMap || mat.map;
        const originalNormalMap = child.userData.originalNormalMap as THREE.Texture | undefined;
        const activeNormalMap = originalNormalMap || mat.normalMap;
        parts.push({
          id: child.uuid,
          name: child.name || 'Part',
          visible: child.visible,
          color: (child.userData.baseColor as string | undefined) ?? `#${mat.color.getHexString()}`,
          emissive: `#${mat.emissive.getHexString()}`,
          emissiveIntensity: mat.emissiveIntensity,
          roughness: mat.roughness,
          metalness: mat.metalness,
          flatShading: mat.flatShading,
          hasTexture: Boolean(activeMap),
          useTexture: Boolean(mat.map),
          textureName: (child.userData.textureName as string | undefined) ?? null,
          texturePixelated: activeMap ? activeMap.magFilter === THREE.NearestFilter : true,
          textureBoost: (child.userData.textureBoost as number | undefined) ?? 1.0,
          hasNormalMap: Boolean(activeNormalMap),
          useNormalMap: Boolean(mat.normalMap),
          normalMapName: (child.userData.normalMapName as string | undefined) ?? null,
          normalScale: mat.normalScale?.x ?? 1.0,
        });
      }
    });
    return parts;
  }

  public updateMeshPart(id: string, patch: Partial<MeshPartInfo>): void {
    if (!this.modelGroup) return;
    this.modelGroup.traverse((child) => {
      if (
        child instanceof THREE.Mesh &&
        child.uuid === id &&
        child.material instanceof THREE.MeshStandardMaterial
      ) {
        const mat = child.material;
        if (patch.visible !== undefined) child.visible = patch.visible;
        if (patch.color !== undefined) {
          child.userData.baseColor = patch.color;
        }
        if (patch.textureBoost !== undefined) {
          child.userData.textureBoost = patch.textureBoost;
        }
        if (patch.color !== undefined || patch.textureBoost !== undefined) {
          const baseColor = (child.userData.baseColor as string | undefined) ?? '#ffffff';
          const boost = (child.userData.textureBoost as number | undefined) ?? 1.0;
          mat.color.set(baseColor).multiplyScalar(boost);
        }
        if (patch.emissive !== undefined) mat.emissive.set(patch.emissive);
        if (patch.emissiveIntensity !== undefined) mat.emissiveIntensity = patch.emissiveIntensity;
        if (patch.roughness !== undefined) mat.roughness = patch.roughness;
        if (patch.metalness !== undefined) mat.metalness = patch.metalness;
        if (patch.flatShading !== undefined && mat.flatShading !== patch.flatShading) {
          mat.flatShading = patch.flatShading;
          mat.needsUpdate = true;
        }
        if (patch.useTexture !== undefined) {
          const originalMap = child.userData.originalMap as THREE.Texture | undefined;
          mat.map = patch.useTexture ? (originalMap ?? null) : null;
          mat.needsUpdate = true;
        }
        if (patch.texturePixelated !== undefined) {
          const tex = (child.userData.originalMap as THREE.Texture | undefined) ?? mat.map;
          if (tex) {
            const filter = patch.texturePixelated ? THREE.NearestFilter : THREE.LinearFilter;
            tex.magFilter = filter;
            tex.minFilter = filter;
            tex.needsUpdate = true;
          }
        }
        if (patch.useNormalMap !== undefined) {
          const originalNormalMap = child.userData.originalNormalMap as THREE.Texture | undefined;
          mat.normalMap = patch.useNormalMap ? (originalNormalMap ?? null) : null;
          mat.needsUpdate = true;
        }
        if (patch.normalScale !== undefined) {
          mat.normalScale.set(patch.normalScale, patch.normalScale);
        }
      }
    });
  }

  public async assignMeshTexture(id: string, file: File): Promise<void> {
    if (!this.modelGroup) return;
    const url = URL.createObjectURL(file);
    try {
      const loader = new THREE.TextureLoader();
      const tex = await loader.loadAsync(url);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.magFilter = THREE.NearestFilter;
      tex.minFilter = THREE.NearestFilter;
      tex.needsUpdate = true;

      this.modelGroup.traverse((child) => {
        if (
          child instanceof THREE.Mesh &&
          child.uuid === id &&
          child.material instanceof THREE.MeshStandardMaterial
        ) {
          const prevTex = child.userData.originalMap as THREE.Texture | undefined;
          if (prevTex && prevTex !== tex) {
            prevTex.dispose();
          }
          child.userData.originalMap = tex;
          child.userData.textureName = file.name;
          child.material.map = tex;
          // Set base color to white so texture displays with true colors unless tinted
          child.userData.baseColor = '#ffffff';
          const boost = (child.userData.textureBoost as number | undefined) ?? 1.0;
          child.material.color.set('#ffffff').multiplyScalar(boost);
          child.material.needsUpdate = true;
        }
      });
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  public removeMeshTexture(id: string): void {
    if (!this.modelGroup) return;
    this.modelGroup.traverse((child) => {
      if (
        child instanceof THREE.Mesh &&
        child.uuid === id &&
        child.material instanceof THREE.MeshStandardMaterial
      ) {
        const prevTex = child.userData.originalMap as THREE.Texture | undefined;
        if (prevTex) {
          prevTex.dispose();
        }
        delete child.userData.originalMap;
        delete child.userData.textureName;
        child.material.map = null;
        child.material.needsUpdate = true;
      }
    });
  }

  public async assignMeshNormalMap(id: string, file: File): Promise<void> {
    if (!this.modelGroup) return;
    const url = URL.createObjectURL(file);
    try {
      const loader = new THREE.TextureLoader();
      const tex = await loader.loadAsync(url);
      tex.colorSpace = THREE.NoColorSpace;
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.magFilter = THREE.NearestFilter;
      tex.minFilter = THREE.NearestFilter;
      tex.needsUpdate = true;

      this.modelGroup.traverse((child) => {
        if (
          child instanceof THREE.Mesh &&
          child.uuid === id &&
          child.material instanceof THREE.MeshStandardMaterial
        ) {
          const prevTex = child.userData.originalNormalMap as THREE.Texture | undefined;
          if (prevTex && prevTex !== tex) {
            prevTex.dispose();
          }
          child.userData.originalNormalMap = tex;
          child.userData.normalMapName = file.name;
          child.material.normalMap = tex;
          child.material.needsUpdate = true;
        }
      });
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  public removeMeshNormalMap(id: string): void {
    if (!this.modelGroup) return;
    this.modelGroup.traverse((child) => {
      if (
        child instanceof THREE.Mesh &&
        child.uuid === id &&
        child.material instanceof THREE.MeshStandardMaterial
      ) {
        const prevTex = child.userData.originalNormalMap as THREE.Texture | undefined;
        if (prevTex) {
          prevTex.dispose();
        }
        delete child.userData.originalNormalMap;
        delete child.userData.normalMapName;
        child.material.normalMap = null;
        child.material.needsUpdate = true;
      }
    });
  }

  public getCameraState(): Omit<CameraBookmark, 'id' | 'name'> {
    return {
      mode: this.activeCamera === this.orthoCamera ? 'orthographic' : 'perspective',
      position: [
        this.activeCamera.position.x,
        this.activeCamera.position.y,
        this.activeCamera.position.z,
      ],
      target: [
        this.controls.target.x,
        this.controls.target.y,
        this.controls.target.z,
      ],
      zoom: this.activeCamera.zoom,
    };
  }

  public applyCameraState(cam: Omit<CameraBookmark, 'id' | 'name'>): void {
    const targetCam = cam.mode === 'orthographic' ? this.orthoCamera : this.perspCamera;
    targetCam.position.set(cam.position[0], cam.position[1], cam.position[2]);
    targetCam.zoom = cam.zoom || 1;
    targetCam.updateProjectionMatrix();

    this.activeCamera = targetCam;
    this.controls.object = targetCam;
    this.controls.target.set(cam.target[0], cam.target[1], cam.target[2]);
    this.controls.update();
  }

  private textureToDataUrl(tex: THREE.Texture | undefined): string | null {
    if (!tex || !tex.image) return null;
    try {
      const img = tex.image as { width?: number; height?: number };
      const w = img.width || 0;
      const h = img.height || 0;
      if (w === 0 || h === 0) return null;
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      ctx.drawImage(tex.image as CanvasImageSource, 0, 0, w, h);
      return canvas.toDataURL('image/png');
    } catch {
      return null;
    }
  }

  public serializeMeshParts(): SerializedMeshPartOverride[] {
    const parts = this.getMeshParts();
    if (!this.modelGroup) return [];
    const meshes: THREE.Mesh[] = [];
    this.modelGroup.traverse((child) => {
      if (child instanceof THREE.Mesh && child.material instanceof THREE.MeshStandardMaterial) {
        meshes.push(child);
      }
    });

    return parts.map((p, index) => {
      const mesh = meshes[index];
      const tex = mesh?.userData.originalMap as THREE.Texture | undefined;
      const norm = mesh?.userData.originalNormalMap as THREE.Texture | undefined;
      return {
        index,
        name: p.name,
        visible: p.visible,
        color: p.color,
        emissive: p.emissive,
        emissiveIntensity: p.emissiveIntensity,
        roughness: p.roughness,
        metalness: p.metalness,
        flatShading: p.flatShading,
        useTexture: p.useTexture,
        textureName: p.textureName,
        texturePixelated: p.texturePixelated,
        textureBoost: p.textureBoost,
        textureDataUrl: this.textureToDataUrl(tex),
        useNormalMap: p.useNormalMap,
        normalMapName: p.normalMapName,
        normalScale: p.normalScale,
        normalMapDataUrl: this.textureToDataUrl(norm),
      };
    });
  }

  public async applyMeshPartOverrides(overrides: SerializedMeshPartOverride[]): Promise<void> {
    if (!this.modelGroup || overrides.length === 0) return;
    const meshes: THREE.Mesh[] = [];
    this.modelGroup.traverse((child) => {
      if (child instanceof THREE.Mesh && child.material instanceof THREE.MeshStandardMaterial) {
        meshes.push(child);
      }
    });

    const loader = new THREE.TextureLoader();

    for (const ov of overrides) {
      const mesh = meshes[ov.index];
      if (!mesh || !(mesh.material instanceof THREE.MeshStandardMaterial)) continue;

      if (ov.textureDataUrl) {
        try {
          const tex = await loader.loadAsync(ov.textureDataUrl);
          tex.colorSpace = THREE.SRGBColorSpace;
          tex.wrapS = THREE.RepeatWrapping;
          tex.wrapT = THREE.RepeatWrapping;
          const filter = ov.texturePixelated ? THREE.NearestFilter : THREE.LinearFilter;
          tex.magFilter = filter;
          tex.minFilter = filter;
          tex.needsUpdate = true;
          mesh.userData.originalMap = tex;
          mesh.userData.textureName = ov.textureName ?? 'Saved Texture';
          mesh.material.map = ov.useTexture ? tex : null;
        } catch {
          // Ignore broken texture data URL
        }
      }

      if (ov.normalMapDataUrl) {
        try {
          const norm = await loader.loadAsync(ov.normalMapDataUrl);
          norm.colorSpace = THREE.NoColorSpace;
          norm.wrapS = THREE.RepeatWrapping;
          norm.wrapT = THREE.RepeatWrapping;
          norm.magFilter = THREE.NearestFilter;
          norm.minFilter = THREE.NearestFilter;
          norm.needsUpdate = true;
          mesh.userData.originalNormalMap = norm;
          mesh.userData.normalMapName = ov.normalMapName ?? 'Saved Normal Map';
          mesh.material.normalMap = ov.useNormalMap ? norm : null;
        } catch {
          // Ignore broken normal map data URL
        }
      }

      this.updateMeshPart(mesh.uuid, {
        visible: ov.visible,
        color: ov.color,
        emissive: ov.emissive,
        emissiveIntensity: ov.emissiveIntensity,
        roughness: ov.roughness,
        metalness: ov.metalness,
        flatShading: ov.flatShading,
        useTexture: ov.useTexture,
        texturePixelated: ov.texturePixelated,
        textureBoost: ov.textureBoost,
        useNormalMap: ov.useNormalMap,
        normalScale: ov.normalScale,
      });
    }
  }

  public getModel(): THREE.Group | null {
    return this.modelGroup;
  }

  public getSceneRotationY(): number {
    return this.scenePivotGroup.rotation.y;
  }

  public setSceneRotationY(rad: number): void {
    this.scenePivotGroup.rotation.y = rad;
  }

  public setCameraPreset(preset: CameraPreset): void {
    const dist = this.activeCamera.position.distanceTo(this.controls.target) || 4.0;
    const target = this.controls.target;
    const dir = new THREE.Vector3();

    switch (preset) {
      case 'isometric':
        dir.set(1, 0.85, 1).normalize();
        break;
      case 'front':
        dir.set(0, 0, 1);
        break;
      case 'back':
        dir.set(0, 0, -1);
        break;
      case 'left':
        dir.set(-1, 0, 0);
        break;
      case 'right':
        dir.set(1, 0, 0);
        break;
      case 'top':
        dir.set(0, 1, 0.001).normalize();
        break;
    }

    this.activeCamera.position.copy(target).addScaledVector(dir, dist);
    this.activeCamera.lookAt(target);
    this.controls.update();
  }

  public resizeViewport(displayWidth: number, displayHeight: number): void {
    const w = Math.max(1, Math.floor(displayWidth));
    const h = Math.max(1, Math.floor(displayHeight));
    this.renderer.setSize(w, h, false);
  }

  public applySettings(next: PixelatorSettings): void {
    const prev = this.settings;
    this.settings = next;

    // Resize offscreen render targets if pixel dimensions changed
    if (
      next.pixelWidth !== prev.pixelWidth ||
      next.pixelHeight !== prev.pixelHeight ||
      this.lowResTarget.width !== next.pixelWidth ||
      this.lowResTarget.height !== next.pixelHeight
    ) {
      this.lowResTarget.depthTexture?.dispose();
      this.lowResTarget.dispose();
      this.normalTarget.dispose();
      this.postTarget.dispose();
      this.lowResTarget = this.createRenderTarget(next.pixelWidth, next.pixelHeight, true);
      this.normalTarget = this.createRenderTarget(next.pixelWidth, next.pixelHeight, false);
      this.postTarget = this.createRenderTarget(next.pixelWidth, next.pixelHeight, false);
    }

    const aspect = next.pixelWidth / next.pixelHeight;
    this.perspCamera.aspect = aspect;
    this.perspCamera.fov = next.fov;
    this.perspCamera.updateProjectionMatrix();

    const frustumHalf = 1.6;
    this.orthoCamera.left = -frustumHalf * aspect;
    this.orthoCamera.right = frustumHalf * aspect;
    this.orthoCamera.top = frustumHalf;
    this.orthoCamera.bottom = -frustumHalf;
    this.orthoCamera.updateProjectionMatrix();

    // Switch camera mode while preserving position & zoom
    const wantOrtho = next.cameraMode === 'orthographic';
    const isOrtho = this.activeCamera === this.orthoCamera;
    if (wantOrtho !== isOrtho) {
      const fromCam = this.activeCamera;
      const toCam = wantOrtho ? this.orthoCamera : this.perspCamera;
      toCam.position.copy(fromCam.position);
      toCam.quaternion.copy(fromCam.quaternion);
      this.activeCamera = toCam;
      this.controls.object = toCam;
      this.controls.update();
    }

    // Shadows & Lighting
    const desiredShadowType =
      next.shadowSoftness === 'soft' ? THREE.PCFShadowMap : THREE.BasicShadowMap;
    if (
      this.renderer.shadowMap.enabled !== next.shadowsEnabled ||
      this.renderer.shadowMap.type !== desiredShadowType
    ) {
      this.renderer.shadowMap.enabled = next.shadowsEnabled;
      this.renderer.shadowMap.type = desiredShadowType;
      this.renderer.shadowMap.needsUpdate = true;
    }

    this.syncLights(next.lights, next.showLightHelpers, next.shadowsEnabled);

    this.ambientLight.intensity = next.ambientIntensity;
    this.ambientLight.color.set(next.ambientColor);

    // Shader uniforms
    const u = this.postMaterial.uniforms;
    u.uResolution.value.set(next.pixelWidth, next.pixelHeight);
    u.uLinearToSrgb.value = true;
    u.uBrightness.value = next.brightness;
    u.uContrast.value = next.contrast;
    u.uSaturation.value = next.saturation;
    u.uShadingSteps.value = next.shadingSteps;
    u.uDitherMode.value = next.ditherMode === 'none' ? 0 : next.ditherMode === 'bayer2x2' ? 1 : 2;
    u.uDitherStrength.value = next.ditherStrength;
    u.uColorLevels.value = next.colorLevels;
    u.uOutlineEnabled.value = next.outlineEnabled;
    (u.uOutlineColor.value as THREE.Color).set(next.outlineColor);

    u.uIsOrtho.value = next.cameraMode === 'orthographic';
    u.uCameraNear.value = this.activeCamera.near;
    u.uCameraFar.value = this.activeCamera.far;

    u.uAoEnabled.value = next.aoEnabled;
    u.uAoStrength.value = next.aoStrength;
    u.uAoRadius.value = next.aoRadius;

    u.uEdgeHighlightEnabled.value = next.edgeHighlightEnabled;
    u.uEdgeHighlightStrength.value = next.edgeHighlightStrength;
    u.uEdgeHighlightThreshold.value = next.edgeHighlightThreshold;
    (u.uEdgeHighlightColor.value as THREE.Color).set(next.edgeHighlightColor);

    // Palette
    let activeColors: string[] = [];
    if (next.paletteId === 'custom') {
      activeColors = next.customPalette;
    } else if (next.paletteId !== 'none') {
      const preset = PALETTE_PRESETS.find((p) => p.id === next.paletteId);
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

  private renderScenePasses(): void {
    // 1. Render 3D scene into low-res offscreen target with depth texture
    this.renderer.setRenderTarget(this.lowResTarget);
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.clear();
    this.renderer.render(this.scene, this.activeCamera);

    // 2. Render view-space normals if AO or Edge Highlighting is enabled
    if (this.settings.aoEnabled || this.settings.edgeHighlightEnabled) {
      const prevOverride = this.scene.overrideMaterial;
      const prevHelpers = this.helpersGroup.visible;
      this.helpersGroup.visible = false;
      this.scene.overrideMaterial = this.normalOverrideMaterial;

      this.renderer.setRenderTarget(this.normalTarget);
      this.renderer.setClearColor(0x000000, 0);
      this.renderer.clear();
      this.renderer.render(this.scene, this.activeCamera);

      this.scene.overrideMaterial = prevOverride;
      this.helpersGroup.visible = prevHelpers;
    }

    this.postMaterial.uniforms.tDiffuse.value = this.lowResTarget.texture;
    this.postMaterial.uniforms.tDepth.value = this.lowResTarget.depthTexture;
    this.postMaterial.uniforms.tNormal.value = this.normalTarget.texture;
  }

  public renderFrame(): void {
    this.renderScenePasses();

    // Render stylized pixel-art quad to screen
    this.renderer.setRenderTarget(null);
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.clear();
    this.renderer.render(this.postScene, this.postCamera);
  }

  private syncLights(lights: SceneLight[], showHelpers: boolean, shadowsEnabled: boolean): void {
    // Clear previous lights and helpers
    while (this.lightsGroup.children.length > 0) {
      const child = this.lightsGroup.children[0];
      this.lightsGroup.remove(child);
      if ('dispose' in child && typeof child.dispose === 'function') {
        child.dispose();
      }
    }
    disposeObject(this.helpersGroup);
    while (this.helpersGroup.children.length > 0) {
      this.helpersGroup.remove(this.helpersGroup.children[0]);
    }

    this.helpersGroup.visible = showHelpers;

    for (const cfg of lights) {
      if (!cfg.enabled) continue;

      if (cfg.type === 'directional') {
        const light = new THREE.DirectionalLight(cfg.color, cfg.intensity);
        const az = THREE.MathUtils.degToRad(cfg.azimuth);
        const el = THREE.MathUtils.degToRad(cfg.elevation);
        const r = 6;
        light.position.set(
          r * Math.cos(el) * Math.sin(az),
          r * Math.sin(el),
          r * Math.cos(el) * Math.cos(az)
        );
        if (shadowsEnabled && cfg.castShadow) {
          light.castShadow = true;
          light.shadow.mapSize.set(1024, 1024);
          light.shadow.camera.left = -2.2;
          light.shadow.camera.right = 2.2;
          light.shadow.camera.top = 2.2;
          light.shadow.camera.bottom = -2.2;
          light.shadow.camera.near = 0.5;
          light.shadow.camera.far = 15;
          light.shadow.bias = -0.002;
          light.shadow.normalBias = 0.02;
        }
        light.target.position.set(0, 0, 0);
        this.lightsGroup.add(light);
        this.lightsGroup.add(light.target);

        if (showHelpers) {
          const markerPos = light.position.clone().normalize().multiplyScalar(2.1);
          const marker = new THREE.Mesh(
            new THREE.SphereGeometry(0.08, 8, 8),
            new THREE.MeshBasicMaterial({ color: cfg.color })
          );
          marker.position.copy(markerPos);
          this.helpersGroup.add(marker);
        }
      } else if (cfg.type === 'point') {
        const light = new THREE.PointLight(cfg.color, cfg.intensity, cfg.distance, 1.5);
        light.position.set(cfg.x, cfg.y, cfg.z);
        if (shadowsEnabled && cfg.castShadow) {
          light.castShadow = true;
          light.shadow.mapSize.set(512, 512);
          light.shadow.camera.near = 0.2;
          light.shadow.camera.far = Math.max(12, cfg.distance);
          light.shadow.bias = -0.003;
          light.shadow.normalBias = 0.02;
        }
        this.lightsGroup.add(light);

        if (showHelpers) {
          const marker = new THREE.Mesh(
            new THREE.SphereGeometry(0.09, 10, 10),
            new THREE.MeshBasicMaterial({ color: cfg.color })
          );
          marker.position.copy(light.position);
          this.helpersGroup.add(marker);
        }
      } else if (cfg.type === 'spot') {
        const light = new THREE.SpotLight(
          cfg.color,
          cfg.intensity,
          cfg.distance,
          THREE.MathUtils.degToRad(cfg.angle),
          cfg.penumbra,
          1.5
        );
        light.position.set(cfg.x, cfg.y, cfg.z);
        light.target.position.set(0, 0, 0);
        if (shadowsEnabled && cfg.castShadow) {
          light.castShadow = true;
          light.shadow.mapSize.set(1024, 1024);
          light.shadow.camera.near = 0.2;
          light.shadow.camera.far = Math.max(12, cfg.distance);
          light.shadow.bias = -0.002;
          light.shadow.normalBias = 0.02;
        }
        this.lightsGroup.add(light);
        this.lightsGroup.add(light.target);

        if (showHelpers) {
          const marker = new THREE.Mesh(
            new THREE.ConeGeometry(0.1, 0.2, 8),
            new THREE.MeshBasicMaterial({ color: cfg.color })
          );
          marker.position.copy(light.position);
          marker.lookAt(0, 0, 0);
          marker.rotateX(Math.PI / 2);
          this.helpersGroup.add(marker);
        }
      } else if (cfg.type === 'hemisphere') {
        const light = new THREE.HemisphereLight(cfg.color, cfg.groundColor, cfg.intensity);
        this.lightsGroup.add(light);
      }
    }
  }

  public captureRgbaPixels(): { width: number; height: number; data: Uint8Array } {
    const width = this.settings.pixelWidth;
    const height = this.settings.pixelHeight;

    // Never include light helper markers in exported PNGs
    const prevHelpersVisible = this.helpersGroup.visible;
    this.helpersGroup.visible = false;

    this.renderScenePasses();

    this.helpersGroup.visible = prevHelpersVisible;

    // 2. Render post-process shader to postTarget (exact pixelWidth x pixelHeight)
    this.renderer.setRenderTarget(this.postTarget);
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.clear();
    this.renderer.render(this.postScene, this.postCamera);

    const buffer = new Uint8Array(width * height * 4);
    this.renderer.readRenderTargetPixels(this.postTarget, 0, 0, width, height, buffer);
    this.renderer.setRenderTarget(null);

    // Flip vertically (WebGL bottom-up -> PNG top-down)
    const flipped = new Uint8Array(width * height * 4);
    const rowBytes = width * 4;
    for (let y = 0; y < height; y++) {
      const srcOffset = (height - 1 - y) * rowBytes;
      const dstOffset = y * rowBytes;
      flipped.set(buffer.subarray(srcOffset, srcOffset + rowBytes), dstOffset);
    }

    return { width, height, data: flipped };
  }

  public start(): void {
    if (this.animFrameId !== null) return;
    this.lastTime = performance.now();

    const loop = (now: number) => {
      const dt = Math.min((now - this.lastTime) / 1000, 0.1);
      this.lastTime = now;

      if (this.mixer && this.animPlaying) {
        const duration = this.clips[this.activeClipIndex]?.duration ?? 0;
        if (this.animQuantizeFrames >= 2 && this.activeAction && duration > 0) {
          this.animTime += dt * this.animSpeed;
          this.activeAction.time = this.getQuantizedTime(this.animTime, duration);
          this.mixer.update(0);
        } else {
          this.mixer.update(dt * this.animSpeed);
          this.animTime = this.activeAction?.time ?? 0;
        }
      }

      if (this.settings.autoRotate) {
        this.scenePivotGroup.rotation.y += this.settings.autoRotateSpeed * dt;
      }

      this.controls.update();
      this.renderFrame();
      this.animFrameId = requestAnimationFrame(loop);
    };

    this.animFrameId = requestAnimationFrame(loop);
  }

  public dispose(): void {
    if (this.animFrameId !== null) {
      cancelAnimationFrame(this.animFrameId);
      this.animFrameId = null;
    }
    this.controls.dispose();
    this.lowResTarget.depthTexture?.dispose();
    this.lowResTarget.dispose();
    this.normalTarget.dispose();
    this.postTarget.dispose();
    this.normalOverrideMaterial.dispose();
    this.postMaterial.dispose();
    if (this.modelGroup) {
      disposeObject(this.modelGroup);
    }
    this.renderer.dispose();
  }
}
