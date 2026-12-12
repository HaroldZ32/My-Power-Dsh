// Up to 0.20 the TUI ships standalone JavaScript in lib/types. In 0.21 the same tree holds
// declarations only. Its unminified ESM chunks retain source labels but have content-derived names.
import { existsSync, readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"

/** Cache only paths per host so repeated probes share one scan without retaining source bytes. */
const layouts = new Map<string, Map<string, string | null>>()

/** Locate an installed module by its original source name without importing unrelated chunks. */
export function resolveTuiModule(root: string, moduleName: string, source: string = moduleName): string {
  /** Legacy path doubles as the missing-file signal to callers on absent or unknown hosts. */
  const legacy = join(root, "lib", "types", moduleName + ".js")
  /** Bundle directory published from 0.21 onward. */
  const bundle = join(root, "lib", "bundle")
  if (existsSync(legacy) || !existsSync(bundle)) return legacy
  /** A standalone entry such as dsh-adapter/plugin takes precedence over chunk lookup. */
  const entry = join(bundle, moduleName + ".js")
  if (existsSync(entry)) return entry
  /** A source split over several chunks is ambiguous and must never bind a guessed module. */
  let paths = layouts.get(root)
  if (paths === undefined) {
    paths = new Map()
    /** Never execute a chunk just to discover what it contains. */
    const directory = join(bundle, "chunks")
    if (!existsSync(directory)) return legacy
    for (const file of readdirSync(directory, { withFileTypes: true })) {
      if (!file.isFile() || !file.name.endsWith(".js")) continue
      /** Exact path to import for shared React and live preferences identity. */
      const path = join(directory, file.name)
      for (const match of readFileSync(path, "utf8").matchAll(/^\/\/ src\/([\w./-]+)\.tsx?$/gmu)) {
        /** Repeated sections in one chunk are normal. */
        const key = match[1]
        paths.set(key, paths.has(key) && paths.get(key) !== path ? null : path)
      }
    }
    layouts.set(root, paths)
  }
  return paths.get(source) ?? legacy
}

/** The bundled host keeps its ordering CSV private. Accept only the same literal as the legacy repair CLI. */
export function readPanelOrder(file: string): string | undefined {
  return /^(?:export )?(?:var|const) DEFAULT_SIDE_PANEL_IDS\s*=\s*['"]([\w,-]+)['"]/mu.exec(readFileSync(file, "utf8"))?.[1]
}
