# Nákupní seznam – instalace na notebook
# Spouštěj přes SPUSTIT.cmd (dvojklik). Skript je možné pustit znovu – co už je hotové, přeskočí.

$ErrorActionPreference = 'Stop'
$cil = 'C:\nakupni-seznam'
$repo = 'https://github.com/Sftmrbullet/nakupni-seznam.git'
$supabaseUrl = 'https://qcnicauqfezyxazwbbks.supabase.co'
$uloha = 'Nakupni seznam - hlidac'

function Krok($t) { Write-Host ''; Write-Host "=== $t ===" -ForegroundColor Cyan }
function Ok($t) { Write-Host "  OK  $t" -ForegroundColor Green }
function Obnov-Path {
  $env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' +
    [Environment]::GetEnvironmentVariable('Path', 'User') + ';' + "$env:USERPROFILE\.local\bin"
}
function Ma($p) { [bool](Get-Command $p -ErrorAction SilentlyContinue) }
function AnoNe($otazka) { (Read-Host "$otazka (a/n)") -match '^[aAyY]' }

try {
  Write-Host 'Nákupní seznam – instalace na tento počítač' -ForegroundColor Yellow
  Write-Host 'Nainstaluje Node.js, Git a Claude Code, stáhne projekt a nastaví hlídače.'

  # ------------------------------------------------------------------
  Krok '1/7  Programy'
  Obnov-Path
  if (-not (Ma 'node')) {
    winget install -e --id OpenJS.NodeJS.LTS --accept-source-agreements --accept-package-agreements
  } else { Ok 'Node.js už je' }
  if (-not (Ma 'git')) {
    winget install -e --id Git.Git --accept-source-agreements --accept-package-agreements
  } else { Ok 'Git už je' }
  Obnov-Path
  if (-not (Ma 'claude')) {
    Invoke-RestMethod https://claude.ai/install.ps1 | Invoke-Expression
  } else { Ok 'Claude Code už je' }
  Obnov-Path
  foreach ($p in 'node', 'git', 'claude') {
    if (-not (Ma $p)) { throw "Program '$p' se nenašel. Zavři toto okno a spusť SPUSTIT.cmd znovu (Windows si musí načíst nové programy)." }
  }
  Ok 'node, git, claude připraveny'

  # ------------------------------------------------------------------
  Krok '2/7  Projekt'
  if (Test-Path "$cil\.git") {
    git -C $cil pull --ff-only
    Ok "aktualizováno v $cil"
  } else {
    git clone $repo $cil
    Ok "staženo do $cil"
  }
  Set-Location $cil

  # ------------------------------------------------------------------
  Krok '3/7  Přístup k datům (agent\.env)'
  $envCil = "$cil\agent\.env"
  if (Test-Path $envCil) {
    Ok 'agent\.env už je'
  } else {
    $vedle = Join-Path $PSScriptRoot '.env'
    $sifra = Join-Path $PSScriptRoot 'klic.enc'
    if (Test-Path $sifra) {
      # klíč v balíčku je zašifrovaný (AES-256, heslo → PBKDF2-SHA256)
      $data = [Convert]::FromBase64String((Get-Content $sifra -Raw).Trim())
      $salt = $data[0..15]; $iv = $data[16..31]; $ct = $data[32..($data.Length - 1)]
      $text = $null
      for ($pokus = 1; $pokus -le 3 -and -not $text; $pokus++) {
        $heslo = Read-Host 'Heslo k balíčku'
        try {
          $kdf = New-Object Security.Cryptography.Rfc2898DeriveBytes($heslo, [byte[]]$salt, 200000, [Security.Cryptography.HashAlgorithmName]::SHA256)
          $aes = [Security.Cryptography.Aes]::Create(); $aes.Key = $kdf.GetBytes(32); $aes.IV = [byte[]]$iv
          $plain = $aes.CreateDecryptor().TransformFinalBlock([byte[]]$ct, 0, $ct.Length)
          $t = [Text.Encoding]::UTF8.GetString($plain)
          if ($t -match '(?m)^\s*SUPABASE_KEY\s*=') { $text = $t } else { throw 'x' }
        } catch { Write-Host '  Špatné heslo, zkus to znovu.' -ForegroundColor Red }
      }
      if (-not $text) { throw 'Heslo se nepodařilo zadat správně.' }
      [IO.File]::WriteAllText($envCil, $text)
      Ok 'klíč rozšifrován a uložen do agent\.env'
    } elseif (Test-Path $vedle) {
      Copy-Item $vedle $envCil
      Ok 'zkopírováno .env z balíčku'
    } else {
      Write-Host 'Potřebuju SECRET klíč ze Supabase (agent obsluhuje všechny rodiny). Najdeš ho:'
      Write-Host '  supabase.com -> projekt nakupni-seznam -> Project Settings -> API Keys -> Secret keys (sb_secret_...)'
      Write-Host '  nebo Legacy API Keys -> service_role (eyJ...). Klíč nikomu neposílej.'
      $key = (Read-Host 'Vlož klíč (sb_secret_... nebo eyJ...)').Trim()
      if ($key -notmatch '^(sb_secret_|eyJ)') { throw 'Tohle nevypadá jako secret klíč (začíná sb_secret_ nebo eyJ).' }
      [IO.File]::WriteAllText($envCil, "SUPABASE_URL=$supabaseUrl`r`nSUPABASE_KEY=$key`r`n")
      Ok 'uloženo do agent\.env'
    }
  }
  node agent/db.mjs status | Out-Null
  if ($LASTEXITCODE -ne 0) { throw 'Spojení se Supabase nefunguje – zkontroluj klíč v C:\nakupni-seznam\agent\.env' }
  Ok 'spojení s databází funguje'

  # ------------------------------------------------------------------
  Krok '4/7  Přihlášení do Claude Code'
  if (AnoNe 'Je už Claude Code na tomto počítači přihlášený?') {
    Ok 'přeskočeno'
  } else {
    Write-Host 'Otevře se Claude Code. Přihlas se (otevře prohlížeč), pak napiš /exit a Enter.' -ForegroundColor Yellow
    claude
  }

  # ------------------------------------------------------------------
  Krok '5/7  Zastavit hlídače na starém PC'
  Write-Host 'Dva hlídače najednou by zpracovaly stejný požadavek dvakrát.'
  Write-Host 'Na starém PC zavři okno hlídače (nebo v něm Ctrl+C).'
  Read-Host 'Až bude zastavený, stiskni Enter'

  # ------------------------------------------------------------------
  Krok '6/7  Automatické spouštění hlídače'
  $node = (Get-Command node).Source
  if (Get-ScheduledTask -TaskName $uloha -ErrorAction SilentlyContinue) {
    Stop-ScheduledTask -TaskName $uloha -ErrorAction SilentlyContinue
    Unregister-ScheduledTask -TaskName $uloha -Confirm:$false
  }
  $a = New-ScheduledTaskAction -Execute $node -Argument 'agent\watch.mjs' -WorkingDirectory $cil
  $t = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
  $s = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
        -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 99 -RestartInterval (New-TimeSpan -Minutes 5)
  Register-ScheduledTask -TaskName $uloha -Action $a -Trigger $t -Settings $s | Out-Null
  Ok "úloha '$uloha' – spustí se při každém přihlášení"

  # ------------------------------------------------------------------
  Krok '7/7  Spánek'
  if (AnoNe 'Nastavit, aby notebook na nabíječce neusínal a zavření víka nic nedělalo?') {
    powercfg /change standby-timeout-ac 0
    powercfg /change hibernate-timeout-ac 0
    powercfg /setacvalueindex SCHEME_CURRENT SUB_BUTTONS LIDACTION 0
    powercfg /setactive SCHEME_CURRENT
    Ok 'na nabíječce neusíná, víko nic nedělá'
  } else { Ok 'přeskočeno' }

  Start-ScheduledTask -TaskName $uloha
  Write-Host ''
  Write-Host 'HOTOVO. Hlídač běží (otevřelo se jeho okno – nezavírej ho, stačí minimalizovat).' -ForegroundColor Green
  Write-Host 'Vyzkoušej: v telefonu zadej nový seznam – do 10 minut se stav změní na "Zpracovává se".'
}
catch {
  Write-Host ''
  Write-Host "CHYBA: $($_.Exception.Message)" -ForegroundColor Red
  Write-Host 'Oprav problém a spusť SPUSTIT.cmd znovu – co už je hotové, přeskočí.'
}
Read-Host 'Enter zavře okno'
