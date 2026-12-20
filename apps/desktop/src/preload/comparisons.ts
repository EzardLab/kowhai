import { ipcRenderer } from "electron";
import {
  comparisonChannels,
  isCompareFillStart,
  isComparisonExportOutcome,
  isComparisonFills,
  isComparisonOutcome,
  isComparisonSummaries,
  isComparisonTable,
  type ComparisonsBridge,
} from "../shared/comparisons";

export const comparisons: ComparisonsBridge = {
  list: async () => {
    const value: unknown = await ipcRenderer.invoke(comparisonChannels.list, null);
    if (!isComparisonSummaries(value)) {
      throw new Error("Main returned an unexpected list of comparison tables");
    }
    return value;
  },
  table: async (id) => {
    const value: unknown = await ipcRenderer.invoke(comparisonChannels.table, id);
    if (value === null) {
      return null;
    }
    if (!isComparisonTable(value)) {
      throw new Error("Main returned an unexpected comparison table");
    }
    return value;
  },
  change: async (action) => {
    const value: unknown = await ipcRenderer.invoke(comparisonChannels.change, action);
    if (!isComparisonOutcome(value)) {
      throw new Error("Main returned an unexpected comparison outcome");
    }
    return value;
  },
  exportTable: async (request) => {
    const value: unknown = await ipcRenderer.invoke(comparisonChannels.exportTable, request);
    if (!isComparisonExportOutcome(value)) {
      throw new Error("Main returned an unexpected export outcome");
    }
    return value;
  },
  fill: async (request) => {
    const value: unknown = await ipcRenderer.invoke(comparisonChannels.fill, request);
    if (!isCompareFillStart(value)) {
      throw new Error("Main returned an unexpected answer to filling a comparison table");
    }
    return value;
  },
  filling: async () => {
    const value: unknown = await ipcRenderer.invoke(comparisonChannels.filling, null);
    if (!isComparisonFills(value)) {
      throw new Error("Main returned an unexpected list of comparison fills");
    }
    return value;
  },
};
