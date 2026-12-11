// Push needs Firebase: put google-services.json next to this file (it is not in git) and rebuild.
const fs = require("fs");
// EXPO_PUBLIC_API=http://127.0.0.1:8787 makes a TEST build that talks to a local `wrangler dev` (adb reverse tcp:8787 tcp:8787).
// Release builds never set it: no cleartext traffic.
module.exports = ({ config }) => {
  let c = fs.existsSync(__dirname + "/google-services.json")
    ? { ...config, android: { ...config.android, googleServicesFile: "./google-services.json" } } : config;
  if (process.env.EXPO_PUBLIC_API) c = { ...c, plugins: c.plugins.map(p => Array.isArray(p) && p[0] === "expo-build-properties"
    ? [p[0], { ...p[1], android: { ...p[1].android, usesCleartextTraffic: true } }] : p) };
  return c;
};
