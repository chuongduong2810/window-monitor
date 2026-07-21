import { promises as fs } from 'fs'
import { spawn } from 'child_process'
import { join } from 'path'
import type { ToolContext } from '../../tools'
import {
  WSL_DOCKER,
  type DockerContainer,
  type DockerImage,
  type DockerPruneResult,
  type DockerRemoveResult,
  type DockerUsage,
  type DockerUsageRow,
  type DockerVolume,
  type WslCompactResult,
  type WslDistro
} from '@shared/tools/wsl-docker'

/**
 * Run an executable and collect its stdout/stderr as UTF-8 text.
 *
 * Resolves (rather than rejects) on a non-zero exit or a missing executable
 * (`ENOENT`) so callers can treat "not installed" as ordinary data instead of
 * an exception.
 */
function run(cmd: string, args: string[]): Promise<{ code: number | null; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { windowsHide: true })
    let stdout = ''
    let stderr = ''
    child.stdout?.on('data', (d) => (stdout += d.toString('utf8')))
    child.stderr?.on('data', (d) => (stderr += d.toString('utf8')))
    child.on('close', (code) => resolve({ code, stdout, stderr }))
    child.on('error', (e) => resolve({ code: null, stdout: '', stderr: e.message }))
  })
}

/** Same as {@link run}, but decodes stdout as UTF-16LE (`wsl.exe`'s console encoding). */
function runUtf16le(cmd: string, args: string[]): Promise<{ code: number | null; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { windowsHide: true })
    const outChunks: Buffer[] = []
    let stderr = ''
    child.stdout?.on('data', (d) => outChunks.push(d))
    child.stderr?.on('data', (d) => (stderr += d.toString('utf8')))
    child.on('close', (code) =>
      resolve({ code, stdout: Buffer.concat(outChunks).toString('utf16le'), stderr })
    )
    child.on('error', (e) => resolve({ code: null, stdout: '', stderr: e.message }))
  })
}

/** Run a PowerShell snippet and resolve its stdout as text. */
function powershell(script: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const ps = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
      windowsHide: true
    })
    let out = ''
    let err = ''
    ps.stdout.on('data', (d) => (out += d.toString()))
    ps.stderr.on('data', (d) => (err += d.toString()))
    ps.on('close', (code) => (code === 0 ? resolve(out) : reject(new Error(err || `exit ${code}`))))
    ps.on('error', reject)
  })
}

async function isDockerInstalled(): Promise<boolean> {
  const { code } = await run('docker', ['--version'])
  return code === 0
}

/**
 * Parse a Docker human-readable size string (e.g. `"1.97GB"`, `"800MB (40%)"`)
 * into bytes. Docker formats these with `go-units` using decimal (1000-based)
 * multipliers, so that base is used here too. Returns 0 if unparseable.
 */
function parseDockerSize(text: string): number {
  const cleaned = text.split(' (')[0].trim()
  const match = /^([\d.]+)\s*([a-zA-Z]+)$/.exec(cleaned)
  if (!match) return 0
  const value = parseFloat(match[1])
  if (!Number.isFinite(value)) return 0
  const unit = match[2].toLowerCase()
  const scale: Record<string, number> = {
    b: 1,
    kb: 1000,
    mb: 1000 ** 2,
    gb: 1000 ** 3,
    tb: 1000 ** 4,
    pb: 1000 ** 5
  }
  return value * (scale[unit] ?? 0)
}

/** Query `docker system df` for a reclaimability breakdown. */
async function dockerUsage(): Promise<DockerUsage> {
  const installed = await isDockerInstalled()
  if (!installed) return { installed: false, rows: [], totalReclaimableBytes: 0 }

  const { code, stdout } = await run('docker', ['system', 'df', '--format', '{{json .}}'])
  if (code !== 0) return { installed: true, rows: [], totalReclaimableBytes: 0 }

  const rows: DockerUsageRow[] = []
  let totalReclaimableBytes = 0
  for (const line of stdout.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed) continue
    try {
      const parsed = JSON.parse(trimmed) as { Type?: string; Size?: string; Reclaimable?: string }
      const row: DockerUsageRow = {
        type: parsed.Type ?? '',
        size: parsed.Size ?? '',
        reclaimable: parsed.Reclaimable ?? ''
      }
      rows.push(row)
      totalReclaimableBytes += parseDockerSize(row.reclaimable)
    } catch {
      // ignore unparseable line
    }
  }
  return { installed: true, rows, totalReclaimableBytes }
}

/** Run `docker system prune -f`, optionally including unused volumes. */
async function dockerPrune(volumes: boolean): Promise<DockerPruneResult> {
  if (!(await isDockerInstalled())) {
    return { ok: false, output: '', error: 'Docker is not installed.' }
  }
  const args = ['system', 'prune', '-f']
  if (volumes) args.push('--volumes')
  const { code, stdout, stderr } = await run('docker', args)
  if (code !== 0) return { ok: false, output: stdout, error: stderr || `docker exited with code ${code}` }
  return { ok: true, output: stdout.trim() }
}

/** Parse each non-empty line of stdout as a JSON object. */
function parseJsonLines<T>(stdout: string): T[] {
  const out: T[] = []
  for (const line of stdout.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed) continue
    try {
      out.push(JSON.parse(trimmed) as T)
    } catch {
      // ignore unparseable line
    }
  }
  return out
}

/** List all Docker images (`docker images -a`). */
async function dockerImages(): Promise<DockerImage[]> {
  if (!(await isDockerInstalled())) return []
  const { code, stdout } = await run('docker', ['images', '-a', '--format', '{{json .}}'])
  if (code !== 0) return []
  return parseJsonLines<Record<string, string>>(stdout)
    .map((r) => ({
      id: r.ID ?? '',
      repository: r.Repository ?? '<none>',
      tag: r.Tag ?? '<none>',
      size: r.Size ?? '',
      sizeBytes: parseDockerSize(r.Size ?? ''),
      created: r.CreatedSince ?? '',
      dangling: (r.Repository ?? '<none>') === '<none>'
    }))
    .sort((a, b) => b.sizeBytes - a.sizeBytes)
}

/** List all containers (`docker ps -a --size`). */
async function dockerContainers(): Promise<DockerContainer[]> {
  if (!(await isDockerInstalled())) return []
  const { code, stdout } = await run('docker', ['ps', '-a', '--size', '--format', '{{json .}}'])
  if (code !== 0) return []
  return parseJsonLines<Record<string, string>>(stdout)
    .map((r) => {
      const state = (r.State ?? '').toLowerCase()
      return {
        id: r.ID ?? '',
        name: r.Names ?? '',
        image: r.Image ?? '',
        status: r.Status ?? '',
        state: r.State ?? '',
        size: r.Size ?? '',
        // "Size" is like "1.2GB (virtual 3.4GB)" — take the writable-layer part.
        sizeBytes: parseDockerSize((r.Size ?? '').split(' (')[0]),
        running: state === 'running'
      }
    })
    .sort((a, b) => b.sizeBytes - a.sizeBytes)
}

/** List volumes (`docker volume ls`), flagging which are in use. */
async function dockerVolumes(): Promise<DockerVolume[]> {
  if (!(await isDockerInstalled())) return []
  const { code, stdout } = await run('docker', ['volume', 'ls', '--format', '{{json .}}'])
  if (code !== 0) return []
  // Dangling = not referenced by any container.
  const dangling = new Set<string>()
  const d = await run('docker', ['volume', 'ls', '-f', 'dangling=true', '-q'])
  if (d.code === 0) {
    for (const n of d.stdout.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)) dangling.add(n)
  }
  return parseJsonLines<Record<string, string>>(stdout)
    .map((r) => ({
      name: r.Name ?? '',
      driver: r.Driver ?? '',
      inUse: !dangling.has(r.Name ?? '')
    }))
    .sort((a, b) => Number(a.inUse) - Number(b.inUse))
}

/** Remove a single Docker resource (image / container / volume). */
async function dockerRemove(
  kind: 'image' | 'container' | 'volume',
  idOrName: string
): Promise<DockerRemoveResult> {
  if (!(await isDockerInstalled())) return { ok: false, error: 'Docker is not installed.' }
  const args =
    kind === 'image'
      ? ['rmi', '-f', idOrName]
      : kind === 'container'
        ? ['rm', '-f', idOrName]
        : ['volume', 'rm', idOrName]
  const { code, stderr } = await run('docker', args)
  return code === 0 ? { ok: true } : { ok: false, error: stderr.trim() || `docker exited with code ${code}` }
}

/**
 * List WSL2 distributions (`wsl -l -v`) and locate each one's `ext4.vhdx` via
 * its registry-recorded `BasePath` under `HKCU\...\Lxss`.
 */
async function wslDistros(): Promise<WslDistro[]> {
  const { code, stdout } = await runUtf16le('wsl', ['-l', '-v'])
  if (code !== 0) return []

  const lines = stdout
    .split(/\r?\n/)
    .map((l) => l.replace(/^﻿/, '').trim())
    .filter(Boolean)

  const distros: { name: string; state: string; version: string }[] = []
  for (const line of lines) {
    if (/^NAME\s+STATE\s+VERSION/i.test(line)) continue
    const cleaned = line.replace(/^\*/, '').trim()
    const match = /^(.+?)\s+(\S+)\s+(\S+)$/.exec(cleaned)
    if (match) {
      distros.push({ name: match[1].trim(), state: match[2], version: match[3] })
    }
  }
  if (!distros.length) return []

  // Locate each distro's install folder from the registry, then its vhdx.
  const basePaths = new Map<string, string>()
  try {
    const json = await powershell(
      "Get-ItemProperty 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Lxss\\*' " +
        '-ErrorAction SilentlyContinue | Select-Object DistributionName, BasePath | ConvertTo-Json -Compress'
    )
    const trimmed = json.trim()
    if (trimmed) {
      const parsed = JSON.parse(trimmed)
      const rows = Array.isArray(parsed) ? parsed : [parsed]
      for (const r of rows) {
        if (r?.DistributionName && r?.BasePath) {
          basePaths.set(r.DistributionName, String(r.BasePath).replace(/^\\\\\?\\/, ''))
        }
      }
    }
  } catch {
    // registry lookup failed; distros are still reported without vhdx info
  }

  const result: WslDistro[] = []
  for (const d of distros) {
    const basePath = basePaths.get(d.name)
    let vhdxPath: string | null = null
    let size = 0
    if (basePath) {
      const candidate = join(basePath, 'ext4.vhdx')
      try {
        const stat = await fs.stat(candidate)
        vhdxPath = candidate
        size = stat.size
      } catch {
        // vhdx not found at the expected location
      }
    }
    result.push({ name: d.name, state: d.state, version: d.version, vhdxPath, size })
  }
  return result
}

/** Shut down WSL and compact a distro's `ext4.vhdx` via `diskpart` (requires elevation). */
async function wslCompact(ctx: ToolContext, distroName: string): Promise<WslCompactResult> {
  const distros = await wslDistros()
  const distro = distros.find((d) => d.name === distroName)
  if (!distro || !distro.vhdxPath) {
    return { ok: false, error: 'Could not locate the vhdx for this distro.', beforeSize: 0, afterSize: 0 }
  }
  const beforeSize = distro.size
  const vhdxPath = distro.vhdxPath

  const script = `
$ErrorActionPreference = 'Stop'
wsl --shutdown
Start-Sleep -Seconds 2
$dp = [System.IO.Path]::GetTempFileName()
@"
select vdisk file="${vhdxPath}"
attach vdisk readonly
compact vdisk
detach vdisk
"@ | Set-Content -Path $dp -Encoding ASCII
diskpart /s $dp
Remove-Item $dp -Force -ErrorAction SilentlyContinue
`
  const res = await ctx.elevate(script)
  if (!res.ok) {
    return { ok: false, error: res.error, beforeSize, afterSize: beforeSize }
  }
  let afterSize = beforeSize
  try {
    afterSize = (await fs.stat(vhdxPath)).size
  } catch {
    // vhdx may briefly be locked right after compaction; report the prior size
  }
  return { ok: true, beforeSize, afterSize }
}

/** Register the WSL & Docker reclaim main-process handlers. */
export function register(ctx: ToolContext): void {
  ctx.ipcMain.handle(WSL_DOCKER.dockerUsage, () => dockerUsage())

  ctx.ipcMain.handle(WSL_DOCKER.dockerPrune, (_e, opts?: { volumes?: boolean }) =>
    dockerPrune(Boolean(opts?.volumes))
  )

  ctx.ipcMain.handle(WSL_DOCKER.dockerImages, () => dockerImages())
  ctx.ipcMain.handle(WSL_DOCKER.dockerContainers, () => dockerContainers())
  ctx.ipcMain.handle(WSL_DOCKER.dockerVolumes, () => dockerVolumes())
  ctx.ipcMain.handle(WSL_DOCKER.dockerRemoveImage, (_e, id: string) => dockerRemove('image', id))
  ctx.ipcMain.handle(WSL_DOCKER.dockerRemoveContainer, (_e, id: string) =>
    dockerRemove('container', id)
  )
  ctx.ipcMain.handle(WSL_DOCKER.dockerRemoveVolume, (_e, name: string) =>
    dockerRemove('volume', name)
  )

  ctx.ipcMain.handle(WSL_DOCKER.wslDistros, () => wslDistros())

  ctx.ipcMain.handle(WSL_DOCKER.wslCompact, (_e, distroName: string) => wslCompact(ctx, distroName))
}
