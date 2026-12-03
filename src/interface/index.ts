export interface WebDavParams {
    host: string,
    username: string,
    password: string,
    location: string,
    port: string,
}

/**
 * Shape of the encrypted `sync-settings.json` file persisted next to the
 * Tabby config. `configs` holds the WebDAV credentials/options.
 */
export interface StoredSettings {
    adapter: string,
    enabled?: boolean,
    showLoader: boolean,
    interval_insync?: number,
    configs: WebDavParams,
}

/**
 * Normalized result returned by WebDAV push/pull calls.
 */
export interface SyncResult {
    result: boolean,
    message: string,
}
