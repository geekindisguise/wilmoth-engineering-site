#!/usr/bin/env node
// Rebuilds js/vendor/three.js: a tree-shaken, minified subset of three.js with
// only what js/bench.js and js/field.js use. The site has no build step for
// JavaScript; run this by hand when they need a class that isn't in NAMES yet.
//
//   mkdir -p /tmp/three-build && npm install --prefix /tmp/three-build three@0.186.1 esbuild
//   node tools/vendor-three.mjs /tmp/three-build/node_modules
import { writeFileSync, readFileSync, mkdirSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'js/vendor/three.js');
const NAMES = [
  'WebGLRenderer', 'PMREMGenerator', 'SRGBColorSpace', 'NeutralToneMapping', 'PCFShadowMap',
  'RepeatWrapping', 'DoubleSide', 'Scene', 'Group', 'Mesh', 'InstancedMesh', 'Object3D', 'Fog',
  'PerspectiveCamera', 'HemisphereLight', 'SpotLight', 'PointLight',
  'BoxGeometry', 'CylinderGeometry', 'SphereGeometry', 'TorusGeometry', 'PlaneGeometry', 'TubeGeometry',
  'ExtrudeGeometry', 'ShapeGeometry', 'LatheGeometry', 'BufferGeometry', 'BufferAttribute',
  'Shape', 'Path', 'CatmullRomCurve3', 'Box3', 'Matrix4',
  'MeshStandardMaterial', 'MeshBasicMaterial', 'ShaderMaterial', 'Texture', 'CanvasTexture',
  'Color', 'Vector2', 'Vector3', 'Plane', 'Raycaster', 'MathUtils',
];

const modules = resolve(process.argv[2] || 'node_modules');
const esbuild = createRequire(join(modules, 'noop.js'))('esbuild');
const version = JSON.parse(readFileSync(join(modules, 'three/package.json'), 'utf8')).version;
const result = await esbuild.build({
  stdin: { contents: `export { ${NAMES.join(', ')} } from 'three';`, resolveDir: modules, loader: 'js' },
  bundle: true, format: 'esm', minify: true, write: false, target: 'es2020', legalComments: 'none',
});
const banner = `/* three.js ${version}, a subset built by tools/vendor-three.mjs. MIT License, Copyright 2010-2026 three.js authors. */\n`;
mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, banner + result.outputFiles[0].text);
console.log(`wrote ${OUT} (${(result.outputFiles[0].text.length / 1024).toFixed(0)} KB, three ${version})`);
