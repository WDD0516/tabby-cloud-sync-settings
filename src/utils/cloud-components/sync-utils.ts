import { ConfigService, PlatformService } from 'terminus-core'
import SettingsHelper from '../settings-helper'
import * as yaml from 'js-yaml'
import { hashConfigContent } from '../config-hash'

export { hashConfigContent }

/**
 * Normalize a WebDAV folder path and append a filename without duplicate slashes.
 */
export function buildRemoteFilePath (location: string, filename: string): string {
    const normalizedLocation = (location || '/').trim().replace(/\/+$/, '')
    const normalizedFilename = filename.startsWith('/') ? filename : '/' + filename
    return normalizedLocation + normalizedFilename
}

/**
 * Whether a failed remote read means "there is no config on the server yet"
 * rather than "the server could not be reached".
 */
// eslint-disable-next-line @typescript-eslint/explicit-module-boundary-types
export function isRemoteMissingError (error: any): boolean {
    if (!error) {
        return false
    }

    const status = error.status || error.statusCode || error.response?.status
    if (status === 404) {
        return true
    }

    const code = error.code
    if (code === 'NotFound' || code === 'ENOENT') {
        return true
    }

    const message = (error.message || error.toString() || '').toLowerCase()
    return message.includes('not found')
        || message.includes('no such file')
        || message.includes('does not exist')
}

/**
 * Whether decrypted content is a YAML mapping, i.e. something that could
 * plausibly be a Tabby config rather than a fragment of a truncated file.
 */
export function isParseableConfig (plain: string): boolean {
    try {
        const parsed = yaml.load(plain)
        return !!parsed && typeof parsed === 'object'
    } catch (e) {
        return false
    }
}

/**
 * Replace the local Tabby config with `plain` YAML.
 *
 * The file is written first and only then handed to `ConfigService.writeRaw`,
 * because `writeRaw` starts an unawaited `save()` and `load()` in parallel: if
 * the `load()` reads the file before the `save()` has written it, Tabby's
 * in-memory store silently reverts to the previous config.
 */
export async function writeLocalConfig (config: ConfigService, platform: PlatformService, plain: string): Promise<void> {
    await SettingsHelper.writeTabbyConfigFile(platform, plain)
    config.writeRaw(plain)
}
