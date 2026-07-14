import type { AppRuntime } from "../runtime";
import { registerAppIpc } from "./registerAppIpc";
import { registerReadingDialogs } from "./registerReadingDialogs";
import { registerTransferIpc } from "./registerTransferIpc";

export function registerIpc(runtime: AppRuntime, version: string) {
  registerAppIpc(runtime, version);
  registerReadingDialogs(runtime);
  registerTransferIpc(runtime);
}
