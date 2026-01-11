// Shim for Chrome Extension API
declare namespace chrome {
  export const runtime: any;
  export const tabs: any;
  export const scripting: any;
  export const storage: any;
  export const offscreen: any;
  export const tabCapture: any;
  export const windows: any;
}

// Shim for Vite/Node globals
declare const __dirname: string;
declare module 'dexie-react-hooks' {
  export function useLiveQuery<T>(querier: () => T | Promise<T>, deps?: any[]): T | undefined;
}