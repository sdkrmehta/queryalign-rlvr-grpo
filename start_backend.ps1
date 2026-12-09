function Test-PythonExe {
    param([string]$Candidate)
    if (-not $Candidate -or -not (Test-Path -Path $Candidate -PathType Leaf)) {
        return $false
    }
    if ($Candidate -match "\\WindowsApps\\") {
        return $false
    }
    try {
        $null = & $Candidate -c "import sys" 2>$null
        return ($LASTEXITCODE -eq 0)
    } catch {
        return $false
    }
}

function Resolve-WorkingPython {
    param([string]$RepoRoot)

    $candidates = New-Object System.Collections.Generic.List[string]
    $candidates.Add((Join-Path $RepoRoot ".venv\Scripts\python.exe"))
    $candidates.Add((Join-Path $env:APPDATA "uv\python\cpython-3.11-windows-x86_64-none\python.exe"))

    $uvPyRoot = Join-Path $env:APPDATA "uv\python"
    if (Test-Path $uvPyRoot) {
        Get-ChildItem -Path $uvPyRoot -Directory -Filter "cpython-3.11*" -ErrorAction SilentlyContinue |
            ForEach-Object { $candidates.Add((Join-Path $_.FullName "python.exe")) }
    }

    foreach ($cmdName in @("python3.11", "python")) {
        Get-Command $cmdName -All -ErrorAction SilentlyContinue |
            ForEach-Object { if ($_.Source) { $candidates.Add($_.Source) } }
    }

    foreach ($cand in $candidates) {
        if (Test-PythonExe -Candidate $cand) {
            return $cand
        }
    }
    throw "No working Python 3.11+ interpreter found. Install Python 3.11 or run 'uv sync'."
}

$repoRoot = $PSScriptRoot
$pythonExe = Resolve-WorkingPython -RepoRoot $repoRoot
$env:PYTHONPATH = "$repoRoot\src;$repoRoot;$repoRoot\.venv\Lib\site-packages"

$envFile = Join-Path $repoRoot ".env"
$envHasCors = (Test-Path $envFile) -and (Select-String -Path $envFile -Pattern "^\s*CORS_ORIGINS\s*=" -Quiet)
if (-not $env:CORS_ORIGINS -and -not $envHasCors) {
    $env:CORS_ORIGINS = "http://localhost:5173,http://127.0.0.1:5173"
}

$fixtureDb = Join-Path $repoRoot "data\fixtures\test_company.sqlite"
if (-not (Test-Path $fixtureDb)) {
    & $pythonExe (Join-Path $repoRoot "data\fixtures\create_fixtures.py")
}

$bindHost = if ($env:HOST) { $env:HOST } else { "127.0.0.1" }
$bindPort = if ($env:PORT) { $env:PORT } else { "8000" }

Write-Host "Starting QueryAlign backend via $pythonExe on http://${bindHost}:${bindPort}"
& $pythonExe -m uvicorn sql_grpo.serving.api:app --host $bindHost --port $bindPort
