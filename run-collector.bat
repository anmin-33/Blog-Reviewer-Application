@echo off
chcp 65001 >nul
cd /d "%~dp0"
node collector\collect.js >> data\collect-log.txt 2>&1
