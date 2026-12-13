import type { KowhaiBridge } from "../shared/bridge";

declare global {
  interface Window {
    readonly kowhai: KowhaiBridge;
  }
}
