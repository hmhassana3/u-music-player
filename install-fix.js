#!/usr/bin/env node
// Ensures APK is sideload-installable: v1+v2+v3 signing + not testOnly
const fs = require('fs'), path = require('path');
const root = process.cwd();
const gp = path.join(root, 'android/app/build.gradle');
if (fs.existsSync(gp)) {
  let g = fs.readFileSync(gp, 'utf8');
  if (!g.includes('enableV1Signing')) {
    g = g.replace(/storeType\s+'pkcs12'/, "storeType 'pkcs12'\n            enableV1Signing true\n            enableV2Signing true\n            enableV3Signing true");
  }
  if (g.includes('buildTypes') && !g.includes('signingConfig signingConfigs.debug')) {
    g = g.replace(/buildTypes\s*\{\s*debug\s*\{/, "buildTypes {\n        debug {\n            signingConfig signingConfigs.debug\n            debuggable true");
  }
  fs.writeFileSync(gp, g);
  console.log('install-fix: signing flags applied');
}
const gprop = path.join(root, 'android/gradle.properties');
if (fs.existsSync(gprop)) {
  let t = fs.readFileSync(gprop, 'utf8');
  if (!t.includes('android.injected.testOnly')) {
    fs.writeFileSync(gprop, t + '\nandroid.injected.testOnly=false\n');
    console.log('install-fix: testOnly=false');
  }
}
