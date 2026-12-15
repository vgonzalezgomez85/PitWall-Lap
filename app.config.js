// app.json manda; esto solo cambia la versión de los builds con Radio por
// internet (compilados con EXPO_PUBLIC_RADIO_RELAY_URL) a su línea 1.x. Ver
// scripts/version-linea.js.
const { versionDelBuild } = require('./scripts/version-linea');

//
// ios.appleTeamId: lo usa @bacons/apple-targets para firmar la extensión de
// widget (Live Activity). Sale de APPLE_TEAM_ID, el mismo que pide
// `npm run ios:testflight`.
module.exports = ({ config }) => ({
  ...config,
  version: versionDelBuild(config.version, process.env.EXPO_PUBLIC_RADIO_RELAY_URL),
  ios: {
    ...config.ios,
    ...(process.env.APPLE_TEAM_ID ? { appleTeamId: process.env.APPLE_TEAM_ID } : {}),
  },
});
