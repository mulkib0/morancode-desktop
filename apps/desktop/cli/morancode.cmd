@echo off
rem MoRan: same launcher as cli\dsh.cmd; only the executable name is MoRanCode Desktop.exe (MORAN_WINDOWS_EXECUTABLE in scripts/moran-app.mjs).
setlocal DisableDelayedExpansion
set "ELECTRON_RUN_AS_NODE=1"
"%~dp0..\..\..\..\MoRanCode Desktop.exe" --expose-internals "%~dp0..\..\..\app.asar\dsh\node_modules\@deepseek-ai\dsh-desktop-host\lib\cli.js" %*
exit /b %errorlevel%
