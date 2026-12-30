// SPDX-FileCopyrightText: 2026 Chris Demone
// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from "vitest"
import { iconName } from "./editor/fileIcons"

describe("file icons", () => {
  it("picks by exact name, then extension, then the default", () => {
    expect(iconName("catena.yml", "file")).toBe("catena-manifest.svg")
    expect(iconName("other.yml", "file")).toBe("yaml.svg")
    expect(iconName("Dockerfile", "file")).toBe("container.svg")
    expect(iconName("train.PY", "file")).toBe("python.svg")
    expect(iconName("job.sbatch", "file")).toBe("shell.svg")
    expect(iconName("README", "file")).toBe("file.svg")
    expect(iconName("archive.tar.gz", "file")).toBe("file.svg")
  })
  it("gives folders their role badge, else open or closed", () => {
    expect(iconName("scripts", "dir")).toBe("folder-scripts.svg")
    expect(iconName("Data", "dir")).toBe("folder-data.svg")
    expect(iconName("misc", "dir")).toBe("folder.svg")
    expect(iconName("misc", "dir", true)).toBe("folder-open.svg")
  })
})
