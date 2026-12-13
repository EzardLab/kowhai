export interface RemoteFile {
  readonly id: string;
  readonly name: string;
  readonly version: string;
}

export interface RemoteStore {
  list(): Promise<readonly RemoteFile[]>;
  get(id: string): Promise<RemoteFile | undefined>;
  read(id: string): Promise<Uint8Array>;
  create(name: string, content: Uint8Array): Promise<RemoteFile>;
  update(id: string, content: Uint8Array): Promise<RemoteFile>;
}

export class RemoteStoreError extends Error {
  readonly status: number | undefined;
  readonly retryable: boolean;

  constructor(message: string, options: { readonly status?: number; readonly retryable: boolean }) {
    super(message);
    this.name = "RemoteStoreError";
    this.status = options.status;
    this.retryable = options.retryable;
  }
}
