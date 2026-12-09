// Подпись релиза upload-ключом Google Play. Ключ и пароли — НЕ в проекте:
// они в D:\Android\gradle\gradle.properties (NAVBAT_UPLOAD_*), сам ключ — D:\Android\keys.
// Если свойств нет (другой ПК) — релиз подписывается debug-ключом, как раньше.
const { withAppBuildGradle } = require('expo/config-plugins');

const BLOCK = `
        release {
            if (project.hasProperty('NAVBAT_UPLOAD_STORE_FILE')) {
                storeFile file(NAVBAT_UPLOAD_STORE_FILE)
                storePassword NAVBAT_UPLOAD_STORE_PASSWORD
                keyAlias NAVBAT_UPLOAD_KEY_ALIAS
                keyPassword NAVBAT_UPLOAD_KEY_PASSWORD
            }
        }`;

module.exports = function withReleaseSigning(config) {
  return withAppBuildGradle(config, (cfg) => {
    let g = cfg.modResults.contents;
    if (!g.includes('NAVBAT_UPLOAD_STORE_FILE')) {
      // signingConfigs { debug { ... } } → добавить release
      g = g.replace(/signingConfigs\s*\{\s*\n(\s*)debug\s*\{[\s\S]*?\n\1\}/, (m) => m + BLOCK);
      // в buildTypes.release: signingConfig signingConfigs.debug → release (если ключ есть)
      const bt = g.indexOf('buildTypes');
      const rel = bt < 0 ? -1 : g.indexOf('release {', bt);
      const sc = rel < 0 ? -1 : g.indexOf('signingConfig signingConfigs.debug', rel);
      if (sc < 0) throw new Error('withReleaseSigning: не нашёл buildTypes.release в build.gradle');
      g =
        g.slice(0, sc) +
        "signingConfig project.hasProperty('NAVBAT_UPLOAD_STORE_FILE') ? signingConfigs.release : signingConfigs.debug" +
        g.slice(sc + 'signingConfig signingConfigs.debug'.length);
    }
    cfg.modResults.contents = g;
    return cfg;
  });
};
