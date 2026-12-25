@echo off
cd /d "%~dp0"
echo Demo: http://localhost:5173/demo.html
echo Owlbear: http://localhost:5173/manifest.json
echo Keep this window open while using Tac-Net.
node node_modules\vite\bin\vite.js --port 5173 --strictPort
pause
