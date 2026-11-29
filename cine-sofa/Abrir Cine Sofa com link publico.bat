@echo off
title Cine Sofa (link publico)
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo O Node.js nao esta instalado. Baixe em https://nodejs.org e tente de novo.
  pause
  exit /b
)

where cloudflared >nul 2>nul
if errorlevel 1 (
  echo O cloudflared nao esta instalado. Abra o Prompt de Comando e rode:
  echo    winget install --id Cloudflare.cloudflared
  echo Depois feche tudo e abra este arquivo de novo.
  pause
  exit /b
)

if not exist node_modules (
  echo Instalando pela primeira vez, aguarde...
  call npm install
)

echo Ligando o site...
start "Cine Sofa - servidor (nao feche)" cmd /k "npm start"
timeout /t 3 >nul

echo Criando o link publico, aguarde ate 1 minuto...
del tunnel.log >nul 2>nul
start "Tunel (nao feche)" /min cmd /c "cloudflared tunnel --url http://localhost:3000 > tunnel.log 2>&1"

set URL=
for /l %%i in (1,1,30) do (
  if not defined URL (
    timeout /t 2 >nul
    for /f "usebackq delims=" %%u in (`powershell -nologo -command "(Select-String -Path tunnel.log -Pattern 'https://[a-z0-9-]+\.trycloudflare\.com' -ErrorAction SilentlyContinue ^| Select-Object -First 1).Matches.Value"`) do set URL=%%u
  )
)

if not defined URL (
  echo.
  echo NAO FOI POSSIVEL CRIAR O LINK. Mensagem do cloudflared:
  echo ------------------------------------------------------
  type tunnel.log
  echo ------------------------------------------------------
  echo Mande um print desta janela para quem esta te ajudando.
  pause
  exit /b
)

echo.
echo ============================================================
echo   LINK PUBLICO:  %URL%
echo   (ja copiado. Abra este endereco, crie a sala e use
echo    "Copiar convite" para mandar aos amigos.)
echo ============================================================
echo %URL%| clip
timeout /t 5 >nul
start "" "%URL%"
echo.
echo DEIXE TODAS AS JANELAS ABERTAS enquanto estiver usando.
pause
