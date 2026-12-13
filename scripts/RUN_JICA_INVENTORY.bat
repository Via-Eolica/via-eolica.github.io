@echo off
setlocal
chcp 65001 >nul
title Via Eolica - JICA MDB Inventory
echo ================================================
echo Via Eolica - JICA Access database inventory
echo Read only - does not modify the MDB database
echo ================================================
echo.
set "MDB=%~1"
if not defined MDB (
  echo Drag and drop jica_core_db.mdb onto this BAT file,
  echo or enter the full path to the MDB below.
  set /p "MDB=MDB path: "
)
set "MDB=%MDB:"=%"
if not exist "%MDB%" (
  echo ERROR: File not found: "%MDB%"
  pause
  exit /b 2
)
where py >nul 2>nul
if errorlevel 1 (
  echo ERROR: Python launcher not found. Install Python for Windows first.
  pause
  exit /b 3
)
echo.
echo Installing/checking pyodbc...
py -m pip install pyodbc
if errorlevel 1 (
  echo ERROR: pyodbc install failed.
  pause
  exit /b 4
)
echo.
echo Generating schema-only inventory without record values...
py "%~dp0inventory_jica_mdb.py" "%MDB%" --out "%~dp0jica_inventory.json" --sample-rows 0
if errorlevel 1 (
  echo.
  echo ERROR: Could not read the MDB database.
  echo If Access ODBC driver is missing, install Microsoft Access Database Engine
  echo with same 32/64-bit architecture as Python.
  pause
  exit /b 5
)
echo.
echo SUCCESS: "%~dp0jica_inventory.json"
echo This report contains only table/column metadata; review before sharing.
pause
