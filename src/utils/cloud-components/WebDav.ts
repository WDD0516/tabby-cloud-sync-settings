import { AuthType, createClient } from 'webdav'
import { ConfigService, PlatformService } from 'terminus-core'
import CloudSyncSettingsData from '../../data/setting-items'
import CloudSyncLang from '../../data/lang'
import { SyncResult, WebDavParams } from '../../interface'
import SettingsHelper from '../settings-helper'
import Logger from '../Logger'
import SyncState, { resolveBaselineKey } from '../sync-state'
import { getLocalConfigHash } from '../config-hash'
import {
    buildRemoteFilePath,
    hashConfigContent,
    isParseableConfig,
    isRemoteMissingError,
    writeLocalConfig,
} from './sync-utils'

class WebDav {
    /**
     * Force-push the local Tabby config to the WebDAV server.
     */
    async pushLocalSettingsToCloud (platform: PlatformService): Promise<SyncResult> {
        const logger = new Logger(platform)
        const result: SyncResult = { result: false, message: '' }
        const savedConfigs = SettingsHelper.readConfigFile(platform)
        if (!savedConfigs || savedConfigs.adapter !== CloudSyncSettingsData.values.WEBDAV) {
            result.message = CloudSyncLang.trans('sync.error_invalid_setting_2')
            return result
        }

        const encryptedLocal = SettingsHelper.readTabbyConfigFile(platform, true, true)
        if (!encryptedLocal) {
            result.message = CloudSyncLang.trans('sync.local_not_found')
            logger.log(CloudSyncLang.trans('log.error_upload_settings') + ' | Local config file missing or unreadable.', 'error')
            return result
        }

        const params: WebDavParams = savedConfigs.configs
        const remoteFile = buildRemoteFilePath(params.location, CloudSyncSettingsData.cloudSettingsFilename)
        const client = WebDav.createClient(params)

        try {
            await client.putFileContents(remoteFile, encryptedLocal, { overwrite: true })
            const baselineKey = resolveBaselineKey(savedConfigs)
            if (baselineKey) {
                SyncState.record(platform, baselineKey, getLocalConfigHash(platform))
            }
            logger.log('Manual push to WebDAV succeeded: ' + remoteFile)
            result.result = true
        } catch (e) {
            result.message = e?.message || e?.toString() || CloudSyncLang.trans('sync.push_error')
            logger.log(CloudSyncLang.trans('log.error_upload_settings') + ' | Exception: ' + e.toString(), 'error')
        }

        return result
    }

    /**
     * Force-pull the Tabby config from the WebDAV server and apply it locally.
     * Always creates both a `.backup` copy and a timestamped recovery snapshot
     * before overwriting local `config.yaml`.
     */
    async pullCloudSettingsToLocal (config: ConfigService, platform: PlatformService): Promise<SyncResult> {
        const logger = new Logger(platform)
        const result: SyncResult = { result: false, message: '' }
        const savedConfigs = SettingsHelper.readConfigFile(platform)
        if (!savedConfigs || savedConfigs.adapter !== CloudSyncSettingsData.values.WEBDAV) {
            result.message = CloudSyncLang.trans('sync.error_invalid_setting_2')
            return result
        }

        const params: WebDavParams = savedConfigs.configs
        const remoteFile = buildRemoteFilePath(params.location, CloudSyncSettingsData.cloudSettingsFilename)
        const client = WebDav.createClient(params)

        let remoteContent: string
        try {
            remoteContent = await client.getFileContents(remoteFile, { format: 'text' }) as string
        } catch (e) {
            logger.log(CloudSyncLang.trans('log.error_pull_settings') + ' | Exception: ' + e.toString(), 'error')
            if (isRemoteMissingError(e)) {
                result.message = CloudSyncLang.trans('sync.remote_not_found')
            } else {
                result.message = e?.message || e?.toString() || CloudSyncLang.trans('sync.pull_error')
            }
            return result
        }

        if (!remoteContent || !SettingsHelper.verifyServerConfigIsValid(remoteContent)) {
            logger.log('Manual pull aborted: remote WebDAV file is missing plugin header.', 'error')
            result.message = CloudSyncLang.trans('common.errors.invalidServerConfig')
            return result
        }

        let remotePlain = ''
        try {
            remotePlain = SettingsHelper.doDescryption(remoteContent)
        } catch (e) {
            logger.log('Manual pull aborted: failed to decrypt remote WebDAV file: ' + e.toString(), 'error')
            result.message = CloudSyncLang.trans('sync.decrypt_error')
            return result
        }

        if (!remotePlain.trim() || !isParseableConfig(remotePlain)) {
            logger.log('Manual pull aborted: decrypted WebDAV config is empty or invalid YAML.', 'error')
            result.message = CloudSyncLang.trans('common.errors.invalidServerConfig')
            return result
        }

        try {
            await SettingsHelper.backupTabbyConfigFile(platform)
            const localRaw = SettingsHelper.readTabbyConfigFile(platform, true, false)
            if (typeof localRaw === 'string' && localRaw.length > 0) {
                await SettingsHelper.writeSnapshot(platform, localRaw, 'snapshot')
            }

            await writeLocalConfig(config, platform, remotePlain)

            const baselineKey = resolveBaselineKey(savedConfigs)
            if (baselineKey) {
                SyncState.record(platform, baselineKey, hashConfigContent(remotePlain))
            }

            logger.log('Manual pull from WebDAV succeeded: ' + remoteFile)
            result.result = true
        } catch (e) {
            result.message = e?.message || e?.toString() || CloudSyncLang.trans('sync.pull_error')
            logger.log(CloudSyncLang.trans('log.error_pull_settings') + ' | Exception: ' + e.toString(), 'error')
        }

        return result
    }

    /** Build a WebDAV client from the stored connection params. */
    static createClient (params: WebDavParams) {
        const host = (params.host || '').trim().replace(/\/+$/, '')
        const port = (params.port || '').trim()
        return createClient(host + (port ? ':' + port : ''), {
            authType: AuthType.Password,
            username: params.username,
            password: params.password,
        })
    }
}

export default new WebDav()
export { WebDav }
