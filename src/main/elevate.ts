import { spawn } from 'child_process'

/**
 * Run a PowerShell command **elevated** (triggers a single UAC prompt).
 *
 * Reads stay unprivileged everywhere else in the app; only the specific
 * mutation a tool performs is run through here, so the user sees one consent
 * dialog for that action. The elevated child runs detached and we wait for it
 * to exit via a sentinel file, since `Start-Process -Verb RunAs` doesn't
 * inherit stdio.
 *
 * @param command A PowerShell command/script to execute with admin rights.
 * @returns `{ ok }` on success (exit 0), otherwise `{ ok:false, error }`
 *          (including when the user cancels the UAC prompt).
 */
export function runElevated(command: string): Promise<{ ok: boolean; error?: string }> {
  return new Promise((resolve) => {
    // Base64-encode the inner command so quoting/newlines survive the trip
    // through Start-Process -ArgumentList.
    const encoded = Buffer.from(command, 'utf16le').toString('base64')
    const launcher = `
$ErrorActionPreference = 'Stop'
try {
  $p = Start-Process powershell.exe -Verb RunAs -PassThru -Wait -WindowStyle Hidden \`
        -ArgumentList '-NoProfile','-NonInteractive','-EncodedCommand','${encoded}'
  exit $p.ExitCode
} catch {
  Write-Error $_.Exception.Message
  exit 1
}
`
    const ps = spawn(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', launcher],
      { windowsHide: true }
    )
    let err = ''
    ps.stderr.on('data', (d) => (err += d.toString()))
    ps.on('close', (code) =>
      resolve(code === 0 ? { ok: true } : { ok: false, error: err.trim() || 'Elevation was cancelled or failed.' })
    )
    ps.on('error', (e) => resolve({ ok: false, error: e.message }))
  })
}
