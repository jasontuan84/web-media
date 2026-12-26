@echo off
rem Starts the WebMedia local image service on http://127.0.0.1:8765 (Windows).
rem Every argument is passed on: run-windows.cmd --help lists them.
cd /d "%~dp0"
where uv >nul 2>nul
if errorlevel 1 (
  echo uv is needed to run this service: https://docs.astral.sh/uv/ 1>&2
  exit /b 1
)
uv run --quiet webmedia-local %*
