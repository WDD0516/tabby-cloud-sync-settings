import { NgModule } from '@angular/core'
import { SettingsTabProvider } from 'terminus-settings'
import { SyncConfigSettingsTabProvider } from './settings'
import { CommonModule } from '@angular/common'
import { FormsModule } from '@angular/forms'
import { NgbModule } from '@ng-bootstrap/ng-bootstrap'
import { ToolbarButtonProvider } from 'terminus-core'
import { CloudSyncSettingsComponent } from './components/cloud-sync-settings.component'
import { ToggleComponent } from 'components/toggle.component'
import { CloudSyncWebDavSettingsComponent } from './components/sub-components/webdav/webdav-settings.component'
import SettingsHelper from './utils/settings-helper'
import { CloudSyncAboutComponent } from './components/sub-components/about/about.component'
import { CloudSyncFeedbackComponent } from './components/feeback-form/feeback.component'
import { MasterPasswordComponent } from './components/master-password/master-password.component'
import { ChangeLogsComponent } from './components/change-logs/change-logs.component'
import { CloudSyncToolbarProvider } from './providers/cloud-sync-toolbar.provider'
import { CloudSyncActions } from './providers/cloud-sync-actions'

@NgModule({
    imports: [
        CommonModule,
        FormsModule,
        NgbModule,
    ],
    providers: [
        { provide: SettingsTabProvider, useClass: SyncConfigSettingsTabProvider, multi: true },
        CloudSyncActions,
        { provide: ToolbarButtonProvider, useClass: CloudSyncToolbarProvider, multi: true },
    ],
    entryComponents: [
        CloudSyncSettingsComponent,
    ],
    declarations: [
        CloudSyncWebDavSettingsComponent,
        CloudSyncSettingsComponent,
        CloudSyncAboutComponent,
        CloudSyncFeedbackComponent,
        MasterPasswordComponent,
        ChangeLogsComponent,
        ToggleComponent,
    ],
})

export default class CloudSyncSettingsModule {
    constructor () {
        this.injectLoaderIndicator()
        SettingsHelper.loadEncryptionSecret().catch(() => { /* keychain unavailable — fallback to V1 */ })
    }

    /** Append the syncing loader element to the document body. */
    injectLoaderIndicator (): void {
        if (typeof document === 'undefined' || document.querySelector('.tabby-sync-loading')) {
            return
        }
        const loader = document.createElement('div')
        loader.classList.add('tabby-sync-loading')
        loader.setAttribute('role', 'status')
        loader.setAttribute('aria-label', 'Syncing settings')
        loader.innerHTML = `
            <svg class="loader" aria-hidden="true" focusable="false" viewBox="0 0 40 40">
                <circle class="loader__track" cx="20" cy="20" r="17"></circle>
                <circle class="loader__progress" cx="20" cy="20" r="17"></circle>
                <path class="loader__cloud" d="M26.5 25H15a3.5 3.5 0 0 1-.45-6.97 5.75 5.75 0 0 1 11.04-1.58A4.5 4.5 0 0 1 26.5 25Zm-11.5-5a1.5 1.5 0 1 0 0 3h11.5a2.5 2.5 0 0 0 .03-5 1 1 0 0 1-1.02-.78 3.75 3.75 0 0 0-7.33 1.07 1 1 0 0 1-1.15.85A1.5 1.5 0 0 0 15 20Z"></path>
            </svg>`
        document.body.appendChild(loader)
    }
}
