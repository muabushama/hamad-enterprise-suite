/// <reference types="vite/client" />

declare module "*.json" {
  const value: Record<string, { columns: string[]; list: string[] }>;
  export default value;
}
