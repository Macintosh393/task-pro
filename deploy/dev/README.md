# Dev на EC2

Архітектуру, причини вибору та обмеження Dev описано в [ADR-003](../../frontend/docs/adr/003-aws-dev-single-ec2.md). Цей документ містить операційні кроки.

Оновлення гілки `development` через push або merge запускає `.github/workflows/deploy-dev.yml`. Feature branches не запускають Dev deployment. Workflow збирає frontend і backend у Docker image на GitHub runner, завантажує архів до приватного S3 bucket і викликає SSM document `TaskProDevDeploy`.

Workflow містить ARN CI role і ID Dev instance. Це ідентифікатори ресурсів, не секрети. OIDC trust дозволяє тільки `repo:Macintosh393@148985898/task-pro@1407543598:ref:refs/heads/development`. CI role потребує запису лише в `dev/releases/`, запуску лише погодженого SSM document на одному Dev instance та читання результату команди. AWS credentials у репозиторії немає. Після відтворення EC2 треба оновити ID у workflow та resource ARN у CI policy.

Основна адреса Dev: https://dev.task-pro.click. Домен `task-pro.click` зареєстрований у Namecheap; DNS record `A` для host `dev` має вказувати на поточну публічну IPv4 EC2. Apex домену та Stage не використовуються цим deployment.

На сервері Docker Compose запускає PostgreSQL 18, застосунок і Caddy 2.11.9. Публічні порти лише 80 та 443. API на host доступний через `127.0.0.1:3000`; PostgreSQL не публікує порт. Caddy автоматично отримує та поновлює довірений certificate для `dev.task-pro.click`, перенаправляє HTTP на HTTPS. IP endpoint лишається запасним із власним short-lived Let's Encrypt certificate. Сертифікати і БД мають окремі persistent volumes. Login cookies залишаються `Secure`.

Bootstrap створює `/opt/taskpro/.env` з правами `0600` і такими значеннями:

- `PUBLIC_IP`, поточна публічна IPv4 EC2.
- `POSTGRES_USER=taskpro`, `POSTGRES_DB=taskpro`.
- Окремі випадкові `POSTGRES_PASSWORD`, `POSTGRES_ADMIN_PASSWORD`, `JWT_SECRET`.
- `ACCESS_TOKEN_TTL_MINUTES=15`, `REFRESH_TOKEN_TTL_DAYS=1`.

Пошта для Need help необов'язкова. Щоб увімкнути її, додайте в цей файл вручну `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM` і `SUPPORT_EMAIL` ([опис змінних](../../backend/README.md#need-help)); значення з `$` або пробілами беріть в одинарні лапки. Без `SMTP_HOST` застосунок працює, а форма показує помилку надсилання.

Сховище аватарів (Cloudinary) також необов'язкове. Щоб увімкнути його, додайте в цей файл вручну `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY` і `CLOUDINARY_API_SECRET` ([опис змінних](../../backend/README.md#аватар-профілю)); значення з `$` або пробілами беріть в одинарні лапки. Без усіх трьох застосунок працює, а завантаження аватара відповідає помилкою 503. Часткове налаштування зупиняє застосунок на старті.

SSM document приймає `CommitSha` і `ReleaseChecksum`, перевіряє їхній формат і викликає встановлений bootstrap launcher. Launcher завантажує архів тільки з фіксованого bucket/prefix, звіряє SHA-256, розпаковує в `/opt/taskpro/releases/<CommitSha>` і викликає `deploy.sh`.

Deploy виконує міграції, чекає здорового API і запускає proxy. Перед наступною міграцією зберігається один локальний dump `/opt/taskpro/backups/before-deploy.sql.gz`; він не захищає від втрати EC2 disk. Після успішного deploy попередні release directories і невикористані TaskPro images видаляються для економії місця. Автоматичного rollback міграцій немає. Невдалий deploy також прибирає завантажені архіви та невикористаний image цього commit; останні логи app зберігаються в `/opt/taskpro/last-deploy-failure.log`. Невеликі конфігураційні файли лишаються, бо контейнери можуть мати bind mounts на них.

Systemd timer перевіряє API щохвилини. Після трьох послідовних перевірок з unhealthy container і HTTP 5xx або недоступністю він перезапускає app. Між перезапусками щонайменше п'ять хвилин, максимум три за годину. Окрема помилка користувацького API-запиту не перезапускає сервер.

Перевірка після deployment:

```sh
curl --fail --show-error https://dev.task-pro.click/api/health
curl --fail --show-error https://PUBLIC_IP/api/health
```

Обидва endpoints мають повертати HTTP 204 з довіреним TLS certificate. Workflow перевіряє їх після deployment. До першого deployment домену DNS має вказувати на EC2, щоб ACME validation дійшла до Caddy. У браузері перевірити реєстрацію, login, `/home` та logout. Склад release визначає commit гілки `development`, з якого запущено workflow.

Після stop/start EC2 публічна IP може змінитися. Boot services оновлюють `PUBLIC_IP` і відтворюють proxy для IP endpoint. DNS автоматично не оновлюється: у Namecheap потрібно вручну змінити `A` record `dev` на нову IPv4 та дочекатися поширення запису. Не додавати `AAAA`, поки сервер не має налаштованого публічного IPv6. Доменний URL лишається тим самим; до оновлення DNS можна користуватися новим IP endpoint. DDNS credentials та Elastic IP не використовуються. Reboot без stop/start зазвичай зберігає IP. Видалення EC2 з root disk знищує дані БД і локальний dump.
