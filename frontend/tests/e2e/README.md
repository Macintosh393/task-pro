# E2E проти розгорнутого TaskPro

Playwright відкриває справжній застосунок за URL середовища. Тести звертаються до його API та бази даних без mocks. Runner не піднімає застосунок і не виконує міграцій.

## Передумови

Node.js версії з `frontend/.nvmrc`, `npm ci` у frontend та браузери Playwright:

```sh
npx playwright install chromium webkit
```

Для кожного середовища потрібні два окремі тестові користувачі. Перед запуском передайте через environment:

- `E2E_ENV`: `dev`, `stage` або `prod`.
- `TASKPRO_DEV_URL`, `TASKPRO_STAGE_URL` або `TASKPRO_PROD_URL`: HTTPS origin вибраного середовища без path/query. Для dev за замовчуванням використовується `https://dev.task-pro.click`. Runner сам передає `E2E_BASE_URL` у Playwright.
- `E2E_EMAIL`, `E2E_PASSWORD`: основний тестовий користувач.
- `E2E_OTHER_EMAIL`, `E2E_OTHER_PASSWORD`: інший користувач для перевірки ізоляції.

Зберігайте CI credentials у GitHub secrets. Не записуйте паролі в командні аргументи, Git, screenshots чи звіти. Ці користувачі повинні бути призначені тільки для автоматизованих перевірок, без особистих даних.

## Запуск

З директорії frontend, після налаштування змінних:

```sh
npm run test:e2e
npm run test:e2e -- --grep @smoke
npm run test:e2e -- --project=mobile-chromium
npm run test:e2e -- --project=mobile-webkit
```

Основний project `desktop-chromium` використовує 1440×900. Мобільні projects виконують тільки `@mobile`: Pixel 7 у Chromium та iPhone 13 у WebKit. Це емуляція, не фізичні пристрої. Один worker обмежує одночасні зміни тестових даних. Повторно успішні тести в CI відображаються як flaky.

## GitHub Actions

Workflow `E2E` запускається вручну через `workflow_dispatch`. У GitHub відкрийте Actions → E2E → Run workflow, виберіть `environment` та `browsers`. `desktop` запускає Chromium, `all` додає обидва mobile projects. Для звичайного запуску з UI документація GitHub вимагає workflow у default branch. Наявність кнопки для поточної feature-гілки не перевірялася.

Після першої реєстрації workflow перевірений API dispatch працює і для `feat/e2e-automation` до merge. З авторизованого GitHub CLI можна запустити:

```sh
gh-axi workflow run 461190899 --ref feat/e2e-automation --field environment=dev --field browsers=desktop
```

ID належить workflow E2E у цьому репозиторії. Команду виконуйте з його checkout. Для іншої гілки явно змініть `--ref`; цільова гілка повинна містити workflow та тести. Це API-шлях, окремий від кнопки Run workflow.

У Settings → Secrets and variables → Actions налаштуйте repository secrets:

| Середовище | Основний користувач                     | Інший користувач                                    |
| ---------- | --------------------------------------- | --------------------------------------------------- |
| dev        | `DEV_E2E_EMAIL`, `DEV_E2E_PASSWORD`     | `DEV_E2E_OTHER_EMAIL`, `DEV_E2E_OTHER_PASSWORD`     |
| stage      | `STAGE_E2E_EMAIL`, `STAGE_E2E_PASSWORD` | `STAGE_E2E_OTHER_EMAIL`, `STAGE_E2E_OTHER_PASSWORD` |
| prod       | `PROD_E2E_EMAIL`, `PROD_E2E_PASSWORD`   | `PROD_E2E_OTHER_EMAIL`, `PROD_E2E_OTHER_PASSWORD`   |

Repository variables: `TASKPRO_DEV_URL`, `TASKPRO_STAGE_URL`, `TASKPRO_PROD_URL`. Для stage/prod URL обов'язковий. Workflow вибирає secrets відповідного середовища й передає їх як `E2E_EMAIL`, `E2E_PASSWORD`, `E2E_OTHER_EMAIL`, `E2E_OTHER_PASSWORD`. Credentials іншого середовища не використовуються як fallback.

Запуски одного середовища серіалізовані, щоб не переривати teardown. Workflow не деплоїть застосунок. У звіті SHA стосується тестового коду, а не гарантованої версії віддаленого deployment.

## Дані й очищення

Кожен тест створює власні дошки з префіксом `e2e-` та UUID. Fixture зберігає отримані ID і у teardown видаляє лише ці дошки через API поточного користувача. Колонки й картки видаляються каскадно. Немає очищення за списком усіх дошок, префіксом чи прямими SQL-командами.

Після примусового завершення процесу teardown може не виконатися. Залишкові дошки слід перевірити за доказами конкретного запуску та прибрати вручну. Тести не видаляють існуючих користувачів.

Сценарій `@registration` створює одноразового користувача через UI. Він виключений зі звичайних прогонів, оскільки API не має видалення акаунта. Його окремий запуск потребує свідомого рішення залишити синтетичний акаунт у цьому середовищі:

```sh
E2E_ALLOW_REGISTRATION=1 npm run test:e2e -- --grep @registration
```

Тестовий акаунт після цього запуску залишиться. Звичайний прогін його не видаляє.

## Покриття

- Login/logout та захист workspace.
- Створення дошки й колонки з повторним читанням після reload.
- Створення картки з title, description, priority та deadline.
- Перечитування картки через API і в новому browser context.
- Видалення картки та перевірка її відсутності на сервері.
- Валідація порожньої форми.
- Фільтр пріоритету та порожній результат.
- Заборона іншому користувачу читати, створювати й видаляти чужі картки.

Редагування та переміщення картки додаватимуться після появи цих можливостей у цільовому deployment. Перевірки припускають API/UI контракт інтегрованої гілки development. Якщо середовище має старішу версію, падіння не означає нестабільність тесту.

## Звіт

Runner генерує Allure single-file HTML і після невдалого тесту. У GitHub Actions відкрийте run, завантажте report artifact, розпакуйте та відкрийте HTML у браузері. Звіт містить кроки та, для невдалих UI-сценаріїв, screenshot і відео. Auth-тести не записують ці докази, щоб не зберігати введені credentials.

Raw Playwright traces у CI вимкнені, оскільки можуть містити session cookies. Для приватної локальної діагностики можна явно увімкнути trace:

```sh
E2E_PRIVATE_TRACE=1 npm run test:e2e -- --grep "creates a card"
```

Auth-сценарії все одно не записують trace. Trace може містити session cookies, тому отриманий локальний Allure-звіт теж приватний. Не публікуйте його або trace без перевірки вмісту. У CI прапорець не вмикає trace. Allure не змінює failed exit status тестів. Збереження звіту не означає успішний результат.

## Allure у GitHub Pages

Після ввімкнення Pages власником кожен E2E-прогін публікуватиме готовий звіт за адресою https://macintosh393.github.io/task-pro/. На момент підготовки workflow сайт ще не опублікований. Сайт містить останній опублікований запуск, незалежно від вибраного середовища. Середовище, commit тестів і посилання на Actions run показані у звіті. Історію попередніх звітів зберігають Actions artifacts протягом 7 днів.

Звіт із невдалими тестами теж публікується, але test job та весь workflow залишаються failed. Якщо запуск не створив безпечний звіт, наприклад через відсутні credentials чи спрацювання scanner, сайт зберігає попередній вміст. Публікується лише `allure-report`, без raw results, приватних traces та environment-файлів.

Власник репозиторію один раз вмикає Settings → Pages → Build and deployment → Source → GitHub Actions. Deployment використовує environment `github-pages`. Якщо його deployment branch policy обмежує гілки, власник має дозволити гілку, з якої запускається E2E. Для поточної реалізації це `feat/e2e-automation`, після інтеграції треба узгодити політику з робочою гілкою. Workflow не обходить ці правила й не змінює їх.

Якщо тести пройшли, а job `publish_report` впав через налаштування Pages, після виправлення власником можна виконати Re-run failed jobs. Це повторює публікацію наявного Pages artifact без повторного запуску тестів, доки artifact доступний. Кілька публікацій виконуються послідовно. Сайт загальнодоступний.
