@echo off
chcp 65001 >nul
title Imperial - Upload to Github

cd /d "%~dp0"

git add .
if errorlevel 1 goto error
git commit -m "Update"
if error level 1 (
	echo
	echo Коммит не создан. Возможно, нет изменений.
	echo Проверяем возможность отправки...
)
git push origin main
if errorlevel 1 goto error
echo.
echo Успешно! Репозиторий обновлён.
goto end

:error
echo.
echo Ошибка! Проверьте подключение и Git.

:end
echo.
pause