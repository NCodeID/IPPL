$ErrorActionPreference = 'Stop'

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$devScript = Join-Path $scriptDir 'dev.mjs'

$node = Get-Command node -ErrorAction SilentlyContinue
if (-not $node) {
    Write-Error "Error: 'node' is not installed or not in PATH."
    exit 1
}

& $node.Source $devScript @args
exit $LASTEXITCODE
