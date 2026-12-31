$ErrorActionPreference = 'Stop'
$setup = Get-Item 'dist/Machayenge-*-windows-x64.exe'
$expected = (Get-Content -Raw ($setup.FullName + '.sha256')).Split(' ')[0]
if ((Get-FileHash $setup.FullName).Hash -ne $expected) { throw 'Checksum mismatch' }
$folder = Join-Path $env:LOCALAPPDATA 'Programs\Machayenge'
$exe = Join-Path $folder 'Machayenge.exe'
if (Test-Path $folder) { throw 'Use a clean test account' }
function Invoke-Setup($file) {
    $process = Start-Process -FilePath $file -ArgumentList '/VERYSILENT','/SUPPRESSMSGBOXES','/NORESTART','/SP-' -Wait -PassThru
    if ($process.ExitCode -ne 0) { throw "Installer returned $($process.ExitCode)" }
}
Invoke-Setup $setup.FullName
Invoke-Setup $setup.FullName
$shortcut = Join-Path ([Environment]::GetFolderPath('Programs')) 'Machayenge.lnk'
if (!(Test-Path $shortcut)) { throw 'Missing Start menu shortcut' }
Remove-Item Env:npm_node_execpath -ErrorAction SilentlyContinue
$app = Start-Process -FilePath $exe -PassThru
try {
    $origin = $null
    for ($i = 0; $i -lt 40; $i++) {
        Start-Sleep -Seconds 1
        $app.Refresh()
        if ($app.HasExited) { throw 'Desktop exited during startup' }
        $child = Get-CimInstance Win32_Process -Filter "ParentProcessId=$($app.Id) AND Name='node.exe'"
        if ($child -and $app.MainWindowTitle -like '*Machayenge*') {
            $socket = Get-NetTCPConnection -OwningProcess $child.ProcessId -State Listen -ErrorAction SilentlyContinue
            if ($socket.LocalAddress -eq '127.0.0.1') {
                $origin = "http://127.0.0.1:$($socket.LocalPort)"
                break
            }
        }
    }
    if (!$origin) { throw 'No Studio window and loopback backend' }
    if ($child.ExecutablePath -ne (Join-Path $folder 'resources\runtime\node.exe')) { throw 'Wrong Node runtime' }
    $html = (Invoke-WebRequest "$origin/").Content
    if ($html -notmatch 'script nonce="([^"]+)"') { throw 'Missing Studio nonce' }
    $headers = @{ Origin = $origin; 'X-Studio' = $Matches[1] }
    $body = @{ text = "WW-001 · Installer check`nProject: Local · Sprint 1`nAssignee: Local`nTest preview`nScope: Planning only" } | ConvertTo-Json
    $tasks = Invoke-RestMethod "$origin/preview" -Method Post -Headers $headers -Body $body -ContentType 'application/json; charset=utf-8'
    if ($tasks[0].id -ne 'WW-001') { throw 'Task preview failed' }
} finally {
    if (!$app.HasExited) {
        $null = $app.CloseMainWindow()
        if (!$app.WaitForExit(15000)) { throw 'Desktop did not close' }
    }
}
if (Get-Process -Id $child.ProcessId -ErrorAction SilentlyContinue) { throw 'Backend still running' }
Invoke-Setup (Join-Path $folder 'unins000.exe')
if ((Test-Path $exe) -or (Test-Path $shortcut)) { throw 'Uninstall incomplete' }
Write-Host 'Install, reinstall, launch, preview, shutdown and uninstall passed.'
