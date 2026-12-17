import { useEffect, type RefObject } from "react";

export function enabledMenuItems(menu: HTMLElement | null): HTMLButtonElement[] {
  return menu === null ? [] : [...menu.querySelectorAll<HTMLButtonElement>("[role=menuitem]:not(:disabled), [role=menuitemcheckbox]:not(:disabled)")];
}

export function usePopupMenu(menu: RefObject<HTMLElement | null>, onClose: () => void): void {
  useEffect(() => {
    const returnTo = document.activeElement;
    const first = enabledMenuItems(menu.current)[0];
    if (first === undefined) {
      menu.current?.focus();
    } else {
      first.focus();
    }
    const closeOnOutside = (event: MouseEvent): void => {
      if (event.target instanceof Node && menu.current?.contains(event.target) !== true) {
        onClose();
      }
    };
    const close = (): void => {
      onClose();
    };
    document.addEventListener("mousedown", closeOnOutside, true);
    window.addEventListener("blur", close);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("mousedown", closeOnOutside, true);
      window.removeEventListener("blur", close);
      window.removeEventListener("resize", close);
      const focusLost = document.activeElement === null || document.activeElement === document.body;
      if (focusLost && returnTo instanceof HTMLElement && returnTo.isConnected) {
        returnTo.focus();
      }
    };
  }, [menu, onClose]);
}
