import { Component, EventEmitter, OnInit, Output } from '@angular/core'
import { PlatformService } from 'terminus-core'
import CloudSyncSettingsData from '../../../data/setting-items'
import Lang from '../../../data/lang'
import SettingsHelper from '../../../utils/settings-helper'
import PluginToast from '../../../services/toast'
import { WebDavParams } from '../../../interface'
import Logger from '../../../utils/Logger'
import { WebDav } from '../../../utils/cloud-components/WebDav'
import { buildRemoteFilePath } from '../../../utils/cloud-components/sync-utils'
import { CloudSyncActions } from '../../../providers/cloud-sync-actions'

@Component({
    selector: 'webdav-settings',
    template: require('./webdav-settings.component.pug'),
    styles: [require('./webdav-settings.component.scss')],
})
export class CloudSyncWebDavSettingsComponent implements OnInit {
    @Output() settingsChanged = new EventEmitter<void>()

    translate = Lang
    presetData = CloudSyncSettingsData
    isPreloadingSavedConfig = true
    isSettingSaved = false
    isCheckLoginSuccess = false
    isFormProcessing = false
    activeAction: 'push' | 'pull' | null = null

    form: WebDavParams = { ...CloudSyncSettingsData.formData[CloudSyncSettingsData.values.WEBDAV] }

    constructor (
        private platform: PlatformService,
        private actions: CloudSyncActions,
    ) { }

    ngOnInit (): void {
        const configs = SettingsHelper.readConfigFile(this.platform)
        if (configs && configs.adapter === this.presetData.values.WEBDAV) {
            this.form = { ...configs.configs } as WebDavParams
            this.isSettingSaved = true
        }
        this.isPreloadingSavedConfig = false
    }

    async testConnection (): Promise<void> {
        const logger = new Logger(this.platform)
        for (const key of ['host', 'username', 'password', 'location'] as (keyof WebDavParams)[]) {
            if (!this.form[key] || this.form[key].trim() === '') {
                PluginToast.error(Lang.trans('form.error.required_all'))
                return
            }
        }

        this.form.host = this.form.host.trim().replace(/\/+$/, '')
        this.form.port = (this.form.port || '').trim()
        this.form.location = this.form.location.trim()
        if (this.form.location !== '/' && this.form.location.endsWith('/')) {
            this.form.location = this.form.location.replace(/\/+$/, '')
        }

        const client = WebDav.createClient(this.form)
        const testFile = buildRemoteFilePath(this.form.location, '/test.txt')
        this.isFormProcessing = true

        try {
            await client.putFileContents(testFile, 'Test content', { overwrite: true })
            this.isCheckLoginSuccess = true
            PluginToast.success(Lang.trans('sync.setting_valid'))
            await client.deleteFile(testFile)
        } catch (e) {
            PluginToast.error(Lang.trans('sync.error_connection'))
            logger.log(Lang.trans('log.error_test_connection') + ' | Exception: ' + e.toString(), 'error')
        } finally {
            this.isFormProcessing = false
        }
    }

    async saveSettings (): Promise<void> {
        this.isFormProcessing = true
        try {
            const saved = await SettingsHelper.saveSettingsToFile(this.platform, this.form)
            if (!saved) {
                PluginToast.error(Lang.trans('settings.save_settings_failed'))
                return
            }
            this.isSettingSaved = true
            this.isCheckLoginSuccess = false
            PluginToast.success(Lang.trans('settings.save_settings_success'))
            this.settingsChanged.emit()
        } finally {
            this.isFormProcessing = false
        }
    }

    async pushToCloud (): Promise<void> {
        if (this.activeAction) {
            return
        }
        this.activeAction = 'push'
        try {
            await this.actions.pushToCloud()
        } finally {
            this.activeAction = null
        }
    }

    async pullFromCloud (): Promise<void> {
        if (this.activeAction) {
            return
        }
        this.activeAction = 'pull'
        try {
            const pulled = await this.actions.pullFromCloud()
            if (pulled) {
                this.settingsChanged.emit()
            }
        } finally {
            this.activeAction = null
        }
    }

    cancelSaveSettings (): void {
        this.isCheckLoginSuccess = false
    }

    async removeSavedSettings (): Promise<void> {
        const result = await SettingsHelper.removeConfirmFile(this.platform)
        if (result) {
            this.isSettingSaved = false
            this.isCheckLoginSuccess = false
            this.isPreloadingSavedConfig = false
            this.form = { ...CloudSyncSettingsData.formData[CloudSyncSettingsData.values.WEBDAV] }
            this.settingsChanged.emit()
        }
    }
}
