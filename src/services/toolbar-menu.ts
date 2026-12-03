export interface ToolbarMenuItem {
    type?: 'item' | 'separator'
    label?: string
    icon?: string
    disabled?: boolean
    click?: () => void
}

const MENU_ID = 'tabby-webdav-sync-toolbar-menu'
const STYLE_ID = 'tabby-webdav-sync-toolbar-menu-styles'

const STYLES = `
#${MENU_ID} {
    position: fixed;
    z-index: 10700;
    min-width: 220px;
    padding: 6px;
    border: 1px solid rgba(255, 255, 255, 0.12);
    border-radius: 8px;
    background-color: #22252b;
    color: #e8eaed;
    box-shadow: 0 10px 28px rgba(0, 0, 0, 0.5);
    font-size: 13px;
    line-height: 1.4;
    user-select: none;
    -webkit-app-region: no-drag;
}

#${MENU_ID} .tws-menu__item {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    padding: 8px 10px;
    border: 0;
    border-radius: 5px;
    background: transparent;
    color: #e8eaed;
    font-size: 13px;
    text-align: left;
    cursor: pointer;
}

#${MENU_ID} .tws-menu__item:hover:not(:disabled),
#${MENU_ID} .tws-menu__item:focus-visible:not(:disabled) {
    background-color: rgba(255, 255, 255, 0.1);
    outline: none;
}

#${MENU_ID} .tws-menu__item:disabled {
    opacity: 0.45;
    cursor: not-allowed;
}

#${MENU_ID} .tws-menu__icon {
    flex: 0 0 auto;
    width: 16px;
    text-align: center;
    opacity: 0.85;
}

#${MENU_ID} .tws-menu__separator {
    height: 1px;
    margin: 5px 4px;
    background-color: rgba(255, 255, 255, 0.12);
}
`

class ToolbarMenuService {
    private menuEl: HTMLElement = null
    private cleanupListeners: (() => void) | null = null

    get isOpen (): boolean {
        return !!(this.menuEl && this.menuEl.isConnected)
    }

    toggle (items: ToolbarMenuItem[], anchorSelector?: string): void {
        if (this.isOpen) {
            this.close()
            return
        }
        this.open(items, anchorSelector)
    }

    open (items: ToolbarMenuItem[], anchorSelector?: string): void {
        if (typeof document === 'undefined') {
            return
        }

        this.close()
        this.ensureStyles()

        const menu = document.createElement('div')
        menu.id = MENU_ID
        menu.setAttribute('role', 'menu')

        for (const item of items) {
            if (item.type === 'separator') {
                const sep = document.createElement('div')
                sep.className = 'tws-menu__separator'
                sep.setAttribute('role', 'separator')
                menu.appendChild(sep)
                continue
            }

            const btn = document.createElement('button')
            btn.type = 'button'
            btn.className = 'tws-menu__item'
            btn.setAttribute('role', 'menuitem')
            if (item.disabled) {
                btn.disabled = true
            }

            if (item.icon) {
                const icon = document.createElement('i')
                icon.className = `tws-menu__icon ${item.icon}`
                icon.setAttribute('aria-hidden', 'true')
                btn.appendChild(icon)
            }

            const label = document.createElement('span')
            label.textContent = item.label || ''
            btn.appendChild(label)

            btn.addEventListener('click', (event) => {
                event.stopPropagation()
                if (item.disabled) {
                    return
                }
                this.close()
                item.click?.()
            })

            menu.appendChild(btn)
        }

        const anchor = anchorSelector
            ? document.querySelector(anchorSelector)?.closest('button') || document.querySelector(anchorSelector)
            : null

        if (anchor && typeof anchor.getBoundingClientRect === 'function') {
            const rect = anchor.getBoundingClientRect()
            menu.style.top = `${Math.round(rect.bottom + 4)}px`
            menu.style.right = `${Math.max(8, Math.round(window.innerWidth - rect.right))}px`
        } else {
            menu.style.top = '44px'
            menu.style.right = '16px'
        }

        document.body.appendChild(menu)
        this.menuEl = menu

        const onMouseDown = (event: MouseEvent) => {
            const target = event.target as Node
            if (this.menuEl?.contains(target)) {
                return
            }
            if (anchor && anchor.contains(target)) {
                return
            }
            this.close()
        }

        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                this.close()
            }
        }

        const onWindowChange = () => this.close()

        // Defer attaching the outside-click listener until after the current
        // click event finishes bubbling.
        const timer = setTimeout(() => {
            document.addEventListener('mousedown', onMouseDown, true)
            document.addEventListener('keydown', onKeyDown, true)
            window.addEventListener('blur', onWindowChange)
            window.addEventListener('resize', onWindowChange)
        }, 0)

        this.cleanupListeners = () => {
            clearTimeout(timer)
            document.removeEventListener('mousedown', onMouseDown, true)
            document.removeEventListener('keydown', onKeyDown, true)
            window.removeEventListener('blur', onWindowChange)
            window.removeEventListener('resize', onWindowChange)
        }
    }

    close (): void {
        if (this.cleanupListeners) {
            this.cleanupListeners()
            this.cleanupListeners = null
        }
        if (this.menuEl) {
            this.menuEl.remove()
            this.menuEl = null
        }
    }

    private ensureStyles (): void {
        if (!document.getElementById(STYLE_ID)) {
            const style = document.createElement('style')
            style.id = STYLE_ID
            style.textContent = STYLES
            document.head.appendChild(style)
        }
    }
}

export default new ToolbarMenuService()
