import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.batallanaval.app',
  appName: 'Batalla Naval',
  webDir: 'dist',
  backgroundColor: '#030a07',
  android: { allowMixedContent: false },
};

export default config;
