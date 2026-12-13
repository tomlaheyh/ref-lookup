@echo off
setlocal
if "%~1"=="" (
    echo Usage: mypush your commit message here
    exit /b 1
)
git add .
git commit -m "%*"
git fetch || exit /b 1
set INCOMING=0
for /f %%n in ('git rev-list --count HEAD..@{u}') do set INCOMING=%%n
if not "%INCOMING%"=="0" (
    echo.
    echo Remote has %INCOMING% commits you do not have:
    git log --oneline --stat HEAD..@{u}
    echo.
    choice /m "Pull them in with rebase, then push"
    if errorlevel 2 exit /b 1
    git pull --rebase || exit /b 1
)
git push
