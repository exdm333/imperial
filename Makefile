.DEFAULT_GOAL := help
.NOTPARALLEL:
.PHONY: help init check up start stop restart down update status health logs shell psql redis backup backups restore

DC := docker compose
DB := $(DC) exec -T db
export BACKUP_DIR ?= $(HOME)/imperial-backups
TAIL ?= 100

help: ## Показать команды
	@awk 'BEGIN {print "IMPERIAL — управление сайтом\n"} /^[a-z-]+:.*## / {split($$0, a, ":.*## "); printf "  make %-10s %s\n", a[1], a[2]}' Makefile

init: ## Создать .env из примера, сохранив существующий файл
	@if [ -e .env ] || [ -L .env ]; then echo ".env уже существует"; else \
		umask 077; cp .env.example .env && echo "Задайте ADMIN_PASSWORD (от 12 символов) и POSTGRES_PASSWORD в .env"; \
	fi

check: ## Проверить конфигурацию Compose и настройки FastAPI
	@$(DC) config --quiet
	@$(DC) run --rm --no-deps -T web python -c 'import sys; sys.tracebacklimit = 0; import backend.db; print("Настройки проверены")'

up: ## Собрать сайт, проверить настройки и запустить все сервисы
	$(DC) build web
	@$(MAKE) --no-print-directory check
	$(DC) up -d --no-build --wait

start: ## Запустить сервисы без пересборки
	$(DC) up -d --no-build --wait

stop: ## Остановить сервисы, оставив контейнеры и данные
	$(DC) stop

restart: check ## Пересоздать только web с актуальным .env
	$(DC) up -d --no-deps --force-recreate --no-build --wait web

down: ## Удалить контейнеры и сеть, сохранив том PostgreSQL
	$(DC) down

update: ## Сохранить копию БД, обновиться из origin/main и запустить сайт
	@test "$$(git branch --show-current)" = main || { echo "Для обновления нужна ветка main" >&2; exit 1; }
	@git diff --quiet HEAD -- || { echo "Есть локальные изменения. Сначала сохраните их в Git." >&2; exit 1; }
	git fetch origin main
	@git merge-base --is-ancestor HEAD FETCH_HEAD || { echo "В main есть локальные коммиты. Проверьте git log." >&2; exit 1; }
	@$(MAKE) --no-print-directory backup
	git merge --ff-only FETCH_HEAD
	@$(MAKE) --no-print-directory up

status: ## Показать состояние всех контейнеров
	@$(DC) ps --all

health: ## Проверить FastAPI, PostgreSQL и Redis через /health
	@$(DC) exec -T web python -c 'from urllib.request import urlopen; print(urlopen("http://127.0.0.1:3000/health", timeout=5).read().decode())'

logs: ## Следить за журналом, например make logs SERVICE=web TAIL=50
	@$(DC) logs --follow --tail="$(TAIL)" $(SERVICE)

shell: ## Открыть командную строку в web
	@$(DC) exec web sh

psql: ## Открыть консоль PostgreSQL
	@$(DC) exec db psql -U imperial -d imperial

redis: ## Открыть консоль Redis
	@$(DC) exec redis redis-cli

backup: ## Сохранить и проверить резервную копию PostgreSQL
	@set -eu; umask 077; \
	mkdir -p "$$BACKUP_DIR"; \
	tmp=$$(mktemp "$$BACKUP_DIR/imperial-$$(date -u +%Y%m%d-%H%M%SZ)-XXXXXX"); \
	trap 'rm -f -- "$$tmp"' EXIT; \
	$(DB) pg_dump -U imperial -d imperial -Fc > "$$tmp"; \
	$(DB) pg_restore --file=/dev/null < "$$tmp"; \
	mv -- "$$tmp" "$$tmp.dump"; \
	printf 'Копия сохранена в %s\n' "$$tmp.dump"

backups: ## Показать пути к резервным копиям
	@for file in "$$BACKUP_DIR"/imperial-*.dump; do \
		if [ -f "$$file" ]; then echo "$$file"; else echo "Копий в $$BACKUP_DIR пока нет"; fi; \
	done

restore: ## Восстановить БД из доверенной копии с FILE=путь CONFIRM=restore
	@test "$$CONFIRM" = restore && test -f "$$FILE" || \
		{ echo "Будут заменены данные сайта. Укажите make restore FILE=/путь/к/копии.dump CONFIRM=restore" >&2; exit 1; }
	@$(DB) pg_restore --file=/dev/null < "$$FILE"
	@$(DB) pg_restore --list < "$$FILE" | \
		awk '/ TABLE DATA public (account_values|cms_documents|login_sessions|users) / {n++} END {exit n != 4}' || \
		{ echo "В копии отсутствуют обязательные таблицы IMPERIAL" >&2; exit 1; }
	$(DC) stop web
	@$(MAKE) --no-print-directory backup
	@$(DB) pg_restore -U imperial -d imperial --clean --if-exists --single-transaction --no-owner --no-acl < "$$FILE"
	@$(DB) psql -U imperial -d imperial -v ON_ERROR_STOP=1 -c \
		'UPDATE login_sessions SET revoked_at = now() WHERE revoked_at IS NULL AND expires_at > now()'
	$(DC) up -d --no-build --wait web
