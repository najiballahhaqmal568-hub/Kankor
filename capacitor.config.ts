import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'af.kankor.prep',
  appName: 'کانکور',
  webDir: 'dist',
  server: { androidScheme: 'https' },
  android: { allowMixedContent: false, adjustMarginsForEdgeToEdge: 'auto' },
};

export default config;
