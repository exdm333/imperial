@echo off
setlocal
chcp 65001 >nul
title Imperial - Upload to GitHub
cd /d "%~dp0" || goto failed
if not exist ".git" goto failed
set "onMain="
for /f "delims=" %%B in ('git branch --show-current') do if "%%B"=="main" set "onMain=1"
if not defined onMain goto wrongBranch
for %%G in (MERGE_HEAD CHERRY_PICK_HEAD REVERT_HEAD rebase-merge rebase-apply sequencer) do if exist ".git\%%G" goto inProgress

echo Imperial - Отправка на GitHub в origin/main
git -c core.quotepath=false status --short --branch --untracked-files=all
if errorlevel 1 goto failed

echo Проверьте список, включая удаления. Не отправляйте пароли и резервные копии.
choice /C YN /M "Отправить все изменения и локальные коммиты? Y - да, N - отмена"
if not "%errorlevel%"=="1" goto cancelled

git add -A
if errorlevel 1 goto failed
git diff --cached --quiet
if errorlevel 2 goto failed
if errorlevel 1 (
    git commit -m "Update Imperial %DATE% %TIME:~0,5%"
    if errorlevel 1 goto failed
)

git push origin HEAD:main
if errorlevel 1 goto pushFailed
echo Готово. Локальные коммиты отправлены в main.
goto done

:cancelled
echo Отменено. Ничего не отправлено.
goto done

:pushFailed
echo Отправка не удалась. Локальные коммиты сохранены.
echo Если на GitHub есть новые изменения, проверьте историю обеих веток.
goto failure

:wrongBranch
echo Остановлено. Переключитесь на ветку main и повторите запуск.
goto failure

:inProgress
echo Сначала завершите текущую операцию Git.
goto failure

:failed
echo ОШИБКА. Проверьте сообщения Git выше и доступ к репозиторию.
:failure
pause
exit /b 1

:done
pause
exit /b 0
