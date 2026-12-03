import DevEnvConstants from '../services/dev-constants'

const providerConstantItems = {
    WEBDAV: 'webdav',
}

const DevEnv = DevEnvConstants

const CloudSyncSettingsData = {
    tabbySettingsFilename: '/config.yaml',
    storedSettingsFilename: '/sync-settings' + (DevEnv.ENABLE_DEBUG ? '-dev' : '') + '.json',
    syncStateFilename: '/sync-state' + (DevEnv.ENABLE_DEBUG ? '-dev' : '') + '.json',
    cloudSettingsFilename: '/tabby-settings' + (DevEnv.ENABLE_DEBUG ? '-dev' : '') + '.json',
    tabbyLocalEncryptedFile: '/tabby-settings-encrypted.tmp',
    values: providerConstantItems,
    serviceProvidersList: [
        { name: 'WebDAV', value: providerConstantItems.WEBDAV },
    ],
    formData: {
        [providerConstantItems.WEBDAV]: {
            host: '',
            username: '',
            password: '',
            location: '/',
            port: '',
        },
    },
    external_urls: {
        githubIssuesUrl: 'https://github.com/niceit/tabby-cloud-sync-settings/issues',
    },
    donationUrl: 'https://donorbox.org/tabby-cloud-sync-settings-donation',
    pluginUrl: 'https://tabby-sync.github.io/',
}
export default CloudSyncSettingsData
