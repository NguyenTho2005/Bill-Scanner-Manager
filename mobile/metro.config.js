// Learn more https://docs.expo.dev/guides/customizing-metro/
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// expo-sqlite web support: allow `.wasm` assets to be bundled.
// https://docs.expo.dev/versions/v58.0.0/sdk/sqlite/#web-setup
config.resolver.assetExts.push('wasm');

// expo-sqlite web support: send COOP/COEP headers so SharedArrayBuffer is
// available (required by the synchronous SQLite API on web).
config.server.enhanceMiddleware = (middleware) => {
  return (req, res, next) => {
    res.setHeader('Cross-Origin-Embedder-Policy', 'credentialless');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    return middleware(req, res, next);
  };
};

module.exports = config;
