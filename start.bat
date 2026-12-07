@echo off
rem Windows: double-click to open Player Reel in your browser. Keep this window open while you use it.
cd /d "%~dp0"
where py >nul 2>nul && (py -3 server.py %* & goto :end)
where python >nul 2>nul && (python server.py %* & goto :end)
echo Player Reel needs Python 3 for the local version: https://www.python.org/downloads/
echo (tick "Add python.exe to PATH" while installing)
echo Or use it online, nothing to install: https://whenimhigh.github.io/player-reel/
pause
:end
