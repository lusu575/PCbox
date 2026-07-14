import type { PairingSnapshot, TransferItem, TransferServerAddress } from "@pcbox/protocol";
import type { ReadingSnapshot, ReadingVoice } from "./readingTypes";

export interface TransferBootstrap {
  address: TransferServerAddress;
  pairing: PairingSnapshot;
}

export interface DesktopApi {
  app: {
    getVersion(): Promise<string>;
  };
  transfer: {
    bootstrap(): Promise<TransferBootstrap>;
    refreshPairing(): Promise<PairingSnapshot>;
    list(): Promise<TransferItem[]>;
    addText(text: string): Promise<TransferItem>;
    chooseFiles(): Promise<TransferItem[]>;
    remove(id: string): Promise<void>;
    save(id: string): Promise<boolean>;
    load(id: string): Promise<Uint8Array>;
    previewUrl(id: string): Promise<string>;
  };
  reading: {
    snapshot(): Promise<ReadingSnapshot>;
    installManaged(): Promise<ReadingSnapshot>;
    start(): Promise<void>;
    stop(): Promise<void>;
    setSpeed(speed: number): Promise<void>;
    selectVoice(voice: ReadingVoice): Promise<void>;
    clearCache(): Promise<void>;
    startRemote(mode: "temporary" | "fixed"): Promise<void>;
    stopRemote(): Promise<void>;
    configureFixedRemote(hostname: string, token: string): Promise<void>;
    legadoUrl(): Promise<string>;
    copyLegadoUrl(): Promise<void>;
  };
}

declare global {
  interface Window {
    pcbox: DesktopApi;
  }
}
