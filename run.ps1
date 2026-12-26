param(
    [switch]$Build,
    [string]$HostAddress = $(if ($env:YIJING_HOST) {$env:YIJING_HOST} else {'127.0.0.1'}),
    [ValidateRange(1, 65535)]
    [int]$Port = $(if ($env:YIJING_PORT) {[int]$env:YIJING_PORT} else {18768})
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$jar = Join-Path $root 'target/yijing.jar'

if ($Build -or -not (Test-Path -LiteralPath $jar -PathType Leaf)) {
    Push-Location $root
    try {
        & mvn -B -ntp package
        if ($LASTEXITCODE -ne 0) {
            throw "Maven build failed with exit code $LASTEXITCODE"
        }
    }
    finally {
        Pop-Location
    }
}

$java = Join-Path $root 'runtime/bin/java.exe'
if (-not (Test-Path -LiteralPath $java -PathType Leaf)) {
    $java = (Get-Command java -ErrorAction SilentlyContinue).Source
}
if (-not $java) {
    throw 'A JDK 17 or newer is required. Install the JDK and add java to PATH.'
}

$oldHost = $env:YIJING_HOST
$oldPort = $env:YIJING_PORT
$oldData = $env:YIJING_DATA
try {
    $env:YIJING_HOST = $HostAddress
    if ($PSBoundParameters.ContainsKey('Port') -or $oldPort) {
        $env:YIJING_PORT = [string]$Port
    }
    if ([string]::IsNullOrWhiteSpace($env:YIJING_DATA)) {
        $env:YIJING_DATA = Join-Path $root 'data'
    }

    Write-Host "Starting Yijing. Use the address printed once the service is ready."
    & $java '--enable-native-access=ALL-UNNAMED' '-Dfile.encoding=UTF-8' -jar $jar '--desktop'
    if ($LASTEXITCODE -ne 0) {
        throw "Java process exited with code $LASTEXITCODE"
    }
}
finally {
    $env:YIJING_HOST = $oldHost
    $env:YIJING_PORT = $oldPort
    $env:YIJING_DATA = $oldData
}
