---
status: proposed
date: 2026-11-29
decision-makers:
  - Владислав Воробйов
---

# ADR-003: Розмістити Dev на одному EC2 з Docker Compose

## Контекст

TaskPro потребує доступного через HTTPS Dev середовища з deployment із GitHub. Frontend і NestJS збираються в один image; PostgreSQL має зберігати дані між deployment та перезапусками сервера. Поточна конфігурація працює в окремому AWS проєкті в `eu-north-1` на Free Plan.

Цей ADR описує реалізовану конфігурацію Dev та причини її вибору. Статус `proposed` зберігається до командного review документа. Узгоджений напрям для Stage і Prod передбачає окремий EC2 для кожного середовища в тому самому AWS проєкті. Вони ще не розгорнуті; деталі цього ADR стосуються лише перевіреного Dev. Для Dev використано піддомен `dev.task-pro.click` придбаного у Namecheap домену `task-pro.click`. Перехід на Paid Plan залишається окремим рішенням; domain integration не потребує зміни поточного AWS plan.

## Підстави рішення

1. Обмежити кількість постійно запущених ресурсів і витрати на Dev.
2. Збирати застосунок на GitHub runner, щоб невеликий EC2 виконував лише готовий release.
3. Зберегти HTTPS і `Secure` cookies для домену Dev та запасного IP endpoint.
4. Деплоїти через короткочасні AWS credentials та SSM без публічного SSH.
5. Зберігати дані PostgreSQL під час redeploy та відновлювати застосунок після зависання.

## Розглянуті варіанти

- Один EC2 з Docker Compose для застосунку, PostgreSQL і Caddy.
- Один EC2 з процесами застосунку та PostgreSQL без контейнерів.
- Окремі compute і managed database, наприклад ECS та RDS.
- Менший EC2 `t3.nano` з тим самим складом контейнерів.

## Рішення

Обраний варіант: **один EC2 з Docker Compose**, щоб розгорнути готовий image, PostgreSQL і HTTPS proxy на одному сервері з окремими persistent volumes.

### Ресурси та мережа

EC2 має тип `t3.micro`, Amazon Linux 2023, encrypted root volume `gp3` на 8 GiB та 1 GiB swap. CPU credits працюють у режимі Standard, який обмежує burst після вичерпання кредитів. Під час створення Dev AWS відхилив `t3.nano` як недоступний для цього Free Plan, тому використано `t3.micro`.

Інстанс розміщений у public subnet наявного default VPC. Окрема security group дозволяє вхід лише на TCP 80 і 443. Адміністрування виконується через Systems Manager; порт 22 закритий. EC2 вимагає IMDSv2 з hop limit 1. Окремих ALB, NAT Gateway, RDS та Elastic IP немає.

```mermaid
flowchart LR
    browser["Браузер"] -->|"DNS dev.task-pro.click"| dns["Namecheap DNS<br/>A → public IPv4"]
    browser -->|"HTTPS 443"| caddy
    github["GitHub Actions<br/>development"] -->|"OIDC"| role["CI role"]
    role -->|"Запис release"| s3["Приватний S3<br/>dev/releases/"]
    role -->|"SHA та checksum"| ssm["Фіксований SSM document"]
    subgraph ec2["EC2 t3.micro · public subnet · окрема SG"]
        launcher["Deployment launcher"] --> compose["Docker Compose"]
        compose --> caddy["Caddy<br/>Domain та IP certificates"]
        compose --> app["NestJS + frontend<br/>host binding: 127.0.0.1:3000"]
        compose --> db["PostgreSQL 18<br/>порт лише всередині Docker"]
        caddy -->|"Docker app:3000"| app
        app --> db
        watchdog["Systemd watchdog"] -->|"Health check / restart"| app
        db --> disk["Persistent volumes<br/>на одному root EBS"]
        caddy --> disk
    end
    ssm --> launcher
    s3 -->|"Завантаження release"| launcher
```

### Runtime та HTTPS

[Compose](../../../deploy/dev/compose.yml) запускає три сервіси. NestJS віддає API і зібраний frontend; host port 3000 прив'язаний до `127.0.0.1`. PostgreSQL 18 доступний лише контейнерам. Caddy 2.11.9 приймає зовнішній трафік на `dev.task-pro.click`, перенаправляє HTTP на HTTPS та автоматично отримує й поновлює довірений domain certificate. DNS record `A` у Namecheap вказує на публічну IPv4 EC2. Окремий IP endpoint із короткоживучим Let's Encrypt certificate лишається запасним. Login cookies залишаються `Secure`.

PostgreSQL data та Caddy certificates зберігаються в Docker volumes на root EBS. Bootstrap створює `/opt/taskpro/.env` з правами `0600` та окремими випадковими паролями БД і JWT secret. Секрети не входять до Git, image чи release archive.

Після stop/start EC2 публічна IPv4 може змінитися. Boot service оновлює `PUBLIC_IP` через IMDSv2 перед Docker. Наступний service відтворює proxy з оновленим environment; Caddy отримує сертифікат для нової адреси. DNS record `A` для `dev` потрібно оновити вручну в Namecheap. Доменний URL лишається незмінним, а до поширення DNS доступний новий IP endpoint. DDNS credentials та Elastic IP не використовуються; apex домену та Stage цим рішенням не налаштовуються.

### Deployment і доступи

[Workflow](../../../.github/workflows/deploy-dev.yml) запускається після оновлення `development` через push або merge. Feature branches не запускають Dev deployment. Він перевіряє backend, збирає image, пакує release за повним commit SHA та завантажує архів у приватний S3 prefix. S3 забороняє public access і незашифрований транспорт; lifecycle видаляє release archives через два дні.

GitHub отримує короткочасну сесію CI role через OIDC. Trust перевіряє audience `sts.amazonaws.com` і точний immutable repository subject цієї гілки. CI role може записувати лише release prefix, викликати визначений SSM document на одному Dev instance та читати результат команди. `DescribeInstances` дозволений у вибраному Region для отримання поточної IP. CI не створює інфраструктуру й не змінює IAM. Instance role має доступ SSM та читання release prefix.

SSM document приймає лише commit SHA з 40 hex символів та SHA-256 checksum з 64 hex символів. Launcher завантажує архів із фіксованого bucket/prefix, звіряє checksum, перевіряє шляхи архіву й запускає release script. Одночасні deployment серіалізовані. Push у дозволену гілку є правом розгорнути код на Dev, тому обмеження IAM не замінює review цього коду.

[Deployment script](../../../deploy/dev/deploy.sh) завантажує image, запускає TypeORM migrations і очікує здоровий API перед оновленням поточного release. Workflow завершується успішно після зовнішніх HTTPS health checks домену та поточної IP з HTTP 204. Старі release archives та невикористані images прибираються, щоб не заповнювати диск. Provisioning IAM, EC2, S3 і bootstrap виконано окремо; workflow використовує вже створені ресурси.

### Відновлення та дані

Docker перезапускає процеси, які завершилися, через `restart: unless-stopped`. Для завислого процесу [watchdog](../../../deploy/dev/watchdog.sh) перевіряє `/api/health` через systemd timer. Після трьох послідовних перевірок із Docker status `unhealthy` та HTTP 5xx або недоступністю він перезапускає app. Між restart щонайменше п'ять хвилин, максимум три за годину. Одна помилка довільного API request не запускає restart.

Перед наступною міграцією зберігається один локальний PostgreSQL dump, який замінює попередній. Дані, dump і всі контейнери залежать від одного EBS volume. Автоматичного rollback міграцій, незалежної резервної копії або відновлення після втрати диска немає.

### Альтернативи

Запуск без контейнерів потребував би окремого керування Node.js, PostgreSQL і runtime dependencies на сервері. Compose задає сумісні версії та межі портів у файлах репозиторію, а GitHub runner збирає готовий image.

Окремі compute і managed database дозволяють розділити масштабування та відмови. Для поточного Dev вони додали б сервіси, мережеві зв'язки й окремі статті витрат. До цього варіанта варто повернутися, коли потрібні незалежні backup, доступність або навантаження, які один EC2 не забезпечує.

`t3.nano` зменшив би RAM до 512 MiB, але фактична спроба запуску відхилена поточним Free Plan. Його придатність для цього workload на іншому плані не підтверджена цим ADR.

## Наслідки та перегляд рішення

Dev має один сервер, один deployment workflow, домен у зовнішнього реєстратора та довірений HTTPS для домену й запасної IP адреси. Збірка не конкурує із застосунком за ресурси EC2. OIDC усуває потребу в постійних AWS access keys для CI.

EC2 і root EBS є єдиними точками відмови. CPU credits, RAM і 8 GiB диска обмежують навантаження та розмір release; swap не замінює RAM. Видалення інстанса з root volume знищить БД та локальний dump. Зміна IP потребує ручного оновлення DNS та нового IP certificate; доменний URL лишається незмінним. Сертифікати потребують працездатного автоматичного поновлення та доступності ACME validation на публічних портах.

Free Plan і credits не означають відсутність вартості ресурсів. Налаштований AWS Budget надсилає сповіщення; він не вимикає цей Dev після досягнення суми. Окремий автоматичний механізм обмеження витрат цим deployment не реалізований.

Переглядаємо рішення перед додаванням Stage/Prod, вимог до резервного копіювання та доступності, автоматичного оновлення DNS або після вичерпання можливостей поточного інстанса. Перехід на Paid Plan не є частиною цього ADR.

## Перевірка під час реалізації

29 листопада 2026 року на реалізованому Dev перевірено:

- GitHub deployment через OIDC та SSM; commit SHA відповідає `release.env` і revision label запущеного app container.
- HTTPS health повертає 204 із довіреним IP certificate. Реєстрація, login, відновлення сесії та logout працюють із production cookies.
- Повторний deployment зберігає користувачів та їхні IDs у PostgreSQL.
- Контрольований SIGSTOP основного Node process призводить до unhealthy state; штатний watchdog перезапускає app і health відновлюється без ручного втручання. Окреме повернення HTTP 500 цим тестом не перевірялося.
- Normal stop/start того самого EC2 зберігає EBS і користувачів. Нова IP автоматично оновлюється в proxy, а зовнішній HTTPS з новим довіреним сертифікатом працює без redeploy.

Інтеграцію домену перевіряємо окремо: DNS `A` має збігатися з поточною EC2 IP, HTTPS certificate має містити `dev.task-pro.click`, HTTP має перенаправляти на HTTPS, health має повертати 204. Реєстрація та login на домені мають працювати з `Secure` cookies; запасний IP endpoint має лишатися доступним.

Ці перевірки підтверджують Dev сценарії, але не доводять високої доступності чи відновлення після втрати EBS. Операційні кроки та поточні параметри deployment описані в [Dev README](../../../deploy/dev/README.md).
