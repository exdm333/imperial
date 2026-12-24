.DEFAULT_GOAL := help
.NOTPARALLEL:
.PHONY: help init check build up start stop restart down update status health logs tail shell psql redis
.PHONY: backup backups restore setup dev-up dev-down test lint

ifeq ($(OS),Windows_NT)
PYTHON ?= python
VENV := .venv/Scripts/python.exe
else
PYTHON ?= python3
VENV := .venv/bin/python
endif

TOOLS := $(PYTHON) -X utf8 tools/manage.py
DC := docker compose
DEV := $(DC) -p imperial-dev -f compose.yaml -f compose.dev.yaml
export SERVICE TAIL BACKUP_DIR FILE CONFIRM

##@ Запуск и обновление
help: ## Показать эту таблицу
	@$(TOOLS) help

init: ## Создать .env из примера, если файла ещё нет
	@$(TOOLS) init

check: ## Проверить Compose и настройки FastAPI
	@$(DC) config --quiet
	@$(DC) run --rm --no-deps -T web python -c "import sys; sys.tracebacklimit = 0; import backend.db; print('OK')"

build: ## Собрать образ web без перезапуска
	$(DC) build web

up: build check ## Собрать сайт, проверить настройки и запустить сервисы
	$(DC) up -d --no-build --wait

start: ## Запустить готовые образы без пересборки
	$(DC) up -d --no-build --wait

restart: check ## Пересоздать только web с текущим .env
	$(DC) up -d --no-deps --force-recreate --no-build --wait web

stop: ## Остановить сервисы, сохранив контейнеры
	$(DC) stop

down: ## Удалить контейнеры и сеть, сохранив данные БД
	$(DC) down

update: ## Сохранить БД, обновить main из GitHub и выполнить up
	@$(TOOLS) update
	@$(MAKE) --no-print-directory up

##@ Диагностика и консоли
status: ## Показать все контейнеры и их состояние
	@$(DC) ps --all

health: ## Проверить сайт, PostgreSQL и Redis через /health
	@$(DC) exec -T web python -c "from urllib.request import urlopen; print(urlopen('http://127.0.0.1:3000/health', timeout=5).read().decode())"

logs: ## Следить за журналами до Ctrl+C
	@$(TOOLS) logs

tail: ## Вывести последние строки журналов и выйти
	@$(TOOLS) tail

shell: ## Открыть командную строку в web
	@$(DC) exec web sh

psql: ## Открыть консоль PostgreSQL
	@$(DC) exec db psql -U imperial -d imperial

redis: ## Открыть консоль Redis
	@$(DC) exec redis redis-cli

##@ Резервные копии
backup: ## Создать и проверить дамп PostgreSQL
	@$(TOOLS) backup

backups: ## Показать полные пути к сохранённым копиям
	@$(TOOLS) backups

restore: ## Заменить БД из копии с обязательным подтверждением
	@$(TOOLS) restore

##@ Разработка
setup: ## Подготовить .venv и установить зависимости разработки
	$(PYTHON) -m venv .venv
	$(VENV) -m pip install -r requirements-dev.txt

dev-up: ## Запустить отдельные PostgreSQL и Redis для разработки
	$(DEV) up -d --wait db redis

dev-down: ## Остановить среду разработки, сохранив её том БД
	$(DEV) down

test: dev-up ## Запустить pytest в среде разработки после setup
	$(VENV) -m pytest -q

lint: ## Проверить Python-код с Ruff после setup
	$(VENV) -m ruff check backend tests tools

test: export POSTGRES_HOST := 127.0.0.1
test: export POSTGRES_PORT := 15432
test: export POSTGRES_USER := imperial
test: export POSTGRES_DB := imperial
test: export REDIS_URL := redis://127.0.0.1:16379/0
