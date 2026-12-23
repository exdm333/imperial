"""Private, paged history of server changes and separately identified UI events."""

from datetime import UTC
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select

from .auth import (
    DB,
    Action,
    Avatar,
    LoginSession,
    User,
    avatar_url,
    current_user,
    page_paths,
    record,
    require_admin,
)

router = APIRouter(prefix="/api")
CATEGORIES = {
    "auth": "Доступ",
    "navigation": "Навигация",
    "learning": "Обучение",
    "tools": "Инструменты",
    "profile": "Профиль",
    "admin": "Управление",
}

# The browser can report only UI interactions. It cannot certify a server-side change.
CLIENT = {
    "navigation": {
        "search": "Поиск по сайту",
        "search_result": "Выбор результата поиска",
        "search_clear": "Очистка поиска",
        "menu": "Меню",
        "open_link": "Переход по ссылке",
        "open_menu": "Открытие меню",
        "close_menu": "Закрытие меню",
        "open_module": "Открытие модуля",
        "toggle_tests": "Переход к тестам",
        "toggle_lessons": "Переход к урокам",
        "expand": "Разворачивание раздела",
        "collapse": "Сворачивание раздела",
        "back_to_top": "Переход в начало страницы",
        "change_filter": "Изменение фильтра",
        "cancel": "Отмена действия",
        "confirm": "Подтверждение действия",
        "view_image": "Просмотр изображения",
        "form_open": "Открытие формы",
        "form_submit": "Отправка формы",
        "reset": "Запрос на сброс",
        "navigation": "Переход между разделами",
        "change_tab": "Переключение вкладки",
        "open_help": "Открытие подсказки",
        "mark_read": "Прочтение уведомления",
        "click": "Нажатие на элемент",
    },
    "learning": {
        "lesson_locked": "Попытка открыть закрытое занятие",
        "lesson_interaction": "Действие в уроке",
        "practice_answer": "Ответ в ситуации у стойки",
        "practice_next": "Переход к следующей ситуации",
        "quiz_start": "Начало теста",
        "quiz_answer": "Выбор варианта в тесте",
        "quiz_retry": "Повторная попытка теста",
        "quiz_submit": "Отправка теста на проверку",
        "quiz_interaction": "Действие в тесте",
        "quick_check": "Проверка знаний в уроке",
    },
    "tools": {
        "trainer_start": "Начало тренировки",
        "trainer_action": "Действие в тренажёре",
        "barcode_create": "Создание штрихкода",
        "barcode_download": "Скачивание штрихкода",
        "print": "Открытие печати",
        "download": "Скачивание файла",
        "copy": "Копирование",
        "cell_search": "Поиск похожих ячеек",
        "checklist_toggle": "Отметка в чек-листе",
        "salary_calculate": "Расчёт зарплаты",
    },
    "profile": {
        "open_photo": "Открытие меню аватара",
        "take_photo": "Открытие камеры",
        "select_photo": "Выбор фотографии",
    },
    "admin": {
        "preview": "Предпросмотр материала",
        "refresh": "Обновление списка",
        "admin_users": "Просмотр пользователей",
        "admin_logs": "Просмотр журнала",
        "admin_sessions": "Просмотр сессий",
        "admin_news": "Управление новостями",
        "admin_pages": "Просмотр материалов",
        "admin_settings": "Просмотр настроек",
        "admin_editor": "Открытие редактора",
        "view_user": "Просмотр пользователя",
        "view_session": "Просмотр сессии",
        "view_log": "Просмотр записи журнала",
    },
}
SERVER = {
    "auth": {
        "login": "Вход в аккаунт",
        "logout": "Выход из аккаунта",
        "access_denied": "Отказ в доступе",
    },
    "navigation": {"page_view": "Просмотр страницы"},
    "learning": {
        "lesson_complete": "Занятие пройдено",
        "quiz_result": "Сохранён результат теста",
        "progress_reset": "Сброшен прогресс",
        "progress_update": "Обновлён прогресс",
    },
    "tools": {
        "checklist": "Обновлён чек-лист",
        "certificate": "Обновлены данные сертификата",
        "salary": "Сохранены настройки расчёта",
        "trainer": "Сохранён результат тренировки",
        "barcode": "Сохранены настройки штрихкодов",
    },
    "profile": {
        "avatar_upload": "Обновлено фото профиля",
        "avatar_delete": "Удалено фото профиля",
        "theme": "Изменена тема",
        "announcements": "Обновлены уведомления",
    },
    "admin": {
        "user_create": "Создание пользователя",
        "name_change": "Изменено имя сотрудника",
        "password_change": "Смена пароля сотрудника",
        "user_enable": "Открыт доступ сотруднику",
        "user_disable": "Закрыт доступ сотруднику",
        "session_revoke": "Завершение сессии",
        "news_create": "Создан черновик новости",
        "news_publish": "Новость опубликована",
        "news_edit": "Новость изменена",
        "news_withdraw": "Новость снята с публикации",
        "news_delete": "Новость удалена",
        "page_edit": "Сохранён материал",
        "settings_edit": "Обновлены настройки сайта",
        "catalog_edit": "Обновлены данные сайта",
    },
}
CLIENT_ACTIONS = {code for group in CLIENT.values() for code in group}
ACTIONS = {
    code: title for group in (*SERVER.values(), *CLIENT.values()) for code, title in group.items()
}
CATEGORY = {
    code: name for mapping in (CLIENT, SERVER) for name, group in mapping.items() for code in group
}


class Interaction(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    account: int
    path: str = Field(max_length=180)
    action: str = Field(max_length=40)
    target: str = Field(
        default="",
        max_length=64,
        pattern=r"^(?:(?:module|question)-[1-9][0-9]{0,5}|page-[a-z0-9_-]+)?$",
    )


@router.post("/events")
def interaction(data: Interaction, user: Annotated[User, Depends(current_user)], db: DB):
    if data.account != user.id:
        raise HTTPException(409, "Аккаунт изменился. Обновите страницу.")
    if data.action not in CLIENT_ACTIONS or data.path not in page_paths:
        raise HTTPException(422, "Неизвестное действие или страница.")
    if (data.path == "/admin" or data.action in CLIENT["admin"]) and not user.is_admin:
        raise HTTPException(403, "Недостаточно прав.")
    if data.target.startswith("page-") and f"/pages/{data.target[5:]}.html" not in page_paths:
        raise HTTPException(422, "Неизвестный материал.")
    record(db, data.action, data.target, path=data.path, client=True)
    db.commit()
    return {"ok": True}


@router.get("/admin/logs", dependencies=[Depends(require_admin)])
def logs(
    db: DB,
    user_id: int | None = Query(None, ge=1, le=2**31 - 1),
    category: str | None = None,
    action: str | None = None,
    until: int | None = Query(None, ge=1, le=2**31 - 1),
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0, le=2**31 - 1),
):
    filters = []
    if until is not None:
        filters.append(Action.id <= until)
    if user_id is not None:
        filters.append(Action.user_id == user_id)
    if category is not None:
        if category not in CATEGORIES:
            raise HTTPException(422, "Неизвестная категория.")
        filters.append(
            Action.action.in_([code for code, group in CATEGORY.items() if group == category])
        )
    if action is not None:
        if action not in ACTIONS:
            raise HTTPException(422, "Неизвестное действие.")
        filters.append(Action.action == action)
    rows = db.execute(
        select(Action, User.login, User.name, User.is_admin, Avatar.version, LoginSession.device)
        .select_from(Action)
        .outerjoin(User, User.id == Action.user_id)
        .outerjoin(Avatar, Avatar.user_id == Action.user_id)
        .outerjoin(LoginSession, LoginSession.id == Action.session_id)
        .where(*filters)
        .order_by(Action.id.desc())
        .limit(limit + 1)
        .offset(offset)
    ).all()
    items = [
        {
            "id": entry.id,
            "at": entry.at.astimezone(UTC),
            "user_id": entry.user_id,
            "login": login or "Гость",
            "name": name,
            "is_admin": is_admin,
            "avatar_url": avatar_url(entry.user_id, version),
            "session_id": entry.session_id,
            "ip": entry.ip,
            "device": device,
            "category": CATEGORY.get(entry.action),
            "action": entry.action,
            "label": ACTIONS.get(entry.action, entry.action),
            "detail": entry.detail,
            "path": entry.path,
            "source": entry.source,
            "status": entry.status,
        }
        for entry, login, name, is_admin, version, device in rows[:limit]
    ]
    return {
        "has_more": len(rows) > limit,
        "items": items,
        "categories": CATEGORIES,
        "actions": ACTIONS,
        "action_categories": CATEGORY,
    }
