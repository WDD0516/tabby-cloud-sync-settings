import { PlatformService } from 'terminus-core'
import fs from 'fs'
import path from 'path'

function formatDate (date: Date): string {
    const dd = String(date.getDate()).padStart(2, '0')
    const mm = String(date.getMonth() + 1).padStart(2, '0')
    const yyyy = date.getFullYear()
    return `${dd}-${mm}-${yyyy}`
}

/**
 * Lightweight file + console logger that writes daily JSON-line logs next to
 * the Tabby config directory (`<configDir>/tabby-sync/<DD-MM-YYYY>.log`).
 */
export default class Logger {
    private platform: PlatformService

    constructor (platform: PlatformService) {
        this.platform = platform
    }

    /** Absolute path of today's log file. */
    getCurrentLoggerFile (): string {
        return this.getLoggerFileForDate(formatDate(new Date()))
    }

    /** Absolute path of the log file for the given `DD-MM-YYYY` date string. */
    private getLoggerFileForDate (date: string): string {
        return path.join(path.dirname(this.platform.getConfigPath()), 'tabby-sync', `${date}.log`)
    }

    /** Append a log entry at the given level (defaults to `info`). */
    // eslint-disable-next-line @typescript-eslint/explicit-module-boundary-types
    log (content: any, level = 'info'): void {
        const entry = {
            level,
            time: new Date().toLocaleString(),
            message: content,
        }

        try {
            const logFile = this.getCurrentLoggerFile()
            fs.mkdirSync(path.dirname(logFile), { recursive: true })
            fs.appendFileSync(logFile, JSON.stringify(entry) + '\n', 'utf8')
        } catch (_) {
            // Best-effort file logging.
        }

        if (level === 'error') {
            console.error('[tabby-webdav-sync]', content)
        } else if (level === 'warn') {
            console.warn('[tabby-webdav-sync]', content)
        } else {
            console.log('[tabby-webdav-sync]', content)
        }
    }
}
