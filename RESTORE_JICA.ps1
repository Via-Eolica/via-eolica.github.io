$ErrorActionPreference = 'Stop'
$folder = Split-Path -Parent $MyInvocation.MyCommand.Path
$manifest = Get-Content -Raw -LiteralPath (Join-Path $folder 'manifest.json') | ConvertFrom-Json
$archive = Join-Path $folder $manifest.source_archive
if (Test-Path -LiteralPath $archive) { throw "Archive already exists: $archive. Move it before restoring." }
$target = [System.IO.File]::Open($archive,[System.IO.FileMode]::CreateNew)
try {
    foreach ($part in $manifest.parts) {
        $source = Join-Path $folder $part.file
        if (-not (Test-Path -LiteralPath $source)) { throw "Missing part: $source" }
        $actual = (Get-FileHash -LiteralPath $source -Algorithm SHA256).Hash.ToLowerInvariant()
        if ($actual -ne $part.sha256) { throw "SHA256 mismatch for $source" }
        $inputStream = [System.IO.File]::OpenRead($source)
        try { $inputStream.CopyTo($target) } finally { $inputStream.Dispose() }
    }
} finally { $target.Dispose() }
$actual = (Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash.ToLowerInvariant()
if ($actual -ne $manifest.source_archive_sha256) { throw 'Final ZIP SHA256 mismatch' }
Expand-Archive -LiteralPath $archive -DestinationPath $folder -Force
$gpkg = Join-Path $folder $manifest.gpkg_name
$actualGpkg = (Get-FileHash -LiteralPath $gpkg -Algorithm SHA256).Hash.ToLowerInvariant()
if ($actualGpkg -ne $manifest.gpkg_sha256) { throw 'GeoPackage SHA256 mismatch' }
Write-Host "SUCCESS: Verified original GeoPackage restored: $gpkg"
