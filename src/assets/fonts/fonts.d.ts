/** Vite turns the import of a font into its address */
declare module '*.woff2' {
  const url: string;
  export default url;
}
