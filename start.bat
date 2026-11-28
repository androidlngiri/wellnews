@echo off
title WellNews — समाचार कक्ष
cd /d "%~dp0"
if not exist node_modules (
  echo [WellNews] पहिलो पटक: dependency install हुँदै...
  call npm install
)
echo [WellNews] सर्भर सुरु हुँदै: http://localhost:5173
start "" http://localhost:5173
call npm run dev
pause