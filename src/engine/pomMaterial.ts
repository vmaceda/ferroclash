import * as THREE from 'three';
import { QualityTier } from './types';

const sharedLoader = new THREE.TextureLoader();

const globalPomUniforms = {
  uGlobalPomMul: { value: 1.0 },
  uPomSteps: { value: 8.0 },
};

export function setGlobalPomQuality(quality: QualityTier): void {
  if (quality === 'low') {
    globalPomUniforms.uGlobalPomMul.value = 0.0;
    globalPomUniforms.uPomSteps.value = 1.0;
  } else if (quality === 'high') {
    globalPomUniforms.uGlobalPomMul.value = 1.45;
    globalPomUniforms.uPomSteps.value = 14.0;
  } else {
    globalPomUniforms.uGlobalPomMul.value = 1.0;
    globalPomUniforms.uPomSteps.value = 8.0;
  }
}

export interface PomMaterialOptions {
  albedoUrl: string;
  normalUrl: string;
  ormUrl: string;
  depthUrl: string;
  emissiveUrl?: string;
  flipY: boolean;
  repeat?: [number, number];
  pomScale: number;
  pomClamp: number;
  aoMapIntensity?: number;
  emissiveIntensity?: number;
  emissiveColor?: number;
  roughness?: number;
  metalness?: number;
  color?: number;
}

function loadMap(
  url: string,
  srgb: boolean,
  flipY: boolean,
  repeat: [number, number],
  onReady?: () => void
): THREE.Texture {
  const tex = sharedLoader.load(
    url,
    (loaded) => {
      loaded.needsUpdate = true;
      onReady?.();
    },
    undefined,
    () => {
      console.warn('Failed to load PBR texture:', url);
    }
  );
  tex.flipY = flipY;
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = flipY ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = flipY ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.repeat.set(repeat[0], repeat[1]);
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 4;
  return tex;
}

export function attachPomShader(
  mat: THREE.MeshStandardMaterial,
  depthTex: THREE.Texture,
  pomScale: number,
  pomClamp: number
): void {
  mat.userData.pomConfig = { depthTex, pomScale, pomClamp };
  mat.customProgramCacheKey = () => 'ferroclash-pom-v2';

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uDepthMap = { value: depthTex };
    shader.uniforms.uGlobalPomMul = globalPomUniforms.uGlobalPomMul;
    shader.uniforms.uPomSteps = globalPomUniforms.uPomSteps;
    shader.uniforms.uMatPomScale = { value: pomScale };
    shader.uniforms.uPomClamp = { value: pomClamp };

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <normalmap_pars_fragment>',
        `#include <normalmap_pars_fragment>
        uniform sampler2D uDepthMap;
        uniform float uGlobalPomMul;
        uniform float uPomSteps;
        uniform float uMatPomScale;
        uniform float uPomClamp;
        vec2 fcComputePomUv(vec2 baseUv, vec3 viewPos, vec3 surfNormal) {
          float strength = uGlobalPomMul * uMatPomScale;
          if (strength <= 0.0001) return baseUv;
          #if ! defined( USE_TANGENT ) && defined( USE_NORMALMAP_TANGENTSPACE )
            mat3 tbnPom = getTangentFrame(viewPos, surfNormal, baseUv);
          #else
            vec3 q0 = dFdx(viewPos);
            vec3 q1 = dFdy(viewPos);
            vec2 st0 = dFdx(baseUv);
            vec2 st1 = dFdy(baseUv);
            vec3 q1perp = cross(q1, surfNormal);
            vec3 q0perp = cross(surfNormal, q0);
            vec3 tPom = q1perp * st0.x + q0perp * st1.x;
            vec3 bPom = q1perp * st0.y + q0perp * st1.y;
            float detPom = max(dot(tPom, tPom), dot(bPom, bPom));
            float scalePom = (detPom == 0.0) ? 0.0 : inversesqrt(detPom);
            mat3 tbnPom = mat3(tPom * scalePom, bPom * scalePom, surfNormal);
          #endif
          vec3 V = normalize(-viewPos);
          vec3 viewTS = vec3(dot(V, tbnPom[0]), dot(V, tbnPom[1]), abs(dot(V, tbnPom[2])));
          float steps = clamp(uPomSteps, 1.0, 16.0);
          float layerDepth = 1.0 / steps;
          float curLayerDepth = 0.0;
          vec2 P = (viewTS.xy / max(viewTS.z, 0.35)) * strength;
          vec2 dUV = P / steps;
          vec2 curUV = baseUv;
          float mapDepth = 1.0 - texture2D(uDepthMap, curUV).r;
          for (int i = 0; i < 16; i++) {
            if (float(i) >= steps || curLayerDepth >= mapDepth) break;
            curUV -= dUV;
            mapDepth = 1.0 - texture2D(uDepthMap, curUV).r;
            curLayerDepth += layerDepth;
          }
          vec2 prevUV = curUV + dUV;
          float afterD = mapDepth - curLayerDepth;
          float beforeD = (1.0 - texture2D(uDepthMap, prevUV).r) - curLayerDepth + layerDepth;
          float weight = clamp(afterD / (afterD - beforeD + 1e-5), 0.0, 1.0);
          vec2 finalUV = mix(curUV, prevUV, weight);
          vec2 uvOffset = clamp(finalUV - baseUv, vec2(-uPomClamp), vec2(uPomClamp));
          return baseUv + uvOffset;
        }`
      )
      .replace(
        '#include <map_fragment>',
        `#ifdef FLAT_SHADED
          vec3 fcPomNormal = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)));
        #else
          vec3 fcPomNormal = normalize(vNormal);
          #ifdef DOUBLE_SIDED
            fcPomNormal *= (gl_FrontFacing ? 1.0 : -1.0);
          #endif
        #endif
        #ifdef USE_MAP
          vec2 pomUv = fcComputePomUv(vMapUv, -vViewPosition, fcPomNormal);
          vec4 sampledDiffuseColor = texture2D(map, pomUv);
          #ifdef DECODE_VIDEO_TEXTURE
            sampledDiffuseColor = sRGBTransferEOTF(sampledDiffuseColor);
          #endif
          diffuseColor *= sampledDiffuseColor;
        #else
          vec2 pomUv = vec2(0.0);
        #endif`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `float roughnessFactor = roughness;
        #ifdef USE_ROUGHNESSMAP
          vec4 texelRoughness = texture2D(roughnessMap, pomUv);
          roughnessFactor *= texelRoughness.g;
        #endif`
      )
      .replace(
        '#include <metalnessmap_fragment>',
        `float metalnessFactor = metalness;
        #ifdef USE_METALNESSMAP
          vec4 texelMetalness = texture2D(metalnessMap, pomUv);
          metalnessFactor *= texelMetalness.b;
        #endif`
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#ifdef USE_NORMALMAP_OBJECTSPACE
          normal = texture2D(normalMap, pomUv).xyz * 2.0 - 1.0;
          #ifdef FLIP_SIDED
            normal = -normal;
          #endif
          #ifdef DOUBLE_SIDED
            normal = normal * faceDirection;
          #endif
          normal = normalize(normalMatrix * normal);
        #elif defined( USE_NORMALMAP_TANGENTSPACE )
          vec3 mapN = texture2D(normalMap, pomUv).xyz * 2.0 - 1.0;
          mapN.xy *= normalScale;
          normal = normalize(tbn * mapN);
        #elif defined( USE_BUMPMAP )
          normal = perturbNormalArb(-vViewPosition, normal, dHdxy_fwd(), faceDirection);
        #endif`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#ifdef USE_EMISSIVEMAP
          vec4 emissiveColor = texture2D(emissiveMap, pomUv);
          #ifdef DECODE_VIDEO_TEXTURE_EMISSIVE
            emissiveColor = sRGBTransferEOTF(emissiveColor);
          #endif
          totalEmissiveRadiance *= emissiveColor.rgb;
        #endif`
      )
      .replace(
        '#include <aomap_fragment>',
        `#ifdef USE_AOMAP
          float ambientOcclusion = (texture2D(aoMap, pomUv).r - 1.0) * aoMapIntensity + 1.0;
          reflectedLight.indirectDiffuse *= ambientOcclusion;
          #if defined( USE_CLEARCOAT )
            clearcoatSpecularIndirect *= ambientOcclusion;
          #endif
          #if defined( USE_SHEEN )
            sheenSpecularIndirect *= ambientOcclusion;
          #endif
          #if defined( USE_ENVMAP ) && defined( STANDARD )
            float dotNV = saturate(dot(geometryNormal, geometryViewDir));
            reflectedLight.indirectSpecular *= computeSpecularOcclusion(dotNV, ambientOcclusion, material.roughness);
          #endif
        #endif`
      );
  };
}

export function createPomMaterial(opts: PomMaterialOptions): THREE.MeshStandardMaterial {
  const rep: [number, number] = opts.repeat ?? [1, 1];
  let matRef: THREE.MeshStandardMaterial | null = null;
  const markDirty = () => {
    if (matRef) matRef.needsUpdate = true;
  };
  const albedo = loadMap(opts.albedoUrl, true, opts.flipY, rep, markDirty);
  const normal = loadMap(opts.normalUrl, false, opts.flipY, rep, markDirty);
  const orm = loadMap(opts.ormUrl, false, opts.flipY, rep, markDirty);
  orm.channel = 0;
  const depth = loadMap(opts.depthUrl, false, opts.flipY, rep, markDirty);
  const emissive = opts.emissiveUrl
    ? loadMap(opts.emissiveUrl, true, opts.flipY, rep, markDirty)
    : null;

  const mat = new THREE.MeshStandardMaterial({
    color: opts.color ?? 0xffffff,
    map: albedo,
    normalMap: normal,
    normalScale: new THREE.Vector2(1.0, opts.flipY ? 1.0 : -1.0),
    roughnessMap: orm,
    metalnessMap: orm,
    aoMap: orm,
    aoMapIntensity: opts.aoMapIntensity ?? 0.72,
    roughness: opts.roughness ?? 0.92,
    metalness: opts.metalness ?? 0.84,
    ...(emissive
      ? {
          emissiveMap: emissive,
          emissive: new THREE.Color(opts.emissiveColor ?? 0xffffff),
          emissiveIntensity: opts.emissiveIntensity ?? 1.45,
        }
      : {}),
  });
  matRef = mat;

  attachPomShader(mat, depth, opts.pomScale, opts.pomClamp);
  return mat;
}

export function clonePomMaterial(src: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  const cloned = src.clone();
  const cfg = src.userData.pomConfig as
    | { depthTex: THREE.Texture; pomScale: number; pomClamp: number }
    | undefined;
  if (cfg) {
    attachPomShader(cloned, cfg.depthTex, cfg.pomScale, cfg.pomClamp);
  }
  return cloned;
}
