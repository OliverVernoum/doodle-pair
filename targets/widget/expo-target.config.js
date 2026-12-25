/** @type {import('@bacons/apple-targets/app.plugin').ConfigFunction} */
module.exports = (config) => ({
  type: 'widget',
  name: 'DoodleWidget',
  displayName: 'Doodle Pair',
  bundleIdentifier: '.widget',
  deploymentTarget: '17.0', // the Refresh button needs iOS 17
  entitlements: {
    'com.apple.security.application-groups': config.ios.entitlements['com.apple.security.application-groups'],
  },
});
