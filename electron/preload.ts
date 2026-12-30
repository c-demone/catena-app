// SPDX-FileCopyrightText: 2026 Chris Demone
// SPDX-License-Identifier: AGPL-3.0-only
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
  projects: call("projects"),
  openProjectFolder: call("openProjectFolder"),
  newProject: call("newProject"),
  project: call("project"),
  forgetProject: call("forgetProject"),
  addManifest: call("addManifest"),
  readManifest: call("readManifest"),
  initRepo: call("initRepo"),
  pushProject: call("pushProject"),
  showInFolder: call("showInFolder"),
  listDir: call("listDir"),
  readFile: call("readFile"),
  writeFile: call("writeFile"),
  createEntry: call("createEntry"),
  renameEntry: call("renameEntry"),
  trashEntry: call("trashEntry"),
} as CatenaApp

contextBridge.exposeInMainWorld("catenaApp", bridge)
