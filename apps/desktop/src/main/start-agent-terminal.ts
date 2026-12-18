import { spawn } from "node:child_process";
import { homedir } from "node:os";
import { interactiveCommand, isRunnable } from "@kowhai/agent-runner";
import type { IPty } from "node-pty";
import type { AgentName } from "../shared/agent-terminal";
import type { AgentFolder } from "./agent-folder";
import type { StartTerminal, TerminalProcess } from "./agent-terminal";
import { loadNodePty } from "./boundaries/node-pty";

export interface AgentTerminalOptions {
  readonly prepareFolder: () => AgentFolder;
  readonly packagedPty: string | undefined;
  readonly env: Readonly<Record<string, string | undefined>>;
}

const agents: Readonly<Record<AgentName, { readonly label: string; readonly pathVariable: string }>> = {
  claude: { label: "Claude Code", pathVariable: "KOWHAI_CLAUDE_PATH" },
  codex: { label: "Codex", pathVariable: "KOWHAI_CODEX_PATH" },
};

const graceMs = 2_000;

function stop(pty: IPty, hasExited: () => boolean): void {
  if (hasExited()) {
    return;
  }
  if (process.platform === "win32") {
    spawn("taskkill", ["/pid", String(pty.pid), "/T", "/F"], { windowsHide: true, stdio: "ignore" }).on("error", () => {
      pty.kill();
    });
    return;
  }
  pty.kill("SIGHUP");
  setTimeout(() => {
    if (!hasExited()) {
      pty.kill("SIGKILL");
    }
  }, graceMs).unref();
}

function asProcess(pty: IPty): TerminalProcess {
  let exited = false;
  pty.onExit(() => {
    exited = true;
  });
  return {
    onData: (listener) => {
      pty.onData(listener);
    },
    onExit: (listener) => {
      pty.onExit(({ exitCode }) => {
        listener(exitCode);
      });
    },
    write: (text) => {
      pty.write(text);
    },
    resize: (cols, rows) => {
      pty.resize(cols, rows);
    },
    kill: () => {
      stop(pty, () => exited);
    },
  };
}

export function agentTerminalStarter({ prepareFolder, packagedPty, env }: AgentTerminalOptions): StartTerminal {
  return (agent, { cols, rows }) => {
    const { label, pathVariable } = agents[agent];
    try {
      const folder = prepareFolder();
      const command = interactiveCommand(agent, {
        platform: process.platform,
        env: folder.env,
        homeDir: homedir(),
        explicitPath: env[pathVariable],
        isFile: (path) => isRunnable(path, process.platform),
      });
      if (!command.found) {
        return { ok: false, message: `找不到 ${label}。請先安裝並登入，再重新開始對話。` };
      }
      const pty = loadNodePty(packagedPty).spawn(command.file, typeof command.args === "string" ? command.args : [...command.args], {
        name: "xterm-256color",
        cols,
        rows,
        cwd: folder.workFolder,
        env: { ...command.env, COLORTERM: "truecolor" },
      });
      return { ok: true, process: asProcess(pty) };
    } catch (error) {
      return { ok: false, message: `無法啟動 ${label}：${error instanceof Error ? error.message : String(error)}` };
    }
  };
}
