/** Build version (commit · build time), injected by vite.config.ts. */
declare const __APP_VERSION__: string;

interface ImportMetaEnv {
  /** 'off' = this build is hosted without the server (e.g. GitHub Pages): no AI connection. */
  readonly VITE_RELAY?: string;
}
