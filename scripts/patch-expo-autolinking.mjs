import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const packageJson = require.resolve('expo-modules-autolinking/package.json');
const resolverPath = path.join(
  path.dirname(packageJson),
  'build',
  'reactNativeConfig',
  'androidResolver.js'
);

if (!fs.existsSync(resolverPath)) process.exit(0);

let source = fs.readFileSync(resolverPath, 'utf8');
const original = source;

source = source.replace(
  'const libraryName = reactNativeConfig?.libraryName || await parseLibraryNameAsync(androidDir, packageJson);',
  "const libraryName = reactNativeConfig && Object.prototype.hasOwnProperty.call(reactNativeConfig, 'libraryName') ? reactNativeConfig.libraryName : await parseLibraryNameAsync(androidDir, packageJson);"
);
source = source.replace(
  'const componentDescriptors = reactNativeConfig?.componentDescriptors || await parseComponentDescriptorsAsync(packageRoot, packageJson);',
  "const componentDescriptors = reactNativeConfig && Object.prototype.hasOwnProperty.call(reactNativeConfig, 'componentDescriptors') ? reactNativeConfig.componentDescriptors : await parseComponentDescriptorsAsync(packageRoot, packageJson);"
);
source = source.replace(
  "let cmakeListsPath = reactNativeConfig?.cmakeListsPath ? _path().default.join(androidDir, reactNativeConfig?.cmakeListsPath) : isPureCxxDependency ? null : _path().default.join(androidDir, 'build/generated/source/codegen/jni/CMakeLists.txt');",
  "let cmakeListsPath = reactNativeConfig && Object.prototype.hasOwnProperty.call(reactNativeConfig, 'cmakeListsPath') ? (reactNativeConfig.cmakeListsPath ? _path().default.join(androidDir, reactNativeConfig.cmakeListsPath) : null) : isPureCxxDependency ? null : _path().default.join(androidDir, 'build/generated/source/codegen/jni/CMakeLists.txt');"
);
source = source.replace(
  "let cxxModuleCMakeListsPath = reactNativeConfig?.cxxModuleCMakeListsPath ? _path().default.join(androidDir, reactNativeConfig?.cxxModuleCMakeListsPath) : null;",
  "let cxxModuleCMakeListsPath = reactNativeConfig && Object.prototype.hasOwnProperty.call(reactNativeConfig, 'cxxModuleCMakeListsPath') ? (reactNativeConfig.cxxModuleCMakeListsPath ? _path().default.join(androidDir, reactNativeConfig.cxxModuleCMakeListsPath) : null) : null;"
);

if (source !== original) {
  fs.writeFileSync(resolverPath, source);
  console.log('Patched Expo Android autolinking null overrides.');
}
