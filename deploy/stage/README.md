# Stage на EC2

Stage повторює основу [Dev](../dev/README.md) на окремому EC2: `https://stage.task-pro.click`. Причини рішень описано в [ADR-004](../../frontend/docs/adr/004-aws-stage-and-promotion.md). Цей документ містить операційні кроки.

## З чого складається

| Файл | Призначення |
| --- | --- |
| `infrastructure.yml` | CloudFormation template: EC2, security group, S3 bucket, SSM document, instance role, GitHub deploy role і bootstrap сервера |
| `Caddyfile` | Домен Stage і запасний IP endpoint |
| `../dev/*` | Спільні для Dev і Stage `compose.yml`, `deploy.sh`, `init-db.sh`, watchdog |
| `.github/workflows/deploy-stage.yml` | Ручний deploy вибраного commit |

Спільні файли не копіюємо, щоб Stage перевіряв той самий runtime, що й Dev. Зміна `deploy/dev/compose.yml` чи `deploy.sh` потрапляє на Stage з наступним ручним deploy.

Ресурси Stage: instance `taskpro-stage`, roles `TaskProStageInstance` і `TaskProStageGitHubDeploy`, SSM document `TaskProStageDeploy`, bucket `taskpro-stage-deploy-571485067159-eu-north-1`. Ресурсів Dev template не змінює; спільні лише default VPC та наявний GitHub OIDC provider account.

## Створення середовища

Потрібні запрошення до AWS project, AWS CLI 2.32.0+ і права адміністратора репозиторію. Команди однорядкові, працюють у PowerShell і bash. Запускати з кореня репозиторію.

1. Увійти та перевірити account. Має бути `571485067159`; якщо інший, далі не йти.

   ```sh
   aws login --profile taskpro --region eu-north-1
   aws sts get-caller-identity --profile taskpro --region eu-north-1
   ```

2. Звірити з власником AWS план і кредити, а також квоту vCPU: `t3.micro` має 2 vCPU.

   ```sh
   aws service-quotas get-service-quota --service-code ec2 --quota-code L-1216C47A --query Quota.Value --profile taskpro --region eu-north-1
   aws ec2 describe-instances --query "Reservations[].Instances[].[InstanceId,InstanceType,State.Name,Tags[?Key=='Name']|[0].Value]" --output table --profile taskpro --region eu-north-1
   ```

3. Перевірити, що OIDC provider `token.actions.githubusercontent.com` існує. Його створено для Dev, template на нього посилається.

   ```sh
   aws iam list-open-id-connect-providers --profile taskpro
   ```

4. Знайти поточний Amazon Linux 2023 AMI та створити stack, підставивши отриманий `ami-...`.

   ```sh
   aws ssm get-parameter --name /aws/service/ami-amazon-linux-latest/al2023-ami-kernel-default-x86_64 --query Parameter.Value --output text --profile taskpro --region eu-north-1
   aws cloudformation deploy --stack-name taskpro-stage --template-file deploy/stage/infrastructure.yml --capabilities CAPABILITY_NAMED_IAM --parameter-overrides ImageId=AMI_ID --profile taskpro --region eu-north-1
   aws cloudformation describe-stacks --stack-name taskpro-stage --query "Stacks[0].Outputs" --output table --profile taskpro --region eu-north-1
   ```

   Без CLI: AWS Console → CloudFormation → Create stack → Upload a template file.

5. Захистити stack від випадкового видалення.

   ```sh
   aws cloudformation update-termination-protection --enable-termination-protection --stack-name taskpro-stage --profile taskpro --region eu-north-1
   ```

6. Дочекатися bootstrap, зазвичай кілька хвилин. CloudFormation його не чекає. EC2 → `taskpro-stage` → Connect → Session Manager:

   ```sh
   ls -l /opt/taskpro/bootstrap-complete
   sudo tail -n 50 /var/log/cloud-init-output.log
   ```

7. У Namecheap додати record `A`, host `stage`, значення `PublicIp` з outputs. Не додавати `AAAA`. Зробити це до першого deploy, щоб ACME validation дійшла до Caddy.

8. У GitHub → Settings → Environments створити `stage`. У **Deployment branches and tags** вибрати **Selected branches and tags** і додати лише `main`. AWS також перевіряє гілку: role видається лише для Environment `stage` і `refs/heads/main`. Secrets і variables не потрібні.

Bootstrap створює `/opt/taskpro/.env` з правами `0600` та власними випадковими паролями БД і JWT secret. Вони генеруються на сервері й не потрапляють у template, outputs чи логи. Необов'язкові змінні, наприклад SMTP для Need help, додаються в цей файл вручну [так само, як у Dev](../dev/README.md), і діють з наступного deploy.

## Deploy

Workflow має бути в `main`, інакше GitHub не показує кнопку запуску. Зміни workflow у `development` починають діяти лише після перенесення в `main`.

GitHub → Actions → **Deploy stage** → Run workflow, branch `main`, `commit_sha`: повний SHA з `development`. Або:

```sh
gh workflow run deploy-stage.yml --ref main -f commit_sha=FULL_SHA
```

Workflow відхиляє запуск не з `main`, неповний SHA, commit поза `development` і commit без `deploy/stage`. Job `build` тестує backend і збирає image без доступу до AWS. Job `deploy` перевіряє account та єдиний запущений `taskpro-stage`, завантажує release у S3, запускає SSM document і перевіряє HTTPS домену, IP та redirect з HTTP. Паралельні запуски серіалізовані; GitHub тримає в черзі лише один, попередній у черзі скасовується.

Summary та artifact `stage-release` містять SHA, checksum release, checksum і digest image та URL запуску. Архів лежить у S3 під `stage/releases/<SHA>/<checksum>.tar.gz`, тому повторний deploy того самого SHA не перезаписує вже перевірений image. Зберігання 30 днів; пізніше для Prod потрібен новий Stage deploy і перевірка.

Після deploy у браузері перевірити реєстрацію, login, дошку та logout. Після повторного deploy того самого SHA дані мають лишитися.

## Stop/start і DNS

```sh
aws ec2 stop-instances --instance-ids INSTANCE_ID --profile taskpro --region eu-north-1
aws ec2 start-instances --instance-ids INSTANCE_ID --profile taskpro --region eu-north-1
aws ec2 describe-instances --instance-ids INSTANCE_ID --query "Reservations[0].Instances[0].PublicIpAddress" --output text --profile taskpro --region eu-north-1
```

Публічна IP після цього зазвичай інша. Сервер сам оновлює `PUBLIC_IP` і proxy, а record `A` для `stage` у Namecheap треба змінити вручну. До поширення DNS працює `https://<нова IP>`. `PublicIp` в outputs stack може лишитися старим. Зупинений instance не витрачає compute, але диск оплачується.

## Логи

На сервері через Session Manager:

```sh
sudo docker logs --tail 100 taskpro-app-1
sudo docker logs --tail 100 taskpro-proxy-1
sudo cat /opt/taskpro/last-deploy-failure.log
sudo journalctl -u taskpro-watchdog -u taskpro-public-ip -u taskpro-proxy --since today
cat /opt/taskpro/current/release.env
```

Вивід невдалого SSM command є в GitHub run. Репозиторій публічний, тому й логи публічні: secrets у застосунку не логувати.

## Відновлення невдалого deploy

- **Помилка до міграцій** (тести, build, target, checksum): працює попередня версія. Виправити причину й запустити знову.
- **Помилка міграції**: TypeORM відкочує незавершену транзакцію, попередній app працює далі.
- **App не став healthy**: контейнер уже нової версії, Stage може не відповідати. Запустити workflow з останнім справним SHA, якщо його код сумісний із поточною схемою БД.
- **Не пройшла лише перевірка HTTPS**: release вже встановлено. Перевірити DNS та логи proxy, потім повторити запуск.

Автоматичного rollback міграцій немає. Перед міграцією зберігається один dump `/opt/taskpro/backups/before-deploy.sql.gz`, наступний deploy його замінює, а під час першого deploy він не створюється. Тому перед повторною спробою скопіювати потрібний dump під іншою назвою.

### Відновлення з dump

Відновлення повертає всі дані до моменту dump. Спочатку визначити, з якою версією вони далі працюватимуть.

**Лишити поточний release.** Після відновлення script виконує міграції цього release і запускає app:

```sh
sudo /opt/taskpro/restore-dump.sh /opt/taskpro/backups/before-deploy.sql.gz
```

**Повернути попередній release.** Відновити дані, лишивши app зупиненим, потім запустити **Deploy stage** з попереднім SHA:

```sh
sudo /opt/taskpro/restore-dump.sh /opt/taskpro/backups/before-deploy.sql.gz --leave-stopped
```

Script перевіряє dump до будь-яких змін, зберігає поточні дані в `backups/before-restore-<час>.sql.gz` і завантажує dump в окрему БД. Поточна БД замінюється лише після успішного завантаження; якщо воно не вдалося, app запускається зі старими даними. Копії `before-restore-*` автоматично не видаляються, зайві прибрати вручну.

Dump лежить на тому самому диску, що й БД. Він не захищає від втрати EC2 чи EBS.

## Зміна інфраструктури

Перед оновленням stack переглянути зміни:

```sh
aws cloudformation deploy --stack-name taskpro-stage --template-file deploy/stage/infrastructure.yml --capabilities CAPABILITY_NAMED_IAM --no-execute-changeset --profile taskpro --region eu-north-1
```

Якщо для `Instance` вказано `Replacement: True`, буде створено новий сервер із порожньою БД. Так діє зміна `ImageId`, тому AMI зафіксований параметром. Bootstrap виконується лише під час першого запуску: зміна `UserData` перезапустить наявний сервер, але не застосує нові скрипти. На ньому їх треба оновити вручну.
