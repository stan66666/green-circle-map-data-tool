param(
    [Parameter(Mandatory = $true)]
    [string]$LiteralPath
)

$ErrorActionPreference = "Stop"
Import-Module Microsoft.PowerShell.Utility -ErrorAction Stop
# SQLite can keep a writable handle open even when this operation only reads.
$stream = [System.IO.File]::Open(
    $LiteralPath,
    [System.IO.FileMode]::Open,
    [System.IO.FileAccess]::Read,
    [System.IO.FileShare]::ReadWrite
)
try {
    (Get-FileHash -InputStream $stream -Algorithm SHA256).Hash.ToLowerInvariant()
} finally {
    $stream.Dispose()
}
