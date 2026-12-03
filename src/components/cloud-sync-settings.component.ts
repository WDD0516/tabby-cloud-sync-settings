import { Component, HostBinding, OnInit } from '@angular/core'
import { ConfigService, PlatformService, BaseComponent } from 'terminus-core'
import CloudSyncSettingsData from '../data/setting-items'
import Lang from '../data/lang'
import SettingsHelper from '../utils/settings-helper'
import devConstants from '../services/dev-constants'
import PluginToast from '../services/toast'

/** @hidden */
@Component({
    template: require('./cloud-sync-settings.component.pug'),
    styles: [require('./cloud-sync-settings.component.scss')],
})

export class CloudSyncSettingsComponent extends BaseComponent implements OnInit {
    translate = Lang
    isDebug = devConstants.ENABLE_DEBUG

    isShowSyncLoader = true
    storedSettingsData = null
    hasCustomEncryptionSecret = false
    encryptionSecretLoaded = false
    encryptionSecret = ''
    encryptionSecretConfirmation = ''
    showEncryptionSecret = false
    showEncryptionSecretConfirmation = false
    recoverySnapshots: string[] = []

    @HostBinding('class.content-box') true
    constructor (
        public config: ConfigService,
        private platform: PlatformService,
    ) {
        super()
    }

    async ngOnInit (): Promise<void> {
        await SettingsHelper.loadEncryptionSecret()
        this.refreshState()
        this.encryptionSecretLoaded = true
    }

    refreshState (): void {
        this.hasCustomEncryptionSecret = SettingsHelper.hasCustomEncryptionSecret()
        this.recoverySnapshots = SettingsHelper.listSnapshots(this.platform, 'snapshot')
        const stored = SettingsHelper.readConfigFile(this.platform)
        if (stored && stored.adapter === CloudSyncSettingsData.values.WEBDAV) {
            this.storedSettingsData = stored
            this.isShowSyncLoader = stored.showLoader !== false
        } else {
            this.storedSettingsData = null
            this.isShowSyncLoader = true
        }
    }

    getSnapshotLabel (snapshotPath: string): string {
        return (snapshotPath || '').split(/[\\/]/).pop() || snapshotPath
    }

    async restoreRecoverySnapshot (snapshotPath: string): Promise<void> {
        const restored = await SettingsHelper.restoreSnapshot(this.platform, snapshotPath)
        if (restored) {
            PluginToast.success('Configuration snapshot restored. Restart Tabby to load it.')
            this.config.requestRestart()
        } else {
            PluginToast.error('The configuration snapshot could not be restored.')
        }
    }

    toggleEncryptionSecretVisibility (): void {
        this.showEncryptionSecret = !this.showEncryptionSecret
    }

    toggleEncryptionSecretConfirmationVisibility (): void {
        this.showEncryptionSecretConfirmation = !this.showEncryptionSecretConfirmation
    }

    async setCustomEncryptionSecret (): Promise<void> {
        if (this.hasCustomEncryptionSecret || SettingsHelper.hasCustomEncryptionSecret()) {
            PluginToast.error(this.translate.trans('settings.encryption_already_configured'))
            return
        }

        if (this.encryptionSecret !== this.encryptionSecretConfirmation) {
            PluginToast.error(this.translate.trans('settings.encryption_mismatch'))
            return
        }

        try {
            await SettingsHelper.setCustomEncryptionSecret(this.platform, this.encryptionSecret)
            this.hasCustomEncryptionSecret = true
            this.encryptionSecret = ''
            this.encryptionSecretConfirmation = ''
            this.showEncryptionSecret = false
            this.showEncryptionSecretConfirmation = false
            PluginToast.success(this.translate.trans('settings.encryption_saved'))
        } catch (error) {
            PluginToast.error(error.message || this.translate.trans('settings.encryption_failed'))
        }
    }

    /** Persists whether the sync loader indicator should be shown. */
    async toggleEnableShowLoader (): Promise<void> {
        await SettingsHelper.toggleEnabledShowLoader(this.isShowSyncLoader, this.platform)
    }
}
