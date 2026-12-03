import { ConfigService, PlatformService } from 'terminus-core'
import CloudSyncSettingsData from '../data/setting-items'
import PluginToast from '../services/toast'
import WebDav from './cloud-components/WebDav'
import CloudSyncLang from '../data/lang'
import { StoredSettings, SyncResult, WebDavParams } from '../interface'
import Logger from './Logger'
import SyncLock from './sync-lock'
import SyncState, { resolveBaselineKey } from './sync-state'
import SettingsSecret from './settings-secret'
import { decryptPayload, encryptV1, encryptV2, isV2Payload } from './settings-crypto'

const fs = require('fs')
const path = require('path')

export class SettingsHelperClass {
    /**
     * Absolute path of the encrypted plugin settings file (stored next to the
     * Tabby config directory).
     */
    private getStoredSettingsPath (platform: PlatformService): string {
        return path.dirname(platform.getConfigPath()) + CloudSyncSettingsData.storedSettingsFilename
    }

    /**
     * Encrypt an arbitrary payload (usually the stored settings object) with
     * the plugin header prefix so it can be recognised later.
     */
    private encryptPayload (payload: any): string {
        const raw = typeof payload === 'string' ? payload : JSON.stringify(payload)
        const secret = SettingsSecret.get()
        const encrypted = secret ? encryptV2(raw, secret) : encryptV1(raw)
        return CloudSyncLang.trans('common.config_inject_header') + encrypted
    }

    /**
     * Promise wrapper around `fs.writeFile` that resolves to `true` on success
     * and `false` on failure.
     */
    private writeFileAsync (filePath: string, content: string): Promise<boolean> {
        return new Promise<boolean>((resolve) => {
            fs.writeFile(filePath, content, (err) => {
                resolve(!err)
            })
        })
    }

    /**
     * Encrypt `payload` and persist it to `filePath`. Returns `true` when the
     * file was written successfully.
     */
    private async writeEncryptedConfig (filePath: string, payload: any): Promise<boolean> {
        try {
            return await this.writeFileAsync(filePath, this.encryptPayload(payload))
        } catch (e) {
            return false
        }
    }

    /**
     * Persist the WebDAV configuration to disk. Existing loader preferences are
     * preserved when a settings file already exists.
     */
    async saveSettingsToFile (platform: PlatformService, params: WebDavParams): Promise<boolean> {
        const filePath = this.getStoredSettingsPath(platform)
        const settingsArr: StoredSettings = {
            adapter: CloudSyncSettingsData.values.WEBDAV,
            showLoader: true,
            configs: { ...params },
        }

        if (fs.existsSync(filePath)) {
            const savedConfigs = this.readConfigFile(platform)
            if (savedConfigs) {
                settingsArr.showLoader = savedConfigs.showLoader !== false
                if (resolveBaselineKey(savedConfigs) !== resolveBaselineKey(settingsArr)) {
                    SyncState.clearAdapter(platform, savedConfigs.adapter)
                }
            }
        }

        return this.writeEncryptedConfig(filePath, settingsArr)
    }

    /**
     * Manually push the local Tabby config to WebDAV under the shared SyncLock.
     */
    async pushLocalSettingsToCloud (platform: PlatformService): Promise<SyncResult> {
        const savedConfigs = this.readConfigFile(platform)
        if (!savedConfigs || savedConfigs.adapter !== CloudSyncSettingsData.values.WEBDAV) {
            return { result: false, message: CloudSyncLang.trans('sync.error_invalid_setting_2') }
        }

        const logger = new Logger(platform)
        return SyncLock.runExclusive('pushLocalSettingsToCloud', async () => {
            try {
                return await WebDav.pushLocalSettingsToCloud(platform)
            } catch (err) {
                logger.log('Manual push failed: ' + err.toString(), 'error')
                return { result: false, message: err?.message || err.toString() }
            }
        }, { result: false, message: 'A sync operation is already in progress.' })
    }

    /**
     * Manually pull the Tabby config from WebDAV under the shared SyncLock.
     */
    async pullCloudSettingsToLocal (config: ConfigService, platform: PlatformService): Promise<SyncResult> {
        const savedConfigs = this.readConfigFile(platform)
        if (!savedConfigs || savedConfigs.adapter !== CloudSyncSettingsData.values.WEBDAV) {
            return { result: false, message: CloudSyncLang.trans('sync.error_invalid_setting_2') }
        }

        const logger = new Logger(platform)
        return SyncLock.runExclusive('pullCloudSettingsToLocal', async () => {
            try {
                return await WebDav.pullCloudSettingsToLocal(config, platform)
            } catch (err) {
                logger.log('Manual pull failed: ' + err.toString(), 'error')
                return { result: false, message: err?.message || err.toString() }
            }
        }, { result: false, message: 'A sync operation is already in progress.' })
    }

    /**
     * Read and decrypt the stored plugin settings file.
     */
    readConfigFile (platform: PlatformService, isRaw = false): any {
        let data = null
        const filePath = this.getStoredSettingsPath(platform)
        if (fs.existsSync(filePath)) {
            try {
                const encrypted = fs.readFileSync(filePath, 'utf8').replace(CloudSyncLang.trans('common.config_inject_header'), '')
                const content = decryptPayload(encrypted, SettingsSecret.get() || '')
                data = isRaw ? content : JSON.parse(content)
            } catch (e) {
                // Corrupted or unreadable settings file - treat as no config.
            }
        }

        return data
    }

    /**
     * Read the local Tabby `config.yaml`.
     */
    readTabbyConfigFile (platform: PlatformService, isRaw = false, isEncrypt = false): any {
        let data = null
        const filePath = path.dirname(platform.getConfigPath()) + CloudSyncSettingsData.tabbySettingsFilename
        if (fs.existsSync(filePath)) {
            try {
                const content = fs.readFileSync(filePath, 'utf8')
                data = isRaw
                    ? !isEncrypt ? content : this.encryptPayload(content)
                    : JSON.parse(content)
            } catch (e) {
                // Ignore read/parse errors and fall back to null.
            }
        }

        return data
    }

    /**
     * Create a `.backup` copy of the local Tabby config before it is
     * overwritten by a WebDAV pull.
     */
    async backupTabbyConfigFile (platform: PlatformService): Promise<boolean> {
        const filePath = path.dirname(platform.getConfigPath()) + CloudSyncSettingsData.tabbySettingsFilename
        if (!fs.existsSync(filePath)) {
            return false
        }

        try {
            const content = fs.readFileSync(filePath, 'utf8')
            const backupFilePath = filePath + '.backup'
            return await this.writeFileAsync(backupFilePath, content)
        } catch (e) {
            return false
        }
    }

    /**
     * Overwrite the local Tabby `config.yaml` with plain (already decrypted)
     * YAML content.
     */
    async writeTabbyConfigFile (platform: PlatformService, content: string): Promise<boolean> {
        const filePath = path.dirname(platform.getConfigPath()) + CloudSyncSettingsData.tabbySettingsFilename
        return this.writeFileAsync(filePath, content)
    }

    /**
     * Write a timestamped recovery snapshot and retain only the newest entries.
     * The existing `config.yaml.backup` file is intentionally left untouched.
     */
    async writeSnapshot (platform: PlatformService, content: string, kind = 'snapshot', retention = 10): Promise<string> {
        const filePath = path.dirname(platform.getConfigPath()) + CloudSyncSettingsData.tabbySettingsFilename
        const timestamp = Date.now()
        let snapshotPath = filePath + '.' + kind + '-' + timestamp
        let suffix = 1
        while (fs.existsSync(snapshotPath)) {
            snapshotPath = filePath + '.' + kind + '-' + timestamp + '-' + suffix
            suffix++
        }
        const written = await this.writeFileAsync(snapshotPath, content)
        if (!written) {
            return null
        }
        this.pruneSnapshots(platform, kind, retention)
        return snapshotPath
    }

    /** List newest-to-oldest timestamped snapshots for the local config. */
    listSnapshots (platform: PlatformService, kind = 'snapshot'): string[] {
        const directory = path.dirname(platform.getConfigPath())
        const baseName = path.basename(CloudSyncSettingsData.tabbySettingsFilename)
        try {
            return fs.readdirSync(directory)
                .filter((name) => name.indexOf(baseName + '.' + kind + '-') === 0)
                .map((name) => path.join(directory, name))
                .sort((left, right) => right.localeCompare(left))
        } catch (e) {
            return []
        }
    }

    /** Restore a selected snapshot into `config.yaml`, preserving `.backup`. */
    async restoreSnapshot (platform: PlatformService, snapshotPath: string): Promise<boolean> {
        const filePath = path.dirname(platform.getConfigPath()) + CloudSyncSettingsData.tabbySettingsFilename
        const resolved = path.resolve(snapshotPath)
        if (path.dirname(resolved) !== path.dirname(path.resolve(filePath)) || !fs.existsSync(resolved)) {
            return false
        }
        try {
            await this.backupTabbyConfigFile(platform)
            return await this.writeTabbyConfigFile(platform, fs.readFileSync(resolved, 'utf8'))
        } catch (e) {
            return false
        }
    }

    private pruneSnapshots (platform: PlatformService, kind: string, retention: number): void {
        const snapshots = this.listSnapshots(platform, kind)
        for (const oldSnapshot of snapshots.slice(Math.max(0, retention))) {
            try {
                fs.unlinkSync(oldSnapshot)
            } catch (e) {
                // Best-effort cleanup; a retained snapshot is safer than a failed pull.
            }
        }
    }

    /**
     * Patch one or more fields of the stored settings file and persist it.
     */
    private async updateSavedConfig (patch: Partial<StoredSettings>, platform: PlatformService, successMessage: string): Promise<boolean> {
        const filePath = this.getStoredSettingsPath(platform)
        if (!fs.existsSync(filePath)) {
            PluginToast.error(CloudSyncLang.trans('sync.need_to_save_config'))
            return false
        }

        const savedConfigs = this.readConfigFile(platform)
        if (!savedConfigs) {
            PluginToast.error(CloudSyncLang.trans('sync.error_save_setting'))
            return false
        }

        Object.assign(savedConfigs, patch)
        const status = await this.writeEncryptedConfig(filePath, savedConfigs)
        if (status) {
            PluginToast.success(successMessage)
        } else {
            PluginToast.error(CloudSyncLang.trans('sync.error_save_setting'))
        }
        return status
    }

    /** Show or hide the syncing loader indicator. */
    async toggleEnabledShowLoader (value: boolean, platform: PlatformService): Promise<boolean> {
        return this.updateSavedConfig({ showLoader: value }, platform, CloudSyncLang.trans(value ? 'sync.loader_enabled' : 'sync.loader_disabled'))
    }

    /**
     * Remove the saved plugin settings file, optionally prompting the user for
     * confirmation first.
     */
    async removeConfirmFile (platform: PlatformService, needConfirm = true, showSuccess = true): Promise<boolean> {
        let result = false
        try {
            if (needConfirm) {
                if ((await platform.showMessageBox({
                    type: 'warning',
                    message: CloudSyncLang.trans('sync.confirm_remove_setting'),
                    buttons: [CloudSyncLang.trans('buttons.cancel'), CloudSyncLang.trans('buttons.yes')],
                    defaultId: 1,
                })).response === 1) {
                    result = this._removeSavedConfig(platform)
                }
            } else {
                result = this._removeSavedConfig(platform)
            }

            if (result) {
                const secretCleared = await this.clearCustomEncryptionSecret()
                this.removeDisconnectedProviderArtifacts(platform)
                if (secretCleared && showSuccess) {
                    PluginToast.success(CloudSyncLang.trans('sync.remove_setting_success'))
                } else if (!secretCleared) {
                    PluginToast.error(CloudSyncLang.trans('sync.remove_secret_error'))
                }
            }
        } catch (error) {
            PluginToast.error(CloudSyncLang.trans('sync.remove_setting_error'))
        }

        return result
    }

    /** Delete the stored settings file from disk. */
    _removeSavedConfig (platform: PlatformService): boolean {
        const filePath = this.getStoredSettingsPath(platform)
        if (fs.existsSync(filePath)) {
            try {
                fs.unlinkSync(filePath)
                SyncState.clear(platform)
                return true
            } catch (e) {
                PluginToast.error(CloudSyncLang.trans('sync.remove_setting_error'))
            }
        }

        return false
    }

    /** Remove local encrypted artifacts that belong to the disconnected provider. */
    private removeDisconnectedProviderArtifacts (platform: PlatformService): void {
        const configDirectory = path.dirname(platform.getConfigPath())
        const artifactPaths = [
            this.getStoredSettingsPath(platform) + '.v1-backup',
            configDirectory + CloudSyncSettingsData.tabbyLocalEncryptedFile,
        ]

        for (const artifactPath of artifactPaths) {
            try {
                if (fs.existsSync(artifactPath)) {
                    fs.unlinkSync(artifactPath)
                }
            } catch (_) { }
        }
    }

    /** Return the encrypted payload after removing the plugin file header. */
    private getEncryptedPayload (content: string): string {
        return content.replace(CloudSyncLang.trans('common.config_inject_header'), '')
    }

    /** Decrypt a header-prefixed cloud config string back to plain text. */
    doDescryption (content: string): string {
        if (!content) {
            return ''
        }

        return decryptPayload(this.getEncryptedPayload(content), SettingsSecret.get() || '')
    }

    /** Detect whether a downloaded plugin config uses the authenticated V2 envelope. */
    isV2EncryptedConfig (content: string): boolean {
        return !!content && this.verifyServerConfigIsValid(content) && isV2Payload(this.getEncryptedPayload(content))
    }

    /** Check whether a downloaded config was produced by this plugin. */
    verifyServerConfigIsValid (configRawData: string): boolean {
        return !!configRawData && configRawData.includes(CloudSyncLang.trans('common.verifyConfigString'))
    }

    async loadEncryptionSecret (): Promise<void> {
        await SettingsSecret.load()
    }

    hasCustomEncryptionSecret (): boolean {
        return SettingsSecret.hasSecret()
    }

    async setCustomEncryptionSecret (platform: PlatformService, secret: string): Promise<boolean> {
        if (SettingsSecret.hasSecret()) {
            throw new Error('A custom encryption secret is already active and cannot be replaced.')
        }

        const filePath = this.getStoredSettingsPath(platform)
        const legacyContent = fs.existsSync(filePath) ? this.readConfigFile(platform, true) : null
        await SettingsSecret.set(secret)

        if (legacyContent) {
            const backupPath = filePath + '.v1-backup'
            try {
                if (!fs.existsSync(backupPath)) {
                    fs.copyFileSync(filePath, backupPath)
                }
                const settings = JSON.parse(legacyContent)
                if (!await this.writeEncryptedConfig(filePath, settings)) {
                    throw new Error('The existing settings could not be migrated.')
                }
                if (!this.readConfigFile(platform)) {
                    throw new Error('The migrated settings could not be read back.')
                }
            } catch (error) {
                try {
                    fs.copyFileSync(backupPath, filePath)
                } catch (_) { }
                await SettingsSecret.clear()
                throw error
            }
        }

        return true
    }

    async clearCustomEncryptionSecret (): Promise<boolean> {
        return SettingsSecret.clear()
    }
}

export default new SettingsHelperClass()
