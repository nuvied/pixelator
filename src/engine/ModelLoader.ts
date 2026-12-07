import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';
import { BuiltinModelId } from '../types/pixelator';

export function normalizeModel(root: THREE.Object3D): THREE.Group {
  const wrapper = new THREE.Group();
  wrapper.add(root);

  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const maxDim = Math.max(size.x, size.y, size.z, 0.0001);
  const scale = 2.0 / maxDim;

  root.position.sub(center);
  wrapper.scale.setScalar(scale);
  wrapper.updateMatrixWorld(true);

  return wrapper;
}

export function disposeObject(obj: THREE.Object3D | null): void {
  if (!obj) return;
  obj.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.geometry?.dispose();
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      for (const mat of mats) {
        if (!mat) continue;
        for (const val of Object.values(mat)) {
          if (val instanceof THREE.Texture) {
            val.dispose();
          }
        }
        mat.dispose();
      }
    }
  });
}

export function createBuiltinModel(id: BuiltinModelId): THREE.Group {
  const root = new THREE.Group();

  if (id === 'robot') {
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0x41a6f6, roughness: 0.45, metalness: 0.2 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x333c57, roughness: 0.6, metalness: 0.35 });
    const accentMat = new THREE.MeshStandardMaterial({ color: 0xef7d57, roughness: 0.4, metalness: 0.1 });
    const visorMat = new THREE.MeshStandardMaterial({ color: 0x73eff7, emissive: 0x257179, roughness: 0.2 });

    // Torso
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.0, 0.65), bodyMat);
    torso.name = 'Torso';
    torso.position.y = 0.1;
    root.add(torso);

    // Chest plate
    const chest = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.45, 0.12), accentMat);
    chest.name = 'Chest Plate';
    chest.position.set(0, 0.2, 0.35);
    root.add(chest);

    // Head
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.6, 0.6), bodyMat);
    head.name = 'Head';
    head.position.set(0, 0.98, 0);
    root.add(head);

    // Visor
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.22, 0.1), visorMat);
    visor.name = 'Visor';
    visor.position.set(0, 1.0, 0.31);
    root.add(visor);

    // Antenna
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.3, 8), darkMat);
    stem.name = 'Antenna Stem';
    stem.position.set(0, 1.42, 0);
    root.add(stem);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 10), accentMat);
    bulb.name = 'Antenna Bulb';
    bulb.position.set(0, 1.6, 0);
    root.add(bulb);

    // Arms
    for (const side of [-1, 1]) {
      const label = side < 0 ? 'Left' : 'Right';
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.8, 0.26), darkMat);
      arm.name = `${label} Arm`;
      arm.position.set(side * 0.66, 0.12, 0);
      arm.rotation.z = side * 0.12;
      root.add(arm);

      const hand = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.22, 0.24), accentMat);
      hand.name = `${label} Hand`;
      hand.position.set(side * 0.72, -0.35, 0.06);
      root.add(hand);
    }

    // Legs
    for (const side of [-1, 1]) {
      const label = side < 0 ? 'Left' : 'Right';
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.62, 0.32), darkMat);
      leg.name = `${label} Leg`;
      leg.position.set(side * 0.25, -0.7, 0);
      root.add(leg);

      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.2, 0.44), accentMat);
      foot.name = `${label} Foot`;
      foot.position.set(side * 0.25, -1.04, 0.06);
      root.add(foot);
    }
  } else if (id === 'sword') {
    const bladeMat = new THREE.MeshStandardMaterial({ color: 0xc0cbdc, roughness: 0.25, metalness: 0.75 });
    const guardMat = new THREE.MeshStandardMaterial({ color: 0xffcd75, roughness: 0.35, metalness: 0.6 });
    const gripMat = new THREE.MeshStandardMaterial({ color: 0x733e39, roughness: 0.75 });
    const gemMat = new THREE.MeshStandardMaterial({ color: 0xb13e53, roughness: 0.2 });

    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.6, 0.06), bladeMat);
    blade.name = 'Blade';
    blade.position.y = 0.45;
    root.add(blade);

    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.35, 4), bladeMat);
    tip.name = 'Blade Tip';
    tip.rotation.y = Math.PI / 4;
    tip.position.y = 1.42;
    root.add(tip);

    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.14, 0.18), guardMat);
    guard.name = 'Crossguard';
    guard.position.y = -0.36;
    root.add(guard);

    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), gemMat);
    gem.name = 'Guard Gem';
    gem.position.set(0, -0.36, 0.1);
    root.add(gem);

    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.075, 0.5, 8), gripMat);
    grip.name = 'Grip';
    grip.position.y = -0.68;
    root.add(grip);

    const pommel = new THREE.Mesh(new THREE.OctahedronGeometry(0.12, 0), guardMat);
    pommel.name = 'Pommel';
    pommel.position.y = -0.98;
    root.add(pommel);

    root.rotation.z = -Math.PI / 7;
  } else if (id === 'chest') {
    const woodMat = new THREE.MeshStandardMaterial({ color: 0xab5236, roughness: 0.7 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xffcd75, roughness: 0.35, metalness: 0.65 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x3e2731, roughness: 0.8 });

    const base = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.8, 0.95), woodMat);
    base.name = 'Chest Base';
    base.position.y = -0.2;
    root.add(base);

    const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.475, 0.475, 1.4, 12, 1, false, 0, Math.PI), woodMat);
    lid.name = 'Chest Lid';
    lid.rotation.z = Math.PI / 2;
    lid.rotation.x = -Math.PI / 2;
    lid.position.y = 0.2;
    root.add(lid);

    for (const x of [-0.55, 0.55]) {
      const band = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.84, 1.0), goldMat);
      band.name = x < 0 ? 'Left Trim' : 'Right Trim';
      band.position.set(x, -0.2, 0);
      root.add(band);
    }

    const lock = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.28, 0.1), goldMat);
    lock.name = 'Lock Plate';
    lock.position.set(0, 0.1, 0.5);
    root.add(lock);

    const keyhole = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.12, 0.12), darkMat);
    keyhole.name = 'Keyhole';
    keyhole.position.set(0, 0.08, 0.51);
    root.add(keyhole);
  } else if (id === 'crystal') {
    const crystalMat = new THREE.MeshStandardMaterial({
      color: 0x41a6f6,
      emissive: 0x124e89,
      roughness: 0.18,
      metalness: 0.2,
      flatShading: true,
    });
    const baseMat = new THREE.MeshStandardMaterial({ color: 0x566c86, roughness: 0.8, flatShading: true });

    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.65, 0), baseMat);
    rock.name = 'Rock Base';
    rock.scale.set(1.2, 0.55, 1.1);
    rock.position.y = -0.65;
    root.add(rock);

    const mainShard = new THREE.Mesh(new THREE.ConeGeometry(0.38, 1.6, 6), crystalMat);
    mainShard.name = 'Main Crystal';
    mainShard.position.y = 0.25;
    root.add(mainShard);

    const shard2 = new THREE.Mesh(new THREE.ConeGeometry(0.24, 1.1, 6), crystalMat);
    shard2.name = 'Right Shard';
    shard2.position.set(0.38, -0.05, 0.15);
    shard2.rotation.z = -0.35;
    root.add(shard2);

    const shard3 = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.9, 6), crystalMat);
    shard3.name = 'Left Shard';
    shard3.position.set(-0.34, -0.1, -0.15);
    shard3.rotation.z = 0.4;
    shard3.rotation.x = -0.2;
    root.add(shard3);
  } else {
    const knotMat = new THREE.MeshStandardMaterial({
      color: 0xef7d57,
      roughness: 0.35,
      metalness: 0.25,
    });
    const knot = new THREE.Mesh(new THREE.TorusKnotGeometry(0.65, 0.22, 96, 18), knotMat);
    knot.name = 'Torus Knot';
    root.add(knot);
  }

  return normalizeModel(root);
}

export interface LoadedModelResult {
  model: THREE.Group;
  animations: THREE.AnimationClip[];
}

export async function loadModelFromFile(file: File): Promise<LoadedModelResult> {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  const buffer = await file.arrayBuffer();

  if (ext === 'glb' || ext === 'gltf') {
    const loader = new GLTFLoader();
    const gltf = await loader.parseAsync(buffer, '');
    gltf.scene.traverse((child) => {
      if (child instanceof THREE.SkinnedMesh) {
        child.frustumCulled = false;
      }
    });
    return {
      model: normalizeModel(gltf.scene),
      animations: gltf.animations ?? [],
    };
  }

  if (ext === 'obj') {
    const text = new TextDecoder().decode(buffer);
    const loader = new OBJLoader();
    const obj = loader.parse(text);
    obj.traverse((child) => {
      if (child instanceof THREE.Mesh && !child.material) {
        child.material = new THREE.MeshStandardMaterial({ color: 0xd0d7e2, roughness: 0.6 });
      }
    });
    return { model: normalizeModel(obj), animations: [] };
  }

  if (ext === 'fbx') {
    const loader = new FBXLoader();
    const fbx = loader.parse(buffer, '');
    fbx.traverse((child) => {
      if (child instanceof THREE.SkinnedMesh) {
        child.frustumCulled = false;
      }
    });
    return {
      model: normalizeModel(fbx),
      animations: fbx.animations ?? [],
    };
  }

  if (ext === 'stl') {
    const loader = new STLLoader();
    const geometry = loader.parse(buffer);
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(
      geometry,
      new THREE.MeshStandardMaterial({ color: 0x94b0c2, roughness: 0.5, metalness: 0.15 })
    );
    return { model: normalizeModel(mesh), animations: [] };
  }

  throw new Error(`Unsupported 3D format ".${ext}". Use GLB, GLTF, OBJ, FBX, or STL.`);
}
