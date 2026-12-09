// Push needs Firebase: put google-services.json next to this file (it is not in git) and rebuild.
const fs = require("fs");
module.exports = ({ config }) => fs.existsSync(__dirname + "/google-services.json")
  ? { ...config, android: { ...config.android, googleServicesFile: "./google-services.json" } } : config;
