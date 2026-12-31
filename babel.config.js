const babelPresetExpo = require.resolve('babel-preset-expo', {
  paths: [require.resolve('expo/package.json')],
});

module.exports = function (api) {
  api.cache(true);
  return {
    presets: [[babelPresetExpo, { worklets: false, reanimated: false }]],
    plugins: ['react-native-reanimated/plugin'],
  };
};
