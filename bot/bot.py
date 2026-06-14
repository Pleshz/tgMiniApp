"""Телеграм-бот для приёма заявок из Mini App.

Поток:
  /start  ->  бот показывает кнопку, открывающую Mini App
  юзер заполняет форму  ->  Telegram.WebApp.sendData(...)  ->  прилетает сюда
  бот шлёт заявку владельцу (OWNER_ID) и просит прислать методичку файлом.

Без базы данных: заявки "живут" как сообщения владельцу.
"""

import asyncio
import json
import logging
import os

from aiogram import Bot, Dispatcher, F
from aiogram.client.default import DefaultBotProperties
from aiogram.enums import ParseMode
from aiogram.filters import CommandStart
from aiogram.types import (
    KeyboardButton,
    Message,
    ReplyKeyboardMarkup,
    WebAppInfo,
)
from dotenv import load_dotenv

load_dotenv()

BOT_TOKEN = os.getenv("BOT_TOKEN")
WEBAPP_URL = os.getenv("WEBAPP_URL")
OWNER_ID = int(os.getenv("OWNER_ID", "0"))

logging.basicConfig(level=logging.INFO)

dp = Dispatcher()


def escape(text: str) -> str:
    return (
        str(text)
        .replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
    )


def main_keyboard() -> ReplyKeyboardMarkup:
    # ВАЖНО: sendData() работает только при запуске Mini App через
    # кнопку обычной (reply) клавиатуры — именно так и открываем.
    return ReplyKeyboardMarkup(
        keyboard=[
            [KeyboardButton(text="📚 Каталог работ", web_app=WebAppInfo(url=WEBAPP_URL))]
        ],
        resize_keyboard=True,
    )


def who(user) -> str:
    name = escape(user.full_name)
    if user.username:
        return f'{name} (@{user.username})'
    return f'<a href="tg://user?id={user.id}">{name}</a> (id {user.id})'


@dp.message(CommandStart())
async def start(message: Message) -> None:
    await message.answer(
        "Привет! 👋\n\n"
        "Здесь можно оставить заявку на практическую или курсовую работу — "
        "индивидуально, с коммитами на твой GitHub.\n\n"
        "Нажми кнопку ниже, выбери дисциплину и работу, заполни детали — "
        "и я свяжусь с тобой.",
        reply_markup=main_keyboard(),
    )


@dp.message(F.web_app_data)
async def on_web_app_data(message: Message) -> None:
    try:
        data = json.loads(message.web_app_data.data)
    except json.JSONDecodeError:
        await message.answer("Не удалось прочитать заявку 😕 Попробуй ещё раз.")
        return

    await message.answer(
        "Спасибо за заявку! 🙏\n\n"
        "В ближайшее время я свяжусь с тобой для выполнения заказа."
    )

    if OWNER_ID:
        await message.bot.send_message(OWNER_ID, format_order(data, message.from_user))


def format_order(data: dict, user) -> str:
    items = data.get("items", [])
    disciplines = sorted({it.get("discipline", "") for it in items if it.get("discipline")})

    lines = ["🆕 <b>Новая заявка</b>", ""]
    if disciplines:
        lines.append("📘 " + "; ".join(escape(d) for d in disciplines))
        lines.append("")

    lines.append(f"<b>Позиции ({data.get('count', len(items))}):</b>")
    for it in items:
        lines.append(f"• {escape(it.get('practice', '?'))} — {it.get('price', 0)} ₽")
    lines.append("")

    lines.append(f"Сумма: {data.get('subtotal', 0)} ₽")
    if data.get("discountPercent"):
        lines.append(f"Скидка: {data['discountPercent']}%")
    if data.get("promo"):
        lines.append(f"Промокод: {escape(data['promo'])}")
    lines.append(f"<b>Итого: {data.get('total', 0)} ₽</b>")
    lines.append("")
    lines.append(f"👤 <b>От:</b> {who(user)}")
    return "\n".join(lines)


@dp.message(F.document | F.photo)
async def forward_attachment(message: Message) -> None:
    """Пересылаем владельцу методички/файлы от студентов."""
    if not OWNER_ID or message.from_user.id == OWNER_ID:
        return
    await message.bot.send_message(OWNER_ID, f"📎 Вложение от {who(message.from_user)}:")
    await message.forward(OWNER_ID)
    await message.answer("Получил, передал ✅")


async def main() -> None:
    if not BOT_TOKEN or not WEBAPP_URL:
        raise SystemExit(
            "Заполни BOT_TOKEN и WEBAPP_URL в файле .env (см. .env.example)."
        )
    bot = Bot(BOT_TOKEN, default=DefaultBotProperties(parse_mode=ParseMode.HTML))
    logging.info("Бот запущен")
    await dp.start_polling(bot)


if __name__ == "__main__":
    asyncio.run(main())
