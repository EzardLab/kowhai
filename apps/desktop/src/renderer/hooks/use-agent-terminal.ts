import { FitAddon } from "@xterm/addon-fit";
import { Terminal, type ITheme } from "@xterm/xterm";
import { useEffect, useRef, useState, type RefObject } from "react";
import type { AgentName } from "../../shared/agent-terminal";
import { readyToType } from "../agent-panel/ask-prompt";
import type { TypedText } from "../agent-panel/tabs";

export type TerminalState =
  | { readonly kind: "starting" }
  | { readonly kind: "running" }
  | { readonly kind: "ended"; readonly exitCode: number }
  | { readonly kind: "failed"; readonly message: string };

export interface AgentTerminalView {
  readonly hostRef: RefObject<HTMLDivElement | null>;
  readonly state: TerminalState;
}

function themeOf(element: Element): ITheme {
  const style = getComputedStyle(element);
  const token = (name: string): string => style.getPropertyValue(`--${name}`).trim();
  return {
    background: token("surface-raised"),
    foreground: token("ink"),
    cursor: token("ink"),
    cursorAccent: token("surface-raised"),
    selectionBackground: token("person-soft"),
    selectionForeground: token("ink"),
    scrollbarSliderBackground: token("line-strong"),
    scrollbarSliderHoverBackground: token("ink-muted"),
    scrollbarSliderActiveBackground: token("brand"),
  };
}

function isTabSwitch(event: KeyboardEvent): boolean {
  return event.ctrlKey && event.code === "Tab";
}

function isCopyOrPaste(terminal: Terminal, event: KeyboardEvent): boolean {
  if (window.kowhai.platform === "darwin" || !event.ctrlKey || event.altKey) {
    return false;
  }
  const key = event.key.toLowerCase();
  return key === "v" || (key === "c" && terminal.hasSelection());
}

const typingCheckMs = 100;

export function useAgentTerminal(agent: AgentName, shown: boolean, typed: TypedText | null): AgentTerminalView {
  const hostRef = useRef<HTMLDivElement>(null);
  const terminalRef = useRef<Terminal | null>(null);
  const lastOutputAt = useRef<number | null>(null);
  const typedKey = useRef<number | null>(null);
  const [state, setState] = useState<TerminalState>({ kind: "starting" });

  useEffect(() => {
    const host = hostRef.current;
    if (host === null) {
      return;
    }
    const bridge = window.kowhai.agentTerminal;
    const id = crypto.randomUUID();
    const terminal = new Terminal({
      cursorBlink: true,
      fontFamily: getComputedStyle(host).fontFamily,
      fontSize: 13,
      minimumContrastRatio: 4.5,
      scrollback: 5_000,
      theme: themeOf(host),
      linkHandler: { activate: () => undefined },
    });
    terminalRef.current = terminal;
    const fit = new FitAddon();
    terminal.loadAddon(fit);
    terminal.open(host);
    fit.fit();
    terminal.attachCustomKeyEventHandler((event) => !isCopyOrPaste(terminal, event) && !isTabSwitch(event));

    let active = true;
    const stopEvents = bridge.onEvent((event) => {
      if (event.id !== id) {
        return;
      }
      if (event.kind === "data") {
        lastOutputAt.current = Date.now();
        terminal.write(event.data);
      } else {
        terminal.options.disableStdin = true;
        setState({ kind: "ended", exitCode: event.exitCode });
      }
    });
    terminal.onData((data) => {
      bridge.write(id, data);
    });
    terminal.onResize(({ cols, rows }) => {
      bridge.resize(id, { cols, rows });
    });
    const onCopied = (): void => {
      setTimeout(() => {
        terminal.clearSelection();
      });
    };
    host.addEventListener("copy", onCopied);
    const resizes = new ResizeObserver(() => {
      if (host.clientWidth > 0 && host.clientHeight > 0) {
        fit.fit();
      }
    });
    resizes.observe(host);
    const repaint = (): void => {
      terminal.options.theme = themeOf(host);
    };
    const dark = matchMedia("(prefers-color-scheme: dark)");
    dark.addEventListener("change", repaint);
    const themeChoice = new MutationObserver(repaint);
    themeChoice.observe(document.documentElement, { attributeFilter: ["data-theme"] });

    const opened = { cols: terminal.cols, rows: terminal.rows };
    bridge
      .open({ id, agent, ...opened })
      .then((result) => {
        if (!active) {
          return;
        }
        if (!result.ok) {
          setState({ kind: "failed", message: result.message });
          return;
        }
        setState((now) => (now.kind === "starting" ? { kind: "running" } : now));
        if (terminal.cols !== opened.cols || terminal.rows !== opened.rows) {
          bridge.resize(id, { cols: terminal.cols, rows: terminal.rows });
        }
      })
      .catch((reason: unknown) => {
        if (active) {
          setState({ kind: "failed", message: reason instanceof Error ? reason.message : String(reason) });
        }
      });

    return () => {
      active = false;
      stopEvents();
      resizes.disconnect();
      themeChoice.disconnect();
      dark.removeEventListener("change", repaint);
      host.removeEventListener("copy", onCopied);
      bridge.close(id);
      terminalRef.current = null;
      terminal.dispose();
    };
  }, [agent]);

  useEffect(() => {
    if (shown) {
      terminalRef.current?.focus();
    }
  }, [shown]);

  const running = state.kind === "running";
  useEffect(() => {
    if (typed === null || !running || typedKey.current === typed.key) {
      return;
    }
    const startedAt = Date.now();
    const timer = setInterval(() => {
      const terminal = terminalRef.current;
      if (terminal === null || !readyToType({ startedAt, lastOutputAt: lastOutputAt.current, now: Date.now() })) {
        return;
      }
      clearInterval(timer);
      typedKey.current = typed.key;
      terminal.paste(typed.text);
      terminal.focus();
    }, typingCheckMs);
    return () => {
      clearInterval(timer);
    };
  }, [typed, running]);

  return { hostRef, state };
}
