// The only bridge between the window and the main process: window.catenaApp.
import { contextBridge, ipcRenderer } from "electron"
import type { CatenaApp } from "../shared/bridge"

const call = (ch: string) => (...args: unknown[]) => ipcRenderer.invoke(ch, ...args)

const bridge: CatenaApp = {
  info: call("info"),
  list: call("list"),
  add: call("add"),
  remove: call("remove"),
  open: call("open"),
  signIn: call("signIn"),
  setToken: call("setToken"),
  signOut: call("signOut"),
  openExternal: call("openExternal"),
} as CatenaApp

contextBridge.exposeInMainWorld("catenaApp", bridge)
