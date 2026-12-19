param([switch]$Setup)
$ErrorActionPreference = 'Stop'
$base = Join-Path $env:LOCALAPPDATA 'CineSofaBackup'
$config = Join-Path $base 'config.xml'
$node = (Get-Command node.exe -ErrorAction Stop).Source
$script = Join-Path $PSScriptRoot 'backup-auto.js'
function Reveal([Security.SecureString]$value) {
    $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($value)
    try { return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr) }
    finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr) }
}
if ($Setup) {
    New-Item -ItemType Directory -Force -Path $base | Out-Null
    $db = Read-Host 'Cole a External Database URL do Render (entrada oculta)' -AsSecureString
    $pw = Read-Host 'Crie uma senha de backup (ao menos 16 caracteres; guarde separadamente)' -AsSecureString
    $pw2 = Read-Host 'Confirme a senha de backup' -AsSecureString
    if ((Reveal $pw).Length -lt 16 -or (Reveal $pw) -cne (Reveal $pw2)) { throw 'Senha inválida ou confirmação diferente.' }
    $folder = Read-Host 'Pasta privada para os backups (Enter = Documentos\CineSofaBackups)'
    if ([string]::IsNullOrWhiteSpace($folder)) { $folder = Join-Path ([Environment]::GetFolderPath('MyDocuments')) 'CineSofaBackups' }
    # SecureStrings são protegidas por DPAPI, no usuário e computador atuais.
    [pscustomobject]@{ Database=$db; Password=$pw; Folder=$folder } | Export-Clixml -Path $config
}
if (!(Test-Path $config)) { throw 'Execute primeiro backup-windows.ps1 -Setup.' }
$cfg = Import-Clixml -Path $config
try {
    $env:CINESOFA_BACKUP_DATABASE_URL = Reveal $cfg.Database
    $env:CINESOFA_BACKUP_PASSWORD = Reveal $cfg.Password
    $env:CINESOFA_BACKUP_DIR = $cfg.Folder
    & $node $script
    if ($LASTEXITCODE -ne 0) { throw 'Falha na exportação; agendamento não alterado.' }
} finally {
    Remove-Item Env:CINESOFA_BACKUP_DATABASE_URL, Env:CINESOFA_BACKUP_PASSWORD, Env:CINESOFA_BACKUP_DIR -ErrorAction SilentlyContinue
}
if ($Setup) {
    $powershell = Join-Path $PSHOME 'powershell.exe'
    $action = New-ScheduledTaskAction -Execute $powershell -Argument ('-NoProfile -File "' + $PSCommandPath + '"') -WorkingDirectory $PSScriptRoot
    $trigger = New-ScheduledTaskTrigger -Daily -At 10am
    $principal = New-ScheduledTaskPrincipal -UserId ([Security.Principal.WindowsIdentity]::GetCurrent().Name) -LogonType Interactive -RunLevel Limited
    $settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Minutes 15) -MultipleInstances IgnoreNew
    Register-ScheduledTask -TaskName 'CineSofaBackupDiario' -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Description 'Backup criptografado local do Cine Sofá' -Force | Out-Null
    Write-Host 'Backup diário configurado às 10h, quando seu usuário estiver conectado ao Windows.'
}
