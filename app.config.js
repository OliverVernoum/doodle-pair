const fs = require('fs');

const id = process.env.EXPO_PUBLIC_APP_ID;
if (!id) throw new Error('Copy .env.example to .env and fill it in first');

module.exports = {
  name: 'Doodle Pair',
  slug: 'doodle-pair',
  scheme: 'doodlepair',
  version: '1.0.0',
  orientation: 'portrait',
  icon: './assets/icon.png',
  userInterfaceStyle: 'light',
  ios: {
    bundleIdentifier: id,
    appleTeamId: process.env.APPLE_TEAM_ID,
    entitlements: { 'com.apple.security.application-groups': [`group.${id}`] },
  },
  android: {
    package: id,
    versionCode: Number(process.env.BUILD_NUMBER) || 1,
    allowBackup: false, // a restored backup would put one person's identity on two phones
    // Without this file the app still builds; Android just loses instant updates.
    googleServicesFile: fs.existsSync('./google-services.json') ? './google-services.json' : undefined,
    adaptiveIcon: {
      backgroundColor: '#FFB3C9',
      foregroundImage: './assets/android-icon-foreground.png',
      monochromeImage: './assets/android-icon-monochrome.png',
    },
  },
  web: { favicon: './assets/icon.png' },
  experiments: { baseUrl: process.env.WEB_BASE_URL || '' }, // GitHub Pages serves the web page from a folder
  plugins: ['@bacons/apple-targets'],
};
