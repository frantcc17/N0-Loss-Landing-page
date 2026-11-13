// Files imported as text (SQL migrations), resolved by Vite in tests and by the esbuild bundle.
declare module '*?raw' {
  const content: string;
  export default content;
}
