// Nitro packages provide their own native CMake/autolinking integration.
// Prevent React Native 0.88 from treating them as generic codegen libraries
// and generating references to non-existent *Module.h headers.
module.exports = {
  dependencies: {
    'react-native-nitro-google-signin': {
      platforms: {
        android: {
          libraryName: null,
          componentDescriptors: null,
          cmakeListsPath: null,
          cxxModuleCMakeListsModuleName: null,
          cxxModuleCMakeListsPath: null,
          cxxModuleHeaderName: null,
        },
      },
    },
    'react-native-nitro-modules': {
      platforms: {
        android: {
          libraryName: null,
          componentDescriptors: null,
          cmakeListsPath: null,
          cxxModuleCMakeListsModuleName: null,
          cxxModuleCMakeListsPath: null,
          cxxModuleHeaderName: null,
        },
      },
    },
  },
};
