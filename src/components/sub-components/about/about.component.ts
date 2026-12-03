import { Component } from '@angular/core'
import { PlatformService } from 'terminus-core'
import CloudSyncSettingsData from '../../../data/setting-items'
import {
    author as packageAuthor,
    date as packageReleaseDate,
    github_url as packageGitHubUrl,
    support_url as packageSupportUrl,
    version as packageVersion,
} from '../../../../package.json'

@Component({
    selector: 'cloud-sync-about',
    template: require('./cloud-sync-about.component.pug'),
    styles: [require('./cloud-sync-about.component.scss')],
})
export class CloudSyncAboutComponent {
    supportUrl = packageSupportUrl || CloudSyncSettingsData.pluginUrl
    githubUrl = packageGitHubUrl.replace(/^git\+/, '').replace(/\.git$/, '')

    info = {
        author: 'Author: ' + packageAuthor,
        support_url: 'Plugin page: ' + this.supportUrl,
        github_url: 'GitHub: ' + this.githubUrl,
        buy_me_a_cafe: 'Buy me a coffee',
        version: 'Version ' + packageVersion + ' (WebDAV manual sync) — ' + packageReleaseDate,
    }

    constructor (private platform: PlatformService) {
        // do nothing
    }

    openSupportUrl (): void {
        this.platform.openExternal(this.supportUrl)
    }

    openGitHubUrl (): void {
        this.platform.openExternal(this.githubUrl)
    }

    openDonationPage (): void {
        this.platform.openExternal(CloudSyncSettingsData.donationUrl)
    }
}
