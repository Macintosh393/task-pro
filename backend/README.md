# Backend

Backend API побудований на NestJS і запускається на Node.js 24 LTS (у `package.json` зафіксовано `24.22.1`).

## Структура

```text
backend/
├── src/
│   ├── main.ts              # точка входу: створює застосунок і встановлює префікс /api
│   ├── app.module.ts        # кореневий модуль, підключає конфігурацію та компоненти App
│   ├── app.controller.ts    # HTTP-маршрути, зокрема GET /health
│   └── app.service.ts       # сервісний шар для логіки застосунку
├── test/                    # інтеграційні тести
├── .env.example             # приклад змінних середовища
└── package.json             # залежності та команди проєкту
```

### Основні компоненти

- **AppModule** — кореневий модуль NestJS, який об'єднує контролери та провайдери застосунку.
- **ConfigModule** з `@nestjs/config` — підключений у `AppModule` як глобальний модуль; завантажує змінні з `.env`. Перевіряє обов'язкові змінні середовища під час запуску.
- **AppController** — приймає HTTP-запити та визначає маршрути.
- **AppService** — місце для бізнес-логіки, яку використовують контролери.

## Налаштування та запуск

Потрібен Node.js `24.22.1` та npm. У директорії `backend` виконайте:

```bash
npm ci
```

Створіть локальний `.env` на основі `.env.example`:

```bash
cp .env.example .env
```

Задайте підключення `POSTGRES_*`, `NODE_ENV`, `JWT_SECRET`, `ACCESS_TOKEN_TTL_MINUTES` і `REFRESH_TOKEN_TTL_DAYS`. Локальний frontend очікує backend на `PORT=3000`.

Якщо `PORT` не задано, застосунок використовує порт `3000`.

## Локальна база даних

Для локального PostgreSQL потрібні Docker Compose та файл `.env`. Створіть його на основі `.env.example`; значення в прикладі призначені лише для локальної розробки.

З директорії `backend` запустіть базу:

```bash
docker compose up -d
```

Перевірити стан:

```bash
docker compose ps
```

Зупинити базу, зберігши дані:

```bash
docker compose down
```

Дані зберігаються локально у директорії `backend/taskpro-pgdata`, змонтованій у контейнер як `/var/lib/postgresql`, і залишаються після зупинки та повторного запуску контейнера.

## Міграції бази даних

Перед роботою з міграціями запустіть PostgreSQL і перевірте налаштування підключення у `.env`. Файл `src/data-source.ts` завантажує ці змінні та використовує скомпільовані міграції з `dist/migrations/*.js`. Команди міграцій спочатку запускають build.

Згенерувати міграцію після змін у сутностях:

```bash
npm run migration:generate -- src/migrations/InitialSchema
```

Замініть `InitialSchema` на короткий опис змін. Створену міграцію перевірте та зафіксуйте у системі контролю версій.

Застосувати непройдені міграції:

```bash
npm run migration:run
```

Скасувати останню застосовану міграцію:

```bash
npm run migration:revert
```

Запуск у режимі розробки:

```bash
npm run start:dev
```

Після запуску `GET http://localhost:3000/api/health` повертає HTTP 204 без тіла.

Невідомі API-маршрути повертають HTTP 404.

## Автентифікація

`POST /api/auth/register` приймає `name`, `email` і `password`. Поле `name` зберігається як `username` у спільній сутності User. Реєстрація повертає HTTP 201 і одразу створює сесію. `POST /api/auth/login` приймає `email` і `password` та повертає HTTP 200. Обидва маршрути видають однакову відповідь користувача без password hash і HttpOnly cookies `accessToken` та `refreshToken`.

`GET /api/users/me` потребує access token. `POST /api/auth/refresh` оновлює cookies, а `POST /api/auth/logout` відкликає refresh token і очищає обидві cookies. У production cookies мають прапорець Secure.

Для локальної перевірки після міграцій запустіть `npm test` та `npm run test:e2e`. E2E-команда використовує підключення до PostgreSQL з `.env`.

## Дошки

Усі маршрути потребують access token (cookie `accessToken` або `Authorization: Bearer`); власник дошки визначається лише з поточної сесії.

- `POST /api/boards` приймає `title` (обов’язковий, після trim 1–255 символів), `icon` та `background`. Повертає HTTP 201 з дошкою.
- `GET /api/boards` повертає лише власні дошки від найстаріших до найновіших (`createdAt`, далі `id`); порожній список — `[]`.
- `GET /api/boards/:id` повертає власну дошку. Чужий або неіснуючий `id` дає однакову відповідь HTTP 404 `Board not found`; `id`, що не є UUID, — HTTP 400.
- `PATCH /api/boards/:id` змінює `title`, `icon` і `background` власної дошки (усі поля необов’язкові; надіслані перевіряються так само, як при створенні, `null` — HTTP 400). Неприслані поля не змінюються; порожнє тіло повертає дошку без змін. Повертає HTTP 200 з оновленою дошкою; порядок у списку не змінюється. Чужий або неіснуючий `id` — HTTP 404 `Board not found`, `id`, що не є UUID, — HTTP 400.
- `DELETE /api/boards/:id` видаляє власну дошку разом з усіма її колонками (і картками колонок) — HTTP 204 без тіла. Каскад виконує БД через `ON DELETE CASCADE` (`FK_columns_boardId_boards`, далі FK карток на колонки). Решта дошок зберігає порядок. Повторне видалення, чужий або неіснуючий `id` — HTTP 404 `Board not found`; `id`, що не є UUID, — HTTP 400.

Відповідь: `{ id, title, icon, background, createdAt, updatedAt }` (у БД — колонки `iconId` та `backgroundId`).

Допустимі `icon`: `project` (типово), `star`, `loading`, `puzzle`, `container`, `lightning`, `colors`, `hexagon`. Допустимі `background`: `none` (типово) та `bg-01` … `bg-15`. Список зберігається в `src/boards/board-options.ts`; ідентифікатори фонів потрібно узгодити з FE #37. Додаткові поля в тілі (наприклад `userId`) відхиляються з HTTP 400.

## Колонки

Маршрути вкладені в дошку й доступні лише її власнику. Без access token — HTTP 401; чужа або неіснуюча дошка дає однакову відповідь HTTP 404 `Board not found`; `boardId`, що не є UUID, — HTTP 400.

- `POST /api/boards/:boardId/columns` приймає лише `title` (обов’язковий, після trim 1–255 символів) і додає колонку в кінець дошки. Повертає HTTP 201 з колонкою. Поля `boardId`, `position` тощо в тілі відхиляються з HTTP 400.
- `DELETE /api/boards/:boardId/columns/:columnId` видаляє колонку разом з її картками й повертає HTTP 204 без тіла. Колонка, якої немає на цій дошці (уже видалена або належить іншій дошці того самого користувача), — HTTP 404 `Column not found`; `columnId`, що не є UUID, — HTTP 400. Спершу перевіряється власник дошки, потім один `DELETE … WHERE id AND boardId`. Картки видаляє БД: FK `FK_cards_columnId_columns` має `ON DELETE CASCADE` (міграція карток #43). Інші колонки зберігають свої `position` — пропуск не змінює порядку, а нова колонка все одно отримує `max(position) + 1`.
- `GET /api/boards/:boardId/columns` повертає колонки дошки за `position` від першої до останньої; для дошки без колонок — `[]`.
- `PATCH /api/boards/:boardId/columns/:columnId` перейменовує колонку: тіло — лише `title` з тими самими правилами, що й під час створення. Повертає HTTP 200 з оновленою колонкою; `position` і `boardId` не змінюються. Колонка, якої немає на цій дошці (зокрема колонка іншої дошки того самого користувача), — HTTP 404 `Column not found`; `columnId`, що не є UUID, — HTTP 400. Спершу перевіряється власник дошки, потім один `UPDATE … WHERE id AND boardId … RETURNING *` — без транзакції: власник дошки не змінюється, а видалена тим часом дошка забирає колонки каскадно, тож `UPDATE` нічого не знайде й відповість 404.

Відповідь: `{ id, boardId, title, position, createdAt, updatedAt }`; `boardId` завжди у нижньому регістрі, навіть якщо шлях містив UUID у верхньому. `position` починається з 0 і унікальна в межах дошки (`UQ_columns_board_position`, deferrable — для майбутнього перевпорядкування). Нова колонка отримує `max(position) + 1`, обчислене в самому `INSERT`. Створення виконується в транзакції `READ COMMITTED` і блокує рядок дошки (`FOR NO KEY UPDATE`), тож паралельні запити не отримують однакову позицію: рівень ізоляції задано явно, бо під `REPEATABLE READ` `INSERT` бачив би знімок, зроблений до отримання блокування. Перевірку власника виконує `BoardsService.findOneOwnedOrFail`, спільний для дошок і колонок. Після видалення колонки (#42) у позиціях можуть бути пропуски — порядок від цього не змінюється. Видалення дошки каскадно видаляє її колонки.

## Команди

| Команда              | Призначення                                       |
| -------------------- | ------------------------------------------------- |
| `npm run start`      | Запустити застосунок                              |
| `npm run start:dev`  | Запустити застосунок із відстеженням змін         |
| `npm run build`      | Зібрати застосунок                                |
| `npm run start:prod` | Запустити зібраний застосунок                     |
| `npm run lint`       | Перевірити TypeScript-файли через ESLint без змін |
| `npm run lint:fix`   | Автоматично виправити lint-помилки ESLint         |
| `npm run format`     | Форматувати TypeScript-файли через Prettier       |
| `npm test`           | Запустити unit-тести                              |
| `npm run test:cov`   | Запустити тести та сформувати звіт покриття       |
