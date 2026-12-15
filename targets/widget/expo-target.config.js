// Extensión de widget de iOS: pinta la Live Activity de la pista (pantalla
// bloqueada y Dynamic Island). La genera @bacons/apple-targets en cada
// prebuild; el código vive aquí, fuera de la carpeta ios/ generada.
/** @type {import('@bacons/apple-targets/app.plugin').Config} */
module.exports = {
  type: 'widget',
  name: 'PitWallWidget',
  displayName: 'PitWall Lap',
  bundleIdentifier: '.widget',
  // Live Activities con ActivityContent: iOS 16.2.
  deploymentTarget: '16.2',
  frameworks: ['SwiftUI', 'WidgetKit', 'ActivityKit'],
  colors: {
    $accent: '#f6c90e',
    $widgetBackground: '#0a0d13',
  },
};
