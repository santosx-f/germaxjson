@echo off
cd /d "%~dp0"
if not exist node_modules (
  echo Instalando pela primeira vez...
  call npm install
)
echo.
echo Abra no navegador: http://localhost:3000
echo.
call npm start
pause
