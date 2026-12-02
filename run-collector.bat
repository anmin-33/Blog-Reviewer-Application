@echo off
chcp 65001 >nul
cd /d "%~dp0"
rem 저장소의 최신 수집기 코드를 받아온다 (실패해도 수집은 계속)
git pull --ff-only >> data\collect-log.txt 2>&1
node collector\collect.js >> data\collect-log.txt 2>&1
