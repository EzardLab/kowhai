import { ipcRenderer } from "electron";
import { isTaskList, tasksChangedChannel, tasksChannel, tasksStopAllChannel, tasksStopChannel, type TasksBridge } from "../shared/tasks";

export const tasks: TasksBridge = {
  list: async () => {
    const value: unknown = await ipcRenderer.invoke(tasksChannel, null);
    if (!isTaskList(value)) {
      throw new Error("Main returned an unexpected task list");
    }
    return value;
  },
  stop: async (id: string) => {
    const value: unknown = await ipcRenderer.invoke(tasksStopChannel, id);
    if (typeof value !== "boolean") {
      throw new Error(`Main returned an unexpected answer for ${tasksStopChannel}`);
    }
    return value;
  },
  stopAll: async () => {
    const value: unknown = await ipcRenderer.invoke(tasksStopAllChannel, null);
    if (typeof value !== "number") {
      throw new Error(`Main returned an unexpected answer for ${tasksStopAllChannel}`);
    }
    return value;
  },
  onChanged: (listener: () => void) => {
    const handler = (): void => {
      listener();
    };
    ipcRenderer.on(tasksChangedChannel, handler);
    return () => {
      ipcRenderer.off(tasksChangedChannel, handler);
    };
  },
};
