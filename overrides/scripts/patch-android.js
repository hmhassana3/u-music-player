// Run AFTER "npx cap add android". Overlays our native code, manifest, resources and Gradle tweaks.
// Switches: UMP_ADS=off -> build without AdMob;  UMP_PROMO=off -> build without promo clips.
const fs = require('fs'), path = require('path');
const A = 'android', MAIN = path.join(A, 'app/src/main');
if (!fs.existsSync(A)) throw new Error('android/ folder missing - run "npx cap add android" first');
const adsOn = (process.env.UMP_ADS || 'on') !== 'off';
const promoOn = (process.env.UMP_PROMO || 'on') !== 'off';
const JAVA = path.join(MAIN, 'java/com/ultimate/musicplayer');
function copyDir(s, d) {
  fs.mkdirSync(d, { recursive: true });
  for (const e of fs.readdirSync(s, { withFileTypes: true })) {
    const sp = path.join(s, e.name), dp = path.join(d, e.name);
    e.isDirectory() ? copyDir(sp, dp) : fs.copyFileSync(sp, dp);
  }
}
copyDir('native/java', JAVA);
fs.copyFileSync(adsOn ? 'native/ads/AdManager.java' : 'native/ads-off/AdManager.java', path.join(JAVA, 'AdManager.java'));
fs.copyFileSync(promoOn ? 'native/promo/PromoMaker.java' : 'native/promo-off/PromoMaker.java', path.join(JAVA, 'PromoMaker.java'));
fs.copyFileSync('native/AndroidManifest.xml', path.join(MAIN, 'AndroidManifest.xml'));
copyDir('native/res', path.join(MAIN, 'res'));

const vp = path.join(A, 'variables.gradle');
let v = fs.readFileSync(vp, 'utf8');
v = v.replace(/minSdkVersion\s*=\s*\d+/, 'minSdkVersion = 29').replace(/compileSdkVersion\s*=\s*\d+/, 'compileSdkVersion = 34').replace(/targetSdkVersion\s*=\s*\d+/, 'targetSdkVersion = 34');
fs.writeFileSync(vp, v);

const gp = path.join(A, 'app/build.gradle');
let g = fs.readFileSync(gp, 'utf8');
g = g.replace(/namespace\s+"[^"]+"/, 'namespace "com.ultimate.musicplayer"').replace(/applicationId\s+"[^"]+"/, 'applicationId "com.ultimate.musicplayer"');
fs.copyFileSync('native/ump-debug.p12', path.join(A, 'app/ump-debug.p12'));
if (!g.includes('ump-debug.p12')) g = g.replace(/android\s*\{/, m => m + `
    signingConfigs {
        debug {
            storeFile file('ump-debug.p12')
            storePassword 'android'
            keyAlias 'umpkey'
            keyPassword 'android'
            storeType 'pkcs12'
            enableV1Signing true
            enableV2Signing true
            enableV3Signing true
        }
    }`);
if (g.includes('buildTypes') && !g.includes('signingConfig signingConfigs.debug')) {
  g = g.replace(/buildTypes\s*\{\s*debug\s*\{/, `buildTypes {
        debug {
            signingConfig signingConfigs.debug
            debuggable true`);
}
const run = parseInt(process.env.GITHUB_RUN_NUMBER || '0', 10) || 0;
g = g.replace(/versionCode\s+\d+/, 'versionCode ' + (10000 + run)).replace(/versionName\s+"[^"]*"/, 'versionName "1.4.' + run + '"');
const deps = ['androidx.media:media:1.7.0', 'androidx.work:work-runtime:2.9.0'];
if (adsOn) deps.push('com.google.android.gms:play-services-ads:23.3.0', 'com.google.android.ump:user-messaging-platform:2.2.0');
if (promoOn) deps.push('androidx.media3:media3-transformer:1.3.1', 'androidx.media3:media3-effect:1.3.1', 'androidx.media3:media3-common:1.3.1');
const add = deps.filter(d => !g.includes(d.split(':').slice(0, 2).join(':'))).map(d => '\n    implementation "' + d + '"').join('');
g = g.replace(/dependencies\s*\{/, m => m + add);
fs.writeFileSync(gp, g);

const gprop = path.join(A, 'gradle.properties');
let gpTxt = fs.existsSync(gprop) ? fs.readFileSync(gprop, 'utf8') : '';
if (!gpTxt.includes('android.injected.testOnly')) {
  gpTxt += (gpTxt && !gpTxt.endsWith('\n') ? '\n' : '') + 'android.injected.testOnly=false\n';
  fs.writeFileSync(gprop, gpTxt);
}

const TEST = { app: 'ca-app-pub-3940256099942544~3347511713', banner: 'ca-app-pub-3940256099942544/6300978111', rewarded: 'ca-app-pub-3940256099942544/5224354917', native: 'ca-app-pub-3940256099942544/2247696110', appOpen: 'ca-app-pub-3940256099942544/9257395921' };
let cfg = { enabled: true, testMode: true, appId: '', banner: '', rewarded: '', native: '', appOpen: '', appOpenAwayMin: 10, nativeRefreshSec: 40 };
try { Object.assign(cfg, JSON.parse(fs.readFileSync('ads-config.json', 'utf8'))); } catch (e) { console.log('ads-config.json missing/unreadable - using test ads'); }
const reApp = /^ca-app-pub-\d{16}~\d{10}$/, reUnit = /^ca-app-pub-\d{16}\/\d{10}$/;
const problems = [];
const pub = reApp.test(cfg.appId || '') ? cfg.appId.match(/^ca-app-pub-(\d+)/)[1] : null;
if (!pub) problems.push('App ID format is wrong');
const ids = { app: pub ? cfg.appId : TEST.app };
for (const k of ['banner', 'rewarded', 'native', 'appOpen']) {
  const val = cfg[k] || '';
  if (!reUnit.test(val)) { problems.push(k + ' ID format is wrong'); ids[k] = TEST[k]; }
  else if (!pub || val.split('/')[0] !== 'ca-app-pub-' + pub) { problems.push(k + ' ID is from another publisher'); ids[k] = TEST[k]; }
  else ids[k] = val;
}
let mode = (!adsOn || cfg.enabled === false) ? 'off' : (cfg.testMode !== false ? 'test' : 'live');
if (mode === 'live' && !pub) mode = 'test';
if (mode === 'test') for (const k of Object.keys(TEST)) ids[k] = TEST[k];
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/'/g, "\\'").replace(/"/g, '\\"').replace(/%/g, '');
const note = mode === 'off' ? (adsOn ? 'ads disabled in ads-config.json' : 'ads build failed - built without ads') : (problems.length ? problems.join('; ') : 'ids ok');
const flags = 'ads=' + (adsOn ? 'on' : 'off') + ',promo=' + (promoOn ? 'on' : 'off') + (process.env.UMP_FALLBACK ? ',fallback' : '');
const str = (n, val) => '    <string name="' + n + '" translatable="false">' + esc(val) + '</string>\n';
fs.writeFileSync(path.join(MAIN, 'res/values/ump_ads.xml'), '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n'
  + str('ump_admob_app_id', ids.app) + str('ump_ad_banner', ids.banner) + str('ump_ad_rewarded', ids.rewarded) + str('ump_ad_native', ids.native) + str('ump_ad_appopen', ids.appOpen)
  + str('ump_ad_mode', mode) + str('ump_ad_open_away_min', cfg.appOpenAwayMin || 10) + str('ump_ad_native_refresh', cfg.nativeRefreshSec || 40)
  + str('ump_ad_note', note) + str('ump_flags', flags) + '</resources>\n');
fs.writeFileSync(path.join(MAIN, 'res/values/ump_update.xml'),
  '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <string name="ump_repo" translatable="false">' + (process.env.GITHUB_REPOSITORY || '') + '</string>\n</resources>\n');

const must = [[gp, 'androidx.media:media'], [gp, 'ump-debug.p12'], [gp, 'androidx.work:work-runtime'], [gp, 'versionCode 10'], [vp, 'minSdkVersion = 29'],
  [path.join(MAIN, 'AndroidManifest.xml'), 'APPLICATION_ID'], [path.join(JAVA, 'MusicPlugin.java'), 'class MusicPlugin'], [path.join(JAVA, 'VideoActivity.java'), 'class VideoActivity'],
  [path.join(JAVA, 'AdManager.java'), 'class AdManager'], [path.join(JAVA, 'PromoMaker.java'), 'class PromoMaker']];
for (const [f, s] of must) if (!fs.readFileSync(f, 'utf8').includes(s)) throw new Error('Patch check failed: ' + f + ' missing ' + s);
console.log('Android patch OK | ads: ' + mode + ' (' + note + ') | ' + flags);
