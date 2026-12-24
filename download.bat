@echo off
setlocal
chcp 65001 >nul
title Imperial - Download from GitHub
cd /d "%~dp0" || goto failed
if not exist ".git" goto failed
set "onMain="
for /f "delims=" %%B in ('git branch --show-current') do if "%%B"=="main" set "onMain=1"
if not defined onMain goto wrongBranch
for %%G in (MERGE_HEAD CHERRY_PICK_HEAD REVERT_HEAD rebase-merge rebase-apply sequencer) do if exist ".git\%%G" goto inProgress

echo Imperial - Обновление с GitHub из origin/main
git -c core.quotepath=false status --short --branch --untracked-files=all
if errorlevel 1 goto failed
for /f "delims=" %%F in ('git status --porcelain --untracked-files^=all') do goto dirty

git fetch origin main
if errorlevel 1 goto failed
git merge --ff-only --no-overwrite-ignore FETCH_HEAD
if errorlevel 1 goto mergeFailed
echo Готово. Все коммиты из origin/main есть в локальной ветке.
goto done

:dirty
echo Обновление остановлено. Есть локальные изменения или новые файлы.
echo Сначала сохраните их в коммите или временно уберите через git stash -u.
goto failure

:mergeFailed
echo Обновление не выполнено. Проверьте сообщения Git выше.
echo Если ветки разошлись, объедините изменения вручную.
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
