---
status: proposed
date: 2026-12-23
decision-makers:
  - Команда TaskPro
---

# ADR-004: Stage на окремому EC2 та ручний вибір release

## Контекст

Dev автоматично отримує кожне оновлення `development`, тому на ньому незручно перевіряти конкретну версію перед Prod. [ADR-003](003-aws-dev-single-ec2.md) описує лише Dev і передбачає окремий EC2 для кожного середовища в тому самому AWS project. Bootstrap Dev виконано вручну й не збережено в репозиторії.

Статус `proposed` зберігається до командного review. Stage ще не розгорнуто; документ описує підготовлену конфігурацію.

## Рішення

**Середовище.** Stage має власні EC2 `t3.micro`, диск, БД, secrets, security group, bucket, SSM document та IAM roles. Runtime файли `deploy/dev` спільні, окремий лише `Caddyfile`. Копія Compose для Stage з часом розійшлася б із Dev, і Stage перевіряв би іншу конфігурацію.

**Інфраструктура.** Ресурси та bootstrap сервера описує один [CloudFormation template](../../../deploy/stage/infrastructure.yml). Послідовність команд AWS CLI важче повторити після часткової помилки, а Terraform потребував би окремого зберігання state. AMI є явним параметром, бо її зміна замінює сервер разом із БД.

**Вибір версії.** [Workflow](../../../.github/workflows/deploy-stage.yml) запускається вручну з `main` і приймає повний SHA, який належить `development`. Окремої гілки `staging` немає. Код вибраного commit збирається в job без доступу до AWS; credentials отримує лише наступний job.

**Доступ.** Trust deploy role дозволяє тільки subject GitHub Environment `stage` з immutable owner/repository IDs та audience `sts.amazonaws.com`. Trust окремо вимагає claim `ref` зі значенням `refs/heads/main`, тому role не залежить лише від налаштувань Environment у GitHub. Сам Environment також обмежений гілкою `main`. Trust тільки на гілку дав би цю role кожному workflow в `main`. Actions у workflow зафіксовані за commit SHA. Role може записувати у release prefix, викликати один SSM document на одному instance та читати результат.

**Promotion.** Stage і Prod мають використовувати той самий Docker image. Архів release зберігається в S3 за SHA та checksum 30 днів, тому повторна збірка не замінює перевірену. Успішний запуск публікує artifact `stage-release` з SHA, checksum і image digest. Prod workflow (#111) має перевірити його за ID запуску Stage. ECR дав би pull за digest, але додав би ще один сервіс і відмінність від Dev.

## Наслідки

- Commit без `deploy/stage` розгорнути на Stage не можна.
- Зміни workflow потрібно переносити з `development` у `main`.
- Environment `stage` створюється в GitHub вручну. Запуск Stage deploy з іншої гілки AWS відхилить навіть без обмеження в GitHub.
- Версії actions оновлюються вручну разом із SHA.
- Другий постійно запущений EC2 з публічною IPv4 і диском витрачає кредити AWS.
- Обмеження ADR-003 лишаються: один диск, один локальний dump, ручне оновлення DNS після stop/start, без автоматичного rollback міграцій.

## Перевірка

Локально, без AWS: bootstrap і launcher виконано в контейнері Amazon Linux 2023 із замінниками S3 та metadata service. Пройшли перший deploy, повторний deploy зі збереженням даних, відновлення з dump, зміна IP після перезапуску та відхилення неправильних SHA, checksum і складу архіву. Сертифікат Let's Encrypt, IAM, SSM, S3 та сам GitHub workflow перевіряються під час першого deploy.

Операційні кроки: [Stage README](../../../deploy/stage/README.md).
