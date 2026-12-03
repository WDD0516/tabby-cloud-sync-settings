import { Injectable } from '@angular/core'
import { AppService, ConfigService, PlatformService } from 'terminus-core'
import PluginToast from '../services/toast'
import ToolbarMenu, { ToolbarMenuItem } from '../services/toolbar-menu'
import CloudSyncLang from '../data/lang'
import CloudSyncSettingsData from '../data/setting-items'
import SettingsHelper from '../utils/settings-helper'
import SyncLock from '../utils/sync-lock'

export type CloudSyncStatus = 'unconfigured' | 'ready' | 'syncing' | 'conflict'

@Injectable()
export class CloudSyncActions {
    constructor (
        private app: AppService,
        private config: ConfigService,
        private platform: PlatformService,
    ) { }

    get isTabbySyncActive (): boolean {
        const sync = this.config?.store?.configSync
        return !!(sync?.host && sync?.token && sync?.configID)
    }

    get status (): CloudSyncStatus {
        if (this.isTabbySyncActive) {
            return 'conflict'
        }
        if (SyncLock.isLocked) {
            return 'syncing'
        }

        const settings = SettingsHelper.readConfigFile(this.platform)
        if (!settings || settings.adapter !== CloudSyncSettingsData.values.WEBDAV) {
            return 'unconfigured'
        }
        return 'ready'
    }

    private refuseWhenTabbySyncIsActive (): boolean {
        if (!this.isTabbySyncActive) {
            return false
        }
        PluginToast.warning('Tabby Sync is enabled. Disable it before using WebDAV Sync to avoid configuration conflicts.')
        return true
    }

    private showLoaderIndicator (enabled: boolean): void {
        if (enabled && typeof document !== 'undefined') {
            document.querySelector('.tabby-sync-loading')?.classList.add('active')
        }
    }

    private hideLoaderIndicator (): void {
        if (typeof document !== 'undefined') {
            document.querySelector('.tabby-sync-loading')?.classList.remove('active')
        }
    }

    async pushToCloud (): Promise<boolean> {
        if (this.refuseWhenTabbySyncIsActive()) {
            return false
        }
        if (SyncLock.isLocked) {
            PluginToast.warning(`Sync operation is already in progress (${SyncLock.currentOwner}).`)
            return false
        }

        const savedConfigs = SettingsHelper.readConfigFile(this.platform)
        if (!savedConfigs || savedConfigs.adapter !== CloudSyncSettingsData.values.WEBDAV) {
            PluginToast.error(CloudSyncLang.trans('sync.need_to_save_config'))
            return false
        }

        const confirmation = await this.platform.showMessageBox({
            type: 'warning',
            message: CloudSyncLang.trans('sync.push_confirm'),
            buttons: [
                CloudSyncLang.trans('buttons.cancel'),
                CloudSyncLang.trans('buttons.push_to_cloud'),
            ],
            defaultId: 0,
        })
        if (confirmation.response !== 1) {
            return false
        }

        this.showLoaderIndicator(savedConfigs.showLoader !== false)
        try {
            const result = await SettingsHelper.pushLocalSettingsToCloud(this.platform)
            if (result.result) {
                PluginToast.success(CloudSyncLang.trans('sync.push_success'))
                return true
            }
            PluginToast.error(result.message || CloudSyncLang.trans('sync.push_error'))
            return false
        } finally {
            this.hideLoaderIndicator()
        }
    }

    async pullFromCloud (): Promise<boolean> {
        if (this.refuseWhenTabbySyncIsActive()) {
            return false
        }
        if (SyncLock.isLocked) {
            PluginToast.warning(`Sync operation is already in progress (${SyncLock.currentOwner}).`)
            return false
        }

        const savedConfigs = SettingsHelper.readConfigFile(this.platform)
        if (!savedConfigs || savedConfigs.adapter !== CloudSyncSettingsData.values.WEBDAV) {
            PluginToast.error(CloudSyncLang.trans('sync.need_to_save_config'))
            return false
        }

        const confirmation = await this.platform.showMessageBox({
            type: 'warning',
            message: CloudSyncLang.trans('sync.pull_confirm'),
            buttons: [
                CloudSyncLang.trans('buttons.cancel'),
                CloudSyncLang.trans('buttons.pull_from_cloud'),
            ],
            defaultId: 0,
        })
        if (confirmation.response !== 1) {
            return false
        }

        this.showLoaderIndicator(savedConfigs.showLoader !== false)
        try {
            const result = await SettingsHelper.pullCloudSettingsToLocal(this.config, this.platform)
            if (result.result) {
                PluginToast.success(CloudSyncLang.trans('sync.pull_success'))
                return true
            }
            PluginToast.error(result.message || CloudSyncLang.trans('sync.pull_error'))
            return false
        } finally {
            this.hideLoaderIndicator()
        }
    }

    getToolbarMenuItems (): ToolbarMenuItem[] {
        const status = this.status
        const settingsItem: ToolbarMenuItem = {
            label: status === 'unconfigured' ? 'Set up WebDAV Sync' : 'Open WebDAV Sync Settings',
            icon: 'fas fa-fw fa-cog',
            click: () => this.openSettings(),
        }

        if (status === 'unconfigured' || status === 'conflict') {
            return [settingsItem]
        }

        const busy = status === 'syncing'
        return [
            {
                label: CloudSyncLang.trans('buttons.push_to_cloud'),
                icon: 'fas fa-fw fa-cloud-upload-alt',
                disabled: busy,
                click: () => { this.pushToCloud() },
            },
            {
                label: CloudSyncLang.trans('buttons.pull_from_cloud'),
                icon: 'fas fa-fw fa-cloud-download-alt',
                disabled: busy,
                click: () => { this.pullFromCloud() },
            },
            { type: 'separator' },
            settingsItem,
        ]
    }

    showToolbarMenu (anchorSelector?: string): void {
        const items = this.getToolbarMenuItems()
        if (typeof document !== 'undefined') {
            ToolbarMenu.toggle(items, anchorSelector)
            return
        }

        // Fallback for non-DOM environments.
        if (typeof this.platform?.popupContextMenu === 'function') {
            this.platform.popupContextMenu(items.map(item => (
                item.type === 'separator'
                    ? { type: 'separator' as const }
                    : { label: item.label, enabled: !item.disabled, click: item.click }
            )))
            return
        }
        this.openSettings()
    }

    openSettings (): void {
        try {
            const { SettingsTabComponent } = window['nodeRequire']('tabby-settings')
            const settingsTab = this.app.tabs.find(tab => tab instanceof SettingsTabComponent) as any
            if (settingsTab) {
                settingsTab.activeTab = 'cloud-settings-sync'
                this.app.selectTab(settingsTab)
            } else {
                // The plugin's pinned terminus-core types still expose the old
                // signature, while current Tabby expects a NewTabParameters object.
                ;(this.app.openNewTabRaw as any)({
                    type: SettingsTabComponent,
                    inputs: { activeTab: 'cloud-settings-sync' },
                })
            }
        } catch (err) {
            PluginToast.error('Could not open WebDAV Sync Settings.')
        }
    }
}
