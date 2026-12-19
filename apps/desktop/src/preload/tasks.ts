import { ipcRenderer } from "electron";
import { isTaskList, tasksChannel, type TasksBridge } from "../shared/tasks";

export const tasks: TasksBridge = {
  list: async () => {
    const value: unknown = await ipcRenderer.invoke(tasksChannel, null);
    if (!isTaskList(value)) {
      throw new Error("Main returned an unexpected task list");
    }
    return value;
  },
};
