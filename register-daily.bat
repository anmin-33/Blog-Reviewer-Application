@echo off
chcp 65001 >nul
rem 매일 아침 7시 30분에 run-collector.bat을 실행하는 예약 작업을 등록합니다.
rem PC가 7시 30분에 꺼져 있었다면 켜진 뒤 바로 실행됩니다.
powershell -NoProfile -Command "$a = New-ScheduledTaskAction -Execute '%~dp0run-collector.bat' -WorkingDirectory '%~dp0'; $t = New-ScheduledTaskTrigger -Daily -At 7:30am; $s = New-ScheduledTaskSettingsSet -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Minutes 30); Register-ScheduledTask -TaskName '체험단 공고 수집' -Action $a -Trigger $t -Settings $s -Force | Out-Null; Get-ScheduledTaskInfo -TaskName '체험단 공고 수집' | Select-Object NextRunTime"
echo.
echo 등록이 끝났어요. 위의 NextRunTime이 다음 실행 시각이에요.
pause
