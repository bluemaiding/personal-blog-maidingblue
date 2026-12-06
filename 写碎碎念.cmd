@echo off
setlocal
cd /d "%~dp0"

where pyw >nul 2>&1
if not errorlevel 1 goto launcher
where pythonw >nul 2>&1
if not errorlevel 1 goto pythonw
where py >nul 2>&1
if not errorlevel 1 goto console
where python >nul 2>&1
if not errorlevel 1 goto python

echo Python 3 was not found. Install Python 3 and try again.
pause
exit /b 1

:launcher
start "Bluemaiding Notes" pyw -3 "scripts\notes_gui.py"
exit /b 0

:pythonw
start "Bluemaiding Notes" pythonw "scripts\notes_gui.py"
exit /b 0

:console
py -3 "scripts\notes_gui.py"
if errorlevel 1 pause
exit /b

:python
python "scripts\notes_gui.py"
if errorlevel 1 pause
exit /b
