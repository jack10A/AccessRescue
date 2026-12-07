@echo off
setlocal
cd /d "%~dp0"
if not exist ".venv\Scripts\python.exe" (
    echo Project dependencies are missing. Create .venv and install requirements.txt.
    pause
    exit /b 1
)
echo Starting the AccessRescue WhatsApp bot. Keep this window open. Close it to stop the bot.
".venv\Scripts\python.exe" whatsapp_bot.py --poll
pause
