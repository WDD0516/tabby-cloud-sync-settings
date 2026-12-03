import fs from 'fs'
import os from 'os'
import path from 'path'

jest.mock('keytar', () => ({
    getPassword: jest.fn().mockResolvedValue(null),
    setPassword: jest.fn().mockResolvedValue(undefined),
    deletePassword: jest.fn().mockResolvedValue(true),
}), { virtual: true })

jest.mock('terminus-core', () => ({
    ToolbarButtonProvider: class ToolbarButtonProvider {},
    AppService: class AppService {},
    ConfigService: class ConfigService {},
    PlatformService: class PlatformService {},
}), { virtual: true })

const mockPutFileContents = jest.fn()
const mockGetFileContents = jest.fn()
const mockDeleteFile = jest.fn()

jest.mock('webdav', () => ({
    AuthType: { Password: 'password' },
    createClient: jest.fn(() => ({
        putFileContents: mockPutFileContents,
        getFileContents: mockGetFileContents,
        deleteFile: mockDeleteFile,
    })),
}))

import SettingsHelper from '../src/utils/settings-helper'
import CloudSyncLang from '../src/data/lang'
import { buildRemoteFilePath } from '../src/utils/cloud-components/sync-utils'
import { CloudSyncActions } from '../src/providers/cloud-sync-actions'
import { CloudSyncToolbarProvider } from '../src/providers/cloud-sync-toolbar.provider'

function createTempEnv () {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tabby-webdav-sync-'))
    const configPath = path.join(dir, 'config.yaml')
    const showMessageBox = jest.fn().mockResolvedValue({ response: 1 })
    const platform: any = {
        getConfigPath: () => configPath,
        showMessageBox,
    }
    const writeRaw = jest.fn()
    const config: any = {
        store: {},
        writeRaw,
        requestRestart: jest.fn(),
    }
    const app: any = {
        tabs: [],
        selectTab: jest.fn(),
        openNewTabRaw: jest.fn(),
    }
    return { dir, configPath, platform, showMessageBox, config, writeRaw, app }
}

describe('WebDAV manual push & pull sync', () => {
    beforeEach(() => {
        jest.clearAllMocks()
    })

    test('buildRemoteFilePath normalizes slashes cleanly', () => {
        expect(buildRemoteFilePath('/', '/tabby-settings.json')).toBe('/tabby-settings.json')
        expect(buildRemoteFilePath('', '/tabby-settings.json')).toBe('/tabby-settings.json')
        expect(buildRemoteFilePath('/webdav/tabby/', '/tabby-settings.json')).toBe('/webdav/tabby/tabby-settings.json')
        expect(buildRemoteFilePath('/webdav/tabby', 'tabby-settings.json')).toBe('/webdav/tabby/tabby-settings.json')
    })

    test('pushLocalSettingsToCloud encrypts and uploads local config.yaml', async () => {
        const { dir, configPath, platform } = createTempEnv()
        try {
            fs.writeFileSync(configPath, 'version: 3\nprofiles: []\n', 'utf8')
            await SettingsHelper.saveSettingsToFile(platform, {
                host: 'https://dav.example.com',
                port: '',
                username: 'admin',
                password: 'secret',
                location: '/tabby/',
            })

            mockPutFileContents.mockResolvedValue(undefined)
            const res = await SettingsHelper.pushLocalSettingsToCloud(platform)

            expect(res.result).toBe(true)
            expect(mockPutFileContents).toHaveBeenCalledTimes(1)
            const [remotePath, uploadedPayload, opts] = mockPutFileContents.mock.calls[0]
            expect(remotePath).toBe('/tabby/tabby-settings.json')
            expect(opts).toEqual({ overwrite: true })
            expect(SettingsHelper.verifyServerConfigIsValid(uploadedPayload)).toBe(true)
            expect(SettingsHelper.doDescryption(uploadedPayload)).toBe('version: 3\nprofiles: []\n')
        } finally {
            fs.rmSync(dir, { recursive: true, force: true })
        }
    })

    test('pullCloudSettingsToLocal backs up local config snapshot before overwriting', async () => {
        const { dir, configPath, platform, config, writeRaw } = createTempEnv()
        try {
            const localYaml = 'version: 3\nappearance:\n  theme: Standard\n'
            const remoteYaml = 'version: 3\nappearance:\n  theme: Compact\n'
            fs.writeFileSync(configPath, localYaml, 'utf8')

            await SettingsHelper.saveSettingsToFile(platform, {
                host: 'https://dav.example.com',
                port: '',
                username: 'admin',
                password: 'secret',
                location: '/tabby',
            })

            // Generate a valid encrypted remote payload using push first.
            fs.writeFileSync(configPath, remoteYaml, 'utf8')
            const encryptedRemote = SettingsHelper.readTabbyConfigFile(platform, true, true)
            fs.writeFileSync(configPath, localYaml, 'utf8')

            mockGetFileContents.mockResolvedValue(encryptedRemote)
            const res = await SettingsHelper.pullCloudSettingsToLocal(config, platform)

            expect(res.result).toBe(true)
            expect(fs.readFileSync(configPath, 'utf8')).toBe(remoteYaml)
            expect(writeRaw).toHaveBeenCalledWith(remoteYaml)

            // Verify .backup and recovery snapshot both contain the previous local YAML.
            expect(fs.readFileSync(configPath + '.backup', 'utf8')).toBe(localYaml)
            const snapshots = SettingsHelper.listSnapshots(platform, 'snapshot')
            expect(snapshots.length).toBe(1)
            expect(fs.readFileSync(snapshots[0], 'utf8')).toBe(localYaml)
        } finally {
            fs.rmSync(dir, { recursive: true, force: true })
        }
    })

    test('pullCloudSettingsToLocal aborts without modifying local file when remote is missing or invalid', async () => {
        const { dir, configPath, platform, config, writeRaw } = createTempEnv()
        try {
            const localYaml = 'version: 3\nkeep: true\n'
            fs.writeFileSync(configPath, localYaml, 'utf8')
            await SettingsHelper.saveSettingsToFile(platform, {
                host: 'https://dav.example.com',
                port: '',
                username: 'admin',
                password: 'secret',
                location: '/',
            })

            // Case 1: 404 Not Found
            mockGetFileContents.mockRejectedValueOnce({ status: 404, message: 'Not Found' })
            const res404 = await SettingsHelper.pullCloudSettingsToLocal(config, platform)
            expect(res404.result).toBe(false)
            expect(res404.message).toBe(CloudSyncLang.trans('sync.remote_not_found'))
            expect(fs.readFileSync(configPath, 'utf8')).toBe(localYaml)
            expect(writeRaw).not.toHaveBeenCalled()

            // Case 2: Invalid remote payload (missing plugin header)
            mockGetFileContents.mockResolvedValueOnce('corrupted-data')
            const resInvalid = await SettingsHelper.pullCloudSettingsToLocal(config, platform)
            expect(resInvalid.result).toBe(false)
            expect(resInvalid.message).toBe(CloudSyncLang.trans('common.errors.invalidServerConfig'))
            expect(fs.readFileSync(configPath, 'utf8')).toBe(localYaml)
            expect(writeRaw).not.toHaveBeenCalled()
        } finally {
            fs.rmSync(dir, { recursive: true, force: true })
        }
    })

    test('CloudSyncActions requires confirmation for both Push and Pull', async () => {
        const { dir, configPath, platform, showMessageBox, config, app } = createTempEnv()
        try {
            fs.writeFileSync(configPath, 'version: 3\n', 'utf8')
            await SettingsHelper.saveSettingsToFile(platform, {
                host: 'https://dav.example.com',
                port: '',
                username: 'admin',
                password: 'secret',
                location: '/',
            })

            const actions = new CloudSyncActions(app, config, platform)

            // User cancels Push
            showMessageBox.mockResolvedValueOnce({ response: 0 })
            expect(await actions.pushToCloud()).toBe(false)
            expect(mockPutFileContents).not.toHaveBeenCalled()

            // User cancels Pull
            showMessageBox.mockResolvedValueOnce({ response: 0 })
            expect(await actions.pullFromCloud()).toBe(false)
            expect(mockGetFileContents).not.toHaveBeenCalled()

            // User confirms Push
            showMessageBox.mockResolvedValueOnce({ response: 1 })
            mockPutFileContents.mockResolvedValueOnce(undefined)
            expect(await actions.pushToCloud()).toBe(true)
            expect(mockPutFileContents).toHaveBeenCalledTimes(1)
        } finally {
            fs.rmSync(dir, { recursive: true, force: true })
        }
    })

    test('CloudSyncToolbarProvider wires click handler and updates menu items dynamically', async () => {
        const { dir, platform, config, app } = createTempEnv()
        try {
            const popupContextMenu = jest.fn()
            platform.popupContextMenu = popupContextMenu

            const actions = new CloudSyncActions(app, config, platform)
            const provider = new CloudSyncToolbarProvider(actions)
            const [button] = provider.provide()

            expect(typeof button.click).toBe('function')
            expect(actions.getToolbarMenuItems().map(i => i.label)).toEqual(['Set up WebDAV Sync'])

            await SettingsHelper.saveSettingsToFile(platform, {
                host: 'https://dav.example.com',
                port: '',
                username: 'admin',
                password: 'secret',
                location: '/',
            })

            const configuredLabels = actions.getToolbarMenuItems()
                .filter(i => i.type !== 'separator')
                .map(i => i.label)
            expect(configuredLabels).toEqual([
                CloudSyncLang.trans('buttons.push_to_cloud'),
                CloudSyncLang.trans('buttons.pull_from_cloud'),
                'Open WebDAV Sync Settings',
            ])

            button.click()
            expect(popupContextMenu).toHaveBeenCalledTimes(1)
        } finally {
            fs.rmSync(dir, { recursive: true, force: true })
        }
    })
})
