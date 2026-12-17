# Шахматные задачки

PWA с шахматными задачками в стиле chess.com Puzzles — для детей и взрослых, без рекламы, работает без интернета.

## Что есть

- 384 задачки из открытой базы Lichess (CC0). У каждой сохранён Lichess id (lichess.org/training/<id>), fen и ходы совпадают 1:1 с официальной базой и API Lichess.
- Все уровни открыты сразу:
  - **Задачки по рейтингу** — подбираются под личный рейтинг (как основной режим Puzzles на chess.com).
  - **Выбери сложность** (по рейтингу Lichess, по 56 задачек, смешанные темы): Самые лёгкие (527–799) · Лёгкие (828–1199) · Средние (1221–1599) · Сложные (1602–1985) · Самые сложные (2000–2538).
  - **Темы для начинающих**: Съешь фигуру (16) · Найди добычу (16) · Поставь шах (18) · Мат в 1 ход (18) · Вилка и связка (18) · Мат в 2 хода (18).
- Рейтинг задачек (старт 800): за первую попытку каждой задачки, по Эло против рейтинга задачки. Без ошибок, подсказок и показа решения — плюс, иначе минус.
- Доска повёрнута к стороне, которая ходит; вступительный ход соперника анимируется; ответы соперника делаются сами.
- Подсказка (сначала фигура, потом поле), решение после двух ошибок, «Дальше». Ошибки мягкие: ✘, ход откатывается.
- Звёзды (3/2/1), серия 🔥, звук.
- Аккаунт: регистрация по имени и паролю, прогресс (звёзды, серия, рейтинг, настройки) хранится на сервере и синхронизируется между устройствами. Без входа всё работает в гостевом режиме (localStorage); при входе гостевой прогресс сливается с аккаунтом.
- Настройки ⚙️ (как «Доска и фигуры» на chess.com): 7 цветов доски с живым предпросмотром, 8 наборов фигур, координаты на доске, звук и набор звуков. Выбор применяется сразу, хранится у гостя в localStorage и синхронизируется с аккаунтом.
- Офлайн: service worker `sw.js` (запросы /api/ не кэшируются; несохранённое отправляется, когда появится интернет).

## Устройство

- Статика: `index.html`, `app.js`, `style.css`, `puzzles.js`, `chess.min.js`, `themes.js`, `progress-merge.js`.
- `progress-merge.js` — общая логика прогресса (нормализация, слияние, рейтинг) для браузера и сервера.
- `themes.js` — реестр тем: цвета доски/подсветок (CSS-переменные) и наборы фигур (`pieces/<набор>/wK.svg` …). Путь к фигуре строится только через `Themes.pieceUrl()`. Сейчас тема `default` и набор `cburnett`; выбор хранится в `progress.settings.theme / pieceSet` и синхронизируется с аккаунтом.
- API (Vercel Functions, Node): `api/auth.js` (POST signup/login), `api/progress.js` (GET/PUT), общий код в `api/_lib.js`.
  - Хранилище: приватный Vercel Blob store `chess-kids-progress` (fra1), один JSON на пользователя (`users/<sha256(имя)>.json`), запись с проверкой ETag.
  - Пароли: scrypt (N=16384) с солью; сессия — подписанный HMAC-SHA256 токен (180 дней), секрет в переменной окружения `SESSION_SECRET`. После 8 неверных паролей вход блокируется на 5 минут.
  - Переменные окружения (в репозитории их нет): `BLOB_READ_WRITE_TOKEN`, `SESSION_SECRET`.

## Запуск

Сборки нет. Деплой — Vercel (push в main). Локально статика открывается через любой сервер (`python3 -m http.server`), аккаунты — через `vercel dev`.

## Оформление: доска и фигуры

Темы доски (themes.js): Карамель (исходная), Зелёная (как на chess.com), Коричневая, Синяя, Серая, Фиолетовая, Розовая.

Наборы фигур из репозитория Lichess [lichess-org/lila](https://github.com/lichess-org/lila/tree/master/public/piece), лицензии по [COPYING.md](https://github.com/lichess-org/lila/blob/master/COPYING.md):

| Набор в приложении | Папка | Автор | Лицензия |
|---|---|---|---|
| Классика | cburnett | [Colin M. Burnett](https://en.wikipedia.org/wiki/User:Cburnett) | GPL-2.0+ |
| Мерида | merida | Armando Hernandez Marroquin | GPL-2.0+ |
| Chessnut | chessnut | [Alexis Luengas](https://github.com/LexLuengas) | Apache-2.0 |
| Фэнтези | fantasy | [Maurizio Monge](https://github.com/maurimo/chess-art) | MIT |
| Мягкие | rhosgfx | [RhosGFX](https://rhosgfx.itch.io/) | CC0-1.0 |
| Кругляши | kiwen-suwi | [neverRare](https://github.com/neverRare) | CC BY 4.0 |
| Малыши | totoy | Kosal Sen | CC BY 4.0 |
| Объёмные | pseudo3d | собственный набор приложения (нарисован с нуля, псевдо-3D) | CC0-1.0 |

Файлы SVG не изменялись. Наборы с лицензией CC BY-NC-SA (некоммерческие) не использовались.

## Звуки

Системные сигналы WebAudio заменены настоящими шахматными звуками из Lichess ([lichess-org/lila](https://github.com/lichess-org/lila/tree/master/public/sound), `public/sound/<набор>`). Файлы mp3 без изменений: Move, Capture, Check, Checkmate, Error (неверный ход), Confirmation (подсказка), Victory (задачка решена).

| Набор в приложении | Папка | Автор | Лицензия |
|---|---|---|---|
| Стандарт | standard | авторы lila | AGPL-3.0+ (лицензия lila по умолчанию) |
| Пианино | piano | [Enigmahack](https://github.com/Enigmahack) | AGPL-3.0+ |
| 8 бит | nes | [Enigmahack](https://github.com/Enigmahack) | AGPL-3.0+ |
| Эффекты | sfx | [Enigmahack](https://github.com/Enigmahack) | AGPL-3.0+ |

Набор lisp (CC BY-NC-SA) не использовался. Звуки chess.com не использовались.
