// The one part of react-dom that is used here, by live.tsx. It brings no types of its own.
declare module "react-dom/client" {
  export const createRoot: (at: Element) => { render(what: import("react").ReactNode): void };
}
