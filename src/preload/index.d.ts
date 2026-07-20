import type { StorageApi, WindowControls } from './index'

declare global {
  interface Window {
    api: StorageApi
    windowControls: WindowControls
  }
}

export {}
