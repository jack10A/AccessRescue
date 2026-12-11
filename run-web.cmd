@echo off
rem Build and serve the AccessRescue web platform at http://127.0.0.1:8765
cd /d "%~dp0"
if not exist web\public\data\meta.json .venv\Scripts\python.exe webdata.py || exit /b 1
if not exist web\node_modules (pushd web & call npm install || exit /b 1 & popd)
pushd web & call npm run build || exit /b 1 & popd
.venv\Scripts\python.exe server.py
