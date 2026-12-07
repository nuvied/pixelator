import * as THREE from 'three';

export const MAX_PALETTE_SIZE = 64;

export const pixelArtVertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

export const pixelArtFragmentShader = /* glsl */ `
  precision highp float;

  uniform sampler2D tDiffuse;
  uniform sampler2D tDepth;
  uniform sampler2D tNormal;
  uniform vec2 uResolution;

  uniform bool uIsOrtho;
  uniform float uCameraNear;
  uniform float uCameraFar;

  uniform float uBrightness;
  uniform float uContrast;
  uniform float uSaturation;
  uniform int uShadingSteps;

  uniform int uDitherMode; // 0 = none, 1 = bayer 2x2, 2 = bayer 4x4
  uniform float uDitherStrength;

  uniform int uPaletteSize; // 0 = use uColorLevels
  uniform int uColorLevels; // 0 = full color, >= 2 = levels per channel
  uniform vec3 uPalette[${MAX_PALETTE_SIZE}];

  uniform bool uOutlineEnabled;
  uniform vec3 uOutlineColor;
  uniform bool uRawPassThrough;
  uniform bool uLinearToSrgb;

  uniform bool uAoEnabled;
  uniform float uAoStrength;
  uniform float uAoRadius;

  uniform bool uEdgeHighlightEnabled;
  uniform float uEdgeHighlightStrength;
  uniform float uEdgeHighlightThreshold;
  uniform vec3 uEdgeHighlightColor;

  varying vec2 vUv;

  float getViewDepth(vec2 uv) {
    float d = texture2D(tDepth, uv).r;
    if (uIsOrtho) {
      return mix(uCameraNear, uCameraFar, d);
    }
    return (uCameraNear * uCameraFar) / max(uCameraFar - d * (uCameraFar - uCameraNear), 0.0001);
  }

  vec3 getNormal(vec2 uv) {
    vec4 n = texture2D(tNormal, uv);
    if (n.a < 0.5) return vec3(0.0, 0.0, 1.0);
    return normalize(n.rgb * 2.0 - 1.0);
  }

  float computeAO(vec2 uv, vec2 texelSize, float centerDepth, vec3 centerNormal) {
    vec2 dirs[8];
    dirs[0] = vec2( 1.0,  0.0);
    dirs[1] = vec2(-1.0,  0.0);
    dirs[2] = vec2( 0.0,  1.0);
    dirs[3] = vec2( 0.0, -1.0);
    dirs[4] = vec2( 0.707,  0.707);
    dirs[5] = vec2(-0.707,  0.707);
    dirs[6] = vec2( 0.707, -0.707);
    dirs[7] = vec2(-0.707, -0.707);

    float occ = 0.0;
    float r = max(1.0, uAoRadius);

    for (int i = 0; i < 8; i++) {
      vec2 sampleUv = uv + dirs[i] * texelSize * r;
      if (texture2D(tDiffuse, sampleUv).a >= 0.5) {
        float nDepth = getViewDepth(sampleUv);
        vec3 nNorm = getNormal(sampleUv);

        // Positive when neighbor is closer to camera (occluding)
        float dz = centerDepth - nDepth;
        float depthOcc = smoothstep(0.01, 0.06, dz) * (1.0 - smoothstep(0.25, 0.9, dz));

        // Positive in concave valleys (neighbor normal tilts inward toward center)
        float concavity = dot(centerNormal.xy - nNorm.xy, dirs[i]);
        float valleyOcc = smoothstep(0.08, 0.45, concavity) * (1.0 - smoothstep(0.1, 0.5, abs(dz)));

        occ += max(depthOcc * step(-0.05, concavity), valleyOcc * 0.85);
      }
    }

    return clamp((occ / 8.0) * 1.8 * uAoStrength, 0.0, 0.85);
  }

  float computeEdgeHighlight(vec2 uv, vec2 texelSize, float centerDepth, vec3 centerNormal) {
    vec2 offsets[4];
    offsets[0] = vec2(-1.0,  0.0);
    offsets[1] = vec2( 1.0,  0.0);
    offsets[2] = vec2( 0.0,  1.0);
    offsets[3] = vec2( 0.0, -1.0);

    // Top-left-front bias picks strictly ONE side of a normal crease (1px wide)
    vec3 lightBias = normalize(vec3(-0.35, 0.75, 0.55));
    float centerScore = dot(centerNormal, lightBias);

    float edge = 0.0;
    for (int i = 0; i < 4; i++) {
      vec2 nUv = uv + offsets[i] * texelSize;
      if (texture2D(tDiffuse, nUv).a >= 0.5) {
        vec3 nNorm = getNormal(nUv);
        float nDepth = getViewDepth(nUv);

        // Positive ONLY on convex ridges / peaks (neighbor normal tilts outward)
        float convexity = dot(nNorm.xy - centerNormal.xy, offsets[i]);

        // 1px depth ridge: center is strictly closer than neighbor
        float depthRidge = smoothstep(0.04, 0.14, nDepth - centerDepth);

        // 1px normal ridge: convex crease AND center is on the brighter/top-left side
        bool isPreferredSide = (nDepth > centerDepth + 0.002) ||
          (abs(nDepth - centerDepth) <= 0.002 && centerScore > dot(nNorm, lightBias) + 0.01);

        if (isPreferredSide && (convexity > uEdgeHighlightThreshold || depthRidge > 0.25)) {
          edge = max(edge, max(convexity, depthRidge));
        }
      }
    }
    return clamp(edge, 0.0, 1.0);
  }

  float bayer2x2(vec2 pos) {
    int x = int(mod(pos.x, 2.0));
    int y = int(mod(pos.y, 2.0));
    int index = y * 2 + x;
    if (index == 0) return 0.0 / 4.0 - 0.5;
    if (index == 1) return 2.0 / 4.0 - 0.5;
    if (index == 2) return 3.0 / 4.0 - 0.5;
    return 1.0 / 4.0 - 0.5;
  }

  float bayer4x4(vec2 pos) {
    int x = int(mod(pos.x, 4.0));
    int y = int(mod(pos.y, 4.0));
    int idx = y * 4 + x;
    float m[16];
    m[0] = 0.0;  m[1] = 8.0;  m[2] = 2.0;  m[3] = 10.0;
    m[4] = 12.0; m[5] = 4.0;  m[6] = 14.0; m[7] = 6.0;
    m[8] = 3.0;  m[9] = 11.0; m[10] = 1.0; m[11] = 9.0;
    m[12] = 15.0; m[13] = 7.0; m[14] = 13.0; m[15] = 5.0;
    for (int i = 0; i < 16; i++) {
      if (i == idx) {
        return (m[i] / 16.0) - 0.5;
      }
    }
    return 0.0;
  }

  vec3 adjustColor(vec3 col) {
    col += uBrightness;
    col = (col - 0.5) * uContrast + 0.5;
    float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
    col = mix(vec3(luma), col, uSaturation);
    return clamp(col, 0.0, 1.0);
  }

  vec3 applyShadingSteps(vec3 col) {
    if (uShadingSteps <= 1) return col;
    float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
    if (luma < 0.0001) return col;
    float steps = float(uShadingSteps);
    float qLuma = floor(luma * steps + 0.5) / steps;
    return clamp(col * (qLuma / luma), 0.0, 1.0);
  }

  vec3 nearestPaletteColor(vec3 col) {
    float bestDist = 1e9;
    vec3 bestCol = col;
    for (int i = 0; i < ${MAX_PALETTE_SIZE}; i++) {
      if (i >= uPaletteSize) break;
      vec3 diff = col - uPalette[i];
      // Perceptual weighting
      float dist = dot(diff * diff, vec3(0.299, 0.587, 0.114));
      if (dist < bestDist) {
        bestDist = dist;
        bestCol = uPalette[i];
      }
    }
    return bestCol;
  }

  void main() {
    vec2 texelSize = 1.0 / uResolution;
    vec2 pixelCoord = floor(vUv * uResolution);
    vec2 snappedUv = (pixelCoord + 0.5) * texelSize;

    vec4 center = texture2D(tDiffuse, snappedUv);

    if (center.a < 0.5) {
      if (uOutlineEnabled) {
        float aL = texture2D(tDiffuse, snappedUv + vec2(-texelSize.x, 0.0)).a;
        float aR = texture2D(tDiffuse, snappedUv + vec2(texelSize.x, 0.0)).a;
        float aU = texture2D(tDiffuse, snappedUv + vec2(0.0, texelSize.y)).a;
        float aD = texture2D(tDiffuse, snappedUv + vec2(0.0, -texelSize.y)).a;
        if (aL >= 0.5 || aR >= 0.5 || aU >= 0.5 || aD >= 0.5) {
          gl_FragColor = vec4(uOutlineColor, 1.0);
          return;
        }
      }
      gl_FragColor = vec4(0.0, 0.0, 0.0, 0.0);
      return;
    }

    vec3 col = center.rgb;

    if (uLinearToSrgb) {
      vec3 c = max(col, vec3(0.0));
      col = mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
    }

    if (uRawPassThrough) {
      gl_FragColor = vec4(col, center.a);
      return;
    }

    if (uAoEnabled || uEdgeHighlightEnabled) {
      float centerDepth = getViewDepth(snappedUv);
      vec3 centerNormal = getNormal(snappedUv);

      float ao = uAoEnabled ? computeAO(snappedUv, texelSize, centerDepth, centerNormal) : 0.0;
      float edge = uEdgeHighlightEnabled
        ? computeEdgeHighlight(snappedUv, texelSize, centerDepth, centerNormal)
        : 0.0;

      // Keep valleys (AO) and ridges (edge highlights) mutually exclusive
      ao *= (1.0 - edge);
      col *= (1.0 - ao);
      if (edge > 0.0) {
        col = mix(col, uEdgeHighlightColor, clamp(edge * uEdgeHighlightStrength, 0.0, 1.0));
      }
    }

    col = adjustColor(col);
    col = applyShadingSteps(col);

    float dither = 0.0;
    if (uDitherMode == 1) {
      dither = bayer2x2(pixelCoord);
    } else if (uDitherMode == 2) {
      dither = bayer4x4(pixelCoord);
    }
    col = clamp(col + dither * uDitherStrength * 0.25, 0.0, 1.0);

    if (uPaletteSize > 0) {
      col = nearestPaletteColor(col);
    } else if (uColorLevels >= 2) {
      float levels = float(uColorLevels - 1);
      col = floor(col * levels + 0.5) / levels;
    }

    gl_FragColor = vec4(col, 1.0);
  }
`;

export function createPixelArtMaterial(): THREE.ShaderMaterial {
  const emptyPalette = Array.from({ length: MAX_PALETTE_SIZE }, () => new THREE.Vector3(0, 0, 0));

  return new THREE.ShaderMaterial({
    vertexShader: pixelArtVertexShader,
    fragmentShader: pixelArtFragmentShader,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    uniforms: {
      tDiffuse: { value: null },
      tDepth: { value: null },
      tNormal: { value: null },
      uResolution: { value: new THREE.Vector2(128, 128) },
      uIsOrtho: { value: true },
      uCameraNear: { value: 0.1 },
      uCameraFar: { value: 100.0 },
      uBrightness: { value: 0 },
      uContrast: { value: 1 },
      uSaturation: { value: 1 },
      uShadingSteps: { value: 4 },
      uDitherMode: { value: 2 },
      uDitherStrength: { value: 0.25 },
      uPaletteSize: { value: 0 },
      uColorLevels: { value: 8 },
      uPalette: { value: emptyPalette },
      uOutlineEnabled: { value: true },
      uOutlineColor: { value: new THREE.Color('#141013') },
      uRawPassThrough: { value: false },
      uLinearToSrgb: { value: false },
      uAoEnabled: { value: false },
      uAoStrength: { value: 0.7 },
      uAoRadius: { value: 2.0 },
      uEdgeHighlightEnabled: { value: false },
      uEdgeHighlightStrength: { value: 0.45 },
      uEdgeHighlightThreshold: { value: 0.35 },
      uEdgeHighlightColor: { value: new THREE.Color('#ffffff') },
    },
  });
}
