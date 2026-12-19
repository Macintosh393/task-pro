# Storybook і спільні теми

З `frontend/`, Node **24.22.1**: `npm ci`, `npm run storybook` (http://127.0.0.1:6006; браузер автоматично не відкривається). `npm run build-storybook` створює `storybook-static/`; для локального перегляду: `python -m http.server 6006 --bind 127.0.0.1 --directory storybook-static`. Build не публікує сайт. `npm run build`, `npm run lint`, `npm test -- --run` перевіряють frontend. Storybook config входить у TypeScript build.

## Контракт

AppHeader має `ThemePicker`: Light / Dark / Violet змінюють єдиний `html[data-theme]` без перезавантаження. Поточну тему веде `ThemeProvider`, а `ThemePicker` читає й змінює її лише через `useTheme()` ([профільна тема](#профільна-тема)); окремого читання атрибута чи MutationObserver немає. Меню підтримує Enter/Space, стрілки, Home/End, Escape з поверненням фокуса, Tab і закриття ззовні. Список має source розмір 100×107px із рядками 25px; trigger зберігає hit area 44px. Поточна тема позначена акцентом і підкресленням; у Light темний текст зберігає контраст замість source світло-зеленого.

`src/index.css` імпортує `src/styles/palette.css` і `src/styles/themes.css` для застосунку та `.storybook/preview.ts`. Storybook React/Vite використовує існуючий Vite config з Tailwind 4. `Foundation/Theme tokens` читає назви токенів із `themes.css?raw` і показує їх як swatch grid зі спільним Poppins. Width/offset focus ring і shadow виключені, бо це не кольори. Окремого keyboard-focus specimen у цій story немає; focus перевіряють component stories та browser tests.

Теми задаються **на html**: `document.documentElement.dataset.theme = 'dark'` (також `light`, `violet`). HTML застосунку починає з Dark; CSS має Dark fallback. Toolbar Dark / Light / Violet використовує `withThemeByDataAttribute` на html preview iframe. Менеджер Storybook має власний UI; теми застосовуються до preview. App theme picker і збереження теми в профілі описані вище та в розділі [Профільна тема](#профільна-тема). Storybook не має `ThemeProvider`: story `Workspace/AppShell` дає власний story-only `ThemeContext`, який стежить за toolbar і пише `data-theme` напряму.

Компоненти споживають семантичні ролі, наприклад `background: var(--surface-card); color: var(--text-primary); border-color: var(--border-subtle)`. У TSX використовуйте Tailwind semantic utilities на кшталт `bg-surface-card text-primary` або arbitrary utilities для наявних токенів. Семантичні utilities визначає `src/styles/tailwind-theme.css` через `@theme inline`. [Правила стилізації](../../AGENTS.md) визначені на рівні репозиторію. Не вставляйте raw hex чи palette tokens безпосередньо в продуктову компоненту. Sidebar використовує `--text-sidebar` на `--surface-sidebar`, а не content text.

Palette — сирі кольори; themes — рольове відображення. Назви семантичних токенів **наші**, це не оригінальні Figma variable names. Додаючи роль: перевірте конкретний source node, додайте palette value лише за потреби, визначте роль в усіх трьох темах, запишіть provenance або derived/open, перевірте контраст на фактичній поверхні. Не підміняйте рольовий alpha глобальним opacity.

`--action-neutral`, `--action-on-neutral` і `--action-neutral-hover` мають однакові значення в усіх темах: #161616, #ffffff і #1f1f1f. Neutral Button локально відображає foreground/background на `--button-icon-surface`/`--button-icon-ink`, не змінюючи theme colors інших boxed-plus consumers. Джерела та погоджені відхилення: [чорна кнопка](ui-kit.md#чорна-кнопка).

## Профільна тема

Збереження вибору (issue #35). `ThemeProvider` (`src/features/theme`) стоїть усередині `AuthProvider` і є **єдиним власником** `html[data-theme]`: решта коду теми не пише, а викликає `useTheme()` → `{ theme, setTheme, error, clearError }`.

- **Допустимі значення:** `light`, `dark`, `violet` (`THEMES`; на backend — `backend/src/users/theme.ts`). **Fallback** для відсутнього чи невідомого значення — `dark`: це default колонки `users.theme` і початковий `data-theme` в `index.html`. Невідоме значення профілю нормалізується в `dark`, помилки немає.
- **Відновлення:** коли користувач відомий або змінився (login, register, перезавантаження зі збереженою сесією, інший акаунт), застосовується `user.theme`. Нічого не пишеться, якщо тема вже збігається, тож пряма зміна `data-theme` (Storybook, e2e) не перезаписується.
- **Вибір:** тема застосовується одразу (оптимістично), далі `PATCH /api/users/me/theme` з `{ theme }` (`updateTheme` у `profile.api.ts`). Backend перевіряє `@IsIn(['light','dark','violet'])` (інакше 400), змінює лише `theme` і повертає користувача в тій самій серіалізації, що `GET`/`PATCH /users/me`. Відповідь записується в auth query (`AUTH_QUERY_KEY`), тож наступне читання користувача вже має нову тему.
- **Швидкі вибори:** запити йдуть строго по одному; поки йде запит, лишається лише останній вибір, який відправляється після відповіді. Проміжна (застаріла) відповідь не повертає старої теми на екран, а підсумок на екрані й на сервері — останній вибір.
- **Помилка:** запит відхилено → повертається остання тема, збережена на сервері, а `ThemePicker` показує `role="alert"` «Could not save your theme. The previous theme was restored.» під правим краєм header (ширина обмежена header, тож не виходить за viewport на 320–1440px; свідомо накладається на назву дошки/Filters). Повідомлення лишається змонтованим і під час відкритого меню (візуально приховане `sr-only`), тож закриття меню не оголошує його вдруге. Таймера немає; воно зникає по кнопці закриття (`IconButton`), Escape (не діє, якщо подію вже оброблено чи відкрито модальний `dialog`/drawer), натисканні вказівником поза повідомленням, зокрема на тригері (тож Filters під ним не блокується; меню, відкрите з клавіатури, лишає повідомлення змонтованим) і при наступному виборі теми.
- **Захист сесії:** як у `EditProfileModal`, відповідь чи помилка запиту, розпочатого в іншій сесії (інший акаунт, logout/login), ігнорується: вона не пише в auth query й не змінює тему нового акаунта.
- **Гості й вихід:** на login/register і після logout застосована тема не скидається, API не викликається. Після входу діє тема профілю. Поки сесія відновлюється, видно `dark` (або тему, що вже стоїть на `html`): окремого локального сховища немає.

Перевірки: `src/features/theme/theme-provider.test.tsx`, `ThemePicker.test.tsx`, `tests/workspace/theme.spec.ts`, backend `profile.e2e-spec.ts` (розділ `theme`).

## Джерела

Історичне джерело: локальний export TaskPro 1.0-rc3, який мав шлях `/home/vlad/Documents/Codex/taskpro-next-spec/`. Export і перелічені нижче capture-файли не входять до репозиторію. Для перегляду вихідного дизайну використовуйте посилання в [маніфесті Figma](figma-assets.json); походження geometry та адаптації записані в [ui-kit-assets.json](ui-kit-assets.json). `DESIGN.md`, розділ **Theme and typography contract**, і `design-pack/captures.json` — індекс 48 captures. FREEZE SHA-256: `8a34d3559079e645f69270d69c757b4885685f10a18e7273a79441588c2654ac`; під час первинної роботи перевірено всі 1025 hashes без розбіжностей. Використані тільки color/token data та provenance; generated JSX і business code не копіювалися. Live Figma MCP не використовувався.

Шляхи нижче відносні до export:

| Ролі                                                                          | Source contexts                                                                                                       |
| ----------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Canvas, sidebar, header, card, column heading, content/sidebar text, priority | `design-pack/captures/retained-2026-10-17/{1058-1862,1058-2287,1058-2745}/content-0.txt`                              |
| Violet header tablet/mobile                                                   | `design-pack/screens/captures/1058-7795/content-0.txt`, `design-pack/captures/new-2026-10-18/1058-9676/content-0.txt` |
| Filters surface, border/shadow, caption alpha                                 | `design-pack/screens/captures/{1058-3594,1058-3618,1058-3690}/content-0.txt`                                          |
| Accent palette / UI-kit examples                                              | `design-pack/captures/new-2026-10-18/1058-10396/content-0.txt`                                                        |

| Роль                  | Dark              | Light                 | Violet                   |
| --------------------- | ----------------- | --------------------- | ------------------------ |
| Canvas                | #1f1f1f           | #f6f6f7               | #ecedfd                  |
| Sidebar               | #121212           | #ffffff               | #5255bc                  |
| Header                | #161616           | #fcfcfc               | #fcfcfc; ≥1440px #ffffff |
| Card / column heading | #121212           | #ffffff               | #ffffff                  |
| Content text          | #ffffff           | #161616               | #161616                  |
| Sidebar text          | #ffffff           | #161616               | #ffffff                  |
| Filters               | #151515           | #fcfcfc               | #fcfcfc                  |
| Action / foreground   | #bedbb0 / #161616 | #bedbb0 / #161616     | #5255bc / #ffffff        |
| Description           | white 50%         | #161616 70%           | #161616 70%              |
| Caption               | white 50%         | #161616 50%           | #161616 50%              |
| Sidebar muted         | white 50%         | #161616 50%           | white 50%                |
| Filters border        | #bedbb0 50%       | transparent           | transparent              |
| Filters shadow        | none              | 0 4px 16px #161616 5% | 0 4px 16px #161616 5%    |
| Priority none         | white 30%         | #161616 30%           | #161616 30%              |

Priority low #8fa1d0, medium #e09cb5, high #bedbb0; завжди додавайте текстову назву, не лише колір. Caption і description — різні ролі. Джерельні напівпрозорі підписи не гарантують WCAG contrast на довільній поверхні. Filters light/violet не мають dark green border; transparent зберігає відсутність видимої рамки.

## Адаптації та відкриті питання

- `--border-subtle` (20%) — **derived** декоративна рамка technical specimen; не замінює контрастну межу інтерактивного control.
- `--focus-ring*` — **derived**: 2px + 2px offset, white на dark/sidebar violet, #161616 на light/violet content. Компонента має вибрати відповідну роль і перевірити фактичну поверхню. Це не Figma active-field state.
- UI-kit містить #7b7ede, але його призначення як Violet hover — адаптація. Попередній Green hover brightness 1.05 замінено source #9dc888 після UI-kit review; error #ff9b9b/#b42318 залишається адаптацією. На момент color-only основи ці API не були реалізовані; поточні компоненти, відхилення hover та перевірки описані в [ui-kit.md](ui-kit.md).
- 40% opacity normal-field group не переноситься на filled/active fields. Auth #151515/#1f1f1f не означає три auth variants; auth компоненти та токени не входять у цю основу.
- Poppins 400/500/600 завантажуються локально через `ui-foundation.css`; спільний шрифт використовується в застосунку та Storybook.

Конфігурація використовує інтеграцію [Storybook React/Vite](https://storybook.js.org/docs/get-started/frameworks/react-vite). Designs addon показує Figma reference; Chromatic не підключено, visual comparisons виконує Playwright.

## Виконані перевірки — 2026-10-25

На Node 24.22.1: app build + TypeScript (включно з Storybook config), static Storybook build, ESLint та наявний Vitest test — успішно (1 файл / 1 тест). Storybook dev також запущений успішно. Існуючі locked-версії пакетів не змінено.

Headless Chromium shell 141, Playwright 1.56.1, `--disable-gpu --disable-software-rasterizer`: на dev і static build toolbar послідовно перемкнув Light → Violet → Dark. Перевірені html data-theme, computed body background/text, action background і focus outline 2px; runtime page errors не виявлено. Для Violet перевірено header token на 375/768/1439px (#fcfcfc) і 1440px (#ffffff). QA tooling тимчасовий, не додає Playwright до залежностей проєкту.

Обмеження: це функціональний smoke QA, не screenshot/pixel comparison чи повний accessibility audit. GPU/desktop browser не запускався. Static build має стандартне попередження про chunk >500 kB у Storybook preview. Системний Node 25 давав engine warning при початковому install; build/lint/test виконано на заявленому Node 24.22.1.

## UI-kit продовження

Shared primitives, локальний Poppins, derived interaction tokens і перевірки: [ui-kit.md](ui-kit.md). `Foundation/Theme tokens` тепер використовує спільні Heading/Text та Poppins; результати первинного color-only scope вище збережено як історію.

## Ролі Sidebar

Окремі семантичні ролі для Sidebar workspace (`themes.css` → `tailwind-theme.css`). Існуючі токени не змінено. Назви Tailwind: текстова роль `--text-sidebar-x` → `--color-sidebar-x` → `text-sidebar-x` (як `--text-sidebar` → `text-sidebar`); поверхні зберігають префікс `surface-`.

| Роль | Utility | Dark | Light | Violet |
| --- | --- | --- | --- | --- |
| `--surface-sidebar-selected` | `bg-surface-sidebar-selected` | #1f1f1f | #f6f6f7 | #6366c3 |
| `--surface-sidebar-hover` | `bg-surface-sidebar-hover` | #262626 | #fbfbfc | #6769c4 |
| `--surface-sidebar-help` | `bg-surface-sidebar-help` | #1f1f1f | #f6f6f7 | #ecedfd |
| `--border-sidebar-divider` | `border-sidebar-divider` | #ffffff1a | #1616161a | #ffffff1a |
| `--sidebar-active-indicator` | `bg-sidebar-active-indicator` | #bedbb0 | #4f7042 | #ffffff |
| `--text-sidebar-label` | `text-sidebar-label` | #b8b8b8 | #626262 | #e1e2f5 |
| `--text-sidebar-help` | `text-sidebar-help` | #ffffff | #161616 | #161616 |
| `--text-sidebar-help-accent` | `text-sidebar-help-accent` | `--action-primary` | #4f7042 | `--action-primary` |

Контраст (WCAG): Dark — білий на selected 16.48, на hover 15.13; #b8b8b8 на Sidebar 9.44; акцент #bedbb0 на Help card 10.95. Light — #626262 на білому 6.10, на hover 5.90; акцент #4f7042 на Help card 5.21; індикатор на білому 5.63. Violet — білий на selected 4.98, на hover 4.78; #e1e2f5 на Sidebar 4.85; акцент #5255bc на Help card 5.35; #161616 на Help card 15.60. Приглушений label не використовується на selected/hover поверхнях (у Violet це 3.89 / 3.73): рядок при hover/focus переходить на повний `text-sidebar`.

Навмисні відхилення від Figma:

- Violet selected: Figma білий 50% дає білий текст 2.21:1 → 10% білого поверх Sidebar (#6366c3).
- Violet Help card: Figma #ECEDFD 40% (≈#9092d6) дає білий текст 2.89:1 → непрозорий #ECEDFD з темним текстом. Візуально помітно відрізняється від макета.
- Light акцент і індикатор: #BEDBB0 має 1.39–1.51:1 на білому/#F6F6F7 → #4F7042.
- Light/Violet приглушений текст: 50% alpha (3.41 / 2.80) → суцільні #626262 / #E1E2F5. Наявний `--text-sidebar-muted` не змінено й тут не використовується.
- Hover світліший за selected (рішення продукту), а не «на 10% прозоріший».
- Light logout icon залишається #BEDBB0 (наявний токен; декоративний, зміст несе текст «Log out»).
