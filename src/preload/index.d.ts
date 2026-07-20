import type { StorageApi, WindowControls, ToolApi } from './index'

declare global {
  interface Window {
    api: StorageApi
    windowControls: WindowControls
    toolApi: ToolApi
  }
}

export {}
