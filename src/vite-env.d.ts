/// <reference types="vite/client" />
/// <reference types="vite-plugin-svgr/client" />

declare module '*.svg?react' {
  import { FC, SVGProps } from 'react';
  const content: FC<SVGProps<SVGSVGElement>>;
  export default content;
}

// add plugin declarations for TS
declare module 'vite-plugin-javascript-obfuscator' {
  const plugin: any;
  export default plugin;
}

declare module 'vite-plugin-obfuscator' {
  const plugin: any;
  export default plugin;
}

declare module 'rollup-plugin-obfuscator' {
  const plugin: any;
  export default plugin;
}
