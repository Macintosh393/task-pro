# Розгортання Dev у sandbox

## План реалізації

1. Зібрати React frontend і Nest API на Node 24.22.1. Віддавати SPA через Nest, зберегти API 404 та перевірити готовий образ.
2. Запустити PostgreSQL 18 і застосунок на одному EC2 через Compose. Залишити базу в приватній мережі Docker та зберігати її volume між релізами.
3. Завантажувати архів релізу з GitHub Actions у S3 за SHA коміту. Використовувати GitHub OIDC та SSM для deployment на визначений EC2.
4. Застосовувати міграції перед заміною застосунку. Перевірити health, автентифікацію та збереження даних після наступного deployment.
5. Додати watchdog з обмеженням частоти рестартів. Повторні HTTP-помилки перезапускають лише застосунок.

## Межі

Workflow деплоїть push у `feat/aws-sandbox-dev`. Він не деплоїть `main`, Stage або Prod. Джерелом релізу є коміт, відправлений на GitHub. AWS sandbox завершується незалежно від workflow та видаляє свої ресурси й дані.

Застосунок працює з `NODE_ENV=production`. Ця гілка явно вмикає `SANDBOX_ALLOW_HTTP=true` для тимчасового доступу через публічну HTTP-адресу EC2. Cookies зберігають HttpOnly та SameSite Strict, але в цьому sandbox не мають Secure. Використовуйте лише тестові облікові дані. Без прапорця production cookies залишаються Secure.

## Передумови

На EC2 потрібні Docker із Compose, AWS CLI, Bash, curl, flock і SSM Agent. Instance profile дозволяє читати deployment bucket. Роль GitHub OIDC дозволяє завантажувати релізи та викликати SSM на цьому сервері.

Створіть GitHub repository variables `AWS_REGION`, `AWS_ROLE_ARN`, `AWS_INSTANCE_ID` та `AWS_DEPLOY_BUCKET`. Обмежте OIDC trust значенням `repo:Macintosh393@148985898/task-pro@1407543598:ref:refs/heads/feat/aws-sandbox-dev`.

На сервері потрібен `/opt/taskpro/.env`, власник root, права 0600:

```dotenv
POSTGRES_USER=taskpro
POSTGRES_PASSWORD=<generated-password>
POSTGRES_ADMIN_PASSWORD=<independent-generated-password>
POSTGRES_DB=taskpro
JWT_SECRET=<generated-secret>
ACCESS_TOKEN_TTL_MINUTES=15
REFRESH_TOKEN_TTL_DAYS=1
```

Не додавайте цей файл у Git або архіви релізів. Deployment повторно використовує його для кожного релізу.

## Повторне створення середовища

Отримайте credentials нового AWS sandbox та експортуйте `AWS_ACCESS_KEY_ID` і `AWS_SECRET_ACCESS_KEY` у середовище процесу. Перевірте account ID перед створенням ресурсів:

```bash
aws sts get-caller-identity --query Account --output text
python3 deploy/provision-sandbox.py --account-id <confirmed-sandbox-account-id> --apply --output /tmp/taskpro-sandbox-resources.json
```

За результатом provisioning оновіть чотири repository variables. Перед push deployment-гілки дочекайтеся SSM Agent та `/opt/taskpro/bootstrap-complete` на EC2. Provisioner потребує дозволів sandbox на IAM, EC2, S3 та SSM. Якщо політика sandbox відхиляє операцію, не підміняйте credentials доступом до особистого AWS-акаунта.

Після завершення sandbox створіть новий, виконайте provisioning і оновіть repository variables. Попередні OIDC role та EC2 instance більше не підходять.

## Deployment

GitHub збирає `taskpro:<commit-sha>`, зберігає стиснений Docker-образ і пакує його разом із Compose та скриптами. Архів потрапляє в `releases/<commit-sha>/release.tar.gz`. SSM завантажує архів та перевіряє SHA256 перед розпакуванням. Скрипт перевіряє SHA, бере блокування сервера, завантажує образ, чекає готовності бази, застосовує міграції та замінює застосунок. Workflow завершується помилкою, якщо SSM або перевірка health неуспішні.

Перед міграціями наступних релізів створюється локальний pg_dump backup. Ці копії зникають разом із sandbox. Міграції не відкочуються автоматично. Якщо deployment застосунку неуспішний, перевірте SSM output та container logs перед вибором сумісного попереднього образу. Попередні директорії релізів та образи залишаються доступними. Не використовуйте `docker compose down --volumes` для повторного deployment.

Nest віддає frontend і `/api` на порту 3000 контейнера, який відкритий як порт 80 сервера. PostgreSQL не має host port. Адміністратор для початкового налаштування бази відокремлений від application role без superuser, створення ролей чи баз. Frontend використовує відносний `/api`. Production CORS вимкнений, оскільки frontend та API мають спільний origin.

## Перевірка

Відкрийте публічну адресу EC2, зареєструйте тестовий акаунт, перезавантажте сторінку та перевірте збереження сесії. `/api/health` має повертати 204, а `/api/not-found` має повертати API 404 замість HTML. Після наступного push перевірте SHA у workflow summary та вхід у той самий акаунт.

Поточний health endpoint перевіряє процес API, а не базу. Watchdog перезапускає застосунок після трьох послідовних connection failures або HTTP 5xx, якщо контейнер працює та має стан unhealthy. Ліміт становить три рестарти за годину з інтервалом щонайменше п'ять хвилин. Watchdog пропускає зупинені вручну контейнери та HTTP 4xx. Docker окремо перезапускає контейнери, процес яких несподівано завершився. Відмова PostgreSQL потребує перевірки причини.

Команди для сервера:

```bash
sudo docker compose --project-name taskpro --env-file /opt/taskpro/.env --env-file /opt/taskpro/current/release.env -f /opt/taskpro/current/compose.yml ps
sudo docker compose --project-name taskpro --env-file /opt/taskpro/.env --env-file /opt/taskpro/current/release.env -f /opt/taskpro/current/compose.yml logs --tail=100
sudo systemctl status taskpro-watchdog.timer
```
