@echo off
title Cine Sofa
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo O Node.js nao esta instalado. Baixe em https://nodejs.org e tente de novo.
  pause
  exit /b
)

if not exist node_modules (
  echo Instalando pela primeira vez, aguarde...
  call npm install
)

start "" cmd /c "timeout /t 3 >nul & start http://localhost:3000"

echo.
echo Cine Sofa rodando. DEIXE ESTA JANELA ABERTA enquanto estiver usando.
echo Para desligar, feche esta janela.
echo.
call npm start
pause
