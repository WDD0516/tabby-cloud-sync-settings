import { Injectable } from '@angular/core'
import { ToolbarButton, ToolbarButtonProvider } from 'terminus-core'
import { CloudSyncActions } from './cloud-sync-actions'

const TOOLBAR_ICON_SELECTOR = '[data-tabby-webdav-sync-btn="true"]'
const CLOUD_SYNC_ICON = '<svg data-tabby-webdav-sync-btn="true" aria-hidden="true" focusable="false" role="img" data-icon="cloud" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="currentColor" d="M18.5 18H6a4 4 0 0 1-.44-7.98A6.5 6.5 0 0 1 18.1 8.18 5 5 0 0 1 18.5 18ZM6 12a2 2 0 1 0 0 4h12.5a3 3 0 0 0 .03-6 1 1 0 0 1-1.02-.78A4.5 4.5 0 0 0 8.7 10.5a1 1 0 0 1-1.2 1.5H6Z"/></svg>'

@Injectable()
export class CloudSyncToolbarProvider extends ToolbarButtonProvider {
    constructor (private actions: CloudSyncActions) {
        super()
    }

    provide (): ToolbarButton[] {
        return [{
            icon: CLOUD_SYNC_ICON,
            title: 'WebDAV Sync',
            weight: 11,
            click: () => this.actions.showToolbarMenu(TOOLBAR_ICON_SELECTOR),
        }]
    }
}
