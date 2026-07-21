/**
 * Shared contract for the WSL & Docker reclaim tool. Per-tool types live under
 * `src/shared/tools/<id>.ts` (imported by both the tool's main module and its
 * view) so tools never touch the central `shared/types.ts`.
 */

/** One row of `docker system df` output (an image/container/volume/build-cache class). */
export interface DockerUsageRow {
  /** e.g. "Images", "Containers", "Local Volumes", "Build Cache". */
  type: string
  /** Human-readable total size, as reported by Docker (e.g. "1.2GB"). */
  size: string
  /** Human-readable reclaimable size, as reported by Docker (e.g. "800MB"). */
  reclaimable: string
}

/** Docker usage summary: whether Docker is present, its usage rows, and total reclaimable bytes. */
export interface DockerUsage {
  installed: boolean
  rows: DockerUsageRow[]
  /** Best-effort parsed total reclaimable bytes across all rows. */
  totalReclaimableBytes: number
}

/** Result of a `docker system prune`. */
export interface DockerPruneResult {
  ok: boolean
  /** Raw stdout from the prune command. */
  output: string
  error?: string
}

/** A single Docker image (`docker images`). */
export interface DockerImage {
  id: string
  repository: string
  tag: string
  /** Human-readable size as reported by Docker. */
  size: string
  sizeBytes: number
  /** Relative creation time, e.g. "2 weeks ago". */
  created: string
  /** True for untagged (`<none>`) images. */
  dangling: boolean
}

/** A single Docker container (`docker ps -a --size`). */
export interface DockerContainer {
  id: string
  name: string
  image: string
  status: string
  state: string
  /** Human-readable writable-layer size. */
  size: string
  sizeBytes: number
  running: boolean
}

/** A single Docker volume (`docker volume ls`). */
export interface DockerVolume {
  name: string
  driver: string
  /** True if referenced by at least one container. */
  inUse: boolean
}

/** Result of removing a single Docker resource. */
export interface DockerRemoveResult {
  ok: boolean
  error?: string
}

/** A WSL2 distribution as reported by `wsl -l -v`, plus its located vhdx. */
export interface WslDistro {
  name: string
  state: string
  version: string
  /** Absolute path to the distro's ext4.vhdx, if it could be located. */
  vhdxPath: string | null
  /** Size in bytes of the vhdx, if found. */
  size: number
}

/** Result of compacting a distro's vhdx. */
export interface WslCompactResult {
  ok: boolean
  error?: string
  beforeSize: number
  afterSize: number
}

/** IPC channels for this tool (must be `tool:<id>:*`). */
export const WSL_DOCKER = {
  dockerUsage: 'tool:wsl-docker:docker-usage',
  dockerPrune: 'tool:wsl-docker:docker-prune',
  dockerImages: 'tool:wsl-docker:docker-images',
  dockerContainers: 'tool:wsl-docker:docker-containers',
  dockerVolumes: 'tool:wsl-docker:docker-volumes',
  dockerRemoveImage: 'tool:wsl-docker:docker-remove-image',
  dockerRemoveContainer: 'tool:wsl-docker:docker-remove-container',
  dockerRemoveVolume: 'tool:wsl-docker:docker-remove-volume',
  wslDistros: 'tool:wsl-docker:wsl-distros',
  wslCompact: 'tool:wsl-docker:wsl-compact'
} as const
