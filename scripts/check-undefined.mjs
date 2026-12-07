import fs from 'node:fs';
import path from 'node:path';
import esbuild from 'esbuild';
import { parseAst } from 'rollup/dist/es/shared/parseAst.js';

const SRC_DIR = path.resolve(process.cwd(), 'src');

const KNOWN_GLOBALS = new Set([
  'undefined', 'Infinity', 'NaN', 'globalThis', 'window', 'document', 'navigator',
  'location', 'history', 'localStorage', 'sessionStorage', 'indexedDB', 'caches',
  'console', 'Math', 'Number', 'String', 'Boolean', 'Array', 'Object', 'Set',
  'Map', 'WeakMap', 'WeakSet', 'Date', 'RegExp', 'Error', 'TypeError', 'RangeError',
  'Promise', 'Symbol', 'JSON', 'URL', 'URLSearchParams', 'Blob', 'File', 'FileReader',
  'FormData', 'Headers', 'Request', 'Response', 'fetch', 'AbortController', 'crypto',
  'Audio', 'AudioContext', 'webkitAudioContext', 'Image', 'IntersectionObserver',
  'ResizeObserver', 'MutationObserver', 'PerformanceObserver', 'performance',
  'requestAnimationFrame', 'cancelAnimationFrame', 'requestIdleCallback',
  'cancelIdleCallback', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval',
  'encodeURIComponent', 'decodeURIComponent', 'encodeURI', 'decodeURI', 'parseInt',
  'parseFloat', 'isNaN', 'isFinite', 'atob', 'btoa', 'TextDecoder', 'TextEncoder',
  'Uint8Array', 'Uint16Array', 'Int16Array', 'Int32Array', 'Uint32Array', 'Float32Array',
  'DataView', 'ArrayBuffer', 'Event', 'CustomEvent', 'CSS', 'getComputedStyle',
  'matchMedia', 'alert', 'confirm', 'prompt', 'queueMicrotask', 'React'
]);

function walkFiles(dir) {
  const out = [];
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (ent.name.startsWith('.')) continue;
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) out.push(...walkFiles(full));
    else if (/\.(js|jsx)$/.test(ent.name)) out.push(full);
  }
  return out;
}

function collectPatternBindings(pattern, targetSet) {
  if (!pattern || typeof pattern !== 'object') return;
  switch (pattern.type) {
    case 'Identifier':
      targetSet.add(pattern.name);
      break;
    case 'ObjectPattern':
      for (const prop of pattern.properties || []) {
        if (prop.type === 'RestElement') collectPatternBindings(prop.argument, targetSet);
        else collectPatternBindings(prop.value, targetSet);
      }
      break;
    case 'ArrayPattern':
      for (const elem of pattern.elements || []) {
        collectPatternBindings(elem, targetSet);
      }
      break;
    case 'RestElement':
      collectPatternBindings(pattern.argument, targetSet);
      break;
    case 'AssignmentPattern':
      collectPatternBindings(pattern.left, targetSet);
      break;
  }
}

function collectScopeDeclarations(node, scopeSet, isBlockOnly = false) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    for (const item of node) collectScopeDeclarations(item, scopeSet, isBlockOnly);
    return;
  }
  if (node.type === 'VariableDeclaration') {
    if (!isBlockOnly || node.kind === 'let' || node.kind === 'const') {
      for (const decl of node.declarations || []) {
        collectPatternBindings(decl.id, scopeSet);
      }
    }
    return;
  }
  if (node.type === 'FunctionDeclaration' || node.type === 'ClassDeclaration') {
    if (node.id?.name) scopeSet.add(node.id.name);
    return;
  }
  if (node.type === 'ImportDeclaration') {
    for (const spec of node.specifiers || []) {
      if (spec.local?.name) scopeSet.add(spec.local.name);
    }
    return;
  }
  if (node.type === 'ExportNamedDeclaration' || node.type === 'ExportDefaultDeclaration') {
    if (node.declaration) collectScopeDeclarations(node.declaration, scopeSet, isBlockOnly);
    return;
  }
  if (
    node.type === 'FunctionExpression' ||
    node.type === 'ArrowFunctionExpression' ||
    node.type === 'CatchClause'
  ) {
    return;
  }
  if (node.type === 'BlockStatement' && !isBlockOnly) {
    for (const stmt of node.body || []) {
      if (stmt.type === 'VariableDeclaration' && stmt.kind === 'var') {
        collectScopeDeclarations(stmt, scopeSet, false);
      } else if (stmt.type !== 'BlockStatement') {
        collectScopeDeclarations(stmt, scopeSet, false);
      }
    }
    return;
  }
  for (const k of Object.keys(node)) {
    if (k === 'type' || k === 'start' || k === 'end') continue;
    collectScopeDeclarations(node[k], scopeSet, isBlockOnly);
  }
}

function lineNumberAt(src, offset) {
  let line = 1;
  for (let i = 0; i < offset && i < src.length; i++) {
    if (src.charCodeAt(i) === 10) line++;
  }
  return line;
}

function checkFile(filePath) {
  const raw = fs.readFileSync(filePath, 'utf8');
  const code = esbuild.transformSync(raw, {
    loader: filePath.endsWith('.jsx') ? 'jsx' : 'js',
    jsx: 'automatic',
    sourcemap: false
  }).code;
  const ast = parseAst(code);
  const errors = [];

  function walk(node, scopeChain) {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      for (const item of node) walk(item, scopeChain);
      return;
    }

    const isFn =
      node.type === 'FunctionDeclaration' ||
      node.type === 'FunctionExpression' ||
      node.type === 'ArrowFunctionExpression';

    if (isFn) {
      const fnScope = new Set();
      if (node.id?.name) fnScope.add(node.id.name);
      fnScope.add('arguments');
      for (const param of node.params || []) collectPatternBindings(param, fnScope);
      if (node.body?.type === 'BlockStatement') {
        collectScopeDeclarations(node.body.body, fnScope, false);
      }
      walk(node.body, [...scopeChain, fnScope]);
      return;
    }

    if (node.type === 'BlockStatement' || node.type === 'Program') {
      const blockScope = new Set();
      collectScopeDeclarations(node.body, blockScope, node.type === 'BlockStatement');
      walk(node.body, [...scopeChain, blockScope]);
      return;
    }

    if (node.type === 'ForStatement' || node.type === 'ForInStatement' || node.type === 'ForOfStatement') {
      const forScope = new Set();
      if (node.init) collectScopeDeclarations(node.init, forScope, true);
      if (node.left) collectScopeDeclarations(node.left, forScope, true);
      const nextChain = [...scopeChain, forScope];
      if (node.init) walk(node.init, nextChain);
      if (node.left) walk(node.left, nextChain);
      if (node.test) walk(node.test, nextChain);
      if (node.update) walk(node.update, nextChain);
      if (node.right) walk(node.right, nextChain);
      if (node.body) walk(node.body, nextChain);
      return;
    }

    if (node.type === 'CatchClause') {
      const catchScope = new Set();
      if (node.param) collectPatternBindings(node.param, catchScope);
      walk(node.body, [...scopeChain, catchScope]);
      return;
    }

    // Check Identifier references
    if (node.type === 'Identifier') {
      const name = node.name;
      if (!KNOWN_GLOBALS.has(name) && !scopeChain.some((s) => s.has(name))) {
        errors.push({
          file: path.relative(process.cwd(), filePath),
          line: lineNumberAt(code, node.start),
          name
        });
      }
      return;
    }

    if (node.type === 'MemberExpression' || node.type === 'OptionalMemberExpression') {
      walk(node.object, scopeChain);
      if (node.computed) walk(node.property, scopeChain);
      return;
    }

    if (node.type === 'Property') {
      if (node.computed) walk(node.key, scopeChain);
      walk(node.value, scopeChain);
      return;
    }

    if (node.type === 'VariableDeclarator') {
      if (node.init) walk(node.init, scopeChain);
      return;
    }

    if (node.type === 'ImportDeclaration' || node.type === 'ExportSpecifier' || node.type === 'MetaProperty') {
      return;
    }

    if (node.type === 'ClassDeclaration' || node.type === 'ClassExpression') {
      const clsScope = new Set();
      if (node.id?.name) clsScope.add(node.id.name);
      const nextChain = [...scopeChain, clsScope];
      if (node.superClass) walk(node.superClass, nextChain);
      walk(node.body, nextChain);
      return;
    }

    if (node.type === 'MethodDefinition' || node.type === 'PropertyDefinition') {
      if (node.computed) walk(node.key, scopeChain);
      if (node.value) walk(node.value, scopeChain);
      return;
    }

    for (const k of Object.keys(node)) {
      if (k === 'type' || k === 'start' || k === 'end') continue;
      walk(node[k], scopeChain);
    }
  }

  walk(ast, []);
  return errors;
}

const files = walkFiles(SRC_DIR);
const allErrors = [];
for (const f of files) {
  allErrors.push(...checkFile(f));
}

if (allErrors.length) {
  console.error(`UNDEFINED IDENTIFIER CHECK FAILED (${allErrors.length} issues):`);
  for (const e of allErrors) {
    console.error(`  ${e.file} (~transpiled line ${e.line}): "${e.name}" is not defined`);
  }
  process.exit(1);
}

console.log(`UNDEFINED IDENTIFIER CHECK PASSED (${files.length} files, 0 issues)`);
