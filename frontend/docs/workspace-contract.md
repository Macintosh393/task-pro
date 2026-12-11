# Контракт workspace

`WorkspaceView` збирає захищений `/home` після входу. Header показує користувача. Sidebar містить Logo, My boards, Create a new board, список дошок, Help card і Log out. Board показує активну дошку: її назву, фон і колонки. Без вибору Board показує лише відцентровану підказку «Before starting your project, it is essential to create a board…»; фрагмент `to create a board` — текстова кнопка (`text-sidebar-help-accent`, значення якого збігаються з canvas-поверхнями всіх тем), що викликає `onCreateBoard` і відкриває `CreateBoardModal`. Видимого заголовка й рядка `.workspace-board__heading` немає, `h1` Your workspace лишається `sr-only`. Filters у заголовку вибраної дошки лишається disabled до підключення #49.

## Дані дошок і маршрут

`src/features/boards` містить API (`GET/POST /api/boards`, `GET/PATCH/DELETE /api/boards/:id`), TanStack Query options, mutations створення, редагування й видалення, `useBoardDeletion`, zod-схему, спільну форму `BoardForm`, `CreateBoardModal` і `EditBoardModal`. Ключі кешу `['boards', userId, 'list' | 'detail', boardId?]` прив'язані до користувача. Login/register прибирають `['boards']`, logout очищає весь `queryClient`, тож дошки іншого акаунта не показуються.

Активна дошка — search param `/home?boardId=<uuid>` (`validateSearch` зберігає сирий рядок, лише переводить його в нижній регістр, як id з API, тож посилання з UUID у верхньому регістрі використовує ті самі ключі кешу). Container `home.tsx` бере `boardId` з маршруту: Sidebar отримує його як `activeBoardId`, а `WorkspaceBoard` — стан detail query того самого id, тож highlight, назва й фон завжди з однієї дошки. Detail query має `initialData` зі списку, тому вибір відкривається миттєво, а прямий маршрут після reload завантажує дошку окремо. Кожен id має власний ключ: пізня відповідь попереднього вибору не підміняє поточний. Тож і видалення прибирає дошку з кешу незалежно від регістру адреси. Не-UUID id одразу дає not found без запиту; 404/400 від backend також означають not found.

Create a new board відкриває `CreateBoardModal` (Modal `size="compact"`): Title (обов'язковий, trim, ≤255), 8 іконок (типово `project`) і 16 фонів (типово `none`). Після успіху дошка додається в кінець списку (backend сортує від найстаршої), кеш detail заповнюється, список інвалідовується, модалка закривається й маршрут переходить на нову дошку. Помилка сервера показується в `role="alert"`, введені значення зберігаються. Закриття модалки під час запиту лишає дошку в списку без переходу. На mobile/tablet `WorkspaceView` спершу закриває drawer, потім викликає `onCreateBoard`; модалка рендериться після `WorkspaceView`, тому фокус після закриття повертається до кнопки меню.

Edit у рядку дошки відкриває `EditBoardModal` — ту саму форму `BoardForm` у Modal `size="compact"` із заголовком Edit board і кнопкою Edit (`leadingIcon="boxed-plus"`), заповнену поточними title, іконкою й фоном. Edit не вибирає дошку. Поля, яких користувач не змінював, слідують за поточними значеннями дошки в кеші, а `PATCH` містить лише змінені користувачем поля (без змін — порожнє тіло), тож збереження не повертає назву чи фон, збережені тим часом в іншій вкладці. Редагування не оптимістичне: після успіху запити списку й detail цієї дошки, що ще виконуються, скасовуються (їхня пізня відповідь могла бути сформована до збереження), дошка замінюється на місці в кеші списку (порядок не змінюється) і в detail, список інвалідовується, модалка закривається, а Sidebar, заголовок і фон відкритої дошки показують нові значення; після reload вони приходять з API. Помилка сервера або мережі показується в `role="alert"`, введені значення зберігаються. `home.tsx` пам'ятає лише id дошки й бере її з кешу списку, тож модалка закривається сама, якщо дошка зникла. Як і для Create, на mobile/tablet drawer закривається перед відкриттям модалки; на desktop фокус після закриття повертається до кнопки Edit.

Delete у рядку дошки видаляє її одразу, без модалки підтвердження; backend видаляє й колонки дошки з їхніми картками (каскад у БД). Видалення не оптимістичне: поки запит триває, кнопка Delete цього рядка в стані `loading` (`aria-busy`, disabled; повторне натискання ігнорується), дошка лишається в списку й відкритою. Можна видаляти кілька дошок одночасно. Після успіху, якщо видалено відкриту дошку, маршрут переходить (`replace`, тож Back не веде на видалену) на сусідню — ту, що стає на її місце в списку (наступну, а для останньої — попередню). Місце шукається у списку на момент початку видалення: якщо паралельне видалення вже оновило список, відкривається найближча дошка, що в ньому лишилася; якщо дошок не лишилося — на `/home` без параметра з підказкою створення. Видалення неактивної дошки відкриту не змінює. Лише після переходу дошка прибирається з кешу списку, а її detail і колонки видаляються з кешу, список інвалідовується. HTTP 404 (дошку вже видалено, наприклад, в іншій вкладці) обробляється як успішне видалення. Інша помилка сервера або мережі показується в `role="alert"` під рядком цієї дошки (fallback — «Could not delete the board. Please try again.»), дошка лишається; повторне Delete прибирає повідомлення. Поки запит триває або є помилка, дії неактивного рядка не ховаються. На mobile/tablet drawer під час видалення лишається відкритим. Фокус після видалення переходить на кнопку дошки, що стала на місце видаленої (або останньої), а якщо дошок немає — на Create a new board, тож користувач клавіатури не опиняється на `<body>`. Якщо Delete мав фокус під час натискання, після невдалого видалення (коли з'являється помилка) фокус повертається на нього (disabled-кнопка під час запиту втрачає фокус), якщо користувач тим часом не перевів його деінде.

## Колонки

`src/features/columns` містить API (`GET/POST /api/boards/:boardId/columns`, `PATCH /api/boards/:boardId/columns/:columnId`), query options, mutations створення й перейменування, zod-схему, спільну форму `ColumnTitleForm` та модалки `AddColumnModal` і `EditColumnModal`. Ключ `['boards', userId, 'detail', boardId, 'columns']` вкладений у detail дошки, тож прив'язаний до користувача й дошки. `home.tsx` запитує колонки паралельно з detail того самого валідного `boardId`; відсутню дошку повідомляє detail query (not found), а помилка колонок дає стан `error` з Try again. Порядок — як повертає backend (за `position`), frontend не пересортовує.

Add another column — `Button variant="secondary" size="large" leadingIcon="boxed-plus"` на поверхні `surface-column-heading` без рамки, як у макетах дошки (Figma 1058:2271): tile плюса інвертує поверхню — білий у Dark, #161616 у Light, `--action-primary` у Violet (`in-data-[theme=violet]`), знак плюса має колір поверхні. На дошці він замінює [чорну кнопку](ui-kit.md#чорна-кнопка) з UI-kit story. Завжди останній праворуч після всіх колонок. Він відкриває `AddColumnModal` (Modal `size="compact"`, заголовок Add column): Title (обов'язковий, trim, ≤255) і кнопка Add. Після успіху колонка додається в кінець кешу (backend дописує в кінець), список інвалідовується у фоні, модалка закривається одразу, не чекаючи повторного запиту списку, і нова колонка з'являється перед Add another column; після reload вона приходить з API. Помилка сервера або мережі показується в `role="alert"`, введене значення зберігається. Модалка пам'ятає дошку, для якої відкрита: зміна `boardId` (вибір іншої дошки, Back чи Forward) закриває її остаточно, тож повернення на дошку через історію браузера не відкриває модалку знову. Колонка завжди потрапляє в кеш тієї дошки, на якій її створено: відповідь, що прийшла вже після закриття модалки й переходу на іншу дошку, не змінює список поточної дошки.

Edit у header колонки відкриває `EditColumnModal` — ту саму compact-модалку й форму, що й Add column, але із заголовком Edit column, кнопкою Edit (`boxed-plus`, як у макеті) і полем, заповненим поточною назвою колонки. Порожню назву зберегти не можна. Перейменування не оптимістичне: після успіху колонка замінюється в кеші на своєму місці, список інвалідовується у фоні, модалка закривається одразу, не чекаючи повторного запиту списку, фокус повертається на Edit цієї колонки; після reload нова назва приходить з API. Помилка сервера або мережі показується в `role="alert"`, введене значення зберігається, а на дошці лишається стара назва. Форма створюється заново для кожної колонки, тож завжди стартує з її назви. Як і Add column, модалка пам'ятає дошку, з якої відкрита, і зміна `boardId` закриває її остаточно. Перейменування, завершене після переходу на іншу дошку, так само оновлює кеш дошки цієї колонки.

Колонка (`board/WorkspaceColumn.tsx`): ширина 335px на mobile (не ширша за viewport мінус 40px) і 334px від 768px, проміжок 34px. Header (`surface-column-heading`, мінімум 56px) містить `h2` з `truncate` і `title` та ghost-кнопки Edit і Delete (ціль 24×24, `aria-label` з назвою колонки). Під ним `.workspace-column__cards` — власний вертикальний scroll карток (`overflow-y-auto`, тонкий scrollbar у проміжку між колонками); без карток область прихована (`empty:hidden`). Внизу `Add another card` (primary `Button size="large"`, `aria-label` з назвою колонки). Header і Add another card не прокручуються з картками. Edit, Delete та Add another card викликають `onEditColumn`, `onDeleteColumn`, `onAddCard` (за замовчуванням no-op): Edit відкриває `EditColumnModal` (#41), видалення — #42, картки — #44/#89.

## Файли та відповідальність

| Файл у `src/components/workspace/` | Відповідальність                                                       |
| ---------------------------------- | ---------------------------------------------------------------------- |
| `AppShell.tsx`                     | Header/sidebar/content, responsive layout, drawer, фокус і scroll lock |
| `WorkspaceView.tsx`                | Композиція `/home`, props Sidebar, закриття drawer після вибору дошки, перед Create і Edit |
| `workspace-types.ts`               | Типи користувача, дошки та props композиції                            |
| `WorkspaceHeader.tsx`              | Кнопка меню та дані користувача                                        |
| `sidebar/WorkspaceSidebar.tsx`     | Композиція Sidebar: Logo, My boards, Create, список, Help, Log out; фокус після видалення дошки |
| `sidebar/WorkspaceBoardList.tsx`   | Стани loading / empty / error / ready та scroll-область списку         |
| `sidebar/WorkspaceBoardItem.tsx`   | Рядок дошки: вибір, активний стан, Edit і Delete, стан і помилка видалення |
| `sidebar/WorkspaceCreateBoard.tsx` | Рядок Create a new board                                               |
| `sidebar/WorkspaceHelpCard.tsx`    | Рослина, текст і кнопка Need help?                                     |
| `WorkspaceBoard.tsx`               | Стан активної дошки, заголовок, фон, відступи контенту й canvas        |
| `board/WorkspaceColumns.tsx`       | Стани колонок loading / error / ready, ряд колонок і Add another column |
| `board/WorkspaceColumn.tsx`        | Колонка: header з Edit/Delete, scroll-область карток, Add another card |
| `board/WorkspaceEmptyState.tsx`    | Підказка без вибраної дошки з кнопкою to create a board               |
| `board-backgrounds.ts`             | Повнорозмірні фони `bg-NN-{mobile,tablet,desktop}.jpg` за id           |

Auth container у `src/routes/_authenticated/home.tsx` отримує поточного користувача й `logout` через `useAuth` і передає їх у `WorkspaceView`. Після успішного `logout` (він очищає auth-кеш і `queryClient`) container переходить на `/` з `replace: true`; помилка скидає pending і лишає користувача на `/home`. Runtime fixture data, preview controls та auth bypass відсутні.

## `AppShell`

| Prop       | Тип                                  | Поведінка                                                                                                                                                               |
| ---------- | ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `header`   | `({ menuButtonProps }) => ReactNode` | Рендер Header. `menuButtonProps` має тип `ComponentPropsWithRef<'button'>` і містить `ref`, `type`, `aria-label`, `aria-controls`, `aria-expanded`, `onClick`, `hidden` |
| `sidebar`  | `({ closeNavigation }) => ReactNode` | Рендер єдиного Sidebar у desktop `<aside>` або мобільному `<dialog>`. `closeNavigation(): void` закриває drawer                                                         |
| `children` | `ReactNode`                          | Контент у `<main>` з обмеженою шириною та висотою; відступи контенту задає `WorkspaceBoard`, щоб фон дошки заповнював усю область під Header                              |

Header передає всі `menuButtonProps` спільному `Button`, який прокидає ref. AppShell володіє єдиним drawer state.

Стилізація компонентів використовує лише Tailwind utilities за [правилом репозиторію](../../AGENTS.md). Class markers на кшталт `.workspace-canvas` є селекторами для browser checks і не мають окремих CSS-визначень.

Native `dialog.showModal()` блокує фон. Tailwind utility `overflow-hidden!` на `html` блокує scroll; effect прибирає лише доданий ним клас і зберігає попередні класи та inline overflow. AppShell замикає Tab/Shift+Tab між доступними controls і закриває drawer через Escape, backdrop, свайп ліворуч і вибір дошки. Кнопки закриття в drawer немає. Після закриття фокус повертається до меню. При переході відкритого drawer до desktop фокус отримує постійна навігація. Якщо сфокусований desktop Sidebar зникає при звуженні, фокус переходить до меню.

Свайп праворуч починається в окремій смузі 20px біля лівого краю під Header. Зміщення понад 60px при вертикальному відхиленні менш як 40px відкриває навігацію. Свайп ліворуч усередині drawer закриває його за тими самими порогами. Обробники не встановлені на Board canvas; його горизонтальні жести зберігаються.

## Розміри та overflow

| Viewport     | Навігація                                   | Header       | Бічний відступ контенту |
| ------------ | ------------------------------------------- | ------------ | ----------------------- |
| `<768px`     | Drawer, 225px, не ширше viewport мінус 44px | мінімум 60px | 20px                    |
| `768–1439px` | Drawer, 260px                               | мінімум 68px | 32px                    |
| `≥1440px`    | Постійний Sidebar, 260px                    | мінімум 68px | 24px                    |

Висота Shell дорівнює `100dvh`. Header може збільшитися під масштабованим текстом; main отримує решту висоти. `min-width: 0` і `min-height: 0` дозволяють контенту звужуватися. Sidebar має власний вертикальний scroll. `WorkspaceBoard` залишає заголовок нерухомим, а `.workspace-canvas` володіє горизонтальним scroll колонок і має вертикальний відступ 4px (`-my-1 py-1`), щоб focus ring контролів біля його країв не обрізався; Sidebar, Header і заголовок дошки при цьому не рухаються, document не отримує overflow. Бічні відступи задані заголовку й canvas (не секції), тож canvas прокручується від краю до краю, а scrollbar карток крайньої колонки вміщується у відступ.

Ширина desktop Sidebar, висоти Header та відступи взяті з [desktop](https://www.figma.com/design/t0eIVx06rFihnswWhS8Q2V/?node-id=1058-1862), [tablet](https://www.figma.com/design/t0eIVx06rFihnswWhS8Q2V/?node-id=1058-7795) і [mobile](https://www.figma.com/design/t0eIVx06rFihnswWhS8Q2V/?node-id=1058-9676). Breakpoint 1440px, ширини overlay й пороги свайпа є узгодженими рішеннями реалізації. Вказані frames показують закриту мобільну навігацію. Menu asset походить із mobile node `1058:9685`; Sidebar logo використовує чинний UI-kit. Кольори використовують semantic tokens із наявних тем.

## `WorkspaceView` та компоненти

`WorkspaceUser` містить `username: string` `email: string` та `avatarUrl?: string | null`; `WorkspaceBoard` — `id`, `title`, `icon: BoardIcon` і необов'язкові `deleting` та `deleteError`. `WorkspaceView` приймає `user` та необов'язкові `boards` (за замовчуванням `[]`), `boardsStatus` (`'loading' | 'ready' | 'error'`, за замовчуванням `'ready'`), `activeBoardId`, `onCreateBoard`, `onSelectBoard`, `onEditBoard`, `onDeleteBoard`, `onRetryBoards`, `onOpenHelp`, `onLogout`, `logoutPending`, `onAddColumn`, `onEditColumn`, `onDeleteColumn`, `onAddCard`, `onEditProfile` та `onOpenFilters`. Відсутні callbacks замінюються модульним no-op. `WorkspaceView` також приймає `activeBoard` (`WorkspaceActiveBoard`): `idle`, `loading` (`role="status"`), `not-found` (`onBack` → `/home` без параметра), `error` (`role="alert"`, `onRetry`) або `ready` з `board: { title, background }` і `columns` (`WorkspaceColumnsState`: `loading` з `role="status"`, `error` з `role="alert"` та `onRetry`, або `ready` з `columns: { id, title }[]`). `WorkspaceHeader` отримує `user`, `menuButtonProps` та `onEditProfile`. `WorkspaceBoard` отримує `activeBoard`, `onCreateBoard` і callbacks колонок; для фону, відмінного від `none`, він задає динамічні CSS-змінні `--board-bg-mobile/tablet/desktop`, а Tailwind utilities `bg-(image:--board-bg-*)` з breakpoints 768/1440 обирають файл, тож браузер завантажує лише потрібний розмір. `data-board-background` містить id фону для browser checks.

AppHeader показує Theme та кнопку профілю з username і avatarUrl. Email не відображається в шапці. onEditProfile відкриває EditProfileModal. Filters відображається в заголовку вибраної дошки й disabled без ready-стану або onOpenFilters. Без вибраної дошки лишається підказка створення. Довга назва обрізається, повний текст доступний у title.

## Sidebar

`WorkspaceSidebar` презентаційний: без `useState`, даних і знання про drawer. Єдиний active-board стан — prop `activeBoardId`. Єдиний власник drawer — `AppShell`.

Порядок зверху вниз: Logo → `My boards` → рядок Create a new board → список дошок → Help card → Log out. Create розташований **над** списком. Реагує лише кнопка-плюс (`IconButton treatment="compact-add"`); текст не інтерактивний.

| Область | Правило |
| --- | --- |
| Root | `flex h-full min-h-0 flex-1 flex-col overflow-y-auto`, відступ 20px (<768px) / 24px (≥768px). Прокручується лише якщо Logo, footer і мінімум списку (96px) не вміщуються у viewport |
| Список | `.workspace-board-list`: `min-h-24 flex-1 overflow-y-auto`; єдиний внутрішній scroll. Рядки на всю ширину Sidebar без проміжків між ними (негативний margin списку компенсує відступ root); scrollbar списку тонкий (`scrollbar-width: thin`, колір `--text-sidebar-label`) |
| Footer | `.workspace-sidebar__footer`: Help card і Log out поза scroll-областю, тому довгий список їх не перекриває |

Стани списку: `loading` — `role="status"` і три placeholder; `error` — `role="alert"` і кнопка Try again (`onRetryBoards`); `ready` без дошок — «Your boards will appear here.»; `ready` — `ul` з рядками.

Активна дошка визначається лише prop `activeBoardId`, який `/home` бере з search param `boardId`; вибір дошки викликає перехід на `/home?boardId=<id>`. У stories вибір інтерактивний через локальний state обгортки.

Рядок дошки: native `<button>` (іконка 18px, назва з `truncate` і `title`) та окремі sibling-кнопки Edit і Delete (`IconButton`, glyph 16px, ціль 24×24, `aria-label` містить назву дошки). Активний рядок має `aria-current="true"`, поверхню `surface-sidebar-selected` і індикатор 4px біля правого краю Sidebar; його дії завжди видимі. Неактивний рядок приглушений; при hover/focus-within отримує `surface-sidebar-hover` і повний колір тексту. Дії неактивного рядка згорнуті лише на пристроях із `hover: hover` (ширина 0 без бічних рамок, `opacity-0`, а `-ms-1` компенсує gap рядка, тож місце під назву не займають) і розгортаються при hover/focus-within; на touch вони завжди видимі. Згорнуті кнопки лишаються у фокус-порядку (не `display: none`), тому Modal може повернути фокус на Edit неактивного рядка, а focus-within тоді знову їх показує. Edit і Delete викликають лише свої callbacks, вибір дошки не запускають. Вибір дошки викликає `onSelectBoard(board)`, а потім `closeNavigation()` (на desktop no-op).

Help card: рослина (`img2.png`, декоративна), текст (12px на <768px, 14px від 768px) «If you need help with TaskPro, check out our support resources or reach out to our customer support team.» з акцентом на `TaskPro` та текстова кнопка `Need help?` (`Button variant="ghost"` з іконкою `help`) → `onOpenHelp`. Форма й обробка звернення — #50.

Log out — наявний `LogoutButton`; `logoutPending` вимикає його й показує loading.

Кольорові ролі Sidebar описані в [themes.md](themes.md#ролі-sidebar). Кольори `ghost`-кнопок Edit, Delete і Need help? перевизначені на місці використання (як у `LogoutButton` та menu-кнопці Header): kit-кольори `ghost` нечитабельні на Violet Sidebar.

## Запуск і перевірки

Вхід або реєстрація відкриває `/home`. Потрібні запущені backend, PostgreSQL і чинна сесія. Команди та налаштування наведені в [Frontend README](../README.md#робота-над-workspace).

Browser checks використовують test-only API responses для поточного користувача й DOM content для overflow stress. Stories `Workspace/Sidebar` (Empty, Loading, Error, Filled, Active, LongNames) і `Workspace/AppShell` (Empty, Filled, WithBackground, NoColumns, WithColumns, ManyColumnsLongNames, ColumnsLoading, ColumnsError, BoardNotFound) містять демонстраційні дошки й колонки лише у файлах stories; `tests/workspace/columns.spec.ts` перевіряє порядок, створення, перейменування й reload, помилки форми/API, 0/1/багато колонок, довгі назви, клавіатуру, overflow на 375/768/1440px і axe у трьох темах; `tests/browser/workspace-sidebar.spec.ts` перевіряє кольори станів у трьох темах. Storybook не потрібен для запуску `/home`.

Компоненти споживають глобальні semantic tokens без окремого theme state.
