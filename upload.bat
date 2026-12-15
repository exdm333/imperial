
@echo off
chcp 65001 >nul
title Imperial - Upload to Github

cd /d "%~dp0"

echo ========================================
echo       IMPERIAL - GITHUB UPLOAD
echo ========================================
echo.

echo [1/3] Добавление изменений...
git add .
if errorlevel 1 goto error

echo.
echo [2/3] Создание коммита...
git commit -m "Update"

if errorlevel 1 (
    echo.
    echo Коммит не создан. Возможно, нет изменений.
    echo Проверяем возможность отправки...
)

echo.
echo [3/3] Отправка на GitHub...
git push origin main
if errorlevel 1 goto error

echo.
echo ========================================
echo Успешно! Репозиторий обновлён.
echo ========================================
goto end

:error
echo.
echo ========================================
echo ОШИБКА! Проверьте подключение и Git.
echo ========================================

:end
echo.
pause
