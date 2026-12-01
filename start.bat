@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo ============================================
echo   Co-Pilot HUD — Умный Штурман (PWA + API)
echo ============================================
if not exist "node_modules" (
  echo [1/3] Установка зависимостей сервера...
  call npm install --no-audit --no-fund
)
if not exist "client\node_modules" (
  echo [2/3] Установка зависимостей фронтенда...
  call npm --prefix client install --no-audit --no-fund
)
if not exist "client\dist\index.html" (
  echo [3/3] Сборка PWA-кокпита...
  call npm run build
)
echo.
echo Запуск сервера...
node server\index.js
pause
