import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'af.kankor.prep',
  appName: 'کانکور',
  webDir: 'dist',
  server: { androidScheme: 'https' },
  android: { allowMixedContent: false, adjustMarginsForEdgeToEdge: 'auto', backgroundColor: '#00000000' },
  plugins: { StatusBar: { overlaysWebView: false, backgroundColor: '#00000000' } },
};

export default config;
