# Active Tasks

Last updated: 2027-01-02

## Сессия 2027-01-02 (62) — W24: пуш Studio-правок и исправление /changelog

Задача от Chief: запушить готовые коммиты `b42b7e7` и `25d1113`; в записи changelog от
2027-01-02 добавить пункт про сохранение имени, уже оканчивающегося на `.pdf`; исправить
неверную сноску «Entries before 2027…» (на странице остаются записи с 22.11.2026).

Что сделано:
- Запушены `b42b7e7` (feat(studio): shorten the path…) и `25d1113` (docs(agent): journal…),
  `b82cbb2..25d1113` в `origin/main`; untracked `localpdf-desktop-state-2026-10-08.txt` не тронут.
- `website/src/data/changelog.ts`: в запись 2027-01-02 добавлен пункт о `invoice.pdf.pdf` →
  `invoice.pdf` (четвёртый пункт, после Save & close).
- `website/src/pages/changelog.astro`: «Entries before November 2026…», неиспользуемая
  `const year` удалена.
- Проверки: `npm run build:web` — 93 страницы; в `website/dist/changelog.html` и
  `changelog.xml` есть `invoice.pdf.pdf` и исправленная сноска; `npm run audit:seo` — passed
  (45 URL, 94 страницы, 8 VideoObject); `npm run seo:lastmod` — `/changelog` уже 2027-01-02.
- Коммит `d4fa77a` — `fix(site): complete the changelog entry and correct the older-changes note`,
  запушен в `origin/main` (`25d1113..d4fa77a`).

## Сессия 2027-01-02 (61) — W23: короче путь от файла до готового PDF (все инструменты)

Задача от Chief (W23): сократить путь пользователя до результата во всех инструментах Studio;
внешний тест OpenMarketProject поставил 9.6/10 и 24/24, но зафиксировал 8 действий на Merge,
цель — 3–4 действия. Ограничения: не менять free-лимит 3 скачивания в сутки, цену Pro,
paywall и локальную обработку; не отправлять в прод; отчёт во внешний сервис не слать.

Что сделано:
- `src/app/react/studio-top-nav.tsx`: кнопка Download в шапке сразу экспортирует активный
  workspace с его именем (один клик, квота/телефония — через прежний `handleConfirmDownload`);
  рядом новая кнопка «Export options» (aria-label) открывает прежнюю модалку с переименованием,
  Share to phone и сертификатом redaction. Если у документа есть результат redaction verify,
  Download по-прежнему открывает модалку — предупреждение и сертификат не пропускаются.
  Исправлено двойное расширение (`invoice.pdf` больше не сохраняется как `invoice.pdf.pdf`).
- `src/v6/components/Studio/StudioShell.tsx` + `website/src/data/features/merge-pdf.ts`:
  лендинг Merge получил `appTool: 'merge-pdf'` (`?upload=1&tool=merge-pdf`). Studio дожидается
  конца всего батча импорта (`isImportingRef`) и при ровно двух непустых документах переносит
  страницы второго в первый (имя и порядок первого файла); при 3+ файлах авто-merge нет.
  Синхронный вызов merge в конце `handleIncomingFiles`, потому что последний `await` импорта
  успевал прогнать эффект с ещё поднятым флагом импорта.
- `src/v6/components/Studio/StudioEditWorkspace.tsx` + `use-studio-edit-controller.ts` +
  `src/styles.css`: кнопка «Save & close» (`data-testid="studio-edit-save-close-btn"`) для всех
  edit-инструментов кроме Protect (Protect сам возвращается в канвас): применяет изменения
  и закрывает редактор; при ошибке сохранения не закрывает. `applyChanges` возвращает boolean.
- Тесты: новый `e2e/merge-one-click.spec.ts` (2 файла → 1 документ 5 страниц и 1 клик по Download,
  файл называется `merge-first.pdf`; 3 файла не мержатся); `e2e/download-exit.spec.ts` обновлён
  под прямое скачивание (проверка модалки — через Export options); в
  `e2e/studio-edit-text-save.spec.ts` новый тест Save & close.
- Сайт: запись changelog от 2027-01-02 «Fewer clicks from file to finished PDF»; lastmod для
  `/features/merge-pdf` и `/changelog` — 2027-01-02.

Измерено (Playwright, системный Chrome, локальная прод-сборка dist на 4173):
- Merge из лендинга: было 6 действий (CTA, Upload, выбор 2 файлов, Merge, Export, Download
  в модалке), стало 4 (CTA, Upload, выбор 2 файлов, Download). 2 файла → 1 документ с именем
  первого и 5 страниц; 3 файла остаются тремя документами (2+2+2).
- Остальные инструменты: прямое скачивание убирает 1 действие везде, где экспорт идёт через
  шапку; у edit-инструментов Save & close убирает ещё 1 (вместо Save + Back to canvas).
  Convert-инструменты (Compress, OCR, JPG, Extract images, Auto-TOC) уже качают результат своей
  кнопкой; их путь 5–6 действий и не менялся — запуск после настроек осознанный; Privacy Check
  по-прежнему ведёт через Back to canvas (очищенная копия на канвасе), прямой кнопки скачивания
  в панели нет; PDF Info и Agent файл не выносят.

Проверки:
- `npm test` — 662/662, exit 0; `npm run build` — exit 0;
  `npm run audit:workerization:strict` — exit 0.
- eslint по изменённым файлам — 0 ошибок (36 старых warning).
- e2e (системный Chrome): `e2e/merge-one-click.spec.ts`, `e2e/download-exit.spec.ts`,
  `e2e/studio-edit-text-save.spec.ts` — 10 passed; ранее в отдельном прогоне
  `studio-edit-text-save.spec.ts` + `e2e/studio-edit.spec.ts` + `e2e/studio-edit-batch-save.spec.ts`
  — 6 passed.
- `npm run build:all` — exit 0 (приложение и сайт).
- `npm run build:web` — 93 страницы; `npm run audit:seo` — passed (45 URL, 94 страницы,
  8 VideoObject на 7 страницах), stale lastmod нет.

Коммит `b42b7e7` — `feat(studio): shorten the path from upload to a completed PDF`
(код, e2e, changelog, merge appTool). Журнал и lastmod — следующим коммитом.
Не запушено и не задеплоено — пуш за фаундером.

## Сессия 2026-12-29 (60) — официальное Chrome-расширение: правка FAQ и страница /chrome-extension

Владелец: поправить устаревшее утверждение на сайте, что официального Chrome-расширения нет,
и усилить продвижение расширения.

Проверено в репозитории и Chrome Web Store:
- официальное расширение — `LocalPDF - Private PDF Companion`, v3.0.0 (обновлено 2026-12-27),
  издатель UL-COIN, store id `mjidkeobnlijdjmioniboflmoelmckfl`, сайт `https://localpdf.online/`,
  репозиторий `https://github.com/ulinycoin/localpdf-extension` (Manifest V3);
- в Studio уже стоит ссылка «Get Chrome Extension» в конце рейла (`StudioToolRail.tsx:276`);
- расширение передаёт открытый PDF в Studio через `https://localpdf.online/app/studio?tool=…&lpHandoff=1`.

Изменено:
- новая страница `website/src/pages/chrome-extension.astro` + `website/src/data/chrome-extension.ts`:
  title `LocalPDF Chrome Extension — Private PDF Companion`, canonical `/chrome-extension`,
  секции «What the extension does», «How it works», «What the extension is not» (сторонний
  `LocalPDF Studio` по-прежнему не наш), права (`activeTab`, `storage`, `contextMenus`,
  `sidePanel`, `offscreen`, доступ к PDF-URL и `file:///*` с пояснением про `Allow access to file URLs`),
  6 вопросов FAQ, JSON-LD `SoftwareApplication` + `FAQPage`, одна CTA на Chrome Web Store;
- `website/src/pages/index.astro`: FAQ теперь называет официальное расширение, обновлены
  Organization (`sameAs`, описание), новый блок-баннер `#chrome-extension` после демо;
- `website/src/pages/localpdf.astro`: даты 2026-12-29, снят дисклеймер «браузерного расширения нет»,
  добавлены CTA, FAQ и описание официального расширения и граница со сторонним `LocalPDF Studio`;
- `website/public/llm.txt`, `llms.txt`, `localpdf-ai.md`: имя, store id и репозиторий официального
  расширения, строка-ответ в FAQ, ссылка на `/chrome-extension`;
- `SiteFooter.astro` и `SiteHeader.astro`: ссылка `Chrome Extension`; `FeaturePageTemplate.astro`:
  вторичная строка «Start from Chrome: get the official LocalPDF extension →» под CTA;
- `website/astro.config.mjs`, `website/src/data/route-sources.json`: `/chrome-extension` в sitemap
  (priority 0.8), lastmod; `website/src/data/changelog.ts`: запись от 2026-12-29; `lastmod.json`
  и `video-manifest.json` пересобраны через `npm run seo:lastmod` после коммита.

Проверено:
- `npm run release:check` — exit 0 (включает `npm test`, `npm run build`, `build:all`,
  `billing:preflight`, `audit:workerization:strict`, `audit:seo`);
- `npm run build:web` — 93 страницы, exit 0; `npm run audit:seo` — passed, 45 URL, 94 страницы,
  8 VideoObject на 7 страницах;
- в собранном `website/dist/chrome-extension.html` — правильные title/canonical, обе схемы,
  кнопка «Add to Chrome — free», 13 строк прав, FAQ показывают `3 downloads` и `$9.50`;
  `/chrome-extension` есть в `sitemap-0.xml`, ссылка `/chrome-extension` — на всех 93 страницах
  (футер); на главной нет старой фразы про отсутствие расширения; store URL отвечает 200.

Коммит `2031a93` — `feat(site): name the official Chrome extension and add its page`
(сайт, llm-файлы, changelog, lastmod). Журнал — отдельным коммитом.
Не запушено и не задеплоено — пуш за фаундером.
Дальше: продвижение — Промо (YouTube Short + описание), Расширение (листинг Chrome Web Store:
название/описание/скриншоты, ссылка на `/chrome-extension` после деплоя), без публикации без OK владельца.

Промежуточно 2026-12-29 (W21, Расширение): листинг CWS сверен — live title `LocalPDF - Private PDF Companion`,
summary `Privacy-first PDF tools directly in your browser.` (без ключевых слов), 5 скриншотов и видео
совпадают с `promo-v3/`; подготовлены title `LocalPDF - PDF Tools: Compress, Sign, OCR`, summary
`Compress, sign, edit and OCR PDFs in Chrome — no uploads. Private PDF tools that run in your browser.`,
description 1532 симв. и чек-лист дашборда (`localpdf-extension/promo-v3/listing.md`); в репо расширения
коммит `65b4da9` (manifest name/description/homepage_url → `/chrome-extension`, version 3.0.1, zip 85 361 байт),
не запушен и не опубликован. Владельцу: сначала деплой V6 `2031a93`, затем загрузка zip 3.0.1 и вставка
description, Privacy practices, проверить промо-плитки.
Обновление 2026-12-29: владелец попросил загрузить zip v3.0.1 — найден локальный refresh-токен
(`~/.config/localpdf-webstore/tokens.json`, OAuth scope `chromewebstore`), ZIP загружен в черновик
Chrome Web Store API v1 (`uploadState: SUCCESS`, в черновике `crxVersion: 3.0.1`); НЕ отправлен на
review/publish — ждём деплой `/chrome-extension`. API листинг не редактирует (только upload/publish),
поэтому Description из `localpdf-extension/promo-v3/listing.md` владельцу нужно вставить в дашборде
вручную (Title/Summary идут из манифеста 3.0.1).

Обновление 2026-12-29 10:20: владелец заменил description в дашборде и дал «пуши и отправляй на проверку».
Запушены V6 `5e52719..06b0638` (сайт, /chrome-extension) и репо расширения `5927814..65b4da9`; прод
отдаёт `https://localpdf.online/chrome-extension` (200, title `LocalPDF Chrome Extension — Private PDF Companion`),
страница есть в sitemap, на главной и в `/localpdf` — ссылка на Chrome Web Store. Через Chrome Web Store
API v1.1 отправлен на review/publish v3.0.1 (`POST .../publish?publishTarget=default` → `status: OK`).
Открытый хвост: в `website/src/data/chrome-extension.ts` константа версии ещё `3.0.0` (живой стор пока 3.0.0) —
поднять до `3.0.1` после одобрения ревью.

## Сессия 2026-12-29 (59) — /localpdf: 4 клона и синхронизация LLM-файлов

Владелец: обновить `/localpdf` — таблица доменов от 2026-08-01, нет четырёх новых клонов
(`uselocalpdf.com`, `localpdf.me`, `localpdf.app`, `local-pdf.com`); привести к тому же виду
`llm.txt` и `localpdf-ai.md`; страница уже в индексе как «Official Local PDF Editor».

Скан 2026-12-29 (curl, browser UA): все четыре клона активны и отдают PDF-инструменты; `localpdf.tech`
теперь активный отдельный PDF-сервис (был parked), `localpdf.com` — пустой parked, `localpdf.io` —
macOS chat-app. Итого в таблице 12 доменов.

Изменено:
- `website/src/pages/localpdf.astro`: дата скана 2026-12-29; 4 новых клона со статусом
  `Unrelated clone`; `localpdf.tech` → `Separate project`; легенда, вводный текст, блок
  «What it is not» и FAQ про клоны/`.tech`; `extensionCheckDate` и старый текст про
  отсутствие официального расширения не тронуты (там остаётся неточность — Studio ведёт в Chrome Web Store).
- `website/public/llm.txt`, `website/public/llms.txt`: четыре клона и дата 2026-12-29 в заметке;
  в `llm.txt` — полная таблица 12 доменов, ключ статусов, FAQ про клон.
- `website/public/localpdf-ai.md`: дата 2026-12-29, таблица 12 доменов, разделы «What it is not»,
  FAQ про `.tech` и клоны, футер.
- `website/src/data/lastmod.json`: `/localpdf` → 2026-12-29.

Проверено:
- `npm run build:web` — 92 страницы, exit 0; `npm run audit:seo` — passed.
- Собранные файлы: в `localpdf.html` 12 строк данных (13 `<tr>` с шапкой), 4 `Unrelated clone`,
  дата 2026-12-29, нет 2026-08-01; все новые домены есть в `llm.txt`/`llms.txt`/`localpdf-ai.md`;
  в sitemap `/localpdf` lastmod 2026-12-29.
- `npm run release:check` — exit 0: `npm test` 662/662, `npm run build`, `build:all`,
  `billing:preflight` (passed, 1 прежнее предупреждение overlap), `audit:workerization:strict`
  0 замечаний, `audit:seo` passed.
- `npm run lint` — exit 1: 65 ошибок / 209 предупреждений, прежние в `cli/`, `test/`, `zapier/`;
  изменённые файлы не затронуты.

Статус: вошло в коммит `2031a93` (сессия 60) вместе с правкой про официальное Chrome-расширение;
не запушено и не задеплоено.

## Сессия 2026-12-25 (58) — SEO-замечания Ahrefs: title/meta и ItemList

Задача от Chief (чат LocalPDF): сократить 2 длинных title и 8 meta description, добавить
ItemList schema на `/compare` и `/features`. Без деплоя.

Изменено:
- title: `shrink-scanned-client-packet-before-sending.mdx` (итог 68 с суффиксом
  «| LocalPDF Blog»), `pdf-mcp-server.astro` (62).
- meta description ≤160: `index.astro` (145), `changelog.astro` (155),
  `compare/localpdf-vs-inkleaf-vs-killerpdf.astro` (151),
  `data/features/check-redacted-pdf.ts` (157), `compress-pdf-to-1-mb.ts` (151),
  `compress-pdf-to-500-kb.ts` (159), `redact-pdf.ts` (151), `localpdf.astro` (156).
- ItemList: `compare.astro` (6 ListItem) и `features.astro` (9) добавлены как `mainEntity`
  рядом с `hasPart`, по образцу `/changelog`.
- `lastmod.json`: 12 затронутых маршрутов → 2026-12-25.

Проверено: `npm run build:web` (92 страницы), `npm run audit:seo` passed; длины title/meta по
собранному HTML — все ≤70/≤160; JSON-LD разбирается, ItemList на месте.

Коммит `5e52719` (только `website/`, без `.agent/tasks.md`), запушен в `origin/main`
`c970231..5e52719`; Vercel выкатил прод. Живые страницы (fetch с cache-bust):
`/pdf-mcp-server` title 62, блог 68; meta на 8 страницах 145–159; `/compare` ItemList 6,
`/features` ItemList 9. Все 12 проверенных URL — 200 OK с новыми значениями.
`npm run billing:preflight` passed (1 прежнее предупреждение об overlap id).

## Сессия 2026-12-22 (57) — Текст под плашкой в /Root/Outlines (кейс SPARK 21.12)

Владелец: текст «удалён» плашкой/чисткой, но читается через `/Root/Outlines` (закладки); в
`src/plugins/privacy-audit` проверки Outlines не было.

Причина:
- `auditPrivacy` читал page text/coveredText, metadata/XMP, JS, вложения, аннотации и формы, но не
  каталоговое дерево `/Root/Outlines`; в `PrivacyStructureReport` не было поля закладок.
- `sanitizePrivacyBytes` (`stripStructure`) удалял metadata/XMP/JS/вложения/Annots/AcroForm, но не
  трогал `/Outlines`; заголовки закладок оставались и в каталоге, и в объектах файла.
- `checkRedaction` считал hiddenStructure без закладок; `verifyRedactedPdf` (whiteout) проверял
  metadata/XMP, но не декодированные названия закладок.
- UI Privacy Check и страница /features/check-redacted-pdf не упоминали закладки.

Исправлено:
- Новый `src/services/pdf/pdf-outlines.ts`: `readOutlineTitles(doc)` обходит вложенное дерево
  `/Outlines` (`First`/`Next`) и декодирует `PDFString`/`PDFHexString`; `removeOutlines(doc)`
  удаляет каталоговую ссылку и все indirect-объекты дерева из контекста (иначе unreachable-объекты
  могли остаться в raw bytes), возвращает число удалённых закладок.
- `privacy-audit/audit.ts`: `PrivacyStructureReport.outlines: string[]`; audit заполняет его
  (и пустой массив для encrypted stub).
- `privacy-audit/sanitize.ts`: `stripStructure` вызывает `removeOutlines`, в результате
  `structure.outlines` — число удалённых; объекты закладок удаляются до page-edit pass.
- `plugins/privacy-audit/logic/index.ts`: residual с закладками → ошибка очистки;
  `metadataLeaks` учитывает `structure.outlines`; сертификат не выдаётся, если закладки остались.
- `redaction-check/audit.ts`: `hiddenStructure` включает `structure.outlines`.
- `redact-verify/verify-service.ts`: `checkMetadataXmp` получает redactedStrings и падает, если
  название закладки содержит redacted-строку (case-insensitive substring).
- UI: `plugins/privacy-audit/ui/index.tsx` и `StudioPrivacyAuditPanel.tsx` показывают Bookmarks
  (число и до 3 названий); подпись проверки metadata_xmp → «Metadata / XMP / bookmarks».
- `website/src/data/features/check-redacted-pdf.ts`: в capabilities/section/FAQ добавлены bookmark
  titles; `website/src/data/changelog.ts`: запись 2026-12-22; `lastmod.json`: `/changelog`,
  `/features/check-redacted-pdf` → 2026-12-22.

Тесты:
- `pdf-outlines.test.ts` — вложенные закладки читаются и удаляются (3 шт.).
- `privacy-audit/audit.test.ts` — audit видит Title закладки.
- `privacy-audit/sanitize.test.ts` — sanitize удаляет закладки, raw bytes не содержат title;
  SPARK-сценарий: покрытая строка + закладка с тем же текстом → covered 1/outline 1, после чистки
  0/0 и raw leak нет.
- `redaction-check/audit.test.ts` — закладка без covered page text даёт verdict hidden-structure.
- `redact-verify/verify-service.test.ts` — закладка с redacted-строкой валит metadata_xmp.

Проверено: `npm test` 662/662; `npm run build` exit 0; `audit:workerization:strict` 0;
`build:web` 92 страницы; `audit:seo` passed; eslint по изменённым файлам 0 ошибок (общий `npm run
lint` падает на существующих 65 ошибках в cli/ и др. — не связано с задачей). E2E-проверка на
реальном PDF с outline, созданном MuPDF: before outlines ['Confidential salary line'], after
sanitize outlines [] и rawLeak []; catalog Outlines отсутствует.

Коммит `3199e99` (фикс Outlines + тесты + changelog/журнал), запушено `e2ea99e..3199e99` в
`origin/main`. Прод проверен: `/changelog` содержит запись «Privacy Check now catches text hidden
in PDF bookmarks», `/features/check-redacted-pdf` — bookmark titles, `/features/edit-pdf` отдаёт
`localpdf-edit-text.mp4` (W17 уже в проде), `/app/studio` — бандл `assets/index-CDB92Hzd.js`.

## Сессия 2026-12-21 (56) — Новый edit-text ролик на /features/edit-pdf (W17)

Задача от Промо: заменить highlight-демо на новый edit-text ролик, сохранив add-text.

- Скопированы `website/public/demo/localpdf-edit-text.mp4` (9.875 с, 1200×750, 24 fps, sha256
  `c02f92958618ef5db686fd5424436451821e1deedf281fa37642e7258efad015`) и
  `localpdf-edit-text-poster.webp` (`2b7ebd3f29a039a557222933f50010267e451da0e95653ff1cb6dd3c404e1a23`).
  Старые `localpdf-highlight-pdf-text.mp4`/`-poster.webp` оставлены на диске (не удалялись).
- `website/src/data/features/edit-pdf.ts`: первый demoVideos-элемент заменён на edit-text
  (`contract-edit.pdf`, title pill «Fix a typo in a PDF without uploading», чип «No upload — the
  files stay in this tab», Text tool, строка «Schedual A in line with the timelines agreed in
  writing.», исправление Schedual → Schedule, Save, тост «Changes applied to PDF page.»,
  кроссфейд); add-text оставлен вторым.
- `scripts/gen-video-manifest.mjs`: старые клипы, оставленные на диске для отката, больше не валят
  coverage-проверку — выводят note; phantom-проверка (страница ссылается на отсутствующий файл)
  осталась. Иначе `seo:lastmod` падал бы после удаления highlight из данных.
- `video-manifest.json`: новый клип `PT10S`, uploadDate `2026-12-21T20:01:22.992Z` (до коммита;
  после коммита `seo:lastmod` уточнит дату); highlight остался в манифесте как архивный.
- `lastmod.json`: `/features/edit-pdf` → 2026-12-21.

Расхождение с описанием Промо: в самом клипе редактор открывается на **114%** (не 235%), в панели
Typography стоит **Size 12** (не 13), B не выглядит включённым. Транскрипт написан по фактическим
кадрам (114%, Helvetica, size 12), без 235/13/Bold.

Проверено: `npm run build:web` — 92 страницы; `npm run audit:seo` — passed; в
`website/dist/features/edit-pdf.html` два video: `localpdf-edit-text.mp4` + `localpdf-add-text-to-pdf.mp4`
и их постеры; старый highlight не упоминается ни в одной собранной HTML-странице; старые файлы
физически на месте в `public/demo/` и `dist/demo/`; VideoObject нового клипа — «Fix a typo in a PDF
without uploading»; YouTube-ссылка на странице осталась.

Коммит `e2ea99e`; запушен владельцем в `origin/main`. Прод `/features/edit-pdf` отдаёт `localpdf-edit-text.mp4` (проверено 2026-12-22).

## Сессия 2026-12-21 (55) — Пакет по недельному радару (сверка с Аналитиком #W16)

Сверка с Аналитиком (GSC 13–19.12 к 06–12.12): compress 304/33 (было 238/15, поз. 4.7 vs 5.8),
merge 247/32 (230/26, поз. 4.8), edit+sign 310/37 (240/35), ocr 124/3 (59/1, поз. 10.4),
scanned client packet 16–21/0; сайт 341 клик / 3870 показов / CTR 8.8% / поз. 8.3 против
317 / 3759 / 8.4% / 7.3. Аналитик подтвердил: OS-запросы мизерные (windows 3, mac 6, android 1,
linux 0) — отдельные H2 под ОС не делать; /private-pdf-editor — 188 слов/2 H2 (сходится с моими
185), расширять; приоритеты: Compress → Merge → /private-pdf-editor → OCR → новый гайд.

Пакет изменений (один коммит):
- `website/src/data/features/compress-pdf.ts`: H2 «Compress a PDF to a size limit (200 KB / 500 KB
  / 1 MB)» (было «Compress to a target size...»), «How to compress a PDF locally» (3 шага + Network),
  «How to shrink a scanned client packet locally»; одна строка про Windows/Mac/Linux/Android — в
  браузере; FAQ про 200 KB лимит; ссылка на новый гайд. Title не менялся.
- `website/src/data/features/merge-pdf.ts`: metaTitle → `Merge PDF Locally Without Uploading | LocalPDF`,
  metaDescription под «combine scans, certificates and packet pages in your browser. No account;
  works offline»; H2 «Join PDFs offline», «Merging intake scans and client packets»; FAQ про
  локальный merge; ссылка на гайд.
- `website/src/data/features/ocr-pdf.ts`: metaTitle с Free; H2 «OCR PDF locally — free, no upload»;
  FAQ «Is PDF OCR free?» и «Which PDF tools do OCR locally?»; ссылка на гайд.
- `website/src/pages/private-pdf-editor.astro`: H2 «Edit, sign, redact and merge PDFs on your device»
  и «When to edit in a browser instead of uploading» (≈+300 слов, OS-строка, Network-проверка,
  фраза про safest PDF editors for sensitive business documents).
- Новый гайд `website/src/content/blog/shrink-scanned-client-packet-before-sending.mdx`
  («How to Shrink a Scanned Client Packet Before Sending It»): merge → OCR → compress to limit →
  Network/Privacy Check; 200 KB/500 KB/1 MB, 5.01 MB → 688.8 KB, 0 bytes sent to server перефразирован
  под copy-audit; 4 H2 по шагам. Добавлен в `sitemapAllowList` (`website/astro.config.mjs`) и
  `route-sources.json`; blog-пост не noindex, есть в sitemap и blog hub.
- `website/src/data/lastmod.json`: изменённые feature-страницы, /private-pdf-editor и новый гайд —
  2026-12-21.

Проверено: `npm run build:web` — 92 страницы; `npm run audit:seo` — passed (44 URL, 8 VideoObject
на 7 страницах); в собранных страницах проверены новые H2/meta/FAQ, YouTube-ссылка осталась; новый
гайд собран, не noindex, есть в sitemap и `blog.html`.

Коммит `71b47ac` (один пакетный коммит), запушено `59c10e3..71b47ac` в `origin/main`. Прод проверен:
на `/features/compress-pdf` есть «How to shrink a scanned client packet locally», на
`/features/merge-pdf` — «Join PDFs offline» и новый title, на `/features/ocr-pdf` —
«OCR PDF locally — free, no upload», на `/private-pdf-editor` — «When to edit in a browser instead
of uploading»; новый гайд и `/features/merge-pdf` отдают 200, гайд есть в sitemap.

## Сессия 2026-12-20 (54) — Ссылка на YouTube под демо-роликами

Задача от Промо: добавить под демо-роликами спокойную вторичную ссылку на канал
https://www.youtube.com/@Localpdf_v6 (без UTM, не трогая шапку/футер и основные CTA).

- Найдены все места с `<video>`: `website/src/pages/index.astro` (CANVAS DEMO, figure),
  `website/src/components/marketing/FeaturePageTemplate.astro` (блок Canvas demo под условием
  `page.demoVideos`), `website/src/pages/private-pdf-editor.astro` (свой figure). Других нет.
- В каждом добавлено `<p class="demo-more"><a href="https://www.youtube.com/@Localpdf_v6"
  target="_blank" rel="noopener noreferrer">More quick PDF demos on YouTube →</a></p>`.
  Стили `.demo-more` (мелкий muted-текст, подчёркнутая ссылка, hover accent) — в
  `website/src/layouts/MarketingLayout.astro`.
- `website/src/data/lastmod.json`: `/` и `/private-pdf-editor` → 2026-12-20;
  `video-manifest.json` пересобран (`seo:lastmod`), uploadDate compress-клипа уточнён.

Проверено: `npm run build:web` — 91 страница; `npm run audit:seo` — passed. Страниц с `<video>` —
7: `/`, `/features/compress-pdf`, `/features/edit-pdf`, `/features/merge-pdf`,
`/features/protect-pdf`, `/features/sign-pdf`, `/private-pdf-editor`; на каждой ровно одна ссылка
с нужными href/target/rel и текстом. Страниц со ссылкой без видео нет (feature-страницы без
`demoVideos` ссылку не получают).

Коммиты `ab3a69d` (ссылки) + `0c5a880` (журнал), запушено `f418aaf..0c5a880` в `origin/main`.
Прод проверен: на `/`, `/features/compress-pdf`, `/features/merge-pdf`, `/private-pdf-editor` —
`<video` и ровно одна ссылка `youtube.com/@Localpdf_v6` с `target="_blank"` и
`rel="noopener noreferrer"`; на `/features/ocr-pdf` (без демо) видео и ссылки нет.

## Сессия 2026-12-20 (53) — Демо-ролик Compress PDF на /features/compress-pdf

Задача от Промо: добавить новый демо-ролик на страницу Compress PDF, снятый с прод-версии.

- Скопированы `website/public/demo/localpdf-compress-pdf.mp4` (13.38 с, 1200×750, 24 fps, H.264,
  sha256 `829d9a7adc8c40cb48cbdfa8096a1d4e873f7d71451132898c42b635ac82ab87`) и
  `localpdf-compress-pdf-poster.webp` (sha256 `50c09317666e0fe40851c52c844e3926153018cd0679c8275c230c39f629d4f2`).
- В `website/src/data/features/compress-pdf.ts` добавлен `demoVideos` (одна запись) с alt, caption,
  title, description и transcript по фактическому ролику: invoices-scan-2026.pdf (6 pages · 5.0 MB),
  Strong, Processing «Worker executing in private sandbox · 0 bytes sent to server», результат
  Saved 4.33 MB (87%) · 5.01 MB → 688.8 KB, invoices-scan-2026-compressed.pdf 688.8 KB, Download,
  кроссфейд в канвас; упомянуты плашка «Compress a 5 MB PDF without uploading» и чип.
- `website/src/data/video-manifest.json`: новый клип `PT13S`, uploadDate
  `2026-12-20T09:56:35+02:00`; обновлён uploadDate у drag-клипа после перегенерации.
- `website/src/data/lastmod.json`: `/features/compress-pdf` → 2026-12-20 (после коммита
  `seo:lastmod` сошёлся с датой коммита).

Проверено: `npm run build:web` — 91 страница; `npm run audit:seo` — passed (VideoObject 8 объектов
на 7 страницах); в `website/dist/features/compress-pdf.html` (Astro кладёт страницу .html, не
index.html) есть секция Canvas demo с новым mp4 и постером, старых путей нет; sha256 файлов в
`website/dist/demo/` совпадают с новыми; VideoObject name/description/duration/uploadDate обновлены.

Коммит `1c278a1` (фикс) + `9431762` (журнал), запушено `fe575fc..9431762` в `origin/main`. Прод проверен: `/features/compress-pdf` содержит Canvas demo и `/demo/localpdf-compress-pdf.mp4`; sha256 mp4 `829d9a7a…` и постера `50c09317…` совпадают с новыми; VideoObject на странице — `Compress a 5 MB scanned PDF to 689 KB in the browser`, duration PT13S, uploadDate 2026-12-20T09:56:35+02:00.

## Сессия 2026-12-20 (52) — Новый демо-ролик на главной

Задача от Промо: заменить демо-ролик на главной на одобренный владельцем
`/tmp/homedemo/home-drag-v2.mp4` (9.67 с, 1200×750, 24 fps, H.264, 165 КБ, без звука) и постер
`home-drag-v2-poster.webp` (43 КБ).

- Заменены `website/public/demo/localpdf-drag-pages-between-documents.mp4` (sha256
  `2e0811855d610a52360801f64392d679c4f9af268bd8cdb481cd89749e036866`) и
  `...-poster.webp` (`b9b244e3938a42358ce84c8ec2871335af07be5626012586a1623e5891732d93`).
- `website/src/data/page-demo-videos.ts` для `/`: alt, description, transcript переписаны на
  contract.pdf (3 стр.) / invoice.pdf (2 стр.); 3-я страница SCHEDULE A — DELIVERABLES
  перетаскивается в invoice.pdf (2/3), затем возвращается обратно (3/2) — состояние для лупа.
  Упомянут постоянный чип «No upload — the files stay in this tab». title не менялся,
  figcaption в index.astro не менялся.
- `website/src/data/video-manifest.json`: duration `PT10S`, uploadDate
  `2026-12-20T09:06:00+02:00` (пересобрано `npm run seo:lastmod` после коммита).
- Плашка-заголовок «Drag a page from one PDF into another» есть в самом mp4: видна примерно с
  0.7 с до ~2.8 с, затем фейд-аут; чип «No upload — the files stay in this tab» виден весь ролик.
  Перерендер не требовался. В первом отчёте я ошибочно написал, что плашки в видео нет:
  проверял кадры 0.2/3.0 с и пропустил 1.5 с. Исправлено: transcript и description в
  `website/src/data/page-demo-videos.ts` дополнены упоминанием плашки (коммит `4fea5b1`).

Проверено: `npm run build:web` — 91 страница; `npm run audit:seo` — passed; VideoObject на главной
получил новый description/transcript/duration; в `website/dist/index.html` остался только новый
src, старых `workspace-a`/`workspace-b` нет; sha256 видео и постера в `website/dist/demo/` совпадают
с новыми исходниками.

Коммиты `aa016e4` (ролик, постер, метаданные) и `4fea5b1` (плашка в transcript/description), docs `0402152`/`d80daad`; запушено `fe575fc..9431762` в `origin/main`. Прод проверен: на главной `/demo/localpdf-drag-pages-between-documents.mp4` sha256 `2e081185…`, постер `b9b244e3…`; VideoObject duration PT10S, description/transcript с плашкой; `/features/compress-pdf` отдаёт демо Compress.

## Сессия 2026-12-18 (51) — Закрыть бренд: LocalPDF.online vs LocalPDF Studio

Задача: проверить позицию localpdf.online по «localpdf» и «local pdf editor», закрепить
«LocalPDF.online» в title/h1, добавить Organization/WebSite разметку и факт-блок
«LocalPDF.online — сайт, LocalPDF Studio — сторонние расширения».

Проверка выдачи: по приложенной владельцем выгрузке GSC от 2026-12-18 (2026-09-17..2026-12-16):
`localpdf` — 958 показов, 462 клика, CTR 48.2%, поз. 1.17; `local pdf editor` — 739/188, CTR 25.4%,
поз. 1.47; `local pdf` — 570/202, CTR 35.4%, поз. 1.42. В Google бренд уже №1–2; прежняя оценка по
внешнему поисковому API (в топе localpdf.es) как позиция Google не подтвердилась. Реальная зона
путаницы — запросы про расширение: `localpdf studio` 247 показов/13 кликов/поз. 3.44,
`local pdf studio` 188/7/5.41, `local-pdf-studio` 7/0/7.86 (итого 442 показа, 20 кликов).
Страница `/localpdf` в GSC показов не имеет (в списке страниц её нет) — нужна индексация и
внутренние ссылки; ссылка с главной уже добавлена в факт-блок.

Изменено:
- `website/src/pages/index.astro`: title `LocalPDF.online — Local PDF Editor, Private & Offline`;
  h1 `LocalPDF.online — Local PDF Editor, Merger & OCR in Your Browser`; description/og обновлены;
  WebSite/Organization/SoftwareApplication переведены на `LocalPDF.online` с `@id` и связкой
  `publisher`; из alternateName убран `LocalPDF Studio` (это сторонние расширения); FAQ-вопрос
  про официальность LocalPDF Studio; видимый факт-блок `#official-site`.
- `website/src/utils/video-object.ts`: publisher Organization → LocalPDF.online с тем же `@id`.
- `website/src/pages/localpdf.astro`: title/h1 про LocalPDF.online; добавлены Organization/WebSite
  в schema; блок и FAQ про сторонние расширения LocalPDF Studio; строка в «What it is not»;
  extensionCheckDate 2026-12-18.
- `website/public/llms.txt`, `website/public/llm.txt`: дисклеймер про сторонние расширения
  LocalPDF Studio; описание страницы /localpdf в llms.txt.
- `website/src/data/changelog.ts`: запись от 2026-12-18.

Проверено: `npm run build:web` — 91 страница; в собранном `index.html` title/h1 содержат
`LocalPDF.online`, WebSite/Organization — `LocalPDF.online` + alternateName `LocalPDF`, `Local PDF`,
факт-блок на месте; `/localpdf` собран с title/h1 про official site и факт-блоком; sitemap содержит
`/localpdf`; `npm run audit:seo` — passed (0 warnings). В `website/src/data/lastmod.json` вручную
проставлен 2026-12-18 для `/`, `/localpdf`, `/changelog`, иначе audit видел stale lastmod до коммита.
Позиции по `localpdf` / `local pdf editor` подтверждены выгрузкой GSC (см. выше).

После ревью владельца убрал имя стороннего расширения из title `/localpdf` (теперь `LocalPDF.online —
Official Local PDF Editor`) и из H2 факт-блока на главной (`Is this the official LocalPDF site?`);
точная формулировка «LocalPDF.online — сайт, LocalPDF Studio — сторонние расширения» осталась в тексте.

Коммит `2a91848` (сайт) + `cad0a4d` (журнал), запушено `2192ea5..cad0a4d` в `origin/main`.
Прод проверен: `/app/studio` отдаёт новый бандл `assets/index-Dn8-Us50.js`; `/` и `/localpdf` — новые
title/h1, Organization/WebSite = LocalPDF.online, факт-блок на месте; `/changelog` содержит бренд-запись;
`/localpdf` есть в sitemap.

## Сессия 2026-12-18 (50) — Экспорт не раздувает PDF со shared-ресурсами

Владелец: `PDF_Reader_Новогоднее меню Сборник.pdf` (71 стр., 19.7 МБ) после редактирования и
скачивания вырастает до 285.8 МБ (`~/Downloads/PDF_Reader_Новогоднее меню Сборник.pdf.pdf`).

- Причина: `src/v6/studio/pipeline/pipeline.worker.ts` копировал каждую страницу отдельным
  `outputDoc.copyPages(srcDoc, [pageIndex])`. Каждый вызов создаёт новый `PDFObjectCopier`, поэтому
  общие объекты (одна картинка на 69 страницах, шрифты) клонируются заново на каждую страницу:
  исходник 203 image-объекта (8.5 МБ) → в скачанном 1080 объектов (261.5 МБ), 879 дублей.
- Исправлено: вынес `buildReorderedPdfBytes` в `src/v6/studio/pipeline/reorder-pdf.ts`;
  страницы одного `sourceFileId` копируются одним пакетным вызовом `copyPages`, затем
  собираются в исходном порядке последовательности с поворотами; дубли страниц и несколько
  источников поддержаны. `pipeline.worker.ts` теперь только вызывает сборщик.
- Тест: `reorder-pdf.test.ts` — shared image на 3 страницах остаётся одним image-потоком; порядок,
  повороты, несколько источников и дубли страниц.

Проверено на реальном файле: per-page copy (старое поведение) — 285.8 МБ; пакетное копирование
71 страницы — 19.8 МБ; один отредактированный лист (`applyStudioTextEditsToPdfBytes` 19.8 МБ)
+ 70 страниц исходника — 24.2 МБ. `npm test` 656/656; `npm run build` exit 0;
`npm run build:web` 91 страница; `audit:workerization:strict` 0; eslint — 0 ошибок.
Коммит `66d2f2b` (фикс), запушено `2192ea5..cad0a4d` в `origin/main`; релизный гейт
`npm run release:check` — exit 0 (656/656, billing:preflight passed, SEO audit passed). Запись в
changelog и правки сайта вошли в `2a91848`; прод отдаёт `assets/index-Dn8-Us50.js`.

## Сессия 2026-12-17 (49) — Edit Text: плашка не накрывает соседние строки при плотном интерлиньяже

Владелец на `Новогодние_рецепты_Бонус(corrected).pdf.pdf`, стр. 11, заголовок Type3 29,3 pt
с межстрочным 24 pt: «нахлест на верхнюю строку мы вроде фиксили?» Плюс остановил попытку
подгонять `gap` под конкретный документ («костыль»).

- Причина: `textInkVerticalBounds` использовал фиксированные 0,95/0,25 em (1,2em всего), а
  у заголовка интерлиньяж 0,82em — плашка залезала на соседнюю строку.
- Первая попытка (подбор `gap` и расширение до 1em) отклонена владельцем как подгонка под файл и
  откачена. Осталось общее решение: `measureTextInkExtentsEm` в `inline-text-utils.ts` измеряет
  фактические чернила текста строки через canvas `measureText().actualBoundingBoxAscent/Descent`
  (фолбэк 0,95/0,25 em без DOM); `cssFontFamilyFor` вынесен в `inline-text-utils.ts` и общий для
  `StudioPageEditor.tsx` и `TextTool.ts`. `TextTool.ts` строит плашку по измеренным extents строки.
- Тесты: `inline-text-utils.test.ts` (+2: measured extents для плотного leading, fallback без DOM).
- Проверено в Chromium на стр. 11: клик по первой строке заголовка больше не обрезает вторую
  (скриншоты `/tmp/title2-click-0.png`), клик по второй не задевает первую.
- Отдельное ограничение этого файла (не баг плашки): шрифт Type3 без встраиваемого файла, поэтому
  превью рисует извлечённый текст (смешанный регистр) Helvetica, хотя на листе он прописной;
  сохранить его WYSIWYG-шрифтом нельзя без данных шрифта. Текст лежит в Form XObject (см. п. 16
  Future candidates по Whiteout).

Гейты: `tsc` 0; `npm test` 654/654; `npm run build` exit 0; `audit:workerization:strict` 0;
eslint изменённых файлов 0 ошибок; e2e `studio-edit-text-save` + `studio-inline-edit` 6 passed.
Коммит `edc596f` (фикс) + `27675b0` (журнал), запушено `aafcc43..27675b0` в `origin/main`.
Прод: `/app/studio` отдаёт `assets/index-BsaGANwN.js`, запись в `/changelog` на месте.

## Сессия 2026-12-17 (48) — Перелистывание страниц внутри Edit-воркспейса

Владелец: «многостраничный документ, при использовании инструмента, нужно сохранять изменения,
затем возвращаться в студио. можем реализовать перелистывание страниц прямо в инструменте?» —
подтвердил делать (черновики + сохранение всех страниц).

- `use-studio-edit-controller.ts`: черновики по страницам в `draftsRef` (elements + history), при
  уходе со страницы текущее состояние сохраняется в черновик, при возврате восстанавливается;
  `goToPage(delta)` меняет `editSession` через `syncEditSessionTarget` и синхронизирует выбор
  страницы в Studio; смена страницы не сбрасывает undo/redo-историю сохранений; `hasDirtyChanges`
  учитывает черновики других страниц; `applyChanges` собирает все черновики (включая текущую
  страницу), сохраняет каждую изменённую страницу одним заходом, обновляет `fileId`/превью,
  кладёт один командно-сохраняемый checkpoint (Undo Save откатывает все страницы), при частичной
  ошибке оставляет черновики только неудавшихся страниц. При загрузке страницы очищаются
  выделение, текстовый редактор, text-layer и режим добавления текста.
- `StudioEditWorkspace.tsx`: в шапке кнопки Prev/Next + «Page X / Y» (`data-testid`
  `studio-edit-page-nav`, `studio-edit-page-indicator`, `studio-edit-prev-page`,
  `studio-edit-next-page`), PageUp/PageDown (кроме фокуса в input/textarea), перед сменой страницы
  фиксируются незавершённые штрихи подписи/пера. Кнопки скрыты для Protect и одностраничных
  документов.
- `studio-edit-i18n.ts`: `previousPage` / `nextPage`; `styles.css`: `.studio-edit-page-nav*`;
  `package.json`: новый спек в `test:e2e:studio-edit`.
- e2e `e2e/studio-edit-page-nav.spec.ts`: 2-страничный PDF, Whiteout на стр. 1 → Next → Whiteout
  на стр. 2 → Prev (черновик стр. 1 на месте) → Save: оба `fileId` обновлены, Save снова disabled.

Проверено: `tsc` 0; `npm test` 652/652; `npm run build` exit 0; `npm run build:web` 91 страница;
`audit:workerization:strict` 0; eslint изменённых файлов 0 ошибок; e2e новый спек 1 passed,
регрессия `studio-inline-edit` + `studio-edit-text-save` + `studio-edit` +
`studio-edit-overlay-background` + `studio-edit-save-undo-redo` — 9 passed. В живом Chromium на
`ma2092_iphone-14-pro-info.pdf`: индикатор «Page 1 / 8» → после Next «Page 2 / 8», text-layer
обновился, 0 pageerror. Коммит `edc596f`, запушено в `origin/main`; прод
`assets/index-BsaGANwN.js`, живой Chromium на проде: `Page 1 / 8` → `Page 2 / 8`, 0 pageerror.

## Сессия 2026-12-17 (47) — Auto-TOC находит заголовки в кириллице и других нелатинских документах

Владелец: «почему TOC не определяет страницы?» на файле `Новогодние_рецепты_Бонус.pdf`
(30 страниц, 788 текстовых спанов, 67 заголовков по размеру: 29,3 pt при основном тексте 17,1 pt).

- Причина: `src/plugins/auto-toc/logic/index.ts` — `isLikelyHeading` принимал только латинскую
  заглавную букву (`^[A-Z\u00C0-\u024F]`), а `isAllCaps` считал буквами только латиницу. Все
  русские заголовки отбрасывались → `0 found`, страниц в списке нет.
- Исправлено: `isLikelyHeading` проверяет `^\p{Lu}` (заглавная любого алфавита); `isAllCaps`
  работает по `\p{L}` и требует, чтобы буквы вообще имели регистр (CJK больше не принимается за
  all-caps).
- Тесты: `src/plugins/auto-toc/logic/index.test.ts` — юнит-тесты кириллицы/греческого/CJK и
  интеграционные тесты «auto-toc detects Cyrillic headings and reports their pages» и
  «auto-toc renders Cyrillic headings with stray control chars on the TOC page» (24/24 pass).
- Вторая часть (после скриншота с ошибкой): при Apply с TOC-страницей падало
  `WinAnsi cannot encode "П" (0x041f)`. Причина: pdf.js оставил в двух заголовках управляющие
  символы U+0080/U+0099 (битый `/ToUnicode`), `canRender` не находил их в Roboto и `selectFont`
  откатывался на Standard Helvetica, которая не кодирует кириллицу. Исправлено:
  `sanitizeHeadingText` (убирает C0/C1-контролы при парсинге и перед отрисовкой),
  `renderableText` заменяет символы, которых нет в выбранном шрифте, на `?`, откат на Roboto
  вместо Helvetica. На файле владельца Apply с 64 включёнными заголовками и TOC-страницей
  проходит без ошибки.

Проверено на реальном файле `Новогодние_рецепты_Бонус.pdf`: было `found 0`; стало `found 67`,
заголовки на всех 30 страницах (pageIndex 0..29). Сгенерированная TOC-страница нумерует записи
по новой пагинации (заголовок исходной стр. 3 → «4» после вставки TOC в начало) и ставит
кликабельные ссылки на верные страницы.

Гейты: `npm test` 652/652; `npm run build` exit 0; `npm run build:web` 91 страница;
`audit:workerization:strict` 0; eslint изменённых файлов 0 ошибок. Коммит `edc596f`, запушено в
`origin/main` (`aafcc43..27675b0`); прод: `/changelog` содержит запись про Auto-TOC.

## Сессия 2026-12-15 (46) — Edit Text: WYSIWYG-превью и сохранение в исходном шрифте

Владелец после коммита `740cd97` на том же файле `ma2092_iphone-14-pro-info.pdf`:
«шрифт становится жирнее и происходит наложение на верхнюю строку».

- Причины: (1) превью после клика рисовалось подставным `Helvetica`/400, хотя в PDF тело набрано
  встроенным `SFProText-Light`; (2) белая плашка выделяемой строки строилась по полному
  ascent/descent шрифта и заходила на строку выше, а `textarea` в 2 строки накрывал нижнюю;
  (3) при сохранении `SFProText-Light` считается не `simpleLatin` (у него `/Encoding` — словарь
  с `/BaseEncoding /WinAnsiEncoding` и `/Differences [30 /mu.grek /nonbreakingspace…]`), поэтому
  True Replace отказывал (`SOURCE_FONT_UNSUPPORTED`) и строка перерисовывалась запасным
  `Helvetica` — отсюда жирнее и другое начертание на листе.
- Превью: `StudioPageEditor.tsx` позиционирует текст по baseline (`previewTextBaselineOffset`,
  `previewTextVerticalShift`), `min-height`/`rows=1`, разметка подсветки spans по ink-границам
  (`spanInkVerticalBounds` в `inline-text-utils.ts`: ascent 0.95em, descent 0.25em).
  `TextTool.ts` строит белый прямоугольник по ink-границам, а не по полному метрическому боксу.
- Встроенные шрифты: `pdf-text-layer-extractor.ts` собирает `fonts` из `page.commonObjs` в
  `getOperatorList` (`fontExtraProperties: true`), контракт `WorkerEmbeddedPreviewFonts`;
  `embedded-preview-fonts.ts` регистрирует `FontFace` и отдаёт `localpdf-embedded-N` для текста.
- Сохранение: `source-font.ts` добавляет `latinLiteralSafe` и `encodingOverrides`; `Differences`
  на неиспользуемых кодах больше не блокируют правку на месте, а совпадение с кодом
  заменяемого текста по-прежнему уводит на подставной путь. `studio-text-edit-applier.ts`
  проверяет коды через `usesOverriddenEncodingCode`.
- Цвет: парсер контент-стрима читает `k` (CMYK) — `0 0 0 1 k` даёт `#000000`.
- Тесты: `source-font.test.ts` (+2), `studio-text-edit-applier.test.ts` (+2), `pdf-content-stream-parser.test.ts`,
  `inline-text-utils.test.ts` (ink-границы, baseline, ширина).

Проверено: `tsc` 0; `npm test` 648/648; `npm run build` exit 0 (45,29 с); `npm run build:web` 91 страница;
`audit:workerization:strict` 0; eslint изменённых файлов 0 ошибок; e2e `studio-inline-edit` + `studio-edit-text-save` + `studio-edit` + `studio-edit-overlay-background` + `studio-edit-cff-font` — 9 passed.
В Chromium на локальной сборке (4173) с файлом владельца: при клике на строку 12 превью
встроенным `localpdf-embedded-1` (15,21 px), плашка не перекрывает «Exposure to Radio
Frequency» и строку «Or go to…»; Save даёт True Replace (`patchedLiteral: 1`), строка на листе
остаётся `SFProText-Light` и совпадает по весу с соседями. В Node-стенде результат
`applyStudioTextEditsToPdfBytes` на том же файле: `trueReplaceApplied: true`, ресурсы шрифтов
остались `/T1_0 → SFProText-Light`, `/T1_1 → LightItalic`, `/T1_2 → Medium`.

Коммиты `92d19f9` (фикс) и `e41a247` (журнал), запушено `c9c2fa3..e41a247` в `origin/main`.
Прод проверен: `/app/studio` отдаёт `assets/index-DQAKQiUo.js`; `/changelog` и `/changelog.xml`
содержат запись «Edited text keeps the document font and stays on its line». В живом Chromium на
`https://localpdf.online/app/studio` с файлом владельца строка 12 открывается в
`localpdf-embedded-1` 15,211 px, 0 ошибок страницы; после Save строка остаётся светлой, как соседи.

## Сессия 2026-12-15 (45) — превью текста в редакторе на маленьких страницах

Владелец: «при клике по строке уменьшается размер, что не видно ни чего» — прод, инструмент Edit Text, файл `ma2092_iphone-14-pro-info.pdf`.

- Причина: текст в превью рисовался в PDF-пунктах как CSS-пиксели. Страница 183,5×186,4 pt масштабируется в canvas 620×629 px (~3,37 px/pt), а шрифт 4,5 pt оставался 4,5 px.
- `src/v6/components/Studio/StudioPageEditor.tsx`: `previewPxPerPt = height / pageHeightPt` (из prop `pageSizePt` либо `textLayerSpans.pageHeightPt`, фолбэк 842), применяется к `fontSize`/`letterSpacing`/`minHeight` текста и к `fontSize` + размерам повторов watermark; экспорт остался в pt.
- `src/v6/studio/thumbnail/page-tile-cache.ts`: `getPdfPageSizePt(runtime, fileId, pageIndex)`; `StudioEditWorkspace.tsx` загружает размер страницы и передаёт `pageSizePt`.
- Попутный дефект на том же клике: `mergeTextLine` (`inline-text-utils.ts`) вставлял пробел между спанами по 15% высоты бокса, а превью-бокс включает descent — на этой странице слова склеивались («Guideatsupport»). Порог теперь по `fontSizeRatio`; тест в `inline-text-utils.test.ts`.
- e2e `studio-inline-edit.spec.ts`: новый тест «preview keeps a small page text visible at its rendered scale» (страница 200×220 pt, 5 pt → fontSize ≈ 5 × sheetHeight/220).

Проверено: `tsc` 0; `npm test` 639/639; `npm run build` exit 0 (49.87 с); `audit:workerization:strict` 0; e2e `studio-inline-edit` + `studio-edit` 4 passed; в Chromium на реальном файле: sheet 620×629, textarea font-size 15.19 px, строка «Before using iPhone, review the iPhone User Guide at support.apple.com/», 0 ошибок страницы.

Коммит `740cd97`, запушено в `origin/main`, Vercel success. Прод проверен: `/changelog` содержит запись, `/app/studio` отдаёт `assets/index-BP1q4IGu.js`; живой Chromium на `https://localpdf.online/app/studio` с тем же файлом: sheet 620×629, textarea 15.19 px, строка с пробелами, 0 ошибок.

## Сессия 2026-12-15 (44) — сжатие до точного размера 200 KB / 500 KB / 1 MB + 3 лендинга

Владелец: «делай» на идею из радара — кластер «сжать PDF до N КБ» на существующем компрессоре.

- `src/v6/components/Studio/convert/compress-target.ts`: `COMPRESS_TARGET_PRESETS` (200 KB / 500 KB / 1 MB), `CompressTargetSettings`, `targetBytesFromSettings`, `parseCompressTargetKb`; `compress-target.test.ts` +3 теста.
- Панель Compress: кнопки-пресеты (`.cvt-seg`, `aria-pressed`), поле MB остаётся кастомным и снимает пресет; deep link `?tool=compress-pdf&target=200` (`StudioShell` → `useStudioConvertController(_, initialTargetKb)`); сообщение о результате по-прежнему честно пишет «target was not reached», если меньше не получилось.
- В подсказке под целью прямо сказано, что последние проходы ради цели переводят цветные картинки в ч/б (полный отчёт по пропущенным картинкам сознательно не делали — это овер-инженеринг).
- Сайт: 3 страницы `/features/compress-pdf-to-200-kb|500-kb|1-mb` (CTA ведёт в Studio с `target=`), `FeaturePageData.appParams/relatedSlugs`, `FeaturePageTemplate`, allowlist/priority в `astro.config.mjs`, `route-sources.json`, `featurePages.ts`, `shared/seo-app-targets.ts` + `shared/app-routes.ts`, changelog 2026-12-15, секция и ссылки в `compress-pdf.ts`, `llms.txt`/`llm.txt`/`.well-known/llm.txt`.
- e2e `compress-scan.spec.ts`: +2 теста (пресет 200 KB, deep link), всего 5 passed.

Проверено: `tsc` 0; `npm test` 638/638; `npm run build` exit 0; `build:web` 91 страница; `audit:seo` passed; `audit:workerization:strict` 0; eslint изменённых файлов 0 ошибок (13 старых warning); e2e 5 passed (200 KB: 5 762 972 → 163 069 байт; 0.1 MB: 101 166); Chromium 1280/390: лендинг с `target=200`, overflow 0; в Studio на 390 пресеты в ряд (348 px), 200 KB `aria-pressed=true`, ввод MB снимает пресет, overflow 0.

Коммиты `b290664` (фича), `3f3fdcf` (lastmod + журнал), `5507c7a` (строка про ч/б + changelog); запушено `83f13c9..5507c7a` в `origin/main`, Vercel задеплоил. Прод проверен: `/features/compress-pdf-to-200-kb|500-kb|1-mb` — 200 и в sitemap, CTA с `target=200|500|1024`; `/app/studio` отдаёт lazy-чанк `StudioConvertWorkspace-Cq-Bcoep.js` с пресетами и подсказкой про ч/б; живой Chromium 390: deep link `?tool=compress-pdf&target=200` открывает Compress с активным пресетом 200 KB, overflow 0, ошибок 0.

## Сессия 2026-12-14 (43) — pdf_shapes по глифам + снят 5-страничный гейт Auto-TOC

Владелец: «делай» на предложение дожать z-order в `localpdf-mcp` через глиф-иды и убрать
5-страничный гейт Auto-TOC (противоречил модели «обработка бесплатна, платишь за вынос файла»).

### localpdf-mcp (0.1.8, коммит `398340c`, опубликовано)

- `src/analysis.mjs`: `showText` больше не выравнивается по «число глифов = длина строки».
  Текст каждого глифа берётся из `glyph.unicode` (лигатура `fi`/`fl` даёт несколько символов),
  `getTextContent` вызывается с `disableNormalization: true`, поток символов сопоставляется с
  `item.str` с пропуском синтетических пробелов и невидимых/внестраничных глифов. `z_order: 'known'`
  ставится, когда все прогоны привязаны; `approximate` остаётся для bidi-текста и сканов.
- `test/analysis.mjs` 12/12: добавлены лигатуры `fi`/`fl` через ToUnicode (текст под заливкой —
  кандидат, текст поверх заливки — нет) и два раздельных прогона с синтетическим пробелом.
- `npm run test:all` — exit 0; `npm run test:offline` — 12/12 под запретом сети.
- На реальных файлах: фикстуры `international-invoice`, `multi-page-invoice`, `simple-invoice`,
  `cff-pingfang-ja`, `complex-table`, `localpdf-demo-short`, `two-column-article` были
  `approximate` → теперь `known`; `rtl-arabic-chrome` и `image-only` честно остались
  `approximate`. Из ~30 PDF в `~/Downloads` почти все стали `known`, кроме сканов.
- Версия поднята до 0.1.8 в `package.json`, `server.json`, README.
- Опубликовано: npm `localpdf-mcp@0.1.8` (`latest`), MCP Registry
  `io.github.ulinycoin/localpdf-mcp` 0.1.8 (`isLatest: true`, workflow `publish-registry`
  run `49347302810` success); репозиторий запушен `60b10ab..398340c`.

### LocalPDF (`48f7b25`, журнал `983f949`, запушено `7df9ad1..983f949`)

- `src/plugins/auto-toc/ui/index.tsx`: удалён гейт `plan === 'basic' && pageCount > 5` и событие
  `app_upsell_shown` с `source: 'page_limit'`; процесс парсинга больше не блокируется, стена
  осталась только на скачивании (`daily-file-quota.ts`).
- `website/src/data/changelog.ts`: запись 2026-12-14 «Auto-TOC works on free documents of any length».

### Проверено

- `npx tsc --noEmit` — 0; `npm test` — 635/635; `npm run build` — exit 0 (46.59 с);
  `npm run build:web` — 88 страниц; `npm run audit:workerization:strict` — 0; eslint по
  изменённому `auto-toc/ui/index.tsx` — 0 ошибок.
- Chromium на локальной сборке (внешние запросы заблокированы): 7-страничный PDF запускает
  Auto-TOC и доходит до «Review Headings», ошибки «Free plan limited to 5 pages» нет,
  0 pageerror.
- На компе нашлись два 8-страничных PDF (`ul-coin SIA/IIN DEKLARACIJA.pdf`,
  `ma2092_iphone-14-pro-info.pdf`): старый код помечал все 8 страниц `approximate`, новый —
  все 8 `known` (0 и 0 кандидатов, 22 фигуры у второго).
- Прод: Vercel deployment `dpl_29zfqECyCHnj82SwzYEndnj6GreV` (commit `983f949`) — Ready;
  `/app/studio` отдаёт `assets/index-C9x30hGc.js`, старой строки «Free plan limited to 5 pages»
  в бандле нет; `/changelog` содержит запись «Auto-TOC works on free documents of any length»,
  `/features/auto-toc-pdf` — 200.

### Осталось

- Открытых хвостов по этой задаче нет.

## Сессия 2026-12-07 (38) — проверка чужого «отредактированного» PDF

Владелец: «делай» по идее чекера из радара — файл с чёрными плашками, под которыми текст
по-прежнему копируется. Реализовано внутри Privacy Check, отдельного инструмента нет.

### Что изменено

- `src/services/pdf/redaction-check/shadow-text.ts` (новый): токенизатор контент-стрима,
  сбор заливок/изображений в порядке рисования (`q/Q/cm`, `m/l/c/v/y`, `re`, `f/F/f*/B/B*/b/b*`,
  `rg/g/k/sc/scn`, `Do`), поиск текстовых прогонов, чей центр попадает под более позднюю заливку.
- `src/services/pdf/redaction-check/audit.ts` (новый): `checkRedaction()` — находки, структура,
  число инкрементальных сохранений (`%%EOF`), вердикт.
- `src/services/pdf/redaction-check/audit.test.ts` (новый): 6 тестов, все зелёные.
- `src/services/pdf/privacy-audit/audit.ts`: в `PrivacyAuditReport` добавлены
  `coveredText: CoveredTextFinding[]` (страница, тип, текст, цвет, `rect` в нормализованных
  координатах) и `revisions`; считается на уже загруженном документе.
- `src/plugins/privacy-audit/logic/index.ts`: чистка удаляет и скрытый под плашкой текст,
  повторная проверка учитывает `coveredText`, сертификат `text_extract` падает, если он остался;
  в отчёт добавлен `coveredRuns`.
- `src/v6/components/Studio/convert/StudioPrivacyAuditPanel.tsx`: блок «Text under a fill or image»
  с страницей и словами, счётчик в заголовке вердикта, строка «Revisions» при >1 сохранении,
  кнопка Clean активна и без PII, если есть скрытый текст.
- `src/v6/components/Studio/StudioShell.tsx`: deep link `?tool=privacy-audit` (панель — не canvas-инструмент).
- `shared/seo-app-targets.ts`, `shared/app-routes.ts`: слаг `check-redacted-pdf` → `/app/studio`.
- `website/src/data/features/check-redacted-pdf.ts` + `website/src/pages/features/check-redacted-pdf.astro`
  (новые): посадочная «Check a Redacted PDF», `appTool: 'privacy-audit'`, секции, FAQ, monetization.
- `website/src/data/featurePages.ts` (+`appTool`), `FeaturePageTemplate.astro` (armed tool),
  `SiteFooter.astro` (ссылка), `astro.config.mjs` (sitemap allowlist), `route-sources.json`,
  `public/llms.txt`, changelog.

### Проверено

- `npm test` — 632/632; `npx tsc --noEmit` чисто; `npm run build` exit 0 (48.8 с); `build:web` — 88 страниц.
- `npm run audit:workerization:strict` — 0 нарушений; eslint по изменённым файлам — 0; `billing:preflight` exit 0 (warning 917519).
- `audit:seo` — passed (после `seo:lastmod`, 39 маршрутов; в sitemap у новой страницы есть lastmod).
- Chromium на `dist` (127.0.0.1:4173): `/app/studio?tool=privacy-audit` + PDF с плашкой над
  «Salary band 7» — панель открылась сама, показала «Text under a fill or image», «Page 1 · shape on top»,
  автора файла; Clean → «Cleaned and checked again», находки после чистки нет, ошибок страницы 0.
- `npx playwright test e2e/studio-privacy-audit.spec.ts` — 2 passed (18.8 с), PII-сценарий не сломан.
- Посадочная `/features/check-redacted-pdf` — 1280 и 390, 0 overflow, 0 ошибок; CTA ведёт в
  `/app/studio?upload=1&tool=privacy-audit`; URL в sitemap с lastmod 2026-12-07.

### Осталось

- Скан с плашкой поверх изображения: текст в пикселях, чекер сообщает об изображении, а не о содержимом — обещание «pixels gone» не даётся.
- Чистка красит плашку белым: если плашка была чёрной, вид файла меняется (текст удалён, но рамка станет белой).
- Не запушено; ждёт OK вместе с `c5b6c37` и `7e7c99f`.

## Сессия 2026-12-07 (41) — pdf_meta и pdf_shapes в localpdf-mcp

- Владелец протестировал MCP-сервер: inspect и extract_text работают, но полных метаданных, вложений и ответа «что под фигурой» сервер не даёт — просил добавить `pdf_meta` и `pdf_shapes`.
- Оба сделаны в `/Users/aleksejs/Desktop/localpdf-mcp` на чистом JS (pdf-lib + pdfjs), без pymupdf: нативная зависимость сломала бы обещание «ставится одним npx, без сети».
- `src/analysis.mjs`: `pdf_meta` (полный info-словарь, XMP, вложения с размерами и sha256 после распаковки Flate, аннотации, поля форм, число инкрементальных сохранений, версия из шапки) и `pdf_shapes` (заливки и картинки в порядке отрисовки через operator list pdfjs, кандидаты «текст под фигурой, нарисованной позже», `z_order: known|approximate`).
- Найдено и исправлено по ходу: pdf-lib hex-строки надо декодировать `decodeText()`, pdfjs 4+ слил path-операторы в `constructPath` с bbox в `args[2]`, цвета приходят CSS-строками, `item.width` уже в user space, и порядок перемножения матриц CTM был перевёрнут (картинка уезжала за страницу).
- Тесты: `test/analysis.mjs` — 10/10 (заливка над текстом; текст поверх заливки → 0; картинка над текстом; кольцо с противоположным обходом; плита с одинаковым обходом по nonzero; рамка из четырёх полос; метаданные + вложение; битый файл; зашифрованный файл), `test/mcp-client.mjs` проверяет оба инструмента по MCP и список из 9 имён.
- По замечаниям владельца: зашифрованный файл больше не выдаёт `readable:true` с мусором вместо метаданных; фигура считается укрытием только если центр текста внутри реально закрашенной области (`fill_ratio`), а правило заливки берётся из оператора — nonzero для `f`/`B`, even-odd для `f*`/`B*` (`fill_rule` в ответе).
- Версия пакета 0.1.7 (package.json, server.json, README); опубликовано: npm `localpdf-mcp@0.1.7` (latest) и MCP Registry `io.github.ulinycoin/localpdf-mcp` 0.1.7 (`isLatest: true`, workflow `publish-registry` run 47915764560 success). Репозиторий пакета запушен `924f18a..60b10ab`.
- В приложении и на сайте: `shared/agent-onboarding.ts` и тест обновлены до девяти инструментов, `/pdf-mcp-server` и AI-файлы (`llms.txt`, `llm.txt`, `localpdf-ai.md`, `index-ai.md`, `pdf-mcp-server-ai.md`) переведены на «nine tools», запись в changelog.
- Проверено: `test:all` (manifest, usage, smoke 12/12, MCP transport с новыми тулами, OCR, analysis 10/10), `test:offline` 12/12 под deny-net, в приложении `npm test` 635/635, `build:web` 88 страниц, `audit:seo` passed, `pdf_meta` на реальном Chrome-PDF читает Creator/Producer/версию 1.4.
- Прод после пуша (`4755902..e33692b`): `/pdf-mcp-server` отдаёт честную формулировку про `pdf_shapes` («candidate text under a filled area», «pages flagged approximate»), `/changelog` содержит запись «The MCP server can now show what hides inside a PDF», панель Agent в `/app/studio` показывает 9 инструментов, 0 ошибок страницы.
- Остаётся: z-order честен только при совпадении числа глифов и извлечённых символов; лигатуры и мягкие переносы уводят страницу в `approximate` (кандидатов нет). Нормальное решение — привязка символа к оператору через глиф-иды шрифта, ~день.

## Сессия 2026-12-08 (42) — мёртвые ветки page-limit пейвола удалены

- Причина: `page_limit_25` физически недостижим — `maxPagesPerDocument` = `Number.POSITIVE_INFINITY` для Free и Pro (`src/app/platform/plan-limits.ts:26-27,31-32`), а `canUseDocumentWithPageCount`/`canAddDocumentToStudio` возвращают `allowed: true` (там же `:78-79`, `:92-97`). В PostHog за 20 дней 0 таких событий. Владелец дал OK через Аналитика (work W6).
- Удалены не 4, а 6 вызовов `showStudioPaywall` с этим триггером: `src/v6/components/Studio/StudioShell.tsx:1074` (импорт файла), `:1269` (paste страниц), `:1493` (результаты инструмента), `src/v6/components/Studio/PageObject.tsx:195` (drag на другой документ), `src/v6/components/Studio/DetachedPageObject.tsx:84` (drop), `:126` (клик). Вместе с ними убраны ставшие неиспользуемыми импорты (`canAddDocumentToStudio`, `canUseDocumentWithPageCount`, `freePageLimitMessage`, `showStudioPaywall`) и локальные `nextPageCount`/`billingContext`.
- Рабочие пейволы не тронуты: `daily_files_downloaded`, `ocr_trial_limit`, `ocr_pro_download`, `extract_images_pro`, `certificate_download`, `upgrade_pro`, пост-экспортный `export_success`/`studio_export_moment`.
- Проверено: `npx tsc --noEmit` 0; `npm test` 635/635; `npm run build` exit 0 (55.18 с); eslint по трём файлам 0 ошибок (11 старых предупреждений); e2e `studio-workspace-limit` + `download-exit` — 5 passed (23.9 с). Прод после деплоя: 4 файла встают на канвас (`documents.length = 4`), 0 событий paywall/upsell, 0 видимых пейволов, ни один загруженный JS-чанк не содержит `page_limit_25`/`keep adding pages`, 0 ошибок страницы.
- Объявлено, но не используется (не удалял, нужно отдельное решение): `workspace_limit_3` — 0 ссылок с `bcd86bc`; `upsell_guardrail` — только fallback-значение в `monetization-telemetry.ts:74` и `studio-paywall.ts:23`; `paywall_offer` — только в `activateProTrial` (`studio-paywall.ts:54+`), которая нигде не вызывается (trial снят); `freePageLimitMessage` — 0 вызовов; `canAddDocumentToStudio` и `canUseDocumentWithPageCount` — остались только в `plan-limits.test.ts`.
- Деплой: коммит `4b3ee4d`, Vercel success, прод отдаёт `assets/index-BQ-xbY6K.js`. Наблюдение для Аналитика: объём `paywall_shown` не должен измениться, новых триггеров не появляется.

## Сессия 2026-12-07 (40) — подключение агента внутри Studio

- Владелец попросил сделать как у Vercel «Onboard Your Agent»: панель подключения по MCP с промптом, плюс явное объяснение, что файл не покидает устройство.
- Новая панель `src/v6/components/Studio/convert/StudioAgentPanel.tsx`: команда `claude mcp add localpdf -- npx -y localpdf-mcp`, JSON-конфиг для Cursor/Claude Desktop, готовый промпт, список 9 инструментов, Copy с фолбэком и «Copied».
- Вход: пункт **Agent** в рельсе (`StudioToolRail`), доступен без загруженного файла (`requiresFiles: false`); `StudioShell` открывает оверлей `agent`.
- Приватность сформулирована в панели: сервер стартует локально, файлы читает с диска, аккаунта и API-ключа нет, запроса с документом нет — проверяется в Network.
- Тексты вынесены в `shared/agent-onboarding.ts` (UI не должен тянуть `services/*` — strict-аудит), тесты `test/agent-onboarding.test.ts` закрепляют команду, конфиг, промпт («Do not modify the original file») и семь инструментов.
- Событие `MCP_INSTALL_INTENT` (`surface: 'studio'`, `action: copy_command|copy_prompt|open_docs`, `command` только для копий) уходит в PostHog как `mcp_install_intent` — то же имя, что на сайте.
- Проверено: `npx tsc --noEmit` 0, `npm test` 635/635, `npm run build` exit 0, в браузере на 1280 и 390 панель открывается, Copy кладёт команду в буфер, ровно одно событие `mcp_install_intent`, 0 ошибок страницы. Запушено `5138c7b` в `origin/main`.

## Сессия 2026-12-07 (39) — Privacy Check падал на реальных PDF

- Живой файл владельца («Check failed · Expected instance of e, but got instance of e») вскрыл баг нового чекера: `pageContent` просил `/Contents` как `PDFArray`, а pdf-lib кидает `UnexpectedObjectTypeError`, если там одиночный stream-ref (Chrome, сканеры, конвертеры). В минифицированном бандле оба класса называются `e`.
- Фикс `f4ff749`: `/Contents` разбирается вручную (stream | ref | array), недекодируемые фильтры пропускаются, `imageResourceNames` больше не использует типизированные `lookup` (падал на странице без XObject).
- Регрессии: Chrome-style PDF (одиночный stream-ref) в `src/services/pdf/redaction-check/audit.test.ts` и `src/services/pdf/privacy-audit/audit.test.ts`, оба зелёные.
- Проверено: `npx tsc --noEmit` 0, `npm test` 634/634, `npm run build` exit 0, `audit:workerization:strict` 0, `billing:preflight` exit 0; в браузере на локальной сборке тот самый Chrome-PDF проходит вместо ошибки.

## Сессия 2026-12-07 (37) — merge-ответы по радару + немецкий лендинг

Владелец выбрал «Оба, merge первым» по недельному радару спроса.

### Что изменено

- `website/src/data/featurePages.ts`: новое необязательное поле `sections?: Array<{ title: string; paragraphs: string[] }>`.
- `website/src/components/marketing/FeaturePageTemplate.astro`: рендер каждого `sections`-блока отдельной H2-секцией между «What you can do here» и `intentSection`.
- `website/src/data/features/merge-pdf.ts`: три секции — «Merge without uploading», «Is there a limit?» (мердж не ограничен, 3 скачивания/сутки бесплатно, Pro $9.50, 25→200 МБ, 200→2000 страниц), «Check it yourself in the Network tab»; в `blogLinks` добавлены compress/split.
- `website/src/pages/de.astro` (новый): немецкий лендинг — H1 «PDF lokal bearbeiten – ohne Upload, ohne Konto», три карточки «что значит локально», каталог из `CATEGORIES_DE`, три шага, 6 FAQ, финальный CTA; JSON-LD WebSite + Product ($9.50) + FAQPage.
- `website/src/pages/index.astro`, `ja.astro`, `zh.astro`: в hreflang добавлен `de`; `MarketingLayout.astro` редиректит сохранённый язык `de` на `/de`; `SiteHeader.astro` — пункт «Deutsch» и метка DE.
- Запись changelog 2026-12-07 про немецкую страницу и merge-раздел.

### Проверено

- `npm run build:web` — 87 страниц (было 86); `de.html` в sitemap-0.xml, `<html lang="de">`, hreflang en/de/ja/zh/x-default, один FAQPage.
- Chromium, 1280 и 390: `/de` и `/features/merge-pdf` — 0 ошибок страницы, нет горизонтального скролла; на merge появились H2 «Merge without uploading», «Is there a limit?», «Check it yourself in the Network tab».
- `npm run audit:seo` — passed (до `seo:lastmod` остаётся stale по `/features`, `/features/merge-pdf`, `/refund-policy`, `/terms`).

### Осталось

- Немецкий текст вычитан мной, не носителем — перед рекламой стоит показать человеку.
- `/de` без собственных скриншотов/видео (только текстовые блоки) — при желании добавить демо-клип.
- Фиксы ещё не запушены (ждут OK вместе с `c5b6c37`).

## Сессия 2026-12-07 (36) — годовая подписка снята, единственный оффер $9.50

Владелец: «пуши. и я удалил продукт за 39.99 на год».

### Что изменено

- `src/app/platform/checkout-offers.ts`: удалены `PRO_YEARLY_PRICE_USD`, литеральный yearly
  checkout-URL, `getYearlyCheckoutUrl()` и ветка yearly в `resolvePrimaryOffer()`; `PaidOffer.variant`
  теперь только `'lifetime'`, `getPrimaryPaidOffer()` резолвит один lifetime-URL. `checkout-offers.test.ts`
  переписан (нет фолбэка на годовую, 6 кейсов).
- `website/src/pages/pricing.astro`: убраны импорт yearly, JSON-LD `Pro Yearly`, кнопка
  `#buy-pro-yearly` (вела на удалённый товар), абзац про годовую подписку, вызов
  `setupCheckout('buy-pro-yearly')`; тип variant ужат до `'lifetime'`.
- Копии «без подписки»: `faq.astro`, `ja.astro`, `zh.astro`, три compare-страницы,
  `pdf-tools-without-upload.astro`; `terms.astro`/`refund-policy.astro` описывают одну разовую лицензию
  плюс legacy-подписки.
- AI-файлы: `website/public/llms.txt`, `llm.txt`, `.well-known/llm.txt`, `localpdf-ai.md`,
  `index-ai.md`; доки `CLAUDE.md`, `AGENTS.md`, `.agent/context.md`.
- `scripts/billing-preflight.mjs`: yearly checkout URL больше не обязателен (валидируется, если задан),
  lifetime URL остаётся обязательным.
- Запись changelog 2026-12-07 «The yearly plan is gone — one price, $9.50, forever».

### Проверено

- `npx tsc --noEmit` — exit 0; `npm test` — **625/625**; `npm run build` — exit 0 (48.6 с);
  `npm run build:web` — 86 страниц; `npm run audit:workerization:strict` — exit 0;
  `npm run billing:preflight` — exit 0 (прежний warning про пересечение id `917519`);
  eslint по изменённым файлам — 0 ошибок.
- `npx playwright test e2e/download-exit.spec.ts` — 4 passed (28.0 с).
- `/pricing` из свежего `website/dist` в Chromium: одна кнопка «Get Pro Lifetime — $9.50»,
  нет `buy-pro-yearly`, нет JSON-LD Pro Yearly, нет слова yearly в legal-note, 1280 и 390 без
  горизонтального скролла, ошибок страницы нет.
- Прод до фикса: `/pricing` уже отдавал $9.50 (пуш `1f5ebcb..3cfbfc4`), но кнопка года вела в
  удалённый товар — это и чинит сессия.

### Риски / осталось

- Годовой товар удалён в LS: restore для старых годовых ключей может не сработать (legacy mapping в
  `api/billing` не тронут). Активных годовых подписчиков надо проверить в дашборде LS.
- Фикс ещё не запушен; merge-страница и DE-лендинг ждут «делай».

## Сессия 2026-12-05 (35) — Pro Lifetime $9.50 без скидки + план переезда биллинга

Владелец: «нужно сейчас исправить цену на лайвтайм покупку. убираем скидку и оставляем цену 9.50».

### Что изменено

- `src/app/platform/checkout-offers.ts`: `PRO_LIFETIME_PRICE_USD = 9.5`, новый
  `PRO_LIFETIME_PRICE_LABEL = '9.50'` (чтобы везде печаталось `$9.50`, а не `$9.5`). Удалены
  BFCM-константы, `isBfcmActive`, `applyBfcmDiscount`, `appendCheckoutQuery`, поле `discounted`;
  `getPrimaryPaidOffer()` снова просто резолвит lifetime/yearly.
- Удалён `src/app/react/bfcm-banner.tsx`; убраны импорты и рендер в `PaywallModal.tsx` и
  `ux-feedback-overlay.tsx`; из `monetization-telemetry.ts` убрано событие `bfcm_banner_shown`;
  из `src/styles.css` и `pricing.astro` удалены стили `.bfcm-*`.
- `website/src/pages/pricing.astro`: title/description/H1 и JSON-LD (`price: '9.50'`) обновлены,
  убраны BFCM-полоса, sale-цены и runtime-ветка `data-bfcm-active`.
- Цена `$9.50` во всех копиях: `index/ja/zh` (через `PRO_LIFETIME_PRICE_LABEL`), `faq.astro`,
  три compare-страницы, `pdf-tools-without-upload.astro`, `features/protect-pdf.ts`, блог
  `convert-word-pdf-guide.mdx`, а также AI-файлы `llms.txt`, `llm.txt`, `.well-known/llm.txt`,
  `localpdf-ai.md`, `index-ai.md`.
- In-app: `studio-export-offer-banner.tsx`, комментарий в `use-studio-export-offer.ts`,
  `StudioConvertWorkspace.tsx:931`. Заодно убраны ложные обещания «workspace caps» — workspace
  бесплатны на всех планах.
- Тесты: `checkout-offers.test.ts` переписан под новую цену, `billing.test.ts` использует
  нейтральный код `SAVE10`, e2e `download-exit.spec.ts` ждёт `$9.50 once`.
- Changelog: запись 2026-12-05 «Pro Lifetime is now $9.50» (`website/src/data/changelog.ts`).
- Документы: `CLAUDE.md`, `AGENTS.md`, `.agent/context.md`.

### Статус 2026-12-07: цена в LemonSqueezy сведена с сайтом, ждёт пуша

- Владелец поменял цену варианта `2143549` в дашборде LS: скрипт-проверка показывает `$9.50 (USD)`,
  история price-объектов — $19.00 и $9.99 от 18.09.
- Живая проверка checkout в Chromium: lifetime-вариант списывает **9,50 USD** (было 19,00).
  Страница checkout рендерится на болгарской локали LS («9,50 щ.д.»), валюта USD.
- `BFCM50` (id `1248931`) числится `published`, но `expires_at=2026-12-01T08:00Z` уже прошёл,
  поэтому код не применяется; скрипт считает такой код неактивным. Удалить при желании можно
  в дашборде (API поддерживает только delete).
- Харнесс не даёт агенту читать `.env`, поэтому ключ LS агенту недоступен; ключ, сохранённый через
  защитную карточку, LS отверг как `expired`. Рабочий ключ есть только в `.env`/Vercel.
- Для правки без передачи ключа добавлен скрипт `scripts/ls-verify-lifetime-price.mjs`: сам читает
  `LEMON_SQUEEZY_API_KEY` из `.env`, делает только GET, печатает текущую цену варианта `2143549`,
  историю price-объектов и статус `BFCM50`, при расхождении даёт ссылку в дашборд и exit 1.
- Правка через API невозможна: `PATCH /v1/variants/2143549` отвечает `405`, у variants/prices/products
  в документации LS остались только retrieve/list, обновления цен и скидок из API убраны.
  Поэтому цену меняет владелец в дашборде, скрипт — только проверка.
- Сайт не запушен: 5 локальных коммитов ждут OK владельца.

### Ближайшие планы: переезд биллинга LemonSqueezy → Stripe Managed Payments

Дедлайн 31.03.2027 (LS прекращает обработку платежей, продления нет). Подробный план, риски и
таблица связей с LS — `.agent/billing-migration-plan.md`. Кратко:

- [ ] Декабрь 2026 — спайк в LS Migration Hub: что переносится, выгрузка ключей/активаций,
      клиентов и подписок (нужен логин владельца).
- [ ] Январь 2027 — свой license-сервис на Upstash Redis: выдача ключа по
      `checkout.session.completed`, активации и лимит устройств, restore; JWT-контракт не меняем.
- [ ] Февраль 2027 — cutover: новые продажи через Stripe, старые ключи импортированы, LS в параллель.
- [ ] Март 2027 — выключить LS после 31.03; архив ключей сохранить.
- [ ] До 31.03.2027 импортировать все выданные LS-ключи — иначе lifetime-покупатели не восстановят Pro.

Причина выбора: Stripe MP — единственный путь с автопереносом подписок и клиентов; Латвия в списке
поддерживаемых стран; MoR и VAT остаются на Stripe; комиссия сопоставима (LS 5% + $0.50 против
3.5% + processing, промо 1.5% до 01.12.2027). Главная работа — не провайдер, а лицензии: Stripe не
умеет ключи и активации.

## Сессия 2026-12-01 (34) — OCR: deskew и препроцессинг, который не теряет серое

Владелец выбрал направление «Deskew + размер букв» после стенда PSM. Цель — вытащить качество
на фото с телефона, а не крутить режимы Tesseract.

### Замеры стенда (`scripts/ocr-cer-bench.py`, psm 6, mean CER)

| набор | было | deskew | deskew + size 24 |
|---|---|---|---|
| eng photo | 0.90% | **0.41%** | 1.96% |
| eng harsh | 56.30% | **7.29%** | 4.02% |
| jpn photo | 3.78% | **2.04%** | 2.08% |
| jpn harsh | 54.33% | **40.64%** | 40.34% |

Deskew — главный рычаг. Дополнительная нормировка по высоте строки помогает на harsh, но
**ломает чистые фото**: `international-invoice` photo 0.00% → 6.67%. Медианная высота строки
у photo 14–20 px и у harsh 11–14.5 px пересекается, поэтому гейт по высоте ненадёжен. Решение:
deskew добавляем, отдельную нормировку размера — нет; размер остаётся текущим апскейлом ×2
при ширине < 1600 px (aggressive — до 2100).

### Что изменено

- `src/services/ocr/image-preprocess.ts`: оценка наклона (проекция «чернил» на строки для
  −8…+8° шагом 0.5°, уточнение 0.1°), поворот через canvas с расширением и белой заливкой при
  |угол| ≥ 0.4°, анализ на копии ≤ 900 px. Защита от пустых/инвертированных страниц.
  `computeOtsuThreshold` берёт середину между средними классов: чистый Otsu на чёрно-белой
  странице возвращает 0, и порог не срабатывал.
- **Binarization bug.** `balanced` больше не бинаризует — оставляет серые уровни; бинаризация
  превращала читаемую фактуру в 97.9% ошибок (тонкие штрихи фото рвутся на пороге). `aggressive`
  (повторный проход после неудачного чтения) по-прежнему бинаризует и убирает шум.
- **Percentile stretch bug.** На разреженной странице 2-й перцентиль = 251 при 98-м = 255, и
  растяжение заливало бумагу чёрным (вклад 97.5% CER). Теперь растяжение включается только при
  `low <= 200 && span >= 24`; иначе серые уровни не трогаются.
- Тест `src/services/ocr/image-preprocess.test.ts`: Otsu на двухцветной, ровные строки → 0,
  наклоны −6/−2.5/3/6° с верным знаком (±0.6°), инвертированный скан 4°, пустая и однопиксельная
  страницы → 0. 5 тестов, `npx tsc --noEmit` чисто.

### Проверка в браузере (реальный Tesseract, продуктовая функция preprocess)

| документ | было | стало |
|---|---|---|
| two-column harsh | 58.56% | **5.46%** |
| international-invoice harsh | 57.50% | **6.25%** |
| multi-page-invoice harsh | 43.31% | **18.02%** |
| synthetic-jpn harsh | 51.02% | **24.06%** |
| two-column photo | 0.27% | 0.00% |
| synthetic-jpn photo | 6.83% | **2.22%** |
| two-column clean | 0.00% | 0.00% |
| international-invoice clean | 10.42% | 10.00% |

Наклон после обработки 0.00–0.30°. Стоимость препроцессинга 244–770 мс на страницу в браузере
(сам оценщик 12–62 мс в Node). Выход — JPEG q0.85, поэтому на маленьких чистых входах байты растут
(clean two-column 171 320 → 226 367).

Changelog: «OCR reads a tilted phone photo of a page» (2026-12-01). Коммит `bfa034c`, запушен вместе с `b170d7f` (`e0ea6d6..bfa034c`); прод отдаёт бандл `index-fifL9ka7.js`, запись в changelog живая, OCR фото фактуры с наклоном 6° в `/app/ocr-pdf` распознал «International Invoice» без ошибок страницы.


## Сессия 2026-11-30 (33) — OCR: первый замер качества (CER) и режим разметки страницы

Владелец: «ocr-pdf и pdf-editor меня больше интересует, чтобы добиться лучшего качества» →
«делай». До этой сессии у OCR не было **ни одной** цифры качества: любые правки были вкусом.

### Сделано

- **Стенд** `scripts/ocr-cer-bench.py` (`npm run bench:ocr`). Эталон — текстовый слой цифровых
  PDF и наша собственная копия (не транскрипция фото). 8 документов: 5 реальных из
  `test/fixtures/pdfs` (two-column, multi-line, две фактуры, CFF-JA) + синтетические deu
  (`website/src/data/tools_de.ts`), jpn (`tools_ja.ts`) и jpn-страница (`website/dist/ja.html`).
  Рендер 200 dpi, три уровня искажений (clean / photo: поворот 2.5°, 1200 px, JPEG 45 /
  harsh: 6°, 900 px, блюр, JPEG 30), tesseract CLI на traineddata из `node_modules`
  (офлайн), метрика — точное расстояние Левенштейна (Майерс, бит-параллельно; наивный
  numpy-DP давал отрицательные значения — ловил себя тестом на 300 случайных парах, 0 расхождений).
- **Найден и исправлен реальный дефект:** `setParameters` для `tessedit_pageseg_mode` не
  вызывался вообще, движок жил на дефолте Tesseract 3 (авто-сегментация). На замере режим 3
  терял целые фрагменты: two-column терял каждую подпись `line N` (CER 43.5%), японские clean
  страницы — 27.5% в среднем.
- `src/services/ocr/ocr-engine.ts`: `OCR_PSM` (4 / 6 / 11), `DEFAULT_OCR_PSM = 6`, параметр `psm`
  в `OcrRecognizeOptions`, повторное применение PSM после `reinitialize` (tesseract.js сбрасывает
  параметры при смене языка). Тестовый шов `createOcrEngineFrom(module)`.
- `src/plugins/ocr-pdf/logic/index.ts`: `psm` в опциях прогона, пропускается только известное
  значение из `OCR_PSM`.
- Тесты `src/services/ocr/ocr-engine.test.ts`: дефолт = 6, явный PSM доходит до воркера и не
  дублируется, смена языка переотправляет PSM. `npm test` — **630/630**, `npx tsc --noEmit` — чисто.

### Цифры (mean CER по документам; 3 = что было, 6 = что стало)

| язык | clean 3 | clean 6 | photo 3 | photo 6 | harsh 3 | harsh 6 |
|---|---|---|---|---|---|---|
| eng (4 док.) | 14.87% | **2.81%** | 3.96% | **0.90%** | 88.97% | **56.30%** |
| jpn (3 док.) | 27.50% | **2.29%** | 36.52% | **3.78%** | 77.33% | **54.33%** |
| deu (1 док.) | 0.00% | 0.00% | 0.00% | 0.00% | 100.00% | **64.86%** |

Отдельно: PSM 11 (sparse) хуже везде (eng photo 17.5%, jpn photo 40.1%) — в продукт не идёт.
PSM 4 лучше только на jpn clean (2.26 vs 2.29) и хуже на всех photo-вариантах — не оправдывает себя
как дефолт. Проверено и на реальном рантайме (tesseract.js в Node): режим 3 — 1071 символ без
`line 1`, режим 6 — 1099 символов с ним.

### Осталось / риски

- **deu-цифра ничего не доказывает**: единственный немецкий документ — синтетическая вёрстка
  из наших же строк, на clean она читается идеально. Для реального немецкого нужен настоящий
  скан (GSC: Германия 774 показа, но спрос английский — приоритет ниже, чем кажется).
- Французского контента в проекте нет вообще (`website/src/data` — только `tools_de`, `tools_ja`,
  zh), поэтому fr-OCR нечем мерить и нечего продвигать.
- «harsh» (900 px, 6°, JPEG 30) на любом режиме даёт 35–65% CER: это не про PSM, а про
  препроцессинг — deskew и контроль размера буквы ещё не сделаны.
- HEIC и EXIF-ориентация: в `src/` нет ни одной строки про `heic`/`exif`/`imageOrientation`,
  `createImageBitmap(blob)` вызывается без опций. В Chrome iPhone-фото (HEIC) не декодируются.
  Следующая правка после deskew.
- Стенд не гоняется в CI: требует python3 + PyMuPDF + Pillow + tesseract CLI. Это прибор
  разработчика, а не гейт сборки.

## Сессия 2026-11-30 (32) — MCP: Copy-кнопки, `mcp_install_intent`, выпуск 0.1.5/0.1.6

По заявке Аналитика: сделать интерес к установке MCP-сервера видимым, добавить Copy-кнопки
и выпустить пакет с исправлениями из ревью.

Итоги:
- Страница `/pdf-mcp-server`: реальные кнопки Copy у `claude mcp add …` и JSON-блока
  (`website/src/pages/pdf-mcp-server.astro`, буфер с fallback на textarea), событие
  `mcp_install_intent` (`surface`, `action` copy_command/npm_click/docs_click, `command` для copy),
  без содержимого файлов и путей; `website/src/data/changelog.ts:18`.
- Коммит `9b7eea5` запушен; прод проверен в Chrome: кнопки 56×32, `Copied` → `Copy` через 1.5 с,
  буфер — точная команда (46 символов) и JSON (110), ошибок страницы нет; единственная консольная
  ошибка — давний CSP-блок Cloudflare Insights, воспроизводится и на `/changelog`.
- Пакет `localpdf-mcp@0.1.5`: локальный счётчик `~/.localpdf-mcp/usage.jsonl` + `usage`-команда,
  без сети (commit `82c63e9`); `test:all`, `test:offline` 12/12 с deny-net; опубликован в npm.
  В MCP Registry 0.1.5 не публиковался — следующая публикация сразу 0.1.6.
- Пакет `localpdf-mcp@0.1.6`: русский OCR — встроенный сабсет Roboto (Latin/Cyrillic/Greek,
  Apache 2.0) через `@pdf-lib/fontkit`, строки в непокрытых письменностях пропускаются и считаются
  в `lines_skipped`; `replaceText` по-прежнему Helvetica (overlay-ограничение, задокументировано).
  Версии синхронизированы (`package.json`, `server.json` ×2, README), новые `test:ocr` (44 символа,
  confidence 96) и `test:manifest` (ловит рассинхрон версий). README: статус 0.1.6, описание
  сабсета, плашка mcprush (`security A, low access, no sign-in`).
- Коммиты `2888660` и `924f18a` запушены в `ulinycoin/localpdf-mcp`; npm 0.1.6 опубликован;
  Registry workflow `46478967951` — success, latest-эндпоинт отдаёт 0.1.6 (`isLatest: true`).
- Проверка после публикации: установка 0.1.6 с чистым кешем + `localpdf-mcp usage` — работает;
  `npx -y localpdf-mcp@0.1.6` тоже. По пути исправлены права локального кеша npm (каталоги без
  `x` после публикации с `umask 177`) через `chmod -R u+rwX ~/.npm`.
- Хвост: листинг mcprush отдаёт Cloudflare-403 ботам (badge-SVG — 200); тестовый PostHog-стенд
  записал 22 ботовых события в прод-проект 110788 — Аналитик их фильтрует, лучше отдельный dev-key.

## Сессия 2026-11-29 (31) — проверки перед пушем: release:check, billing, мобильная панель Privacy Check

Фаундер: «тогда выполняй проверку» — три проверки, которых не хватало перед пушем 22 коммитов.

Итоги:
- `npm run billing:preflight` — exit 0, одно известное предупреждение: пересекаются id месячного и
  годового продукта `917519`.
- `npm run release:check` — exit 0 (тесты, `build:all`, `audit:workerization:strict`, `audit:seo`).
  `audit:seo` показывает stale-lastmod для `/`, `/features`, `/ja`, `/zh`: файл
  `website/src/data/featurePages.ts` имеет mtime 27.11, а записанный lastmod 26.11. Это не от
  текущих правок (файл не менялся, дерево чистое) — давняя запись в mtime; `npm run seo:lastmod`
  пишет даты из git и это предупреждение не снимает. Коммит `3841a79` обновляет
  `website/src/data/lastmod.json` после правки changelog (тот случай, который audit ловил
  по-настоящему, — `/changelog`).
- Мобильная проверка 390×844 (Playwright, настоящие байты): панель не вылезает за экран
  (`scrollWidth` 390), но у списка находок вообще не было CSS: `privacy-check-summary`,
  `-group`, `-row`, `-row-main`, `-row-label`, `-row-values`, `-row-count` нигде не описаны,
  поэтому подпись и значение слипались («Email addressesanna.k@example.com1», «AuthorAnna
  Kareninastripped»). Добавлены правила в `src/styles.css`: карточка summary с `--bg-2` и
  зелёной рамкой в `.is-clear`, колонка группы с uppercase-заголовком, строка с чекбоксом,
  label над переносимыми values, счётчик справа, отступ у `.privacy-check-actions`.
- В `e2e/studio-privacy-audit.spec.ts` добавлен второй тест «privacy panel stays readable on a
  phone viewport»: 390×844, открытие через «Open tools», проверка отсутствия горизонтального
  скролла и того, что values каждой строки ниже своей label. Спека — 2 passed (14.3 с).
- Changelog дополнен пунктом про раскладку списка находок на телефоне.

Гейт после правок: `npm test` 627/627, `npm run build` exit 0 (49.5 с),
`audit:workerization:strict` exit 0, eslint по спеке чисто, повторный `npm run release:check`
exit 0 (то же stale-lastmod-предупреждение). Коммит `d044c0c` (CSS, e2e, changelog).

Состояние: 24 коммита впереди `origin/main`, ничего не запушено — жду явного OK фаундера.

Пуш (29.11, после «делай»): `203d9db..9ab34be` → `origin/main`, вместе с коммитом журнала.
Прод проверен на живом сайте: `/app/studio` отдаёт новый бандл `index-D855-bff.js` (до пуша
`index-DA_sbeK1.js`), панель грузит чанк `StudioPrivacyAuditPanel-DiSa4AmV.js`; на реальном PDF
(меил + телефон + Author) панель показала «2 things worth a look», подписи над значениями,
счётчики справа, `--bg-2` у карточки; `/changelog` показывает «A cleaned file keeps the words
around each match» и «The privacy check can hand you a certificate».

## Сессия 2026-11-28 (30) — Privacy Check: решение не делать локаль под Латвию и детектор имён

Фаундер после проверки фикса: «нет смысла делать под латвию и имена то же». Решение:
- телефоны без кода страны (латвийские 8-значные) отдельным правилом не добавляем — продукт
  глобальный, страновые форматы дают ложные срабатывания и не окупаются;
- детектор имён (связка «имя + ключевое слово» и списки полей) не делаем — риск ложных
  срабатываний на любом языке выше пользы, а имя без контекста не отличить от названия компании.
Остальные хвосты из разбора остаются в силе: OCR перед аудитом для сканов, мультидокументный
канвас, глиф-точное удаление для строки одним оператором, телеметрия самой проверки. Главный —
21 коммит локально, в проде инструмента нет.

## Сессия 2026-11-28 (29) — Privacy Check: белые плашки по строке и ни одного слова рядом

Фаундер: «мне не нравится, что замазывает черным и затрагивает строку сверху» — на очищенном
латвийском решении чёрные плашки, и плашка задевала соседнюю строку. Рендер страницы 1 вскрыл
третий, худший дефект: рядом с кодом пропадали слова не из находки — `kontrolbraucienu ar
vieglo automobili, valsts` в строке над кодом.

Причины (все в общем движке whiteout, privacy-путь использует его же):
- `estimateOperatorWidthPt` (`src/services/pdf/text-edit/stream-redaction.ts`) считал ширину
  оператора по символам; в Identity-H каждый глиф — два байта, слово выходило почти вдвое шире
  и «дотягивалось» до прямоугольника, которого не касалось;
- `operatorIntersectsRect` использовал один отступ 0.004 по обеим осям — по вертикали это 3.4 pt,
  и в плашку попадала строка выше (базовая линия 451.05 при верхней границе прямоугольника
  450.36);
- `resolveRedactionAnchorOperator` при пустом `collectOperatorsInRect` выбирал ближайшую линию по
  двумерному расстоянию; соседняя строка оказывалась ближе по X, и `collectOperatorsForRedaction`
  с `lineThreshold = fontSize * 0.45` удалял всю её окрестность.

Что изменено:
- `src/services/pdf/text-edit/font-widths.ts` (новый): `readPageFontWidths(pdf, page)` читает
  ширины из Type0 `DescendantFonts[0].W` (оба формата `[c [w…]]` и `[first last w]`, fallback
  `DW` 1000) и из простых шрифтов (`FirstChar`/`Widths`/`MissingWidth`), `segmentGlyphCodes`
  режет Identity-H сегмент по два байта.
- `stream-redaction.ts`: `estimateOperatorWidthPt(operator, fontWidths?)` суммирует реальные
  ширины; `lookupFontWidths` снимает ведущий слэш (`/FNT0` → `FNT0`); `operatorIntersectsRect`
  получил отдельный `paddingYRatio = 0.0015`; якорь для fallback выбирается только среди строк,
  чья базовая линия внутри прямоугольника — строка сверху больше не притягивается, а если внутри
  нет ни одной, `collectOperatorsForRedaction` возвращает пусто (рисуется только плашка, текст
  строки рядом остаётся).
- `studio-text-edit-applier.ts`: строит карту ширин через `readPageFontWidths` и передаёт в оба
  коллектора.
- `sanitize.ts`: `COVER_FILL` чёрный → белый (текст всё равно удалён, белый разрыв читается как
  пропуск; чёрную плашку фаундер отверг); `span-rects.ts`: `PAD_Y_RATIO` 0.006 → 0.001, плашка
  помещается в свою строку.
- Тесты: `text-edit.test.ts` — реальные ширины двухбайтного текста, слово, заканчивающееся до
  прямоугольника, не попадает; строка с базовой линией вне прямоугольника игнорируется; пусто,
  когда внутри прямоугольника нет базовых линий. `sanitize.test.ts` — белая заливка; высота
  плашки в пределах строки.

Проверка на реальном файле (Playwright + Vite dev 3999, настоящие байты): находок 6, после чистки
повторный аудит — 0; строка y 451.1 сохранила `automobili,`, пробел и `valsts`; кода `130674` нет
ни в тексте стр. 1, ни стр. 3; очищенный файл 156 727 байт; рендер стр. 1 — строка целиком
`…veicot kontrolbraucienu ar vieglo automobili, valsts`, кода и email нет, чёрных плашек нет;
стр. 3 — после `personas kods` пусто, строка выше цела.

Гейт: `npm test` 627/627, `npm run build` exit 0 (45 с), `audit:workerization:strict` exit 0,
eslint по изменённым файлам 0 ошибок, e2e `studio-privacy-audit` 1 passed (1.7 мин). Коммит
`5628341` (код и changelog). Локально впереди `origin/main` 20 коммитов, ничего не запушено.

Не входит: детектор имён (`ALEKSEJS KOKOUĻINS`) — отдельная фича; пуш ждёт явного OK фаундера.

## Сессия 2026-11-28 (28) — Privacy Check: склейка слов ломала детекцию на реальном латвийском решении

Фаундер прислал файл `Lēmums 30155000151925-1` (3 страницы, Латвия) со скриншотом:
на 1-й странице узкие плашки по email, на 2-й одна широкая плашка поверх обычной строки,
на 3-й открыто виден `personas kods 13067410411`. Проверил сам на реальных байтах — оба
дефекта воспроизвелись, оба из одного места.

Причина: `buildSpanTextIndex` (`src/services/pdf/privacy-audit/span-rects.ts`) разделял спаны
пробелом только при `gap > 0.01`, а настоящий пробел в теле 8–11 pt — это 0.004–0.008 ширины
страницы. Пробелы проглатывались:
- стр. 3: `personaskods13067410411` → ключевое слово `personas kods` не совпадало, кода в находках
  не было (он оставался читаемым);
- стр. 2: после удаления кода окно после `personas kods` доходило до склеенного
  `Administratīvāsatbildībaslikums41.pants` и `DOC_TOKEN` принимал `baslikums41` за номер
  документа; повторный аудит видел «остаток», `widenToLineBand` рисовал плашку на всю строку —
  это и была широкая полоса со скриншота.

Что изменено:
- `span-rects.ts`: порог пробела теперь от кегля — `max(0.0015, previous.fontSizeRatio * 0.2)`
  вместо плоских `0.01` (калибровал по реальным гэпам файла: межсловные 0.0046–0.0098,
  внутри слова — меньше 0.0015).
- `detectors.ts`: keyword-anchored номер документа требует ≥3 цифр в токене — проза вида
  `baslikums41` (2 цифры) больше не считается.
- Тесты: 2 новых (`personas kods` через два спана с пробелом; склеенная проза после ключевого
  слова не даёт document-id) плюс поправлен фикстурный сдвиг в тесте про email через два спана.

Проверка на реальном файле в настоящем браузере (Playwright + Vite dev на 3999, модули
`/app/src/...`): находок стало 6 вместо 5 — добавился `13067410411` на стр. 3; после чистки
повторный аудит пуст (`firstResidual: []`), расширение строк не понадобилось (0), очищенный файл
225 КБ. Рендер страниц: стр. 1 — плашки только по email; стр. 2 — узкая плашка по коду, строка
«Administratīvās atbildības likums 41. pants» открыта; стр. 3 — плашка по коду, `13067410411`
в тексте не извлекается.

Мелочь, которую стоит помнить: `decodePageStreamToLatin1` под Node возвращает пустую строку
(импорт `pdf-lib/es/core` и fallback на inflate там не работают), поэтому Node-прогон `sanitize`
ничего не удаляет — это артефакт среды, не баг продукта; путь проверял в браузере.

Гейт: `npm test` 622/622, `npm run build` exit 0 (47 с), `audit:workerization:strict` exit 0,
e2e `studio-privacy-audit` 1 passed (2.3 мин) на свежей прод-сборке. Коммит: `e5ee38b`.
Не входит по-прежнему: имена (`ALEKSEJS KOKOUĻINS`) детектор v1 не ищет — отдельная фича.

## Сессия 2026-11-28 (27) — 8 мёртвых UI-модулей удалены (1 097 строк)

Фаундер прислал следующий уровень аудита fallow: 10 файлов без входящих рёбер (4 панели
`Studio*SettingsPanel.tsx`, `api-key-manager`, `server-processor`, копия `browser-context`,
`main-example`, два `Studio*FloatingMenu`), dead exports 23.7%, 286 функций выше порога сложности,
127 групп клонов. `fallow` локально нет, поэтому воспроизвести проценты не мог — список файлов
проверил сам: grep по статическим импортам, динамическим `import()` и `new URL(...)` worker-входам
в `src/`, `e2e/`, `api/`, `scripts/` — совпал ровно на 10 файлах.

Что удалено (по решению фаундера — 8 из 10, `core/api` оставлен под будущий serverless API):
- `src/v6/components/Studio/convert/StudioCompressPdfSettingsPanel.tsx` (53),
  `...StudioExtractImagesSettingsPanel.tsx` (247), `...StudioOcrSettingsPanel.tsx` (112),
  `...StudioPdfToJpgSettingsPanel.tsx` (46) — вытеснены инлайн-настройками `StudioConvertWorkspace`;
- `src/v6/components/Studio/StudioFloatingMenu.tsx` (277) и `...StudioDraggableFloatingMenu.tsx` (242) —
  остатки доконвасного меню;
- `src/core/telemetry/browser-context.ts` (106) — старая копия `app/platform/browser-context.ts` без
  `buildSessionAttributedEvent` (diff 21 строка), второй источник правды для той же логики;
- `src/app/react/main-example.tsx` (14).

Оставлено сознательно: `src/core/api/api-key-manager.ts` (161) и `src/core/api/server-processor.ts` (146):
серверные заготовки, реально не подключены (`api/keys/list.ts` инлайнит Upstash-доступ, комментарий
объясняет почему), но фаундер держит их под API.

Гейт: `npm test` 620/620, `npm run build` exit 0 (1 мин 7 с), `audit:workerization:strict` exit 0
(`main-thread-forbidden: 0`), `npm run lint` — те же 65 errors, что и до правки (предсуществующие),
warnings 189 вместо 191 (два удалённых файла). Changelog не трогал: пользовательского изменения нет.
Коммит: `67bf3c7`.

## Сессия 2026-11-28 (26) — платформенный контекст разрезан: цикл из 20 модулей снят

Фаундер прислал разбор: 20 циклов вокруг `src/app/react/platform-context.tsx` (bootstrap →
create-platform → register-tools с eager `import.meta.glob('../../plugins/**/definition.ts')` →
`plugins/<tool>/definition.ts` → `ui/index.tsx` → platform-context → bootstrap; вторая половина — через
`worker-entrypoint.ts`).

Проверил сам: один SCC из 20 модулей, 11 из 18 plugin UI статически достигают `platform/bootstrap.ts` —
сходится с разбором. Причина — один файл совмещал три роли: leaf-контекст (`usePlatform`, 23 потребителя),
composition root (`bootstrapPlatform('browser-worker')` в `useMemo`) и 115 строк Playwright-инструментации
(`__LOCALPDF_V6_TEST_API`, к ней привязаны 13 спеков).

Разрез по ролям:
- `src/app/react/platform-context.tsx` — только контекст + `usePlatform` + `PlatformProvider({ value, children })`,
  bootstrap больше не вызывает; `PlatformBootstrap` импортируется как `import type` и стирается.
- `src/app/react/platform-bootstrap.tsx` (новый) — `BootstrapPlatformProvider`: bootstrap в `useMemo`,
  эффекты (billing init, session-событие, установка test API); монтируется в `studio-platform-shell.tsx:38`.
- `src/app/react/platform-test-api.ts` (новый) — весь `__LOCALPDF_V6_TEST_API` вместе с подменой
  `workerOrchestrator.dispatch`; установка под прежним гейтом `import.meta.env.DEV || window.__PLAYWRIGHT_TEST__`,
  возвращает cleanup для эффекта.

Проверка графа собственным скриптом (Tarjan по статическим импортам + eager glob + динамическим `import()`):
до правки — 1 SCC из 20 модулей с `platform/bootstrap.ts`, 11 plugin UI достигают bootstrap; после —
0 циклических SCC, 0 plugin UI достигают bootstrap.

Гейт: `npm test` 620/620, `npm run build` exit 0 (1 мин 6 с), `audit:workerization:strict` exit 0
(`main-thread-forbidden: 0`), eslint по изменённым файлам — 0 ошибок, e2e `download-exit` 4 passed +
`studio-privacy-audit` 1 passed (5 passed за 31.5 с) — то есть `__LOCALPDF_V6_TEST_API` после переноса работает.

Найдено попутно, не регрессия (проверено на baseline-сборке HEAD в отдельном worktree):
- `e2e/toast-dedupe.spec.ts` падает «Test API is unavailable» и до правки: спек не выставляет
  `__PLAYWRIGHT_TEST__`, а API в прод-сборке под гейтом. Нужно либо `addInitScript`, либо отдельный режим.
- `npm run lint` даёт 65 errors (exit 1) и на HEAD, и после правки — те же 65, новых нет.

Публичный интерфейс: `usePlatform` не менялся; `PlatformProvider` теперь требует `value` (единственный
потребитель — shell), `BootstrapPlatformProvider` — новая точка монтирования. Changelog не трогал: для
пользователя ничего не изменилось. Коммит: `519da4b`.

## Сессия 2026-11-28 (25) — чистка файла: cover после flatten, один rect за проход

Фаундер проверил Privacy Check на своих файлах и увидел: «на одном из листов замазал черным, на другом
белым». Разбор:

- Цвет cover'ов ни при чём: в контент-стримах обеих страниц `0 0 0 rg`. Белым его закрывал **flatten
  поля формы**: `stripStructure` вызывал `form.flatten()`, pdf-lib дописывал appearance виджета
  `/FlatWidget-… Do` в конец страницы, и белый фон поля ложился поверх прямоугольника.
- Фикс `src/services/pdf/privacy-audit/sanitize.ts`: сначала снимается структура (Info, XMP, JS, вложения,
  аннотации, flatten формы), затем рисуются cover'ы — они всегда последние. Порядок проверен на стриме:
  `widgetAt=135 blackAt=185`; регресс-тест в `sanitize.test.ts` декодирует стрим и требует
  `widget Do` раньше `lastIndexOf('0 0 0 rg')` — тестов 620.
- Побочный эффект e2e вскрыл вторую проблему: при пакетной передаче нескольких rect в один
  `applyStudioTextEditsToPdfBytes` снятие последующих операторов теряется (стрим уже переписан), cover
  рисуется, а текст остаётся извлекаемым. У фикстуры три находки (email, телефон, и «телефон» внутри
  IBAN — сам IBAN `LV97 HABA …` как iban не детектится), после чистки оставался один — сертификат честно
  не строился, поэтому e2e падал на кнопке «Download certificate (Pro)».
- Фикс: каждый rect применяется отдельным проходом (свежий load на rect; «costs a few milliseconds»).
  Проба на трёх комбинациях → residual `[]`; пакетный вызов оставлен как есть, потому что на трёх разных
  строках он работает, а баг проявляется при rect'ах на одной строке/после снятия оператора.
- ВАЖНО для whiteout: тот же баг в общем движке касается нескольких плашек на одной странице. Сейчас
  изоляция сделана в privacy-пути; сам applier не переписан — это отдельная задача, если всплывёт в Studio.
- Визуальный дефект из скриншота: сертификатная кнопка на светлой панели использовала тёмный класс
  `.btn-secondary` (белый текст на прозрачном фоне) и выглядела пустой пилюлей, хотя Playwright её
  находил по accessible name. Панель переведена на светлые `.cvt-btn-primary` / `.cvt-btn-ghost`,
  добавлена кнопка «Back to canvas» (после чистки возвращает в канвас, не через верхнее «Studio»).
  e2e теперь проверяет контраст подписи (ratio > 3) и что «Back to canvas» закрывает панель.
- Третья причина, найденная по e2e: pdf-lib дописывает `Producer`/`Creator`/`CreationDate` в Info на
  **загрузке** (по умолчанию `updateMetadata: true`), поэтому после переноса cover'ов структура снова
  переставала быть чистой и сертификат не строился (панель при этом честно писала «второй прогон пуст»).
  В `applyStudioTextEditsToPdfBytes` добавлен флаг `preserveMetadata` (по умолчанию `true`, экспорт не
  меняется); cleaning-путь передаёт `false`. Тест `sanitize.test.ts` теперь требует
  `structure.metadata === {}`.

Проверено: `npm test` 620/620, `npm run build` exit 0 (1 мин 14 с), `audit:workerization:strict` exit 0,
eslint по панели — 0 ошибок (1 старый warning `exhaustive-deps`), e2e `studio-privacy-audit` — 1 passed
(15.6 с) на сборке после фикса кнопки: контраст подписи `ratio > 3`, «Back to canvas» закрывает панель,
`invoice (cleaned)` остаётся на канвасе. Changelog — «Cleaning a file with form fields fixes
the cover». Временные пробы из `.tmp/` убраны. Коммиты: `6996c68` (чистка), `4af1757` (панель, e2e).

## Сессия 2026-11-28 (24) — P.1: этапы 2 и 3 (sanitize + панель Privacy Check)

Этап 2 закрыт (`4348188`):
- `src/services/pdf/text-edit/stream-redaction.ts` — блокер четвёртого ревью снят: `estimateOperatorWidthPt`
  (полная ширина 1em для CJK/хангыля, 0.5em для остального) и пересечение по `[opX, opX + width]`
  в `operatorIntersectsRect` и `collectOperatorsForRedaction`. Тест: строка одним `Tj`
  `mail: a.b@example.com` при rect x 0.3 w 0.15 теряет `example.com`; текст левее rect не задевается.
  Это чинит и текущий whiteout, а не только аудит.
- `src/services/pdf/privacy-audit/audit.ts` — `auditPrivacy(blob, fileName)`: находки с прямоугольниками,
  структура (Info, XMP, OpenAction/JavaScript/AA, вложения, `/Annots`, поля формы, шифрование), страницы
  без текстового слоя считаются отдельно (`scannedPages`).
- `src/services/pdf/privacy-audit/sanitize.ts` — `sanitizePrivacyBytes` рисует чёрные прямоугольники через
  `applyStudioTextEditsToPdfBytes` (тот же движок, что whiteout), затем `stripStructure`: чистый Info,
  без `Metadata`, `OpenAction`, `AA`, `Names.JavaScript`, `Names.EmbeddedFiles`, `/Annots`, формы
  flatten + удаление `AcroForm`. `widenToLineBand` — последняя попытка на всю полосу строки.
- Плагин `src/plugins/privacy-audit/` (definition + logic + ui): `options.sanitize: true` → чистка,
  повторный аудит, при остатке — расширение и второй проход, при повторном остатке — ошибка
  `The file still contains N match(es) after cleaning`; на выходе PDF + JSON-отчёт.
- Тесты: `audit.test.ts` (3), `sanitize.test.ts` (1, круговой: находки исчезли, Author исчез,
  `formFields 0`, `annotations 0`), `text-edit.test.ts` — 15.

Этап 3 закрыт (`e84554a`):
- Панель `src/v6/components/Studio/convert/StudioPrivacyAuditPanel.tsx`: аудит при открытии, находки
  по типам с чекбоксами, блок «Hidden in the file», кнопка «Clean this file», после чистки — экран
  «Cleaned and checked again» с числом удалений и тем, что второй аудит пуст.
- Рейл: `Privacy Check` (иконка `lock`) в секции INSPECT рядом с PDF Info; `OverlayMode` +=
  `'privacy-audit'`; результат добавляется в канвас новым документом «… (cleaned)» через
  `buildPagesFromFileId` + `addDocument`, чтобы скачивание шло обычным экспортом и квоту не дублировать.
- `resolveStudioInputFileId` вынесен в `src/v6/components/Studio/convert/studio-input-file.ts`,
  `PdfInfoStudioPanel` переведён на него.
- ВАЖНО (найдено e2e): панель сначала прогоняла документ через pipeline-reorder, а тот собирает новый
  PDF и **теряет Info/XMP** — ровно то, что проверка ищет. Теперь документ из одного файла аудируется
  как загружен: `resolveAuditTarget` берёт исходный `page.fileId`; плоский pipeline остаётся только для
  мультидокументного канваса (там метаданные оригиналов не видны — это ограничение v1).
- `e2e/studio-privacy-audit.spec.ts` — реальный Chrome: PDF с email, телефоном, IBAN, Author, Title →
  панель показывает находки и автора → «Clean this file» → «Cleaned and checked again» → на канвасе
  появляется `invoice (cleaned)`. 1 passed (1.8 мин).

Проверено: `npm test` 617/617, `npm run build` exit 0 (52 с), `audit:workerization:strict`
`main-thread-forbidden: 0`, e2e 1 passed.

Этап 4 и 5 закрыты (`3036f9f`; начал фаундер, я довёл и починил тесты):
- `checkMetadataXmp` больше не заглушка: разрешённые ключи Info — ровно те, что pdf-lib пишет сам
  (`/Producer`, `/Creator`, `/CreationDate`, `/ModDate`); всё остальное (Author, Title, Subject,
  Keywords) — `fail`. XMP ищется и в каталоге, и как `<?xpacket` в байтах. Владелец разрешал только
  `/Producer` — так нельзя: проба `PDFDocument.create()` + `load({updateMetadata:false})` +
  `save({updateFieldAppearances:false})` даёт четыре ключа, то есть проверка падала на чистом файле.
- `buildCertificate` принимает `tool`; `sha256Hex`, `sha256String` и `findRedactedStringsInRawBytes`
  экспортированы (сканер вынесен из `checkRawBytes`, дубль цикла убран) — плагин больше не держит
  свою копию SHA-256.
- Сертификат P.1 строится только когда все четыре проверки `pass`, и считается по факту, а не на веру:
  `text_extract` — повторный аудит пуст; `metadata_xmp` — пустые metadata, нет XMP/JS/вложений;
  `annotations` — `annotations 0 && formFields 0`; `raw_bytes` — скан очищенных байтов на каждое
  удалённое значение (UTF-8, Latin-1, pdf-escaped, `<FEFF…>` UTF-16BE), `skip` без значений.
  `tool: 'studio.privacy.sanitize'`, `appVersion: 'privacy-audit'`.
- ДЕНЬГИ: гейт на **сертификат редакции** в `studio-top-nav.tsx`, который появился вместе с этапом 4,
  я убрал. Он противоречит обещанию на проде (`website/src/data/features/redact-pdf.ts:89`: «The checks
  and the certificate are part of the free workflow») и нашему записанному решению «в Pro только новый
  сертификат P.1». Бесплатный сертификат редакции оставлен, Pro-гейт остался только у P.1.
- Сайт: в `/features/redact-pdf` метаданные вернулись в список настоящих проверок (теперь это правда),
  changelog — запись «The privacy check can hand you a certificate».
- Телеметрия: скачивание сертификата P.1 идёт через `recordDownloadOutcome`
  (`surface: 'studio'`, `exit: 'convert_panel'`, `toolId: 'studio.privacy.sanitize'`) — отдельного
  события нет намеренно, как у сертификата редакции (`contracts.ts:476`).
- Проверено: `npx tsc --noEmit` чисто, `npm test` 619/619, `npm run build` ✓ 51.32 с,
  `audit:workerization:strict` `main-thread-forbidden: 0`, e2e расширен проверкой кнопки
  «Download certificate (Pro)» (значит, сертификат реально построился) — 1 passed (1.7 мин),
  `npm run build:web` + `npm run audit:seo` passed.

Осталось: этап 6 — воронка по `app_output_downloaded` для `studio.privacy.sanitize` (смотреть, доходит ли
до сертификата) — в основном дело данных, не кода; этап 7 — роллаут и проверка прод-бандла. Пуш не делал:
локально 5 коммитов впереди `origin/main` (4348188, e84554a, 2800ece, 3036f9f + этот журнал), ждёт фаундера.

## Сессия 2026-11-27 (23) — P.1 Pre-send Privacy Audit: план v2 и деньги

Владелец выбрал направление вместо ML-поиска (сессия 22) и утвердил деньги: **бесплатно** — аудит,
чистка, зелёные статусы проверок на экране и скачивание очищенного PDF внутри квоты 3/сутки;
**в Pro** — скачивание отчёта/сертификата аудита (`localpdf-certificate.json` с SHA-256 входа/выхода
и результатами проверок) как официального артефакта. Мотив — механика OCR-превью
(`analytics_snapshot.md:98-117`, 7.1% checkout) и правило `CLAUDE.md:21`: обработка бесплатна, платит
тот, кто выносит файлы.

Этап 0 закрыт: контракт записан в `.agent/privacy-audit-plan.md` — детекторы и действия, архитектура
по реальным якорям кода, границы v1, этапы 0–7 (5.5–6.5 дня), телеметрия, non-goals.

### Найдено при проверке (важно до сертификата)

- `src/services/pdf/redact-verify/verify-service.ts:294-318` — `checkMetadataXmp` всегда возвращает
  `pass`, это заглушка. Три остальные проверки настоящие. Сертификат сейчас заявляет проверку
  метаданных, ничего не проверяя; в P.1 её надо заменить настоящей.
- Удаление текста возможно только по прямоугольнику
  (`src/services/pdf/studio-text-edit-applier.ts:1767` → `collectOperatorsInRect` +
  `redactOperatorsInDecodedStreams`), поэтому детекторы обязаны отдавать bbox — из pdf.js-спанов
  (`src/services/pdf/pdf-text-layer-extractor.ts:8-28`).
- Экспорт `src/app/react/studio-top-nav.tsx:242` имеет путь «отдать исходный файл как есть»
  (`canExportAsSourceFile`) — после чистки его надо отключать, иначе структуры возвращаются.

### Третий ревью — три ловушки, все подтверждены

- **Порядок flatten.** Проба pdf-lib: свежий `PDFDocument.create()` + `copyPages()` не собирает `/AcroForm` (`getForm().getFields()` = 0), поэтому `outputDoc.getForm().flatten()` — no-op, а widget-аннотации на странице остаются; снос `/Annots` там теряет значения форм. Правильно: `srcDoc.getForm().flatten()` в try/catch до `copyPages`, `/Annots` снимать после. Приёмочный тест этапа 2: фикстура с заполненным полем → после flatten + strip текст значения читается через pdf.js.
- **Document id** — только рядом с ключевым словом (Passport, ID, Personal code, SSN, личный код). Голый `\d{6}-\d{4}` сносил бы номера заказов и артикулы.
- **Гейт сертификата** — только у нового артефакта P.1. Сертификат редакции остаётся бесплатным: `website/src/data/features/redact-pdf.ts:89` обещает «checks and the certificate are part of the free workflow», гейт сломал бы обещание и free-сценарии e2e.

### Ложное обещание на сайте (исправлено сейчас)

Страница `/features/redact-pdf` заявляла проверку метаданных, пока `checkMetadataXmp` — заглушка. Тексты теперь называют только реальные проверки (строки, аннотации, байты), метаданные вернутся в список вместе с настоящим стрипом на этапе 4. Запись в `website/src/data/changelog.ts` добавлена.

### Этап 1 — детекторы и мост в прямоугольники (готово)

- `src/services/pdf/privacy-audit/detectors.ts`: email, IBAN (mod-97), карта (Luhn + префикс 3/4/5/6), телефон (нужен `+`, скобки или ведущий 0 — иначе номер заказа), документ-номер только после ключевого слова, метки CONFIDENTIAL/NDA/конфиденциально; приоритеты и снятие перекрытий.
- `src/services/pdf/privacy-audit/span-rects.ts`: `buildSpanTextIndex` (та же строка — склейка без разделителя, широкий разрыв — пробел, другая строка — перевод строки), `rectsForMatches` (пропорциональный x внутри спана, padding, clamp).
- `src/services/pdf/privacy-audit/detectors.test.ts` — 13 тестов, все зелёные.

### Четвёртый ревью — краевые случаи детекторов и блокер этапа 2

- `withoutOverlaps` теперь сортирует по `PRIORITY`, затем по длине, затем по `start`; итоговый список — по `start`. Добавлен тест: phone со смещением 0 внутрь card со смещением 3 больше не выкидывает card.
- `findDocumentIds` пропускает `DATE_PREFIX = /^(?:19|20)\d{2}[-/.]\d{1,4}$/` — `Passport 2024-1127 AB1234567` даёт `AB1234567`, а не дату.
- `PHONE_CANDIDATE` ослаблен до `{5,13}`, `+49 (30) 123456` ловится; минимум 9 цифр в `looksLikePhone` держит номера заказов.
- Блокер этапа 2 записан в `.agent/privacy-audit-plan.md`: `src/services/pdf/text-edit/stream-redaction.ts:46-49` и `:105` сравнивают только стартовый x оператора, поэтому один `Tj` на всю строку не снимается, а прямоугольник просто рисуется сверху. Это ломает и текущий whiteout.
- Тесты детекторов: 16 (было 13), все зелёные.

## Сессия 2026-11-27 (22) — поиск по смыслу остановлен, код на ветке `wip/semantic-search`

Владелец построил фичу, посмотрел и сказал: «не вижу практического применения. любой пдф ридер выполняет поиск по слову» → «пока прекращаем разработку».

Решение: **`main` чистый, `origin/main` не менялся (`203d9db`)**. Шесть локальных коммитов (`87cd3a1` поиск по смыслу, `5d0665c` метки и отсев, `63683ef` CJK-подсчёт, `3594dcc` переиндексация, `ca18872` журнал, `5c9906d` пауза) сведены в ветку **`wip/semantic-search`** (`5c9906d`), никуда не запушены. 23 МБ весов `all-MiniLM-L6-v2` (`public/models/all-MiniLM-L6-v2/onnx/model_quantized.onnx`, 4 файла) ушли с main вместе с ветвлением — возвращаются одним `git switch`.

### Почему закрыто (факты, не вкус)

- Воронка 90 дней: 6734 посетителя → 734 скачивания → 554 paywall → 23 checkout → 3 покупки Pro (~$60–120/квартал). Узкое место — трафик и конверсия платного выхода, а не нехватка ML-фич.
- Аудитория #1 — Япония (`1553` pageviews, Desktop 88%, источник `.agent/context.md:22`, во многом один японский блог), а `all-MiniLM-L6-v2` обучена только на английском: на русском связанный пассаж даёт 0.815 против 0.575 у несвязанного, то есть мусор проходит любой разумный порог.
- У модели не было названной работы: поиск по слову есть в любом ридере, а «поиск по смыслу» как кнопка — демо. Урок: фича без работы не оправдывается качеством реализации.

### Что осталось в ветке (не потеряно)

`src/services/pdf/semantic-search/{chunker,embedding-engine,semantic-index}.ts`, `src/core/public/search-index-sync.ts`, `src/v6/components/Studio/StudioSearchPanel.tsx`, контракты `SEMANTIC_INDEX` / `SEMANTIC_QUERY`, e2e `e2e/studio-semantic-search.spec.ts`. Калибровка порогов: floor 0.2 + относительный 0.62 (шум 0.04–0.16, настоящий хит 0.25–0.36). Замеры многоязычной модели: `paraphrase-multilingual-MiniLM-L12-v2` q8 — 0.721 против 0.095, но тяжелее и грузится дольше.

### Кандидаты вместо неё (не начато)

1. **Проверка утечек перед отправкой** — IBAN, карты, email, телефоны, номера документов, адреса, метки CONFIDENTIAL/NDA, метаданные автора → отчёт + вымарать + сертификат. Строится на уже существующих `whiteout`, `verifyRedactedPdf` и сертификате редакции, на регулярках, любой язык, на выходе платный артефакт.
2. **Повторы и версии** перед merge и **один пункт во всех документах** — на эмбеддингах, язык не важен (одинаковый текст → одинаковый вектор), нужна ветка `wip/semantic-search`.
3. **Разложить пачку по типам** и **сортировка по дате** (последняя — регулярки, без модели).

## Сессия 2026-11-27 (21) — /changelog и RSS

Триггер — владелец: «может еще добавить страницу releases? типо https://getpdfcraft.org/releases».

### Сделано

- `website/src/data/changelog.ts` — 8 записей по реальным коммитам (22–27.11): безлимитные workspace, localpdf-mcp 0.1.4, проверяемая редакция, OCR-фикс, возврат share, RTL, поисковый слой CJK, CFF-шрифты. У каждой — дата, заголовок, краткое «что это меняет», список деталей и ссылки на страницы инструментов.
- `website/src/pages/changelog.astro`: H1 «What shipped in LocalPDF», таймлайн с уникальными якорями `<дата>-<slug>`, Schema.org CollectionPage + ItemList + BreadcrumbList, ссылка на RSS в `<head>`. Формулировка «у нас нет версий для скачивания — сайт всегда последний» вместо фейковых версий.
- `website/src/pages/changelog.xml.ts` — RSS через `@astrojs/rss` (деп уже был в зависимостях), ссылки на абсолютные якоря.
- Связано: `sitemapAllowList` + `sitemapPriority` (0.6, weekly) в `website/astro.config.mjs`, `route-sources.json`, ссылка «Changelog» в футере, строка в `website/public/llms.txt` и `website/public/.well-known/llm.txt`, Q&A в `website/public/llm.txt`.
- Заодно исправлены два последних устаревших «3 workspaces» в AI-файлах (`llm.txt`, `.well-known/llm.txt`) — теперь «workspaces unlimited, 3 downloads per day».

### Проверено

- `npm run build:web` → 86 страниц; `npm run audit:seo` → «SEO audit passed», в sitemap 39 URL, `/changelog` на месте.
- `website/dist/changelog.html`: 8 записей, 8 уникальных якорей, RSS-тег в head; `website/dist/changelog.xml` — 8 item, ссылки корректные (без хвостового слэша после фрагмента).
- Playwright на локальной сборке: 390 и 1440 px — `scrollWidth` равен окну, H1 «What shipped in LocalPDF», 8 записей.
- `npm test` — **594/594**; `npm run build` — exit 0; `npm run audit:workerization:strict` — exit 0.

### Осталось / риски

- Журнал и страница расходятся по мере роста: записи в `changelog.ts` надо добавлять вручную при каждом пользовательском изменении, иначе changelog врёт молчанием. Правило закреплено в `CLAUDE.md` §10 (проверочный чеклист) — коммит `377abb8`.
- Запушено: `bc6b7b3`. Прод: `/changelog` 200 (8 записей), `/changelog.xml` 200 (8 `<item>`), ссылка в футере, URL в sitemap; IndexNow отправлен на `/changelog` и страницу сравнения.

## Сессия 2026-11-27 (20) — сравнение с InkLeaf / KillerPDF и честные лимиты на сайте

Триггер — радар за 2026-11-27: InkLeaf PDF 3.3.4 и KillerPDF 1.9.6 вышли 24.11, оба продают правку настоящего текста, ни у одного нет браузерной версии. Идея радара — страница под запрос «edit pdf text without installing».

### Сделано

- Новая страница `website/src/pages/compare/localpdf-vs-inkleaf-vs-killerpdf.astro`: H1 «Edit PDF text without installing anything», четырёхколоночная таблица (LocalPDF / InkLeaf / KillerPDF) по установке, платформам, месту обработки файла, правке текста, сохранению гарнитуры, поисковому слою, редакции, OCR, экспорту в Office, мультидокументному канвасу, аккаунту и цене; карточки «Choose LocalPDF / InkLeaf / KillerPDF», блок «The difference that matters for without installing», прайс-снимок, 3 FAQ-карточки, Schema.org Article + BreadcrumbList.
- Открыто сказано, чего у нас нет: PDF → Word/Excel/PowerPoint (есть у KillerPDF), поискового слоя после правки RTL, скорости на очень больших CJK-файлах. У InkLeaf отмечены сильные стороны: shaped-текст для деванагари/арабского/иврита/тайского с Noto, OCR на 56 языков, безопасная редакция 3.3.4; у KillerPDF — сохранение реальной гарнитуры за generic-именами и экспорт в Office.
- Страница связана: `website/src/data/route-sources.json`, ссылка в блоке More comparisons всех шести существующих сравнений, строка в `website/public/llms.txt`, абзац в `website/public/llm.txt`.
- Заодно вычищены оставшиеся после снятия лимита workspace обещания «3 Studio workspaces»: `website/src/data/features/{ocr-pdf,redact-pdf,protect-pdf,merge-pdf}.ts`, `website/src/pages/compare/localpdf-vs-smallpdf.astro`, `website/src/pages/compare/localpdf-vs-smallpdf-vs-ilovepdf.astro`, `website/src/pages/pdf-tools-without-upload.astro`. Теперь везде «unlimited Studio workspaces, 3 downloads per day», Pro — «unlimited downloads and larger files».

### Проверено

- `npm run build:web` → 85 страниц; `npm run seo:lastmod` → 38 дат; `npm run audit:seo` → «SEO audit passed» (новый URL в sitemap, 4 колонки, canonical и `<title>` на месте).
- В браузере (Playwright, локальная сборка): 390 px и 1440 px — `scrollWidth` равен ширине окна, таблица 4 колонки, 5 ссылок в More comparisons, H1 отдаётся.
- `npm test` — **594/594**; `npm run build` — exit 0; `npm run audit:workerization:strict` — exit 0.

### Осталось / риски

- Идея радара №2 не начата: проверяемое обещание «split/extract не оставляют удалённых страниц» + страница-тест. У нас это, вероятно, выполняется (pdf-lib копирует только достижимые объекты), но это надо доказать тестом, а не обещать.
- Конкуренты быстрее: InkLeaf закрыл утечку удалённых страниц как security-фикс 24.11 — приватность начинают мерить содержимым готового файла.
- Запушено: `cd3bd4e`. Прод после деплоя: `/compare/localpdf-vs-inkleaf-vs-killerpdf` → 200, заголовок «LocalPDF vs InkLeaf vs KillerPDF — Edit PDF Text Without Installing»; страница в sitemap.

## Сессия 2026-11-27 (19) — /pdf-mcp-server: читаемая разметка и markdown-эталон для моделей

Триггер — владелец: скриншот страницы «разметка кривая на странице» + «отправлена на индексацию страница? добавил упоминание в sitemap, llm.txt? нужно что бы модели понимали на счет mcp в проекте».

### Сделано — разметка

- Причина «кривой» картинки: шапка `website/src/components/marketing/SiteHeader.astro` — sticky-пилюля с `rgba(250, 247, 242, 0.84)` без блюра, поэтому при скролле текст карточек просвечивал сквозь неё и читался как наложение. Плотность 0.97 + `backdrop-filter: blur(14px)`; проверено скриншотами 1960×838 на прокрутке 1500 px (до/после) на этой и соседней странице — эффект был общий для сайта.
- Мобильная часть страницы `website/src/pages/pdf-mcp-server.astro`: команды и JSON-конфиг — длинные однострочники в `pre`, на 390 px они обрезались в скроллбоксе. В `@media (max-width: 760px)` добавлены `white-space: pre-wrap` и `overflow-wrap: anywhere` — команда видна целиком; горизонтального оверфлоу нет (`scrollWidth` = 390).

### Сделано — модели и индексация

- Новый markdown-эталон `website/public/pdf-mcp-server-ai.md`: что такое `localpdf-mcp`, установка (CLI и JSON), таблица семи инструментов, границы (оверлей вместо редакции, структурная компрессия, шифрованные файлы не расшифровываются, облачную модель локальной не сделать), связь с браузерным продуктом.
- `middleware.ts`: `/pdf-mcp-server` добавлен в `markdownAssetFor` и `matcher`, поэтому отдача markdown по `Accept: text/markdown` работает так же, как для `/` и `/localpdf`; обычным браузерам и Googlebot по-прежнему HTML (без клоакинга).
- `website/public/llm.txt`: строка о том, как получить markdown-эталон; `website/public/index-ai.md` — новая секция «Agent interface (MCP)»; `website/public/localpdf-ai.md` — строка MCP в Technical Details.
- Заодно исправлено устаревшее после снятия лимита workspace: `index-ai.md` обещал «up to 3 workspaces» в FAQ и Pricing — теперь «workspaces unlimited, 3 downloads per day».
- IndexNow: `npm run indexnow:submit -- --url https://localpdf.online/pdf-mcp-server` → «Submitted 1 URL(s) to IndexNow».

### Проверено

- `npm run build:web` → 84 страницы; `npm run seo:lastmod` + `npm run audit:seo` → «SEO audit passed» (37 URL в sitemap, `/pdf-mcp-server` на месте, stale-lastmod исчезнет после коммита).
- `npm test` — **594/594**; `npm run build` — exit 0; `npm run audit:workerization:strict` — exit 0; `npm run billing:preflight` — passed (1 warning: monthly/yearly product ids overlap `917519`).
- Локальный `website/dist` на 4188: страница 200, `pdf-mcp-server-ai.md` в сборке, шапка непрозрачная, код на 390 px переносится, `scrollWidth` = 390.
- Пуш `147dbaa` + деплой: шапка с блюром и перенос кода на 390 px в проде (в `MarketingLayout.*.css` есть `blur(14px)`, в HTML страницы — `white-space:pre-wrap` внутри `@media (max-width:760px)`, `pdf-mcp-server-ai.md` отдаётся с типом `text/markdown`).
- Найдено на проде: markdown для `/pdf-mcp-server` не отдавался, хотя `/` и `/localpdf` работали. Причина — `cleanUrls` в `vercel.json`: edge-middleware получает путь файла (`/pdf-mcp-server.html`), а `markdownAssetFor` сравнивал с чистым URL. Фикс `e0fe3d9`: нормализация через `normalizeRoute()` (снять `.html` и хвостовые слэши), тот же нормализованный путь для ветки AI-краулеров, `.html`-формы добавлены в `matcher`; плюс в `vercel.json` заголовок `Link: </pdf-mcp-server-ai.md>; rel="alternate"; type="text/markdown"`.
- После деплоя `e0fe3d9`: `Accept: text/markdown` на `/`, `/localpdf`, `/pdf-mcp-server` → `text/markdown; charset=utf-8`; `Link`-заголовок на месте; CI `45944648352` и `45945407611` — success.

### Осталось / риски

- Markdown-эталон работает только на Vercel (edge middleware); локальный `astro dev`/статика его не отдают — проверять после деплоя. `cleanUrls` уже один раз сломал matcher: при добавлении новой пары «страница → .md» проверять оба варианта пути.
- Страница по-прежнему без отдельного `SoftwareApplication`-поля про MCP-инструменты в llms.txt — сейчас там только ссылка и краткая секция.
- Индексация: IndexNow отправлен, Google/Яндекс — обычное ожидание переобхода; GSC-проверка через несколько дней.

## Сессия 2026-11-27 (18) — localpdf-mcp: публичный репозиторий, npm 0.1.4, каталоги, страница /pdf-mcp-server

Триггер — владелец: «делай пуш. открывай репо, публикуй в npm», затем «разсылай и делай страницу».

### Сделано — пакет `localpdf-mcp`

- Репозиторий создан публичным: `https://github.com/ulinycoin/localpdf-mcp` (до этого 404).
- Найден и закрыт дефект публикации: первый CI упал на Node 20 — `pdfjs-dist` v6 вызывает `Promise.withResolvers`, стек внутри зависимости. `0.1.2` успела уйти в npm с этим поведением. В `0.1.3`: `src/require-node.mjs` (импортируется первым в `src/server.mjs`) выходит с кодом 78 и сообщением «[localpdf-mcp] Node 22 or newer is required, found …», `engines: {"node": ">=22"}`, матрица CI `22/24` плюс отдельная job `node20-guard`, которая проверяет именно отказ на 20.
- README: убрано ложное «0.1.2 опубликован» (реально были 0.1.0/0.1.1) и ссылка на несуществующую страницу `/pdf-mcp-server`.
- `0.1.4` — добавлено обязательное для реестра поле `mcpName: "io.github.ulinycoin/localpdf-mcp"`, версия поднята в `package.json`, `server.json`, README.
- `server.json` (схема `2025-12-11`) + `.github/workflows/publish-registry.yml`: публикация в официальный MCP Registry через `mcp-publisher login github-oidc` и `publish` (OIDC доказывает владельца `io.github.ulinycoin/*`, DNS-запись не нужна). Первый прогон дал 400 «NPM package is missing required mcpName field» — это и стало причиной 0.1.4.
- Каталоги: `npx mcp-submit --yes` с `GITHUB_TOKEN`: Issue в mcp.so `#8209`, PR в `punkpeye/awesome-mcp-servers` `#20874`. Автоматом не вышло (ограничения инструмента, не наши): Official MCP Registry и MCPCentral — «API integration pending» (реестр закрыт своим workflow), appcypher/awesome-mcp-servers — 404 на repo, Docker MCP Registry — «verify catalog entry format», Smithery — требует remote HTTP endpoint (у нас stdio). Браузерные формы PulseMCP, mcpservers.org и Claude Desktop Extensions открылись, но не заполнены — нужен человек.

### Сделано — страница `/pdf-mcp-server`

- Восстановлена из локальной ветки `wip/pdf-mcp-server-page` (коммит `586adce`) в текущий `main`: `website/src/pages/pdf-mcp-server.astro` (303 строки: установка для Claude Code и JSON-конфига, семь инструментов, граница «локально у нас / не локально у модели», офлайн-гейты, ограничения), поправлено «Node 20 or newer» → «Node 22 or newer».
- Проводка: `website/astro.config.mjs` (priority 0.7 + sitemap allowlist), `website/src/data/route-sources.json`, `website/src/components/marketing/SiteFooter.astro`, `website/public/llms.txt` и `website/public/llm.txt` (секция про MCP + ответ «call PDF tools from an AI agent»).
- Заодно убрано устаревшее после сессии 17: в `llm.txt` «3 workspaces» и «unlimited workspaces», в `llms.txt` «unlimited downloads and workspaces».

### Проверено

- `npm view localpdf-mcp version` → `0.1.4`, `mcpName` → `io.github.ulinycoin/localpdf-mcp`; пакет `npm test` — «12/12 checks passed».
- Workflow `publish-registry` (run `45909881205`) — success; `https://registry.modelcontextprotocol.io/v0/servers?search=localpdf` отдаёт `io.github.ulinycoin/localpdf-mcp` версии `0.1.4` с npm-пакетом `localpdf-mcp`.
- CI пакета — success (`45909621692`, `45908600548`); `npm view` после публикации требует 2–3 минуты на распространение.
- Веб: `npm run seo:lastmod`, `npm run build:web` → 84 страницы, `npm run audit:seo` — passed (37 URL в sitemap); `website/dist/pdf-mcp-server.html` — title «PDF MCP Server for AI Agents — Local, Offline, Metadata-Only | LocalPDF», canonical `https://localpdf.online/pdf-mcp-server`, SoftwareApplication + FAQPage, есть в `sitemap-0.xml`.
- `npm test` — **594/594**; `npm run release:check:fast` — exit 0; `npm run billing:preflight` — passed (1 warning: monthly/yearly product ids overlap `917519`).
- Запушено: `1678e89` (страница + проводка + журнал), CI `45910005375` — success; прод `https://localpdf.online/pdf-mcp-server` → 200, title «PDF MCP Server for AI Agents — Local, Offline, Metadata-Only | LocalPDF», в `sitemap-0.xml` есть. В репозитории пакета `fb6af3a` вернул ссылку на живую страницу.

### Осталось / риски

- Glama: страница `https://glama.ai/mcp/servers/ulinycoin/localpdf-mcp` уже существует (автоиндексация), score C, семь инструментов видны. Добавлен `Dockerfile` (`f6f237d`), чтобы их проверка собирала образ из нашего файла, а не из догадки.
- PR в `awesome-mcp-servers` переделан: ветка `add-localpdf-mcp` форка `ulinycoin/awesome-mcp-servers` была на старом README (1 добавление / 5530 удалений) — сброшена на `upstream/main` (`27551f1`) и пересобрана с одной строкой в File Systems (алфавитно, между `tobee89/mcp-paperless-ngx` и `velyan/pdf-card-mcp`) и бейджем Glama. GitHub закрыл PR при пуше пустой ветки — переоткрыт; итог: +1/−0, head `a9338f5`.
- Браузерные формы (PulseMCP, mcpservers.org, Claude Desktop Extensions) не отправлены — нужен ручной проход или отдельное решение.
- `appcypher/awesome-mcp-servers` PR и Docker MCP Registry не сделаны по причинам выше.
- Пакет `0.1.4` вышел вечером 27.11; скачивания смотреть через неделю (было 512 суммарно, из них 376 в день публикации 19.11).

## Сессия 2026-11-27 (17) — лимит 3 документа в канвасе снят

Триггер — владелец: «это ок. что дальше? думай! нужно увеличивать трафик. больше переходов — больше шанс на продажу. бесплатные сервисы — в чем смысл? содержание и разработка ресурса за свой счет», затем по карточке выбрал вариант «перевести стену на выгрузку» и ответил «сними лимит 3 документа. и что ты подразумеваешь под локальным AI?».

### Данные, на которых принято решение (PostHog, 90 дней)

- Уникальные: 6734 посетителя → 734 скачавших → 554 видели paywall (8.2%) → 23 открыли checkout (4.2% от плативших стену) → 3 активации Pro (13% от checkout). Это ~$60–120 за квартал, то есть ~$15–20 на 1000 посетителей.
- Самый частый триггер стены за квартал — workspace-лимит: 165 бесплатных пользователей упёрлись в 4-й документ (`reason` "Free includes up to 3 workspaces…": 205 показов / 165 юзеров в `app_upsell_shown`, 175/165 в `paywall_shown`; `multi_document_workspace` ещё 70/70). Для сравнения: скачивания — 31/20, текстовые прогоны — 29/18, OCR — 8/7.
- То есть стена срабатывала до результата и раньше всех остальных, хотя бизнес-модель — «платит тот, кто выносит файлы».

### Сделано

- `src/app/platform/plan-limits.ts`: `BASIC_PLAN_LIMITS.maxWorkspaces` → `Number.POSITIVE_INFINITY`; `canCreateWorkspace`/`canAddDocumentToStudio` сохранены по сигнатурам и теперь всегда разрешают, `workspace_limit` остаётся в `LimitCheckReason` как тип.
- `src/v6/components/Studio/StudioShell.tsx`: убраны все три блокировки — в `handleNewSpace` (paywall `workspace_limit_3`), в цикле импорта файлов (`break` после `canCreateWorkspace`) и в цикле экспорта (`skippedOutputIds`). Проверки страниц (`canUseDocumentWithPageCount`, `freePageLimitMessage`) остались.
- Копирайт приведён к правде: `website/src/pages/pricing.astro` (schema + подзаголовок + карточка Free «Unlimited Studio workspaces», у Pro «Larger files» вместо workspace), `website/src/pages/faq.astro`, `features/{compress,edit,auto-toc}-pdf.ts`, два `compare/localpdf-vs-smallpdf*.astro`.
- Документация: `CLAUDE.md` и `.agent/context.md` — free «3 скачивания в сутки, workspace без ограничений», Pro «без лимита скачиваний + большие файлы».
- Регресс-тест `e2e/studio-workspace-limit.spec.ts`: импорт 4 файлов в `/app/studio`, в сторе 4 документа, `.ux-upsell-modal` скрыт, текста «3 workspaces» нет. В быстрый `test:e2e:studio-edit` не добавлен — идёт в полном прогоне.

### Проверено

- `npm test` — **594/594**; `npm run build` — exit 0; `npm run build:web` — 83 страницы; `npm run seo:lastmod` + `npm run audit:seo` — «SEO audit passed»; `npm run audit:workerization:strict` — exit 0; `npm run billing:preflight` — passed (1 warning: monthly/yearly product ids overlap `917519`); `npm run release:check:fast` — exit 0; `npx tsc --noEmit` — чисто.
- Собранные страницы: `website/dist/pricing.html` — 0 «3 Studio workspaces», 1 «Unlimited Studio workspaces»; `website/dist/faq.html` — 0 «workspaces (free includes 3)».
- `npx playwright test e2e/studio-workspace-limit.spec.ts` — **1 passed (1.7 м)**: 4 файла, канвас держит 4 документа, paywall не открывается.

### Осталось / риски

- Вопрос владельца «что ты подразумеваешь под локальным AI?» отвечен в чате (три уровня: модель в браузере через WebGPU/WASM, мост `localpdf-mcp` к своему агенту, не-LLM локальный интеллект вроде OCR/структуры таблиц). Продуктового кода под это пока нет: в `package.json` нет `transformers`/`web-llm`/`onnxruntime`, в `src/` нет MCP.
- Следующий шаг по выбранному варианту: вынести в Pro профессиональный артефакт и батч — сертификат редакции (`localpdf-certificate/v1`) и пакетную обработку. Это денежная логика, нужен явный OK фаундера.
- `npm run lint` по-прежнему красный на старом долге (65 ошибок в `zapier/*.js` и `src/v6/*`), не в файлах этой сессии.

## Сессия 2026-11-26 (16) — новый конкурент pdfnolimit, лендинг редакции, честный «Convert PDF»

Триггер — владелец прислал два файла «есть новые исследования по проекту» (radar от 26.11 и SEO-дайджест спроса) без отдельной задачи. Выбрал из них то, что закрывает риск. Radar ошибся в одном пункте: «в Studio редакции нет» — она есть. `Whiteout` действительно удаляет текстовые операторы под плашкой (`processRectElement` → `collectOperatorsInRect`/`collectOperatorsForRedaction` → `redactOperatorsInDecodedStreams`, `studio-text-edit-applier.ts`), а `verifyRedactedPdf` проверяет результат по четырём пунктам (`text_extract`, `metadata_xmp`, `annotations`, `raw_bytes`) и выдаёт сертификат `localpdf-certificate/v1`. Но страницы, которая это объясняет, не было — идея радара №2 осталась полезной.

### Сделано

- **Лендинг `/features/redact-pdf`** («Redact a PDF Locally — Delete the Text, Then Prove It»): `website/src/data/features/redact-pdf.ts`, `website/src/pages/features/redact-pdf.astro`, проводка в `shared/seo-app-targets.ts` (`'redact-pdf': 'whiteout'`), `website/src/data/featurePages.ts`, `route-sources.json`, `astro.config.mjs` (priority 0.8 + sitemap allowlist), `shared/app-routes.ts` (`'redact-pdf': APP_STUDIO_ROUTE`, иначе `seo-app-targets.test.ts` видел `/redact-pdf` вместо `/studio`). CTA ведёт в `/app/studio?upload=1&tool=whiteout`.
- **Убрал ложное обещание PDF→Word**: карточка `pdf-to-word` удалена из `website/src/data/tools.ts`, `tools_de.ts`, `tools_ja.ts` (в `src/` нет ни строки PDF→Word; `mammoth` умеет только DOCX→PDF). `website/src/data/features/convert-pdf.ts` переписан на реальные возможности (Word→PDF, Excel→PDF, страницы PDF→JPG, извлечение картинок, картинки→PDF в канвасе), новый title/meta и прямой ответ в FAQ «Does LocalPDF convert PDF back to Word? No».
- **Гейт-гигиена**: `eslint.config.mjs` не игнорировал `.tmp/`, из-за чего `npm run lint` падал 150 ошибками на пробных файлах прошлых сессий. Добавил `.tmp` в `ignores`.

### Проверено

- `npm test` — **593/593**; `npm run build` — exit 0; `npm run audit:workerization:strict` — exit 0; `npm run billing:preflight` — passed (1 warning: monthly/yearly product ids overlap `917519`); `npm run release:check:fast` — exit 0.
- `npm run seo:lastmod` → 36 дат; `npm run build:web` → 83 страницы; `npm run audit:seo` — passed.
- Собранный `website/dist/features/redact-pdf.html`: верный title, canonical `https://localpdf.online/features/redact-pdf`, FAQPage-схема, H1/H2 на месте, есть в `sitemap-0.xml`, CTA ведёт в `?tool=whiteout`. В `website/dist/index.html` — 0 упоминаний «PDF to Word».
- `npm run lint` — 65 ошибок в файлах, которых сессия не касалась (`zapier/*.js` — no-undef на `console`/`require`/`module`, `src/v6/*` — `no-explicit-any`); ни одной в изменённых файлах. Это долг репозитория, а не регрессия сессии.

### Осталось / риски

- Запушено (`main` → `c57b8a7`): `53e1cb7` (страница редакции), `cf53b32` (честный конвертер + игнор `.tmp`), `2a2350f`, `c57b8a7` (lastmod). CI `45902279206` — success. Прод: `https://localpdf.online/features/redact-pdf` → 200, верный title, FAQPage, в `sitemap-0.xml`; на главной 0 упоминаний «PDF to Word».
- Radar идея №1 (страница-доказательство «0 запросов» + `/compare/localpdf-vs-pdfnolimit`) не сделана. Конкурент продаёт ровно наш оффер («never sees your file»), но без самохостинга и с закрытым кодом, плюс имеет PDF→office, crop, page numbers, repair, compare — часть из этого у нас в бэклоге.
- Из SEO-дайджеста не тронуто: retarget `/features/ocr-pdf` (кластер 85 показов, «pdf ocr online free» ↑27), немецкая страница (105 показов, 0 кликов), HR bulk-compress блок, формулировка «merge pdf without limit» против лимита 3 скачивания в сутки.
- `npm run lint` не зелёный из-за прежнего долга (65 ошибок) — отдельная задача.

## Сессия 2026-11-25 (15) — OCR выдавал сдвинутую абракадабру вместо текста

Триггер — владелец прислал «LocalPDF Demo Short.pdf» и написал «выдает обракадабру OCR». Воспроизвёл на проде и локально: OCR отдавал `/ R F D O 3 ' ) L V D E U R Z V H U H [ W H Q V L R Q I R U V H F X U H…` — то есть каждую букву, сдвинутую на −29 (`L`→`/`, `o`→`R`, `c`→`F`), с пробелами между символами.

### Причина (не OCR, а «текстовый слой»)

Файл — не скан: у него нормальный текстовый слой (MuPDF читает его без ошибок). `extractEmbeddedPdfText` сначала пробует pdf.js, а при сбое падает в запасной парсер `pdf-content-stream-parser`, который читает строки операторов как latin1-байты и не знает ни `/Encoding`, ни `/ToUnicode`. Внутри тул-воркера pdf.js не стартовал — `Error: No "GlobalWorkerOptions.workerSrc" specified.` — и вместо текста отдавался результат байтового парсера. Проверка порога (415 букв) считала его валидным текстом, поэтому tesseract даже не запускался.

### Исправлено

- `pdf-text-extractor.ts`: перед `getDocument` выставляется `GlobalWorkerOptions.workerSrc` через `import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')` (тот же приём, что в `auto-toc` и `preview-service`). Внутри воркера pdf.js теперь стартует.
- `looksMisDecodedText()`: текст с C0-контролами или >60% односимвольных токенов считается байтовым сдвигом. Такой результат не отдаётся: `extractEmbeddedPdfText` возвращает `null`, и OCR честно распознаёт страницу вместо выдачи мусора. Это страховка на случай, если pdf.js опять не загрузится.
- Фикстура `test/fixtures/pdfs/documents/localpdf-demo-short.pdf` (91 038 Б, принт Chrome с subset-шрифтами).
- Тесты: `src/services/pdf/pdf-text-extractor.test.ts` (4: текст читается как символы, сдвиг распознаётся, обычный текст не трогается, короткие фрагменты не судятся по пробелам); постоянный e2e `e2e/ocr-embedded-text.spec.ts` (в `test:e2e:studio-edit`): прогон OCR на фикстуре обязан содержать «LocalPDF is a browser extension» и не содержать `/ R F D O 3`.

### Проверено

- Локально (собранный `dist` через `serve`, Chromium): OCR того же файла → `LocalPDF is a browser extension for secure PDF processing…`, длина 551, сдвига нет; результат несёт `\u0000` на месте лигатуры «fi» — это признак, что работает именно текстовый путь pdf.js, а не tesseract.
- Прод после выката `742dd9b` (CI `45587703476` — success, `/app` отдаёт `index-ZemhfRYS.js`): OCR того же файла в браузере на localpdf.online → 551 символ, `LocalPDF is a browser extension…`, сдвига нет.
- `npx playwright test e2e/ocr-embedded-text.spec.ts` — **1 passed (1.7 мин)**.
- `npm test` — **593/593** (+4); `npm run build` — ok; `npm run audit:workerization:strict` — exit 0; ESLint по изменённым — 0 ошибок (4 прежних warning).

### Осталось / риски

- У этого шрифта нет `/ToUnicode` для лигатуры «fi» — в тексте остаются `\u0000` вместо «fi» (в исходном файле 7 мест). Косметика, лечится только эвристикой подмены.
- На экране результата подпись «text layer added» показывается даже когда текста нет; битые prefetch-ссылки `/app/vendor/tesseract/*.wasm` в `index.html` (503 в консоли, на работу не влияют) — не трогал.

## Сессия 2026-11-25 (14) — share-ссылка снова открывается: tmpfiles отдаёт HTML-прокладку

Триггер — «нужно возобновить функцию app/share». Прод-проверка показала: отправка работает (шифрование, загрузка, QR), а **приёмная страница `/app/share` падала** с `E2EE Decryption Failed: OperationError`.

### Причина

`tmpfiles.org` больше не отдаёт байты по `/dl/<id>/<file>`: теперь это HTML-прокладка с одноразовой подписанной ссылкой `/dl/<expiry>.<hash>/<id>/<file>`, а `fetch` в браузере получает 3 КБ разметки. Наш прокси ещё и принудительно ставит `Content-Type: application/octet-stream`, так что по заголовку это не отличить — AES-GCM просто получал HTML и падал на теге. Ссылка при этом живая: подписанный адрес отдаёт ровно наш шифротекст (1005 Б → 989 Б PDF после расшифровки).

### Сделано

- `src/app/platform/share-download.ts`: `fetchSharedPayload()` — качает через наш прокси, определяет страницу по первым байтам (`looksLikeHtml`), достаёт подписанную ссылку (`extractTmpfilesDirectLink`) и качает по ней; понятные ошибки вместо `OperationError` («ссылка истекла» / «хост вернул страницу»). Прокси не менялся: allowlist по хосту по-прежнему только tmpfiles.
- `mobile-share-downloader.tsx` использует резолвер вместо прямого `fetch`.
- Тесты `src/app/platform/share-download.test.ts` (6): прокладка → подписанная ссылка, готовый файл без второго запроса, истёкшая ссылка, ошибка прокси со статусом, детектор HTML, извлечение ссылки.

### Проверено

- Живой контур: реальная share-ссылка из прод-Studio → через прод-прокси `https://localpdf.online/api/download-proxy` резолвер отдал 1005 Б, которые расшифровались AES-256-GCM в валидный `%PDF-` (989 Б) — то есть цепочка «страница → подписанная ссылка → шифротекст» рабочая.
- `npm test` — **589/589** (+6); `npm run build` — ok; `npm run audit:workerization:strict` — exit 0; ESLint по изменённым — 0 ошибок.
- Прод, полный цикл в Chromium: `03934a3` выкачен (CI `45569189916` — success, `/app` отдаёт `index-lEcyeCj4.js`), чанк `mobile-share-downloader-C66T-1KG.js` содержит резолвер. Отправка из Studio → ссылка → открытие в другой вкладке: получатель дошёл до экрана «Ready to Download / Save PDF», то есть шифротекст снялся и расшифровался. До фикса та же цепочка давала `E2EE Decryption Failed: OperationError`.

### Осталось / риски

- Транспорт по-прежнему tmpfiles: прокладку и подписанные ссылки они могут поменять снова — резолвер придётся обновлять, это не наша инфраструктура. Стратегически: свой короткоживущий сторедж (Vercel Blob/S3 с TTL) — внешний сервис и деньги, только с OK владельца.
- На экране QR написано «Expires in 60 minutes · Auto-destructs after download» — фактически файл живёт час, но после скачивания не удаляется. Формулировку не менял (владелец откатывал правки копии).

## Сессия 2026-11-24 (12) — телеметрия многостраничности: page_count на загрузке и на экспорте

Триггер — «делай телеметрию» после разбора, почему канвас не заходит. Числа страниц в телеметрии не было нигде: `app_file_uploaded` знал только `file_count`, байты и mime, `app_tool_run_started` — `input_count` и размер. Поэтому тезис «упор на многостраничные документы» нельзя было ни подтвердить, ни опровергнуть.

### Что добавлено

- `APP_FILE_UPLOADED`: `pageCount` — сколько страниц реально попало на канвас в этой загрузке (сумма по всем файлам батча, считается на месте `importedPageCount`), и `workspaceDocumentCount` — сколько документов в воркспейсе после импорта. Оба `?`, у мастера (wizard) страницы не рендерятся и число неизвестно.
- `OUTPUT_DOWNLOADED`: `documentPageCount` (страниц в выгружаемом документе) и `workspaceDocumentCount` (документов на канвасе). Проброшены через `DownloadExitContext`, поэтому все выходы (`studio_top_nav`, `convert_panel`, `auto_toc`, `wizard`) могут их отдавать; сейчас заполняет экспорт из `studio-top-nav.tsx`.
- Sink маппит это в `page_count`, `workspace_document_count`, `document_page_count` (snake_case как у соседних свойств).
- Поведение не менялось: только телеметрия.

### Проверено

- `npm test` — **583/583** (новый тест в `download-exit.test.ts`: размер документа и воркспейса доезжают до события; в `posthog-sink.test.ts` проверены новые свойства и то, что у отказа в квоте они `undefined`).
- `npm run build` — ok; `npm run audit:workerization:strict` — exit 0 (`main-thread-forbidden: 0`); ESLint по изменённым файлам — 0 ошибок (warnings прежние).
- Браузер (Chromium, собранный `dist`): загрузка 3-страничного PDF → событие `APP_FILE_UPLOADED` в тестовом снимке телеметрии с `pageCount: 3` и `workspaceDocumentCount: 1` (временная спека, после проверки удалена). Экспортный путь (страницы документа при скачивании) проверен только юнит-тестом на `DownloadExitContext` — в браузере модалку скачивания не прокликивал.
- В PostHog свойства появятся со следующей выгрузки прода; до этого исторических данных нет — читать через неделю.

### Что это даст

Через неделю: доля загрузок с 10+ страницами, доля сессий с 2+ документами на канвасе, и сравнение конверсии в скачивание по размеру документа. Это прямая проверка гипотезы «упор на многостраничность»: если 10+ страниц — половина загрузок и они конвертируют лучше, позиционирование меняем; если нет — остаёмся на «приватном редакторе» и работаем с одиночными файлами.

## Сессия 2026-11-23 (11) — RTL-фикс и CJK-слой выкачены в прод

Триггер — «пуши» после сессии 10.

- `dd97805` (RTL: запрет код-реюза + растр) запушен в `origin/main`; CI run `45233947263` — success (test-and-build 1 м 53 с, e2e-smoke skipped как всегда).
- Прод `localpdf.online` пересобрался: `/app` отдаёт `index-BqUbNKbj.js` (было `index-BDrV3pGB.js`), в чанке `verify-service-Sfng2RSB.js` присутствуют и `SOURCE_FONT_RTL_SCRIPT`, и `GlyphlessText` — то есть в проде и RTL-гард, и поисковый слой CJK.
- Новых правок не делалось: это выкат уже проверенного.

### Осталось

- RTL-поиск (настоящий UBA), арабский watermark через `drawText` зеркалится, +1–3 КБ на растровый run у CJK-слоя — без изменений с сессии 10.

**Git:** запушено.

## Сессия 2026-11-23 (10) — RTL: арабская/ивритская правка больше не зеркалит строку

Триггер — «по твоему выбору» после сессии 9. На арабской фикстуре нашёлся не косметический, а портящий файл баг.

### Что выяснилось

1. **Код-реюз для RTL зеркалит строку.** Арабский/ивритский run в потоке лежит в визуальном порядке (так пишут продюсеры), а `/ToUnicode` возвращает логический символ. `readCodeFont` писал коды в логическом порядке — на `gen-rtl-ar-chrome.pdf` заголовок `عنوان الوثيقة التقنية` после правки «тем же письмом» превращался в `ةينقتلا ةقيثولا ناونع`; рендер подтверждён (буквы развёрнуты и не соединены).
2. **Оверлей для RTL тоже сломан, но иначе.** `pdf.embedFont(noto-sans-arabic-400.woff, {subset:true, features:{ccmp:false}})` + `drawText` даёт пустой/битый рендер: MuPDF и PDFKit показывают одиночные `ن` или пустую строку при корректном извлечении. Причина: pdf-lib пишет глифы строго слева направо (RTL-строку надо реордерить), а Noto Arabic через pdf-lib/fontkit не встраивается — проверено на пяти шрифтах: Latin/Cyrillic/Hebrew/Roboto рендерятся, Arabic даёт 0 тёмных пикселей.
3. **Скрытый слой для RTL не решает.** pdf.js нормализует строку своим bidi: логический порядок разворачивает, а наивный визуальный реордер ломает цифры (round-trip проверен на 4 строках); PDFium/PyMuPDF ведут себя иначе. Единого варианта без полноценного UBA нет.

### Сделано

- `tryPatchStreamOperator`: для арабского/ивритского текста код-реюз запрещён (`SOURCE_FONT_RTL_SCRIPT`) — run уходит в оверлей.
- `resolveTextPlan`: RTL-текст планируется как растр (canvas рисует и шейпит строку браузером), поэтому визуально строка корректна.
- Для RTL скрытый слой пока не рисуется (см. п.3): правка видна, но не ищется — осознанный компромисс вместо зеркального/пустого текста.
- Фикстура `test/fixtures/pdfs/fonts/rtl-arabic-chrome.pdf` (21 622 Б, Chrome-печать) — тесты не зависят от gitignored корпуса.
- Тесты: арабский/ивритский текст рисуется картинкой (canvas), без `GlyphlessText` и без транслита; отдельный тест на фикстуре — `SOURCE_FONT_RTL_SCRIPT`, `patchedCodes: 0`, `rasterized: 1`, зеркальная строка в выходе не появляется. Постоянный e2e `e2e/studio-edit-rtl-raster.spec.ts` (в `test:e2e:studio-edit`) сверяет телеметрию `STUDIO_TEXT_EDIT_FONT_PATH`.
- Попутно: тестовая заглушка `StubOffscreenCanvas` больше не алиасит `this` — последняя lint-ошибка в этом файле снята.

### Проверено

- Браузер (Chromium, `dist`): правка заголовка на `عنوان الوثيقة الجديدة` → рендер сохранённого PDF (MuPDF) показывает корректную арабскую строку на месте заголовка, остальные строки целы; до фикса та же правка давала зеркальные/пустые буквы.
- e2e: RTL-спека — 1 passed; весь studio-edit набор — **19 passed** (1.7 мин).
- `npm test` — **582/582** (+1); `npm run build` — ok; `npm run audit:workerization:strict` — exit 0; ESLint по изменённым файлам — 0 (в applier остались прежние warnings).

### Осталось

- RTL-поиск: нужен настоящий bidi (UBA) + шейпинг в визуальный порядок, иначе скрытый слой читается по-разному в pdf.js/PDFium/Acrobat. Отдельная задача.
- Watermark с арабским текстом по-прежнему идёт через `drawText` логическим порядком и зеркалится; не трогал.

**Git:** `dd97805`, запушено (CI 45233947263, прод `index-BqUbNKbj.js`).

## Сессия 2026-11-23 (9) — CJK-растр теперь поисковый (без шрифтового ассета)

Триггер — рекомендация из сессии 8. CJK вне subset по-прежнему рисуется PNG, но над картинкой теперь лежит невидимый текстовый слой, так что правка участвует в поиске и копировании — без 5-МБ шрифта.

### Как сделано

- `src/services/pdf/text-edit/hidden-text.ts`: Type0 / Identity-H, descendant `CIDFontType0` **без `FontFile3`** — только `/ToUnicode` и `/W`; текст рисуется в режиме 3 (`Tr`). Намеренно не Type3: applier правит Type3 по его кодам, а пустые CharProcs дали бы «патч» в ничто; CIDFontType0 без программы `readCidFontInfo` отклоняет, поэтому повторная правка страницы уходит в оверлей, а не молча стирает слой.
- Ширины по символам: растеризатор отдаёт `advancesPt` (замер каждого символа с нормировкой к реальной ширине строки) и `paddingPt`; из них строятся `/W` и `Tz`. С `/DW 1000` на всё pdf.js вставлял фальшивые пробелы и копирование расходилось с картинкой.
- Починен баг позиционирования растра в Worker: Chromium при `textBaseline = 'top'` переписывает `fontBoundingBoxAscent`/`Descent` относительно этого baseline (48/15 → 12/51 при 48px), поэтому `baselineOffsetPt` был втрое меньше и PNG съезжала на ~9 pt вниз — CJK-правка наезжала на следующую строку. Метрики теперь снимаются до смены baseline.

### Проверено

- Браузер (Chromium, собранный `dist`), `test/fixtures/pdfs/fonts/cff-pingfang-ja.pdf`: правка строки на `鬱薔薇の文書` (символы вне subset) → растр + невидимый слой; в сохранённом PDF извлекается `鬱薔薇の文書`; на рендере новая строка стоит на базовой линии исходной, без наезда на соседнюю (до фикса была на 9 pt ниже).
- Новый постоянный e2e `e2e/studio-edit-raster-searchable.spec.ts` (входит в `test:e2e:studio-edit`): 1 passed; весь studio-edit набор — **18 passed** (1.3 мин).
- `npm test` — **581/581** (+4 в `hidden-text.test.ts`: извлечение, позиция, отказ от патча, два шрифта на страницу); `npm run build` — ok; `npm run audit:workerization:strict` — exit 0, `main-thread-forbidden: 0`.

### Ограничения

- Невидимый слой — отдельный шрифт на каждый растровый run: +1–3 КБ на строку; страница с десятками растровых правок заметно растёт.
- Вид по-прежнему PNG: при повторном открытии текст ищется и копируется, но правится оверлеем, а не как текст.
- PDF/A-валидаторы могут ругаться на невстроенный шрифт (используется только с `Tr` 3).

**Git:** `b9d90f8`, запушено (CI 45231353164).

## Сессия 2026-11-22 (8) — правка текста: ширины `/W` и закрытие остатков

Триггер — «делай то, что осталось» после CFF. Проверялись три пункта из сессии 7.

### `/W`-копия для 35 шрифтов не нужна — это был баг проверки

`widthLookupForIdentity()` сравнивала `/DW` с `programWidth(font, codePoint)`, то есть искала ширину по code point. У Identity-CID subset'ов cmap обычно нет, `programWidth` отдаёт `undefined`, и символ отклонялся, хотя глиф есть и его advance равен `/DW`. Замер по `test/fixtures/font-corpus`: 10 документов, 50 Identity-шрифтов, 325 таких CID — у **всех 325** advance из программы (`glyphWidth(font, cid)`, по gid) равен `/DW`. Значит копия `/W` не нужна: документ сам позиционирует эти глифы по `/DW`, писать их безопасно. Исправлено: проверка стала `info.defaultWidth === glyphWidth(info.font, code)`; `encodeCidText()` тоже берёт ширину по CID, а не по code point. CID, чей advance ≠ `/DW`, по-прежнему отклоняется (иначе строка поедет).

Проверка после правки: те же 50 шрифтов / 325 CID — missing 0.

### CFF с непустым `/W` — на корпусе не встречается

3 CFF-шрифта в корпусе: 1 с пустым `/W`, 2 с частичным — но ни у одного нет CID, который есть в `/ToUnicode` и отсутствует в `/W`. Fallback остаётся (ширину CFF без charset не взять), код не менялся.

### «Зависание на длинной строке» не воспроизводится

Прошлое наблюдение — временная браузерная проба, не applier. На свежих замерах: `office-invoice-devexpress.pdf`, самый длинный span (64 символа) — 395 мс; `linearized-guide-ru.pdf` — 367 мс; пять самых длинных span'ов в каждом файле без таймаутов.

### Тесты

- `cid-text.test.ts`: CID, отсутствующий в непустом `/W`, пишется, когда advance == `/DW`; и отклоняется при сдвинутом `/DW`.
- `studio-text-edit-applier.test.ts`: те же два случая через полный applier — `patchedCodes: 1`, `substituted: 0`, старый текст стёрт, новый извлекается; при сдвинутом `/DW` — fallback `SOURCE_FONT_COMPOSITE` и оверлей.
- Новые e2e (`studio-edit-cff-font`, `studio-edit-overlay-background`) добавлены в `npm run test:e2e:studio-edit`.

### Проверено

- `npm test` — **577/577** (+4); `npm run build` — ok; `npm run audit:workerization:strict` — exit 0, `main-thread-forbidden: 0`.
- e2e на свежем `dist`: CFF + overlay — 2 passed (12.4 с); весь `test:e2e:studio-edit` — **15 passed** (1.0 мин).
- Попутно починено: закоммиченный `playwright.config.ts` поднимал `npx serve dist -l 4173` без SPA-rewrite, поэтому свежий прогон отдавал 404 на `/app/studio` (SPA лежит в `dist/app/index.html`). Добавлен `e2e/serve.json` (`/app/** → /app/index.html`), команда webServer — `serve dist -c ../e2e/serve.json`; проверено: `/app/studio` и `/app/assets/*` отдают 200, спека `studio-edit-text-save` — 3 passed.

### CI-регрессия после пуша (найдена и исправлена)

CFF-тесты читали `test/fixtures/font-corpus/gen-cjk-ja-cupsfilter.pdf`, а сам корпус в `.gitignore` — в CI файла нет, джоба `test-and-build` покраснела (2 fail: `cid-text` и applier). Фикстура скопирована в отслеживаемый `test/fixtures/pdfs/fonts/cff-pingfang-ja.pdf` (15 185 Б, PingFang CFF), пути в обоих тестах и в e2e обновлены. Проверено с временно убранным корпусом: 67/67 по этим двум файлам, полный `npm test` — 577/577, build и аудит зелёные, CFF e2e — 1 passed.

### Осталось

- CJK-глифы вне subset по-прежнему уходят в растр — по записанному решению (JP 5,04 МБ / 125 сабсетов, SC 17,77 МБ > лимита ~5 МБ). Кандидат без ассета: невидимый текстовый слой с glyph-less шрифтом и `/ToUnicode` поверх PNG (как в OCR searchable PDF) — сделает растеризованные правки искомыми.

**Git:** `8f2a5c8` (подложка), `dc3a539` (CFF + ширины), `cc3a30f` (e2e serve) — запушено в `origin/main`. Прод подтверждён по бандлу: `/app` отдаёт `index-kwRkEOJc.js`, `StudioEditWorkspace-ILjIG2-J.js` содержит `samplePageBackground`, `verify-service-wQ5YHaZ5.js` — `CIDFontType0`.

## Сессия 2026-11-22 (7) — правка текста: CFF/PingFang правится исходным шрифтом

Продолжение аудита: 5 из 7 файлов шли в `substituted` из-за новых символов вне subset, а CFF (PingFang, Mac-печать) не поддержан вовсе — там подмена была даже для символов, которые в subset есть.

### Что выяснилось про CFF-фикстуру

`gen-cjk-ja-cupsfilter.pdf`: Type0 / Identity-H, descendant `CIDFontType0`, `/FontFile3` с `CIDFontType0C`, `/W` — пустой массив, `/DW 1000`, `/ToUnicode` на 26 символов. В потоке уже пишутся CID, а `/ToUnicode` даёт соответствие символ→CID. Значит charset CFF парсить не нужно: мы не переводим CID в GID, а пишем те же CID, что и документ.

### Сделано

1. **`cid-text.ts` принимает `CIDFontType0`** (CFF) наравне с `CIDFontType2`: проверяет наличие `FontFile3`, не читает TrueType-программу (её нет), `identityCidToGid = true`.
2. **Правило ширин:** если `/W` пуст, ширина любого CID — это `/DW` самого файла (текст документа позиционируется по тому же правилу). CID, отсутствующий в непустом `/W`, по-прежнему отклоняется — иначе строка прыгнет на `/DW`.
3. **Проверка глифа:** для CFF нельзя проверить `CIDToGIDMap`, поэтому опора на `/ToUnicode` (subset строится из имеющихся глифов). Это записано в комментарии как принятый риск.
4. Тесты: `cid-text.test.ts` — чтение CFF-фикстуры, `テキスト` кодируется, `日` (которого в subset нет) — missing; `studio-text-edit-applier.test.ts` — реальный CFF-документ правится `patchedCodes`, в потоке CID, текст извлекается.
5. Постоянный e2e `e2e/studio-edit-cff-font.spec.ts`: UI-путь, телеметрия `STUDIO_TEXT_EDIT_FONT_PATH` — `patchedCodes > 0`, `substituted === 0`, `rasterized === 0`, новый текст есть в выходном PDF.

### Проверено

- Браузер (Chromium, собранный `dist`): правка строки PingFang → `patchedCodes: 1`, `substituted: 0`, `rasterized: 0`, текст замены извлекается, скриншот — та же гарнитура.
- `npm test` — **573/573 pass** (+2); `npm run build` — ok; `npm run audit:workerization:strict` — exit 0, `main-thread-forbidden: 0`.
- Новый e2e — 1 passed (7.3 с), e2e подложки — 1 passed.
- ESLint: в изменённых новых файлах 0; в `studio-text-edit-applier.test.ts` остаётся старый `no-this-alias` (StubOffscreenCanvas, не мой участок). Полный `npm run lint` красный и до изменения — 151 ошибка в чужих файлах.

### Осталось

- CFF с непустым `/W`, где нужного CID нет в массиве — всё ещё fallback (ширину неоткуда взять).
- `/W`-копия для 35 CIDFontType2-шрифтов (3 документа) — не сделана.
- Новые CJK-глифы вне subset по-прежнему уходят в растр (нужен CJK-фолбэк-шрифт); CFF это не лечит, он про символы, которые уже есть.

**Git:** `dc3a539` (CFF + ширины) и `8f2a5c8` (подложка), запушено.

## Сессия 2026-11-22 (6) — аудит правки текста: белая подложка на цветном фоне

Триггер — владелец выбрал «аудит на реальных файлах» для инструмента редактирования текста. Гонял реальный UI-путь (upload → Text → правка → Save) в Chromium на `dist`.

### Аудит (8 файлов, 7 с текстовым слоем)

| файл | highlights | сохранено | новый текст в PDF | путь шрифта |
|---|---|---|---|---|
| цветной фон (свой) | 2 | да | да | patchedLiteral |
| `office-invoice-devexpress` | 115 | да | да | patchedLiteral |
| `office-install-guide` | 1 | да | да | substituted |
| `gen-cjk-chrome` | 153 | да | да | substituted |
| `gen-cjk-ja-cupsfilter` | 4 | да | да | substituted |
| `gen-rtl-ar-chrome` | 16 | да | да | substituted |
| `linearized-guide-ru` | 6 | да | да | substituted |
| `scan-receipt` | 0 | — | — | сообщение «Inline editing is unavailable: no text layer found.» |

Во всех сохранённых случаях новый текст извлекается, старый на месте не остаётся. Подмена шрифта (`substituted`) — известное ограничение subset'ов, не новый баг. Скан честно объясняет отсутствие слоя.

### Найденный и исправленный баг

**Overlay-правка на цветном фоне красила белый прямоугольник.** Когда правка не патчится в исходный шрифт (композитный шрифт, не-Latin1 текст, смена кегля), редактор кладёт подложку под новый текст. Подложка была всегда белой: на цветной странице оставался белый прямоугольник, а если исходный текст был белым — новый текст на белой подложке становился невидимым. Воспроизведено скриншотами: белая плашка + исчезнувший текст.

Фикс: подложка берёт цвет страницы вокруг строки — 8 проб (ближнее и дальнее кольцо с четырёх сторон), побеждает строгий мажоритет (≥50%+), иначе прежний белый. Файлы:
- `src/v6/components/Studio/StudioEditWorkspace.tsx` — `samplePageBackground()` читает пиксель из уже отрендеренной страницы (canvas кэшируется на URL картинки; blob-URL не taint'ит canvas);
- `StudioPageEditor.tsx` / `IEditorTool.ts` — проброс `samplePageBackground` в ToolContext;
- `TextTool.ts` — цвет подложки для существующей строки, fallback на прежний белый;
- `text-cover-color.ts` — чистый `pickCoverColor()` (мажоритет), + тесты.

### Проверено

- Браузер: до фикса — белая плашка и невидимый текст на `#0d2e47`; после — подложка совпадает с фоном, `ПРИВЕТ 2026` виден. Контроль на белом фоне с чёрным текстом — без регрессии.
- Новый e2e `e2e/studio-edit-overlay-background.spec.ts`: цветная страница → принудительный overlay (кириллица) → save → новый текст извлекается, старого нет, пиксель подложки на сохранённой странице не белый. **1 passed** (9.1 с).
- `npm test` — **571/571 pass** (+5: 4 на `pickCoverColor`, 1 на подложку в TextTool).
- `npm run build` — ok; `npm run audit:workerization:strict` — exit 0, `main-thread-forbidden: 0`; ESLint по новым файлам — 0.

### Осталось / ограничения

- Подложка берёт один цвет: на фото/градиенте это приближение, идеального совпадения не будет.
- Подмена шрифта при overlay (5 из 7 файлов) — следующий кандидат: CFF/PingFang, покрытие метрических двойников, `/W`.
- UI-сообщение на скане хорошее, но без CTA на OCR.

**Git:** `8f2a5c8`, запушено.

## Сессия 2026-11-22 (5) — OCR: русский auto, searchable PDF на любом письме, память

Триггер — вопрос владельца «еще по ocr косяки есть? латышский не трогай». Латвийский не трогал.

### Найденные и исправленные косяки

1. **Русский скан в auto читался латиницей.** Английская проба на кириллице выдаёт правдоподобный мусор с confidence 67–71 (`СЧЕТ НА ОПЛАТУ` → `CHET HA OINMNATY`). Порог «слепой» пробы 45 не срабатывал, script-пробы не запускались, и в вывод уходила латиница. Теперь: чистый английский (≥85) не платит ничем; уверенность 45–85 даёт точечную пробу `rus`; слепая проба по-прежнему прогоняет `jpn/chi_sim/ara`, к ним добавлен `rus`. Смена языка только если пробе «явно лучше»: `candidate.confidence >= baseline + 15` (или ≥60 при слепой базе) — иначе русское «чтение» английской страницы (`confidence 68`) не перебивает английское `95`. Кана теперь решает явно: кандидат с каной не проигрывает Han-only чтению.
2. **Searchable PDF был «поисковым» только для латиницы.** Слой рисовался pdf-lib-ом шрифтами Noto Latin/Cyrillic, но tool logic работает в Worker, где `document === undefined` — значит загружался только Helvetica, а кириллица/ CJK/арабица молча пропускались (`drawText` → catch). Теперь используется `pdfTextOnly`-страница самого Tesseract: glyph-less шрифт с ToUnicode на каждый символ. Страница вставляется через `copyPages`, оригинальное изображение рисуется поверх (OCR-текст и так невидим, `3 Tr`), поэтому позиции и наклон совпадают, а размер страницы берётся у Tesseract. Шрифты/`fontkit` из билдера убраны.
3. **Честная ошибка вместо «поискового» PDF без текста.** Если OCR не дал ни одной текстовой страницы, searchable PDF больше не собирается молча как набор картинок — плагин падает с `OCR produced no text layer for this document`.
4. **Память на больших сканах.** Для TXT/JSON каждый прогон держал все отрендеренные страницы и пересчитывал bbox слов — результат использовался только для searchable PDF. Теперь изображения и текстовые PDF страниц собираются только когда запрошен searchable PDF; на TXT/JSON память не растёт по страницам.
5. **Одностраничные PDF не ретраились.** Условие низкой уверенности требовало `totalPages > 1`, то есть самый частый кейс (один скан, чек) никогда не получал aggressive-повтор. Условие убрано.
6. **Тёмные/инвертированные сканы.** Гистограмма для percentile-stretch считалась до инверсии, а растяжка применялась к инвертированному изображению — отсечки брались с противоположного конца. Гистограмма теперь строится после инверсии.

### Проверено в браузере (Chromium, реальный `run()` плагина)

| сценарий | результат |
|---|---|
| русский скан, auto, fast | `СЧЕТ НА ОПЛАТУ № 2026-11 / ООО Ромашка / Итого: 23 450 рублей` |
| русский скан, auto, accurate | то же, без латиницы |
| searchable PDF, русский | извлечённый текст `СЧЕТ НА ОПЛАТУ … Итого: 23 450 рублей` |
| searchable PDF, английский | `INVOICE 2026-11 Total amount: 23.00 USD` |
| searchable PDF, японский | `請求 書 合 計 金 額 は ニ エ ニ ド ル で す 。` |
| тёмный скан (белый текст на чёрном), accurate | `PAYMENT RECEIPT / Total: 42.00 USD` |

Арабский searchable PDF отдельно не прогонялся: путь тот же glyph-less + ToUnicode, проверены RU (кириллица) и JA (CJK). Латиница/кириллица/CJK/арабица используют один слой текста.

### Тесты и гейт

- `npm test` — **566/566 pass** (+5: 3 на язык, 2 на сборку searchable PDF)
- `npm run build` — ok
- `npm run audit:workerization:strict` — exit 0, `main-thread-forbidden: 0`
- ESLint по OCR-файлам — 0 ошибок (9 старых warning `any` в типах tesseract)
- `e2e/ocr-pdf-test.spec.ts` — **3 passed** (10.8 с, на собранном `dist`; для `/app/*` использовался временный сервер с rewrite как на Vercel, удалён)

### Осталось / известные ограничения

- PDF с готовым текстовым слоем (≥100 букв) по-прежнему отдаёт текст без OCR: если чужой слой испорчен, это не отличить от нормального.
- `fontSupport.requiredScripts` в JSON по-прежнему знает только latin/cyrillic — косметика в payload, никем не читается.
- e2e на searchable PDF/CJK в CI нет: в CI не гарантированы шрифты для генерации картинок.

**Git:** коммиты `7181510` (script-пробы) и `908e6c0` (эта сессия) — в `origin/main`.

## Сессия 2026-11-22 (4) — OCR: script-пробы в auto, приоритет en/ja/zh/ar

Триггер — запрос владельца: автоопределение языка важнее ручного выбора, упор на английский, японский, китайский, арабский (самая большая аудитория).

### Причина «бреда»

Auto-режим всегда стартовал с `AUTO_PROBE_LANGUAGE_PACK = 'eng'`. На японской/китайской/арабской странице английская модель выдаёт несколько латинских обрывков, детектор видит latin и остаётся на `eng` — итог читается как мусор. Латвийского это тоже касается, но нужного языка там просто нет модели.

### Сделано

1. **`isWeakAutoProbe()`** (`language-detector.ts`): проба считается «слепой», если текста <12 символов, букв <8 или confidence <45.
2. **Script-пробы:** если английская проба слепая, по первой странице прогоняются `jpn`, `chi_sim`, `ara`; `pickScriptProbeWinner()` выбирает победителя по доле собственного письма (кана/иероглифы/арабица) плюс confidence. Победа не отдаётся одному confidence: английское «чтение» японской страницы бывает увереннее правильного японского.
3. **Починено смешение CJK:** `enrichAutoLanguagePack()` добавлял `chi_sim` за кандзи в японском тексте, пакет `jpn+chi_sim` читал кану как китайские иероглифы («これは» → «乙札伊»). Теперь кана решает: `jpn` добавляется, `chi_sim` удаляется; чистый Han без каны по-прежнему даёт `chi_sim`.
4. **Обе ветки:** PDF (первая страница, дальше выбранный пакет на весь документ) и одиночное изображение.
5. **UI:** в легаси-панели `ocr-pdf/ui` добавлен Arabic (в Studio-панели список языков уже был полным).

### Проверено на реальных изображениях (Chromium + Studio OCR, auto)

| язык | время | результат |
|---|---|---|
| японский | 8 с | `こ れ は 日 本 語 の 請 求 書 で す 。合 計 金 額 は ニ 十 三 ド ル で す 。` |
| китайский | 6 с | `这 是 一 份 中 文 测 试 文 档 , 发 票 金 额 是 二 十 三 美 兀 。` |
| арабский | 6 с | `هذا مستند اختبار باللغة العربية. المبلغ الإجمالي ثلاثة وعشرون دولارا.` |

Для английского лишних проходов нет: сильная проба сразу принимается. Ограничение: e2e на CJK не добавлен — в CI нет гарантированных шрифтов; проверка ручная в браузере.

**Проверено:** `npm test` — **561/561 pass** (+6), `npm run build`, `npm run audit:workerization:strict` — exit 0, ESLint 0 ошибок. Отладочные логи из плагина убраны, временные скрипты удалены.

## Сессия 2026-11-22 (3) — импорт: сырой текст ошибки pdf.js-воркера заменён на инструкцию

Симптом от владельца: «не даёт загрузить .jpg в канвас», на скриншоте — красный тост с `Failed to load module script: … pdf.worker.min.mjs` и пустой канвас.

### Что выяснилось

1. **JPG загружается.** Проверено в браузере: обычный JPG, `.JPG`, `.jfif`, JPG без MIME-типа и CMYK-скан — все превращаются в PDF на 1 страницу; OCR с JPG-документа вернул чистый текст синтетического медотчёта. То есть файл не отвергается.
2. **Падал pdf.js-воркер**, а не файл: dev-сервер перезапускался, и воркер отдавался как `text/html` → `Setting up fake worker failed`. Причина перезапусков в тот момент — мои же `pkill -f vite` во время замеров; вкладка владельца поймала обрыв. На свежем сервере воркер отдаётся `200 text/javascript`, импорт проходит.
3. **UX-баг оставался:** пользователь видел дословный текст браузера. `importFailureMessage()` в `import-guards.ts` распознаёт module/worker-ошибки и отдаёт «The local PDF engine failed to load. Reload the page and try again — your files never left this device.». Остальные ошибки (например `Invalid PDF structure`) сохраняют свой текст.

### Проверено

- Юнит: 2 теста (module/MIME → инструкция; обычная ошибка остаётся своей).
- E2E `studio-import-error.spec.ts`: подмена `*pdf.worker*` на HTML-ответ → в телеметрии `UI_TOAST_SHOWN` есть «Reload the page» и нет «Failed to load module script» (**1 passed**, 1.8 мин).
- `npm test` — **555/555**, `npm run build`, `npm run audit:workerization:strict` — exit 0.

### OCR: диагноз без фикса (ждёт ответа владельца)

Пайплайн OCR рабочий: сканированный чек (`scan-receipt.pdf`) распознан чисто, 189 символов. На латышском тексте автоопределение даёт пакет `eng+deu+fra` с confidence 0.17 — модели `lav` в проекте нет, поэтому латышский документ читается английской моделью и выглядит как «бред». Русский определяется нормально (`rus`, 0.67). В ручном выборе языка в панели всего 3 пункта (`Russian + English`, `English`, `Russian`), хотя в бандле 12 моделей. Нужен ответ: на каком языке был документ — латышский (добавить `lav`, `@tesseract.js-data/lav` есть в npm) или русский (тогда копать разрешение/предобработку).

## Сессия 2026-11-22 (2) — рейл Studio: Compress наверх, CONVERT перед EDIT

Триггер — Compress стоял 12-й иконкой: после PAGES и всех семи EDIT-инструментов, внутри CONVERT предпоследним.

1. **Секция CONVERT поднята выше EDIT.** Порядок рейла теперь PAGES → CONVERT → EDIT → INSPECT. PAGES остаётся первой как контекстные действия над страницами; конвертеры — это то, за чем приходят с поиска и из лендингов (OCR-страница дала 346→464 показа за октябрь).
2. **Внутри CONVERT порядок по замеренной частоте:** Compress → OCR → PDF to JPG → TOC → Extract Images. Compress — самый запускаемый инструмент (42/107 в апрельском срезе, 142 чел./30 дней), OCR — главный апгрейд-триггер и самый крупный SEO-вход, PDF to JPG — второй по запускам; TOC (4 запуска, блокирует >5 страниц) и Extract Images (3 запуска) ушли вниз.
3. **Мобильная шторка не разъехалась:** она рендерит тот же `StudioToolList`, порядок общий.

**Проверено:** порядок в живом браузере (dev-сервер, Playwright): `PAGES: Merge | Split | Delete`, `CONVERT: Compress | OCR | PDF to JPG | TOC | Extract Images`, `EDIT: Text | Annotate | Sign | Whiteout | Watermark | Forms | Protect`, `INSPECT: PDF Info`. `npm test` — 553/553, `npm run build`, `npm run audit:workerization:strict` — exit 0, ESLint 0 ошибок (3 существовавших предупреждения в файле).

## Сессия 2026-11-22 — Compress: Flate-сканы, перекодирование JPEG без даунскейла, замер

Триггер — стратегия «продажи + качество»: самый востребованный инструмент — `compress-pdf` (77 запусков в срезе growth plan, 42/107 в апрельском, 142 чел./30 дней; успех 95.2%). Аудит движка показал, что он сжимал только `DCTDecode` и пропускал Flate — то есть именно сканы, ради которых Compress и открывают.

### Сделано

1. **Flate-путь в `compress-engine.ts`.** `classifyImage()` делит изображения на `jpeg`/`flate` и проверяет безопасность (нет `SMask`/`Mask`/`ImageMask`/`Decode`, не больше 40 Мп). `decodeFlateImageSamples()` инфлейтит сырые сэмплы (8 бит, `DeviceRGB`/`DeviceGray`, без `DecodeParms`) — экспортирован ради тестов, потому что layout сэмплов без canvas не проверить иначе. `reencodeRaster()` кладёт сэмплы в `OffscreenCanvas` и перекодирует в JPEG. Порог входа для Flate — 2 КБ (сканы по 5 КБ иначе терялись), для JPEG остался 20 КБ. Замена принимается только при выигрыше ≥10%; 1-битные, маски, ICC-цвета и PNG-предикторы пропускаются, а не портятся.
2. **JPEG ≤1600 px больше не пропускается.** Раньше `scale > 0.98` возвращал `null`, и Balanced на таких файлах не давал ничего. Теперь перекодирует в q пресета, а выигрыш проверяет тот же 10%-порог. Это дало `scan-receipt` 0% → 18.5% и `html-weasy-checklist` 0% → 22.5% на medium.
3. **Замер как инструмент:** `npm run measure:compress` (`scripts/measure-compress.mjs`) — поднимает или переиспользует dev-сервер на 3001, прогоняет движок в Chromium и печатает in/out/%. Дефолт — 5 файлов корпуса `test/fixtures/font-corpus`.
4. **E2E:** `e2e/compress-scan.spec.ts` — синтетический Flate-скан 1600×1200 внутри PDF → панель Compress → скачивание; проверяет, что файл меньше 50% исходного и открывается с 1 страницей.
5. **Unit-тесты (+5):** layout RGB/Gray, отказ на обрезанном потоке, `bpc=1`, `DecodeParms`; классификатор (Flate/JPEG/мелкие/1-бит/предиктор).

### Замерено (Chromium, medium / high)

| файл | было | medium | high |
|---|---|---|---|
| `html-skia-type3.pdf` (44 JPEG) | 1 027 224 | 538 699 (**47.6%**) | 479 311 (**53.3%**) |
| `html-weasy-checklist.pdf` | 2 768 434 | 2 144 701 (22.5%) | 2 044 643 (26.1%) |
| `scan-receipt.pdf` | 56 000 | 45 629 (18.5%) | 30 678 (45.2%) |
| `office-install-guide.pdf` (52 стр., текст) | 3 663 948 | 3 206 531 (12.5%) | 3 047 491 (16.8%) |
| `scan-menu-198.pdf` (198 стр., Flate) | 1 514 080 | 1 238 421 (18.2%) | 1 234 616 (18.5%) |
| синтетический Flate-скан 1600×1200 | 4 898 337 | **188 977 (−96.1%)** | **116 520 (−97.6%)** |

Текст цел: `office-install-guide` 47 829 символов и `html-weasy-checklist` 9 112 символов — идентичны до/после (pdf.js, сравнение строк).

### Важный вывод: почему Flate не дал прироста на корпусе

- В `scan-menu-198.pdf` 183 Flate-страницы 272×480 RGB по ~5.3 КБ: Flate для них уже оптимален, JPEG получается больше, и защита от роста корректно отклоняет замену (10 Flate <2 КБ пропускаются порогом).
- В `html-weasy-checklist.pdf` 32 Flate идут с PNG-предиктором (`DecodeParms`) и `SMask` — сознательно пропускаются. Поддержка предикторов — следующий шаг, вместе с 1-битными/CCITT.
- Реальная отдача Flate-пути — высокоразрешённые цветные сканы; в корпусе таких нет, поэтому доказательство — синтетика (−96%) и e2e.

### P1 — предикторы, 1-битные, целевой размер, прогресс

6. **PNG-предикторы (`/DecodeParms /Predictor 10-15`).** `unfilterPngRows()` разворачивает фильтры 0-4 (None/Sub/Up/Average/Paeth) до сэмплов; `flatePredictorParams()` проверяет, что `Colors`/`Columns`/`BitsPerComponent` совпадают с изображением, и отказывается от TIFF-предиктора (2) и несовпадающей геометрии вместо догадок. `decodeFlateImageSamples()` теперь работает и с предиктором, и без.
7. **1-битные изображения — осознанно сохраняются.** `classifyImage()` возвращает для них `preserve`; они не выбираются для перекодирования. Причина: JPEG для B/W крупнее, а CCITT/JBIG2 браузер не умеет кодировать. E2E проверяет побайтовую идентичность 1-битного потока после сжатия.
8. **Целевой размер.** Поле «Target size (optional), MB» в панели; `targetBytesFromMb()` принимает и запятую. Движок идёт по лестнице пресетов (1600/0.72 → 1400/0.55 → 1100/0.5 → 900/0.45 → 760/0.42 gray → 640/0.4 gray), каждый прогон перекодирует из исходного PDF, выигрыш сравнивается по минимуму; при недостижимой цели возвращается самый маленький результат и панель честно говорит «target was not reached». Light + target = лестница с medium (цель важнее пресета).
9. **Прогресс по изображениям.** `CompressOptions.onProgress` отдаёт `{pass, passes, processedImages, totalImages}`; плагин складывает это с индексом файла через чистую `compressProgressPercent()` (тесты на деление/кламп). Панель использует существующий `TOOL_PROGRESS`, так что один большой скан двигает полосу, а не висит на 0.

### Проверено

`npm test` — **553/553 pass** (+9: предикторы, unfilter всех фильтров, лестница, парсер цели, прогресс); `npm run build` (tsc + vite); `npm run audit:workerization:strict` — exit 0, `main-thread-forbidden: 0`; `npx playwright test e2e/compress-scan.spec.ts` — **3 passed** (1.7 мин, на `build:all`): Flate-скан (−50%+ и 1-битный слой байт-в-байт), PNG-предиктор (−50%+), целевой размер (5.76 МБ → **101 166 байт** при цели 0.1 МБ, панель показала «Fits the… target»). ESLint по изменённым — 0 ошибок.

### Осталось

- `JPXDecode` (JPEG2000) и ICC-цвета: сейчас молча пропускаются; нужно человеческое сообщение «этот формат не сжимаем локально».
- Отмена внутри файла (прогресс есть, `AbortSignal` до движка не доведён).
- Проверить на реальных пользовательских сканах: в корпусе высокоразрешённых нет, доказательство — синтетика и e2e.
- Корпусные файлы с предиктором (`html-weasy-checklist`) не выиграли: там предикторные Flate идут с `SMask` (прозрачность), такие изображения по-прежнему пропускаются.

## Сессия 2026-11-21 (3) — оффер после скачивания из панелей Studio

Продолжение пункта октябрьского отчёта «подключить `showOffer()` к Studio-выходам»: телеметрия `exit` уже делим поток, но сам оффер показывался только после экспорта из верхнего нава.

1. **Один экземпляр оффера на всю Studio.** `studio-export-offer-provider.tsx` (+ контекст и хук в `studio-export-offer-context.ts`) поднят в `StudioPlatformShell` над навом и `ToolRoutes`. Баннер остался в наве (тот же CSS, z-index 900 над полноэкранной панелью), а `showOffer` теперь доступен панелям. Дефолт контекста — no-op: компонент вне провайдера не ломает скачивание.
2. **Вызовы после успешной выдачи файла:** ZIP из панели конвертера (`StudioConvertWorkspace.handleDownloadZip`), одиночные и пакетные скачивания конвертера (`use-studio-convert-controller`: `downloadSingleResult` и общий путь), панель Auto-TOC. Везде — после `recordDownloadOutcome(..., 'success')`, то есть файл уже у пользователя.
3. **Квалификация не менялась:** `decideStudioExportOffer` (план, 2+ документа, раз в сессию) остаётся единственным правилом; wizard и share не тронуты. `/pdf-mcp-server` по решению владельца не трогали.
4. **E2E:** новый тест в `download-exit.spec.ts` — два документа → Compress в панели → скачивание → баннер виден; затем trial-клик по кнопке Download после показа баннера, чтобы поймать регрессию «баннер перекрыл панель».

**Проверено:** `npm test` — **539/539 pass**, `npm run build` (tsc + vite), `npm run audit:workerization:strict` — exit 0, `main-thread-forbidden: 0`; `npx playwright test e2e/download-exit.spec.ts` — **4/4 passed** (2.6 мин, на `build:all`), включая новый тест панели. ESLint — 0 ошибок, новых предупреждений нет (6 — существовавшие: unused props, hook deps).

**Ограничение:** e2e проверяет панель конвертера; Auto-TOC вызывается тем же хуком, но отдельным тестом не покрыт (его панель требует файла с заголовками).

**Выпущено 2026-11-21:** коммит `4371b55` запушен в `origin/main` (fast-forward, без force). Деплой Vercel проверен по факту: в чанках прода есть `convert_panel`, `exit` и `studio_top_nav` (в старом коде их не было), `/pdf-mcp-server` → **404**. MCP-страница из пуша исключена: коммит `586adce` сохранён локальной веткой `wip/pdf-mcp-server-page` и не пушился.

**Baseline перед выпуском (Аналитик, PostHog отсечка 2026-11-21T22:01Z, LemonSqueezy 22:03Z):**
- `app_output_downloaded` 30д: **412 success / 26 denied / 3 failure** (273 / 14 / 1 чел.); 14д: 211 / 8 / 0.
- По `tool_id` (30д, success): `studio` (верхний нав) **316 соб.**, `studio.convert` **94**, `studio.convert.zip` 1, `auto-toc` 1. `surface` всегда `studio`. То есть новая точка выхода (панель конвертера) — ~23% успешных скачиваний, Auto-TOC — 1 событие.
- Воронка (30д): `paywall_shown` 135 соб. / 123 чел., из них `studio_export_moment` 38; `paywall_cta_clicked` 4; `checkout_opened` 11/10; `purchase_completed` 0. 14д: shown 66, export_moment 26, cta 2, checkout 7.
- Деньги (30д): 1 заказ, $9.50 total (subtotal $19, lifetime variant 2143549, скидка BFCM 50%), последняя покупка 2026-11-16, возвратов 0.
- Свойство `exit` в событиях: **0** — последнее скачивание было 2026-11-21T20:48Z, до деплоя (~21:44Z). Первые события с `exit` появятся с первым скачиванием после выпуска; окно сравнения — 1–2 недели.
- Файл baseline Аналитика: `~/.dsh/bot/workspace/localpdf_baseline.md`.

## Сессия 2026-11-21 (2) — `exit` в `app_output_downloaded`: точки выхода разделены

Пункт октябрьского отчёта: у всех 156 октябрьских скачиваний `surface='studio'`, разбить по точкам выхода было нельзя, поэтому непонятно, где показывать оффер.

1. **Контракт** (`src/core/types/contracts.ts`): у `OUTPUT_DOWNLOADED` появилось обязательное `exit: 'studio_top_nav' | 'convert_panel' | 'auto_toc' | 'wizard'`. Тип `DownloadExit` выведен из самого события (`Extract<RunnerTelemetryEvent, …>`), поэтому контракт и контекст не разъедутся.
2. **Почему обязательное:** `DownloadExitContext` требует `exit`, `downloadOutputFiles()` — тоже (убран дефолт `= {}`). Новый путь скачивания не может молча унаследовать чужие цифры: вызов без `exit` не собирается.
3. **Разметка (8 контекстов в 6 файлах):** экспорт из верхнего нава и сертификат редактирования → `studio_top_nav`; ZIP и одиночные скачивания конвертера (`StudioConvertWorkspace`, `use-studio-convert-controller`) → `convert_panel`; панель Auto-TOC → `auto_toc`; `WizardShell` и OCR-страница (через `downloadOutputFiles`) → `wizard`. Все Studio-поверхности сохранили `surface: 'studio'` — старые дашборды не ломаются, новое поле только делит их.
4. **PostHog** (`posthog-sink.ts`): свойство `exit` в `app_output_downloaded`.
5. **Тесты:** `download-exit.test.ts` — новый тест прогоняет все четыре значения и проверяет, что каждое доходит до события; обновлены ожидания sink (5 событий) и контекст-хелпер. e2e `download-exit.spec.ts` — wizard-путь проверяет `exit: 'wizard'` (success и denied), Studio-экспорт — `exit: 'studio_top_nav'`.

**Проверено:** `npm test` — **539/539 pass** (+1), `npm run build`, `npm run audit:workerization:strict` — exit 0, `main-thread-forbidden: 0`; `npx playwright test e2e/download-exit.spec.ts` — **3/3 passed** (1.7 мин, на сборке `build:all`). ESLint по изменённым файлам — 0 ошибок; 9 предупреждений (`any`, hook deps, неиспользуемые props) — не в добавленных строках.

**Дальше:** подключить `showOffer()` к Studio-выходам, которые дают квалифицированные (2+ документа) скачивания — отдельная задача; поведение оффера в этой правке не менялось.

**Состояние git:** всё незакоммичено поверх `586adce`; `main` впереди `origin/main` на 2 коммита (20.11), пуш не делался.

## Сессия 2026-11-21 — отладочные логи оффера после экспорта убраны

Пункт из открытого списка октябрьского отчёта: `console.log('[dbg] …')` в `use-studio-export-offer.ts` печатал в консоль прода причину решения оффера и значение ключа `localpdf_paywall_seen:studio:export_success`.

1. Удалены оба лога; `trackPaywallShown()` вызывается без временной переменной — возвращаемое значение (признак «уже трекалось в этой сессии») нигде не использовалось, кроме лога.
2. Поведение оффера не менялось: те же гейты (`workspaceCount`, plan, `alreadyShownThisSession`), та же телеметрия `paywall_shown`, тот же баннер.

**Проверено:** `npm test` — **538/538 pass**, `npm run build` (tsc + vite) — ok, `npm run audit:workerization:strict` — exit 0, `main-thread-forbidden: 0`, ESLint по изменённому файлу — 0.

**Состояние git:** `main` = `586adce`, впереди `origin/main` на 2 коммита (20.11) — по решению владельца не пушились. Эта правка тоже не закоммичена (коммитит владелец).

## Сессия 2026-11-20 — лендинг: цифры из констант, канон в `imageAlt`, lastmod

Взята только денежная/фактическая часть аудита лендинга; косметика (тире, eyebrow, глифы) отклонена.

1. **FAQ-ответ про цену больше не хардкодит числа** в `index.astro:64`, `ja.astro:59`, `zh.astro:59`: `FREE_WORKSPACE_LIMIT` (`getPlanLimits('basic').maxWorkspaces`), `FREE_DAILY_FILE_LIMIT`, `PRO_LIFETIME_PRICE_USD`, `PRO_YEARLY_PRICE_USD`. Отрендерено теми же значениями (3 / 3 / $19 / $39.99) — проверено в `dist/{index,ja,zh}.html` и в JSON-LD (5/5, 4/4, 4/4 блоков парсятся).
2. **`imageAlt` ×3** приведён к канону `privacy-claims.ts`: `…files processed in your browser` вместо `runs entirely in your browser` (`og:image:alt`).
3. **`npm run seo:lastmod`**: `/pricing` 2026-10-04 → **2026-11-10** (страница менялась коммитом BFCM 2026-11-10); `/`, `/ja`, `/zh` → 2026-11-20. Stale-предупреждение аудита ушло.
4. **`privacy-claims.ts:10`**: `audit:seo-copy` → `audit:seo` (такого скрипта не было).

Проверено: `npm run build` (website, 82 страницы), `node scripts/seo-audit.mjs` → passed, 83 страницы в copy-аудите.

Найдено попутно, не чинилось: `route-sources.json` для `/`, `/ja`, `/zh` не содержит `src/app/platform/*`, поэтому смена цены или лимита в коде не сдвинет lastmod лендинга. Также `seo-audit.mjs` сканирует блог, и regex `runs entirely|100% private` (если добавлять) завалит 10 строк в 7 статьях — правило нужно скоупить.

## Сессия 2026-11-14 — Compress перестал быть пустышкой

Проверка перед правкой: прогнал текущий движок по корпусу (30 файлов) — он только пересохранял документ. Итог: **18.4 МБ → 17.5 МБ (−4.8%)**, медиана ~5%, у трёх файлов результат стал **больше** исходного; «Extreme» вообще отключал object streams, то есть делал файл крупнее. При этом Compress — второй по популярности инструмент (142 человека / 30 дней).

### Сделано

1. **Движок: реальное сжатие JPEG-изображений** (`compress-engine.ts`). Для DCTDecode-картинок: даунскейл до 1600 px (Balanced) или 1200 px (Strong) по длинной стороне и перекодирование в JPEG q0.72 / q0.6 через `OffscreenCanvas` в воркере. Текст не растрируется и остаётся текстом.
   Гейты, чтобы не сломать документ: пропускаются изображения с `SMask`/`Mask`/`ImageMask`/`Decode`, цвета не `DeviceRGB`/`DeviceGray`, картинки меньше 20 КБ; замена принимается только если она ≥10% меньше оригинала; любая ошибка декодирования оставляет исходный поток.
2. **Честность результата.** Если после сжатия файл не стал меньше, возвращаются исходные байты — пользователь никогда не получает файл крупнее. `updateFieldAppearances: false` при сохранении (не пересобирать формы, не падать на не-WinAnsi значениях).
3. **Пресеты переименованы по факту:** Light (только пересохранение), Balanced (1600 px), Strong (1200 px) — в панели Studio, в конвертере и в старом UI плагина. Подсказки говорят «JPEG photos», потому что Flate-картинки движок пока не трогает.

### Замерено (браузер, реальные файлы корпуса)

| файл | было | Balanced | Strong |
|---|---|---|---|
| `html-skia-type3.pdf` (44 JPEG) | 1003 КБ | **526 КБ (−48%)** | **468 КБ (−53%)** |
| `office-install-guide.pdf` (52 стр., текст) | 3578 КБ | 3499 КБ (−2%) | 3463 КБ (−3%) |
| `scan-menu-198.pdf` (198 стр., Flate) | 1479 КБ | 1214 КБ (−18%) | 1214 КБ |

Текст пережил сжатие без потерь: 51 135 символов до и после на `office-install-guide.pdf`.
UI-смоук на preview-сборке (реальный воркер): «Saved 477.1 KB (48%) · 1003.1 KB → 526.1 KB», скачивание работает.

### Ограничение, найденное замером

**FlateDecode-изображения не сжимаются**: в `scan-menu-198.pdf` их 943 КБ из 980 КБ, в `html-weasy-checklist.pdf` — 841 КБ. Именно они делают сканы тяжёлыми. Следующий шаг — декодировать сырые сэмплы (Flate), рисовать в canvas и перекодировать, с сохранением 1-битных B/W как есть (JPEG для них часто крупнее).

### Проверено

- `npm test` — **538/538 pass** (+3 на движок), `npm run build`, `npm run audit:workerization:strict` — exit 0, ESLint 0 ошибок.


## Сессия 2026-11-13 (5) — защищённые PDF открываются в Studio (qpdf-wasm)

Триггер — 6 человек за 14 дней, которые загружали PDF с паролем и получали «No password given». Решение: не объяснять, а открывать.

### Сделано

1. **`@jspawn/qpdf-wasm` 0.0.2** (Apache-2.0, wasm 1.2 МБ) — единственная проверенная сборка qpdf без pthreads (вариант `qpdf-wasm@0.1.0` требует `Worker`/`SharedArrayBuffer` и COOP/COEP). Грузится лениво: пользователь, который не открывает защищённый файл, не скачивает ни wasm, ни 52 КБ скрипта.
2. **Дешифровка в воркере.** Новый command `DECRYPT_PDF` → `PDF_DECRYPTED`: qpdf-wasm работает в `worker-runtime`, канвас не блокируется (аудит `main-thread-forbidden` снова 0). Основной поток только читает расшифрованную копию и удаляет воркерный файл, чтобы не хранить дубль.
3. **Загрузка wasm без бандлера.** Пакет — Emscripten-UMD: при сборке в ESM он не находит свой `exports` и молча не инициализируется (проверено: чанки грузятся 200, wasm не запрашивается). Поэтому `qpdf.js` и `qpdf.wasm` отдаются как ассеты: в окне — `<script>` с `globalThis.exports`, в module worker — динамический `import()` того же файла. Оба пути проверены.
4. **Диалог пароля** (`use-protected-pdf-prompt` + `password-dialog`): остаётся открытым при неверном пароле («Wrong password. Try again.»), при отмене показывается прежняя инструкция, при успехе Studio импортирует расшифрованную копию.

### Проверено

- `npm test` — **535/535 pass** (+6: 4 на движок, 2 на воркер-обвязку).
- `npm run build`; `npm run audit:workerization:strict` — exit 0, `main-thread-forbidden: 0`.
- **Браузерный смоук (Playwright на preview-сборке):** загрузка `locked.pdf` → диалог; неверный пароль → «Wrong password. Try again.»; `secret` → диалог закрывается, в канвасе 1 страница с «LOCKED REPORT» (скриншот `.tmp/password-opened.png`, в git не попадает). Ошибки в консоли — только 404 от Vercel Analytics на preview.
- Не проверялось в проде до пуша.

### Осталось / решения

- **Protect по-прежнему теряет имена полей AcroForm** (pdf-lib-plus-encrypt) — отдельная задача; qpdf-wasm теперь есть, можно перевести Protect на него же.
- Tool-пути `unlock-pdf`/`protect-pdf` в браузере всё ещё идут через Node-движок (unlock не выведен в UI, protect — через форк).


## Сессия 2026-11-13 (4) — вход в Studio: пароль, квота, `toHex`

Три ошибки из разбора воронки (30.10–13.11), которые теряли сессию до первого результата.

### Сделано

1. **PDF с паролем объясняется, а не падает сырым текстом.** pdf.js бросает `PasswordException` с сообщением «No password given»; в логах — 6 человек / 16 событий, ни одной успешной загрузки. Теперь `isPasswordProtectedPdfError()` распознаёт исключение до catch'а, файл не остаётся в VFS, а пользователь получает «This PDF is password-protected… save a copy without the password, then add that copy».
2. **Отказ по квоте называет файл и лимит.** `workspaceQuotaRefusal()` (проверка до записи в VFS) сообщает «This file is 535 MB — larger than the workspace can hold (512 MB total)» вместо «close some documents» на пустом канвасе. Данные: 6 человек / 14 событий, у 4 из них не загрузилось вообще ничего (файлы >512 МБ).
3. **Полифилл `Uint8Array.prototype.toHex`.** pdf.js 5.4 считает отпечаток документа этим методом; без него открытие падает на «a.toHex is not a function» (4 человека / 20 событий, Chrome 114–139 и Brave). Ставится до любого входа в pdf.js: `main.tsx`, `getPdfJs()`, легаси-превью (`disableWorker`).

### Найдено при разборе (важно)

- **`Unlock PDF` в браузере не работает by design:** логика идёт через `qpdf`-бинарник, доступный только в Node. Экран инструмента в канвасе не выведен, поэтому обещания нет — но и открыть защищённый PDF изнутри нечем.
- **Полная фича «открыть защищённый PDF» требует движка дешифровки.** Проверено в Node: `@jspawn/qpdf-wasm` (1.2 МБ, Apache-2.0) расшифровывает AES-256, текст и формы переживают round-trip. Пакет **не добавлен** — это решение по зависимости, ждёт ответа фаундера.
- **Баг Protect (живой инструмент):** `pdf-lib-plus-encrypt` теряет имена полей AcroForm — после шифрования pdf.js видит поле с пустым именем, хотя qpdf-шифрование с тем же файлом имя сохраняет. Заполнение форм в защищённом файле соответственно ломается. Отдельная задача.

### Проверено

- `npm test` — **529/529 pass** (+10: 7 на import-guards, 3 на polyfill).
- `npm run build`, `npm run audit:workerization:strict` — exit 0.
- Деплой и проверка бандла — после пуша.

## Сессия 2026-11-13 (3) — стены по данным PostHog: снят размерный гейт, починены чанки

Триггер — доступ к аналитике (ключ лежит в `~/.hermes/.env`: `POSTHOG_API_KEY`, `POSTHOG_PROJECT_ID=110788`, `https://eu.posthog.com`; HogQL — `POST /api/projects/110788/query/`). Впервые прочитана воронка, а не отчёт.

### Цифры (30.10–13.11)

| Ступень | Люди |
|---|---|
| визиты | 1 000 |
| `/app` | 585 |
| загрузили файл | 398 |
| скачали результат | 112 |
| увидели пейвол | 54 |
| открыли чекаут | **3** |
| купили | **0** (последняя покупка 21.10, $20.90) |

Стены и их отдача: воркспейсы 33 чел → 1 чекаут; **размер файла (`compress-pdf` > 50 МБ) 20 чел → 0 чекаутов**; суточные скачивания 4; post-export оффер 13 → 0 кликов. Ошибки в проде: stale chunk 7 чел (26 событий), `a.toHex` (exceljs) 4, `Storage quota exceeded` 6, `No password given` 6.

### Сделано

1. **Размер файла больше не монетизируется.** `SAFETY_MAX_FILE_SIZE_BYTES = 250 МБ` + `maxFileSizeForPlan()`: Free получает технический потолок самого инструмента (`min(pro, 250 МБ)`), Pro сохраняет 500 МБ у compress/delete/extract/share — то есть платить за размер имеет смысл только выше 250 МБ. Тупик в 50 МБ, в который за две недели упирались 20 человек без единой попытки оплаты, снят.
2. **Технический отказ больше не притворяется апселлом.** `checkFileLimits` возвращает `{ denial, upsell }`: если Pro не даёт ничего сверх потолка, пользователь видит тост «This file is N MB — larger than a browser tab can process safely (250 MB limit)», а не пейвол. Апселл остаётся только там, где он правда что-то даёт (compress 250→500 МБ).
3. **Чанк после деплоя лечится сам.** `src/app/platform/chunk-reload.ts` + вызов в `main.tsx`: `vite:preloadError` → один `location.reload()` с кулдауном 60 с в `sessionStorage`; при повторной неудаче в окне ошибка остаётся видимой (без цикла перезагрузок).

### Проверено

- `npm test` — **519/519 pass** (+9: 7 на chunk-reload, 3 на размерный гейт, −1 заменённый старый тест).
- `npm run build`, `npm run audit:workerization:strict` — exit 0; ESLint по изменённым файлам — 0.
- Пуш и деплой не делались: ждут OK фаундера.

### Осталось по этому разбору

- `No password given` (6 чел) и `Storage quota exceeded` (6) — следующий разбор воронки; `a.toHex` — exceljs, не наш код, но пользователь видит технический текст.
- PayPal/Apple/Google Pay в кабинете LemonSqueezy — действие фаундера, не код.
- Волны 3–4 текстового трека — на паузе (решение 2026-11-13).

## Сессия 2026-11-13 — правка текста вышла в прод + телеметрия пути шрифта

Триггер — вопрос «что осталось». Сначала задеплоено то, что уже было готово; затем закрыт единственный пробел, из-за которого эффект волн 0–2 нельзя было измерить.

### Сделано

1. **Пуш и прод.** 5 коммитов волн 0–2 (`e35bc44`…`ddee62c`) были только локально; `main` отправлен, Vercel собрал production-деплой `localpdf-v6-oezy4lml4` (Ready, алиас `localpdf.online`).
2. **`STUDIO_TEXT_EDIT_FONT_PATH` — телеметрия пути, которым нарисована правка.** Считается на run, а не на документ:
   - `patchedLiteral` — литерал записан в исходный simple-шрифт на месте;
   - `patchedCodes` — литерал заменён кодами самого шрифта (волна 2; Type0/Type3);
   - `metricTwin` — run нарисован оверлеем метрическим двойником (волна 1);
   - `substituted` — Roboto / Noto / standard-14, то есть видимая подмена;
   - `transliterated` — транслит без canvas; `rasterized` — PNG.
   Классификация по идентичности font-объекта (двойники кладутся в `Set` при эмбеддинге), а не по имени семейства. Событие отправляется из `applyChanges` по результату воркера: `STUDIO_TEXT_EDIT_COMMITTED` фиксирует правку в редакторе, когда PDF ещё не существует, поэтому путь шрифта в нём знать неоткуда.
   Плоские свойства в PostHog (`patched_codes`, `metric_twin`, `substituted`…), без вложенного объекта — по ним фильтруются дашборды.
3. **Тест на сам путь двойника** (первый для applier, а не для таблицы): документ с Type0-шрифтом, названным `Calibri`, size-change запрещает патч кодами → run уходит в оверлей и считается `metricTwin`; если двойника нет — `substituted`. Мутационная проверка: без `twinFontObjects` тест падает.

### Проверено

- `npm test` — **510/510 pass** (+2: путь двойника в applier, маппинг события в sink).
- `npm run build` (tsc + vite), `npm run audit:workerization:strict` — exit 0.
- ESLint по изменённым файлам: 0 новых замечаний (19 — все существовавшие, включая `no-this-alias` в тестовом `StubOffscreenCanvas`).
- Прод до правки проверен фактически: `localpdf.online/pricing` отдаёт Black Friday `$9.50` и код `BFCM50`; деплой с 5 коммитами — Ready и на алиасе.
- Дефект шрифта в проде не воспроизводим автоматическим браузером (как и PostHog-события из Playwright) — телеметрия проверена юнит-тестами на реальном пайплайне, а не сетью.

### Остаток по треку (не изменился)

- CFF (PingFang/`cupsfilter`) — глиф ищется через charset, не `CIDToGIDMap`; ~полдня.
- Копия `/W` для 35 шрифтов из 117 (+3 документа из 17).
- Волна 3 — incremental save для подписанных PDF: spike 5 дней, фикстур подписанных PDF в корпусе нет (нужен pyhanko).
- Волна 4 — решение по CJK по цифрам покрытия.

## Сессия 2026-11-11 (4) — волна 2 в коде: правка кодами самого шрифта

Интеграция одобренного узкого варианта в applier. Плюс два бага, которые нашлись по дороге и без которых волна 2 не работала.

### Сделано

1. **`readCodeFont` в `cid-text.ts`** — единый «шрифт, адресуемый кодами»:
   - Identity-H `CIDFontType2` → двухбайтовые CID из `/ToUnicode`, ширины из `/W`;
   - **Type3** → однобайтовые коды из `/ToUnicode`, ширины из `/Widths` (`FirstChar` + массив), глифы в `/CharProcs`. Именно Type3 отдаёт Chrome при печати CJK, так что японский и китайский теперь правятся в исходном шрифте.
   Символ, которого нет в `/ToUnicode`, у которого нет ширины или чей код вне диапазона, **не** кодируется — вызывающий уходит на прежний путь.
2. **Applier: патч литерала вместо overlay.** `tryPatchStreamOperator` стал async и для композитных/Type3-шрифтов пишет `<КОДЫ> Tj` — тот же оператор на том же месте, значит геометрия (Tm, поворот, line height, выравнивание) вообще не участвует. Это снимает главный риск, который был в плане: не нужно повторять раскладку вручную.
3. **Гейты:** патч применяется только если размер не менялся (`Tf` — не то, что видит читатель: у демо-фикстуры текст 18 pt рисуется как 15 pt за счёт масштаба в матрице, и запись запрошенного размера молча меняла бы кегль). Смена цвета (`rg`) допустима — она не про геометрию.

### Два бага, найденных замером

- **`applyTrueReplaceToTextElements` вызывалась без `await`** (строка 1092, было и до волны 2). Патч и overlay шли параллельно, `consumedTextIds` заполнялся позже, и заменённая строка рисовалась дважды: один раз патчем, второй раз overlay'ем. Заметно стало, когда патч начал применяться для композитных шрифтов; в замере давало лишний спан в Helvetica рядом с правильным в Cambria. Исправлено `await`.
- **Redaction стирала только что записанный патч** для не-Latin1: `shouldPreservePatch` исключал такие правки, поэтому проход редакции удалял пропатченный оператор вместе с соседями. Теперь патч через коды защищён так же, как обычный.

### Проверено вживую (PyMuPDF, реальные файлы корпуса)

| документ | что сделано | результат |
|---|---|---|
| `gen-cjk-chrome.pdf` (ja+zh, **Type3**, 40 шрифтов) | заголовок `1234567890` → `0987654321` | применено на месте, спан в исходном `Type3 (28 0 R)`, цифры отрендерились |
| `gen-rtl-ar-chrome.pdf` (**Type0** GeezaPro-Bold) | `عنوان الوثيقة التقنية` → переставленные слова | применено, спан `GeezaPro-Bold`, позиция и ширина сохранились, буквы связанные |
| `office-invoice-devexpress.pdf` (**Type0** Cambria) | строка → `geiP` | применено, спан `Cambria`, дубля в Helvetica нет (после фикса `await`) |
| `own-studio-reedit.pdf` (**Type3**, наш демо-файл) | заголовок переставлен | применено, новый тест-регрессия на это |
| `gen-cjk-ja-cupsfilter.pdf` (**Type0/CFF** PingFang) | — | **не поддерживается**: у CFF глиф ищется через charset, а не `CIDToGIDMap`; остаётся overlay |

Отрендеренные фрагменты: `.tmp/cjk-digits.png`, `.tmp/ar-orig.png` vs `.tmp/ar-new.png`, `.tmp/cid-inserted.png` (в git не попадают).

### Что это даёт по приоритету фаундера

- **ja/zh**: браузерная печать (Chrome) даёт Type3 — работает, включая цифры и CJK-глифы. Печать через `cupsfilter`/PingFang (Type0/CFF) — нет, там нужен charset CFF; это отдельная задача на полдня, если понадобится.
- **ar**: Chrome выдаёт Type0/GeezaPro — работает, включая замену слов. Ограничение: для одного символа берётся первый код из `/ToUnicode`, поэтому в редких случаях может выбраться не та контекстная форма; шейпинг не выполняется (упрощённый движок не нужен, но и не гарантируется идеальная каллиграфия). Для текста, которого в subset нет, поведение прежнее — Noto Arabic с выключенным `ccmp`.
- **ru/lv/en**: работает как раньше (простой литерал) плюс теперь и композитные Word-документы.

### Проверено

`npm test` — 508 тестов (1 новый на Type3-патч), 508 pass; `npm run build`; `npm run audit:workerization:strict`; `npm run test:e2e:studio-edit` — 15/15 passed (3.5 мин, включая pixel-diff и кириллическую правку); eslint — 0 ошибок (9 предупреждений, все существовавшие).

Отдельно: первый прогон e2e упал на `ENOENT dist/app/index.html`, потому что я запустил `npm run build` параллельно с прогоном (`playwright` сам собирает `dist`). Это не ошибка кода — повторный прогон без параллельной сборки зелёный.

## Сессия 2026-11-11 (3) — волна 2: CID-эмиссия, spike и решение

Цель волны 2 — рисовать правку кодами исходного Type0-шрифта, не встраивая ничего нового. Спайк закрыт: механизм проверен на живой накладной, границы измерены.

### Как это работает (и чем проще, чем ждали)

Identity-H пишет в поток **CID**, глиф = `CIDToGIDMap[CID]` (`/Identity` → глиф = CID), а связь «символ → CID» лежит в `/ToUnicode` самого файла. Значит для любого символа, который в subset уже есть, можно взять его CID и нарисовать `<CID…> Tj` **имеющимся ресурсом**: ни re-embed, ни слияния `/ToUnicode`, ни нового словаря — `/ToUnicode` уже отображает эти CID обратно в текст, поэтому строка остаётся извлекаемой.

Ширины — единственная часть, которая может потребовать правки словаря: неизвестный CID позиционируется по `/DW` (обычно 1000/1000 em). В замере **48 из 117** шрифтов вообще не нуждаются в правках, **35** — только в копии `/W` со ширинами из программы (по глиф-иду, не по кодпоинту: у subset'ов cmap часто вырезан).

Сделано: `src/services/pdf/text-edit/cid-text.ts` (+ 6 тестов) — разбор `/W` (обе формы записи), парсер `/ToUnicode` (bfchar + bfrange, обратное отображение), чтение программы (`FontFile2`), `encodeCidText`, `cidHexString`, ширины по глиф-иду. Декодирование потоков не зависит от рантайма: `DecompressionStream` → `pdf-lib/es/core` (в Node core отдаёт **сжатые** байты, поэтому его результат принимается только при изменившейся длине).

### Замер (корпус: 30 файлов, 117 различных Type0-шрифтов, 17 документов с Identity-H)

| | значение |
|---|---|
| документы, где правка возможна **без правки словаря** | **14 из 17** |
| то же, но со ширинами в копии `/W` | 3 из 17 |
| невозможно | 0 |
| шрифты: без правок / со ширинами / нельзя | 48 / 35 / 34 |
| одна буква | 26.1% шрифтов |
| слово ASCII | 16.2% |
| слово с диакритикой | 10.9% |
| кириллица | 7.4% |
| **CID — единственный путь** (метрического двойника нет) | **20 шрифтов** |

Пример честной границы: в накладной `BCDFEE+Cambria` набирает `SIA Piemērs` и `Rēķins` целиком, а `Invoice 2026` — падает на цифре `6`, которой в subset не было.

### Доказательство (не на словах)

На `office-invoice-devexpress.pdf` в поток добавлено `/F2 14 Tf <CIDs> Tj` с 11 CID строки `SIA Piemērs`. PyMuPDF после этого: спан с текстом `SIA Piemērs`, **шрифт `Cambria`**, bbox `[60, 79, 132, 95]` — то есть строка рисуется настоящими контурами исходного шрифта, файл не потяжелел, текст извлекается. Рендер (`dpi 200`) подтверждает: серифные формы и `ē` на месте, боксов `.notdef` нет. Старая строка в пробе не стиралась (это уже делает applier), поэтому тексты наложились.

### Решение: **go, но узко**

1. Делаем только путь без правки словаря (символ есть в `/ToUnicode` и его ширина есть в `/W`) — 48 шрифтов / 14 документов. Копию `/W` не делаем в первой версии.
2. **Двойник остаётся первым кандидатом.** Он покрывает и новые символы, и метрически совпадает; CID — это точные контуры, но только для уже существующих символов. Порядок: двойник → CID (когда двойника нет — те самые 20 шрифтов; это и есть чистая прибавка волны 2) → Roboto/Noto → транслит/растр.
3. ToUnicode-merge не нужен и не делается (консенсус панели подтверждён замером).
4. Интеграция в applier — отдельная задача: рисование идёт `page.drawText`, а CID требует низкоуровневых операторов, поэтому нужно повторить ту же геометрию (поворот страницы, line height, выравнивание), что и сейчас. Это единственная реальная зона риска, и она причина, почему спайк остановлен здесь, а не «на глазок прикручен» к applier.

### Что осталось (следующая сессия)

- Applier: ветка «CID-эмиссия» для композитного run'а без двойника, с теми же трансформациями, что и у `drawText`; тест на повёрнутой странице обязателен.
- Тест-ассерт «в выходном PDF нет `.notdef`» для CID-пути.
- Телеметрия: `FONT_CID_REUSED` отдельно от `FONT_METRIC_TWIN`.

### Проверено

`npm test` — 507 тестов (6 новых), зелёные; `npm run build`; `npm run audit:workerization:strict`. Измеритель волны 0 и метрический замер не тронуты.

## Сессия 2026-11-11 (2) — spike «метрический двойник»: подмена без подмены

Триггер — выводы волны 0: reuse контуров упирается в половину правок, а 67–78% ссылок на шрифты — семейства, у которых есть OFL-двойник с теми же метриками. Проверялась гипотеза «видимый дефект лечится не контурами, а метрически точной подменой». Гипотеза подтверждена для 4 из 5 семейств.

### Сделано

1. **`shared/studio-text-edit/metric-twins.json`** — таблица `PostScript-name → OFL-двойник` с замеренным дрейфом. Один источник для кода и для измерителя.
2. **`src/services/pdf/text-edit/metric-twin.ts`** (+ 6 тестов) — нормализация имени (срез префикса subset'а), выбор двойника по самому длинному совпадению, выбор нужных срезов по тексту, имя ассета.
3. **`studio-text-edit-applier.ts`** — двойник встаёт первым кандидатом, и — важное — планируется **по графемам до** обычной цепочки: один срез двойника не покрывает смешанный текст (в `latin` нет `ē`, в `latin-ext` нет ASCII), а Roboto покрывает и раньше выигрывал. Теперь `Invoice 2026 Rēķins` рисуется тремя run'ами одного семейства.
4. **Гейты, которые не дают двойнику навредить:** не применяется, если пользователь выбрал другое семейство (`familyCustomized` в `resolveTypographyFromElement`); не применяется для `simpleLatin`-run'ов — они патчатся на месте своим же шрифтом, и встраивание двойника только раздуло бы файл; грузятся только нужные срезы (`latin` для ASCII, `+latin-ext/cyrillic/greek` по факту символов).
5. **Ассеты:** 72 woff-среза (Arimo/Tinos/Cousine/Carlito/Caladea, latin/latin-ext/cyrillic/greek × 400/700 × normal/italic) копируются из `@fontsource/*` в `public/fonts` тем же механизмом, что Noto; в git не попадают. Список файлов **перечисляется из пакета**, а не хардкодится — у Caladea нет кириллицы. 5 новых devDependencies.
6. **`scripts/measure-metric-twins.mjs`** (+ `npm run measure:metric-twins`) — дрейф ширины на корпусе: посимвольно и по словам, с весом/начертанием из имени шрифта.

### Замер (корпус волны 0, 1194 ссылки)

| Двойник | Заменяет | Слов в пределах 1% | Медиана дрейфа |
|---|---|---|---|
| Arimo | Arial, Helvetica, HelveticaNeue | **92.9%** | 0.00% |
| Tinos | Times New Roman, Times | **100%** | 0.00% |
| Cousine | Courier New | 100% (1 шрифт в корпусе) | 0.00% |
| Carlito | Calibri | **100%** | 0.00% |
| Caladea | Cambria | **0%** | **4.55%** (p90 12%, цифры до 35%) |

- Покрытие: **43.7%** ссылок на разбираемые шрифты и **21 из 30** документов получают двойника; остальное — символьные, экзотические и Chrome-семейства без OFL-аналога.
- **Caladea метрически не совпадает с Cambria**: формы похожи, ширины — нет. Оставлена (альтернатива — Times, которая тоже не совпадает и выглядит дальше), но это осознанный компромисс: в Cambria-документах строки могут поплыть на ~5%.
- Размер: +1.4 п.п. к файлу (113 КБ → 120 КБ) сверх прежнего +5.0% от Roboto/Noto; бюджет плана ≤ +2% соблюдён.
- Сквозная проверка на реальных PDF (probe, `.tmp`, не коммитится): композитный Cambria-документ теперь сохраняет Caladea вместо Times; Calibri-документ с true-replace двойника **не** встраивает (там правится литерал своим же шрифтом); Arial-документ не получает двойника, если BaseFont не резолвится.

### Проверено

- `npm test` — 501 тест, зелёные (6 новых на двойники + 3 обновлённых ожидания `familyCustomized`).
- `npm run build` (tsc + vite), `npm run audit:workerization:strict` — зелёные.
- `npm run test:e2e:studio-edit` — 15/15 passed (6.0 мин), включая `studio-edit-pixel-diff` и кириллическую правку.
- Измеритель волны 0 после правок воспроизводит те же цифры, что и до них (изменились только `generatedAt`/`commit`).

### Не сделано (следующие шаги)

- Телеметрия выбора двойника (`FONT_METRIC_TWIN` vs `FONT_SUBSTITUTED`) — чтобы в PostHog было видно, сколько правок сохраняет семейство.
- UI: список семейств в панели по-прежнему общий (`sora/times/mono/...`) — двойник выбирается автоматически по источнику, ручного выбора «Arimo/Carlito» нет и не просили.
- Волна 2 (CID-эмиссия по `/ToUnicode`) не начата: по данным волны 0 она даёт 43% против 27.6% на cmap-пути, то есть следующий по величине выигрыш.
- Пиксельный дифф на корпусе (сравнение «старый fallback vs двойник») не автоматизирован: e2e проверяет регрессии, но не доказывает улучшение на реальных документах.

## Сессия 2026-11-11 — правка текста, волна 0: замер до кода

Триггер — план `~/Desktop/LocalPDF_V6/.hermes/plans/2026-11-11_003000-localpdf-tools-modernization-v2.md`, волна 0. Продуктовый код не тронут: собран воспроизводимый корпус, измеритель и baseline. Пуш и деплой не делались.

### Сделано

1. **`scripts/fetch-font-corpus.mjs`** — корпус 30 файлов / 19.9MB / 437 страниц в `test/fixtures/font-corpus/` (в `.gitignore`). 9 категорий: office 6, html-print 5, type1 5, scan 3, cjk 2, rtl 2, signed **0**, linearized 3, broken 3, own-output 1. Категория signed удалена сознательно: единственные подписанные PDF на машине — личные документы (договор и решение ведомства на имя фаундера), копировать их в дерево проекта не стоит; воспроизводить через pyhanko, когда волна 3 упрётся в `/Sig`. Манифест хранит путь-источник, размер, sha256. Копии best-effort (исчезнувший исходник → warning, не падение), генерация: Chrome headless, `cupsfilter`, ReportLab, `qpdf --linearize`, усечение, порча xref, затирание FontFile2.
   Две задокументированные замены против плана: **LaTeX не воспроизводим** (нет pdflatex/tectonic — Computer Modern Type1 недоступен), вместо него `type1` на ReportLab/FOP/standard-14; добавлена категория `own-output` (свои сохранения LocalPDF) — её правят чаще всего.
   Личные документы (медицина, банковские выписки, решения с именем) в корпус сознательно не попали; корпус не коммитится.

2. **`scripts/measure-font-reuse.mjs`** — 3 метрики плана + два пути переиспользования вместо одного:
   - `parse rate` — fontkit принимает программу;
   - `coverage` — покрытие a–z/A–Z/0–9 через `hasGlyphForCodePoint` (никогда `widthOfTextAtSize`);
   - `edit success` — 4 сценария (1 символ, слово ASCII, слово с латвийскими диакритиками, кириллица) × 186 различных шрифтов, детерминированно, без случайной выборки («30 правок» из плана заменены полным перебором).
   Пути: **`cmap`** = `embedFont` + кодирование через программу (волна 1); **`cid`** = двухбайтовые коды, Unicode→CID из `/ToUnicode` файла (волна 2). Плюс потолок «оба пути».

3. **`test/fixtures/font-reuse-baseline.json`** (42KB, закоммичен) + `npm run measure:font-reuse`, `npm run fonts:corpus`.
   **Отклонение от плана:** артефакт лежит в `test/fixtures/`, а не в `test-results/` — `test-results/` в `.gitignore`, а baseline обязан быть в репозитории, иначе гейт волны 1 сравнивать не с чем. Детальный per-font дамп пишется в `test-results/font-reuse-details.json` (не коммитится).

### Цифры (30 файлов, 437 страниц, 1194 ссылки на шрифты, 207 различных шрифтов, 110 из них парсятся)

| Метрика | Значение |
|---|---|
| парсится fontkit | 110 из 129 программ с программой = **85.3%** (не 61%, как ждали по fontTools) |
| Type3 (нет программы) | 74 шрифта — в основном Chrome-печать CJK (один Type3 на пачку глифов) |
| standard-14 / не встроен | 4 / 18 |
| покрытие a-z/A–Z/0–9, медиана | **10.5%** (mean 33.3%); Type0/TrueType медиана **0%** (mean 22.9%) |
| правка 1 символа, уровень документа | cmap **26.8%** · cid 23.6% · оба 32.1% |
| правка слова (ASCII) | cmap 23.5% · cid 16.2% · оба 25.4% |
| правка слова (LV диакритика) | cmap 21.1% · cid 13.5% · оба 21.6% |
| кириллица | cmap 7.7% · cid 9.2% · оба 11.5% |
| **только там, где подмена видна** (доминирующий шрифт встроен, 17 документов) | 1 символ cmap **41.0%** · cid 36.1% · оба 49.0%; LV-слово 32.4% / 20.6% / 33.1% |

### Что замер меняет в плане

1. **Парсинг — не главный барьер.** 85.3% против ожидаемых 61%: fontkit читает почти всё, что ему дают. Барьер в покрытии.
2. **Барьер не один, их два.** 19 шрифтов парсятся, но ASCII в cmap нет — при этом `/ToUnicode` знает эти символы: волна 1 их не возьмёт, волна 2 возьмёт. Ещё 24 шрифта недостижимы ни одним путём (символьные, экзотика, потерянный CMap).
3. **Type0 — не одна история.** cmap-путь: медиана 0% (типичный Word-CID-шрифт без cmap). cid-путь: медиана 19.4%. То есть волна 2 даёт реальный прирост (+9.4 п.п. на «оба пути» для правки символа), но не переворачивает картину.
4. **Цель «reused 70–75%» официально мертва и подтверждена цифрами:** потолок обоих путей — 46.3% одиночных правок в документах, где подмена вообще заметна.
5. **Свой вывод (не из плана):** медиана покрытия 6.5% ниже, чем 72.6% в ревизии 1, потому что там считались шрифты, а не шанс правки, и не учитывались шрифты без cmap. Для приёмки годится только уровень документа.

### Приёмка волны 1 (переформулирована, от измеренного)

- Измеритель после волны 1 меряет **фактические выходные PDF** (правка → сохранение → тот же прогон), а не потенциал.
- Порог: достигнутый reuse на документах со встроенным доминирующим шрифтом ≥ **41.0%** для правки 1 символа и ≥ **32.4%** для латвийского слова (это измеренный потолок cmap-пути: меньше — потеря, больше — невозможно без волны 2).
- Ноль новых `.notdef` (отдельный ассерт), размер файла ≤ +2%, пиксельный дифф на reuse-кейсах лучше baseline.
- Волна 2 стартует только если spike подтвердит эмиссию CIDs по `/ToUnicode` **и** `/CIDToGIDMap /Identity` (в корпусе 67 из 99 программ с Identity — материал для spike есть).

### Проверено

- `npm test` — 495 тестов, 495 pass, 0 fail.
- `npm run build` — tsc + vite, без ошибок.
- `npm run audit:workerization:strict` — без новых нарушений.
- `npx eslint scripts/` — чисто.
- Измеритель идемпотентен: повторный прогон на том же корпусе даёт те же цифры (± только `generatedAt`/`git.dirty`), 3 секунды на 30 файлов.
- Валидация замера перекрёстно: для `linearized-guide-ru.pdf` (24 стр.) цифры fontkit совпали с fontTools (cmap без ASCII у ABLPPG+-CID-шрифтов), т.е. нулевое покрытие — свойство файла, а не баг извлечения.
- e2e `npm run test:e2e:studio-edit` — 15 тестов, 15 passed, 5.0 мин. Это baseline для приёмки волны 1 «ноль новых падений».

Новые команды: `npm run fonts:corpus`, `npm run measure:font-reuse`.

## Сессия 2026-11-10 — Black Friday 2026: публичный код без сбора email

Триггер — план BFCM v3 (`~/Desktop/bfcm-review/localpdf-bfcm-plan-2026-11-10-v3.md`) после ревью трёх моделей. От захвата email отказались: 22 клика по CTA в месяц → ~4 за окно, реалистично 3–15 адресов, а код всё равно публичный, значит поле ничего не разблокирует. Осталась скидка + полоса с ней.

### Сделано

1. **LemonSqueezy.** `A4MDE2NA` (published 100% off, без expiry, без привязки к товарам) **удалён**: API не поддерживает update — ни `PATCH` с `expires_at`, ни с `status` не проходят (500), в доках есть только create/retrieve/list/delete. Создан `BFCM50` (id 1248931): 50%, variant 2143549 (Pro Lifetime), `max_redemptions=100`, окно `2026-11-10T16:00Z → 2026-12-01T08:00Z`.
   Окно пересчитано под реальные рынки (Япония + США — основной трафик): старт в тот момент, когда в Токио уже 11.11, а в США ещё весь день; конец — 00:00 PST 1 декабря, то есть весь вечер Cyber Monday 30.11 в США живой. Прежние 22:00Z→01.12 00:00Z убивали США в 16:00 по Pacific.
2. **`checkout-offers.ts`.** `isBfcmActive()`, `applyBfcmDiscount(url, variant, nowMs)` (только lifetime), `hasDiscountCode()`, `appendCheckoutQuery()`, `discounted` в `PaidOffer`. `getPrimaryPaidOffer()` во время окна отдаёт цену `$9.50 (was $19)`.
3. **Показ в трёх местах.** `bfcm-banner.tsx` — полоса с событием `bfcm_banner_shown`; вставлена в `PaywallModal` (над CTA) и `ux-feedback-overlay` (пост-ран апсейл). На `/pricing` блок, зачёркнутая цена и label кнопки переключаются через `[data-bfcm-active]`, код дописывается **в обработчике клика**: страница статическая, билд-тайм подстановка оставила бы скидку живой после окна.
4. **Телеметрия.** `bfcm_banner_shown` в типизированный union, `discountApplied` в `checkout_opened` (считается из URL в `openCheckout`, не из вызова — не может разойтись).

### Проверено

- e2e механизма вживую: временный код `BFCMPROBE` с окном «сейчас» → чекаут `…?checkout[discount_code]=…` отдаёт `discount_failed_attempts: 0`, сумма **950** вместо 1900; код удалён. После пересчёта окна сам `BFCM50` на живом чекауте даёт `discount_failed_attempts: 0` и 950.
- `test-mode` копию создать через API нельзя (`test_mode` не пишется в create, код вышел живым) — удалена.
- `npm test` 493/493, `npm run build`, `npm run build:web` (82 страницы), `npm run audit:workerization:strict` — exit 0.
- ESLint: 0 ошибок в изменённых файлах; общий `npm run lint` красный на `zapier/*.js` (было до правки).

### Открыто

- Пуш и деплой — только по явному OK фаундера. До 11.11 полоса не показывается ни на сайте, ни в приложении (окно по дате).
- Живой смоук ($9.50 реальной картой) не делался: деньги. Достаточно первой реальной продажи — она попадёт в `purchase_completed` из вебхука.
- `A4MDE2NA` больше не существует. Если нужен подарочный код — создавать заново, с лимитом и привязкой к variant.

## Сессия 2026-10-27 (2) — copy/paste между воркспейсами и Ctrl+Z

Триггер — «почему не работает copy-paste между областями». Воспроизведено в браузере: сам механизм копирования/вставки работал (`5db74ef1…` → вставка в другой воркспейс даёт 4 страницы), но **дойти до него было нельзя**: одиночный клик по заголовку воркспейса (единственный очевидный способ выбрать цель) открывал модалку «Rename workspace» и ставил фокус в `<input>`, а все горячие клавиши канваса намеренно игнорируются, когда фокус в поле ввода. Второй глюк: кнопка Paste была задизейблена при пустом выделении (`disabled={selection.length === 0 || …}`), хотя вставке выделение не нужно.

### Сделано

1. **Переименование — по двойному клику** (`StudioDocument.tsx`, `onDblClick` вместо `onClick`). Одиночный клик по заголовку теперь только делает воркспейс активным — то есть целью для вставки/merge — и не крадёт клавиатуру.
2. **Кнопка Paste** включается, когда в буфере есть страницы и есть активный воркспейс (`disabled={!activeDocumentId || !hasClipboardPages}`), независимо от выделения. Setter/hover-текст: «Paste copied pages into the active workspace».
3. **Ctrl/Cmd+Z и Ctrl/Cmd+Shift+Z / Ctrl+Y.** `undo()`/`redo()` в `history-store.ts` шагают к ближайшему чекпоинту со снапшотом, пропуская записи `recordEvent` без состояния; возвращают `false`, когда шагать некуда. Горячие клавиши не срабатывают, пока открыт оверлей редактора (`overlayMode`): у редактора свой стек undo на тех же клавишах.
4. **Вставка стала отменяемой:** `pasteSelectedPages` теперь создаёт чекпоинт `paste_pages` — без него Ctrl+Z после вставки откатывал бы не вставку, а предыдущее действие. Тип добавлен в `TimelineEventType`, в истории показывается как «PASTE PAGES».

### Проверено в браузере (dev-сервер, Playwright)

2 PDF по 2 страницы: копия в A → кнопка Paste активна → одиночный клик по имени B (rename НЕ открывается, `renamingDocId: null`, фокус BODY) → Ctrl+V → в B 4 страницы, вставленные выделены → Ctrl+Z → снова 2 → Ctrl+Shift+Z → снова 4. Двойной клик по имени по-прежнему открывает rename. Отдельно: выделить страницу → Delete (3→2) → Ctrl+Z (2→3) → Ctrl+Y (3→2).

`npm test` 483/483 (+1 тест `history-store.test.ts`: undo/redo шагают между чекпоинтами и пропускают событие-метку), `npm run build`, `npm run audit:workerization:strict` — exit 0, ESLint 0 ошибок (те же 6 предупреждений, что и до правки).

### Открыто

- Cut (Ctrl+X) не делал — не просили.
- **Ctrl+P — решение: не делаем** (фаундер, 27.10). Печать — это вынос файла, то есть бесплатный обход стены «3 скачивания в сутки», если вешать её просто как горячую клавишу; плюс печатать Konva-канвас через `window.print()` нельзя — нужен отдельный print-слой всех страниц. Если возвращаться — только как метрируемый выход через `download-exit.ts` (`exit: 'print'`, тот же гейт и та же метрика, что у Download).
- Undo/redo восстанавливает и вьюпорт из снапшота, то есть после Ctrl+Z канвас может прыгнуть к прежнему зуму — это поведение существующей истории, не менялось.
- Переименование воркспейса откатывается как обычный чекпоинт (`space_rename`).

## Сессия 2026-10-27 — канвас: рамка выделения, единая геометрия страниц

Триггер — вопрос «что появилось из библиотек для канваса». Ответ: единственный релевантный апгрейд — Konva 10.9 (14.10.2026), но он тянет React 19.3 (react-konva 19.3.2 требует `react ^19.3.0`), поэтому отложен отдельной задачей. Вместо апгрейда сделано то, что не требует зависимостей: выделение страниц рамкой — единственный вход в уже написанные merge/split/delete/copy на документах в 25–500 страниц (до этого только Shift-клик по одной).

### Сделано

1. **`src/v6/components/Studio/page-layout.ts` — единая геометрия.** Карточка 200×280, зазор 20/30, отступ 10, `pageRectInDocument()`, `pageGridColumns()`, `rectanglesIntersect()`, `rectFromPoints()`. Числа перенесены 1:1 из трёх мест, где они дублировались: раскладка (`StudioDocument`), hit-test дропа (`PageObject.findDocumentUnderPointer`), а теперь и рамка. Поведение не менялось.
2. **Рамка выделения.** Shift+drag по пустому фону рисует полупрозрачный прямоугольник; по отпусканию в выделение попадают все страницы, которые его пересекают (не только видимые — куллинг не влияет, геометрия читается из стора). Прямоугольник обновляется через Konva-ноду и `batchDraw`, без React-рендера на каждый pointermove; порог 3 CSS px, чтобы Shift-клик остался кликом. Shift означает «добавить», как и в Shift-клике — существующее выделение расширяется.
3. **Панорама не украдена.** Пока Shift зажат, `Stage.draggable=false` (`StudioShell.tsx`), после отпускания обычный drag по фону снова панорамирует. Проверено: `studioViewPosition` после рамки не изменился.
4. **Cmd/Ctrl+A** — все страницы активного workspace; если активного нет — всех документов (одно нажатие не должно взводить удаление по всем воркспейсам сразу).
5. **Клик по пустому фону снимает выделение** (раньше не снимал вообще). Shift-клик исключён, и ещё 400 мс после рамки: иначе тот же pointerup, что поставил выделение, сразу бы его снял — в том числе когда Shift отпускают раньше мыши (проверено отдельно).
6. **Подсказка** в нижней панели: «Shift-drag to select pages · ⌘/Ctrl+A» — desktop-only и только при пустом выделении.

### Проверено

`npm test` 482/482 (+3 теста геометрии: слоты сетки, эффективные колонки, пересечение и нормализация углов), `npm run build`, `npm run audit:workerization:strict` — exit 0. ESLint: 0 ошибок, 6 предупреждений — все были в `StudioShell.tsx` до правки. Живая проверка в dev-сервере (Playwright, 2 PDF по 2 страницы): Shift+drag по фону → 4 selected, `studioViewPosition` без изменений; клик по фону → 0; Ctrl+A → 2 (активный workspace); обычный drag по фону панорамирует; Shift-клик по странице выделяет одну.

### Открыто

- **Групповой перенос выделения не сделан:** тащится только та страница, за которую взялись, остальные остаются на месте.
- **Рамка недоступна на тач-устройствах** (нет Shift); на мобиле выделение по-прежнему Shift-клик недоступен вовсе, только одиночный тап.
- Из прошлых сессий не тронуто: куллинг во время пана (`StudioShell.tsx` пишет `studioViewPosition` только в `onDragEnd`), колесо над фоном, перекрывающиеся workspace в `findDocumentUnderPointer`, тайл 360 px в конвертере.

## Сессия 2026-10-16 — отчёт за октябрь (GSC + PostHog + LemonSqueezy)

Полный срез — в memory `analytics_snapshot.md`, раздел «Обновление 2026-10-16». Коротко по цифрам (1–13 окт против 1–13 сен):

- **Поиск:** 354 клика / 3 312 показов / CTR 10.7% / поз. 7.0 (было 361 / 3 816 / 9.5% / 7.9). Показы падают третий месяц (286→255/день), CTR и позиция растут. Весь рост — бренд (14.0% против 11.7%), не-бренд 4.3% стагнирует четвёртый месяц. Зона быстрых побед исчерпана: 3 запроса на позициях 4–20 с показами ≥20 — вывод Трека A от 08.10 подтверждён.
- **Продукт:** 1 084 посетителя, 593 в `/app`, 397 загрузили файл, 117 скачали, 58 увидели paywall. `app_tool_run_started` — всего 96 человек: файлы выносят из студии (226 сохранений / 74 чел.), а не через визард-инструменты.
- **Деньги:** октябрь $4.87 (одно продление 05.10). `checkout_opened` 0, `purchase_completed` 0, `trial_started` 0 за 13 дней. Новый post-export оффер — 12 показов на 156 скачиваний, 0 кликов: выборки нет (0/12 совместимо с 10% CTR, p = 0.28), квалификацию ослаблять нельзя.
- **Методика (важно на будущее):** выручку считать по `/v1/subscription-invoices`, не по `/v1/orders` — orders отдаёт 7 первичных продаж на $39.35 из $63.10 gross; продления там не видны вообще.

Открытые задачи из отчёта:

- [ ] `app_output_downloaded`: добавить свойство эмиттера (`exit: studio_top_nav | convert_panel | auto_toc | wizard`) — сейчас у всех 156 октябрьских скачиваний `surface='studio'`, разбить по точкам выхода нельзя, поэтому непонятно, где показывать оффер.
- [ ] После этого подключить `showOffer()` к тем Studio-выходам, которые дают квалифицированные (2+ документа) скачивания. Wizard и share не трогать — квалификация воркспейсом зафиксирована 08.10.
- [ ] Проверить доставку LS Webhooks: продление 05.10 `paid`, но в PostHog `purchase_completed` нет с 30.09 при фиксе `75bd0e9` в main.
- [ ] Проверить, почему `trial_started` = 0 с 17.09 при живых `trial_expired` (последний 13.10).
- [ ] Убрать отладочные `console.log('[dbg] …')` из `src/app/react/use-studio-export-offer.ts:73,82`.

## Сессия 2026-10-08 (2) — Трек A: разведка зоны «local / locally» по GSC

Триггер — план v2, шаг 2 (Трек A: объём). Источник — GSC (сервисный аккаунт, read-only, окно 2026-07-07…2026-10-05), а не оценки объёмов: внешних SEO-данных в проекте нет.

### Цифры (90 дней, 12 928 показов, 1 293 клика)

| Сегмент | Показы | Клики | CTR |
|---|---|---|---|
| Бренд (localpdf, local pdf studio…) | 1 752 | 520 | 29.7% |
| **Зона local/locally (небрендовая)** | **6 018** | **743** | **12.3%** |
| Чужие бренды (pdf24, ilovepdf, smallpdf…) | 307 | 0 | 0% |

Зона local/locally по позициям:

| Позиция | Запросов | Показы | Клики | CTR |
|---|---|---|---|---|
| 1-3 | 22 | 2 265 | 504 | 22.3% |
| 3-5 | 30 | 1 860 | 185 | 9.9% |
| **5-10** | **29** | **1 743** | **54** | **3.1%** |
| 10+ | 7 | 150 | 0 | 0% |

### Что это значит

1. **План v2 был прав: зона одна и она небрендовая** — 6 018 показов и 743 клика, то есть 47% показов и 57% кликов сайта. Одновременно формулировка v1 «зона маленькая, ~145 просмотров/90д» **опровергнута** (145 — это была только `/pdf-tools-without-upload`, а не кластер).
2. **Страницы уже таргетят «Locally».** `metaTitle` compress-pdf = «Compress PDF Locally — Reduce Size, No Upload». Поэтому пер-инструментных страниц под local-запросы создавать **не нужно** — они есть, и именно они держат позиции 2-6.
3. **Остаток upside ограничен.** Всё, что ниже 5-й позиции, — 1 743 показа и 54 клика. Перевод этих запросов на позиции 3-5 даёт ~190 кликов за 90 дней (≈60/мес) как верхнюю границу, и это не двигает выручку при текущей конверсии.
4. **Локализации не окупятся — проверено по странам:**
   - **Япония** (580 показов): реальный спрос — `オンライン pdf`, `pdf エディタ ウェブサイト`, `無料 pdf ウェブサイト` на позициях **40-51**. То есть `/ja` не ранжируется по японским ключам; это ограничение авторитета домена, горизонт 6-12 месяцев, а не задача на 30 дней.
   - **Индонезия** (1 159 показов): `pdf lokal` 482 показа — но это **индонезийское** «lokal» (`/tmp`-проверка: country=idn), CTR 0.4% на позиции 6.8. 2 клика за 90 дней — локализация не оправдана.
   - **Германия** (774 показа): небрендовый спрос — это **английские** запросы (`compress pdf locally`, `local pdf editor`) плюс мусорные немецкие LLM-запросы вида «wie kann ich meine passwortgeschützten pdf-dateien…» (45 показов, 0 кликов). Немецкого tool-спроса нет.
5. **Запросы чужих брендов бесполезны:** `pdf24` — 307 показов, 0 кликов (навигационный интент + нулевой CTR), при том что `/compare/localpdf-vs-pdf24` существует. Новые vs-страницы под это не нужны.

### Вывод по Треку A

SEO-кластер под local/locally **уже собран и почти выжат**; потолок остатка — ~60 кликов/мес. Основной рычаг Трека A — не SEO, а **дистрибуция** (каталоги, Show HN, профильные сабреддиты, PH), потому что она единственная может изменить объём, а не перераспределить 6 000 показов. Дистрибуция требует явного OK фаундера (outreach hard stop).

## Сессия 2026-10-08 — план v2: единая метрика выгрузки + оффер после экспорта

Основание: `localpdf-plan-2026-10-08-v2.txt` (шаги 0 и 0.5). Триггер — ревью плана: `app_output_downloaded` нельзя было использовать как знаменатель воронки, потому что пути скачивания гейтились и измерялись по-разному.

### Step 0 — метрика выгрузки

Замер до правки (grep по репозиторию): `OUTPUT_DOWNLOADED` эмитился **из двух мест** — `studio-top-nav.tsx` (`handleConfirmDownload`) и `download-output-files.ts`, причём второй не эмитил вообще. Из семи путей выхода файла пять не были видны в аналитике, один (wizard) вообще не гейтился.

1. **Единый контракт `src/app/platform/download-exit.ts`.** Единица метрики зафиксирована: **один файл, отданный пользователю**. `clearDownloadAllowance(context, requested)` решает доступ и сообщает попытку (`attempted`), `recordDownloadOutcome(context, outcome, requested, delivered, errorCode)` сообщает результат, `refundDownloadAllowance` возвращает квоту за недоставленное. Батч, на который не хватает allowance, отклоняется целиком — частичной выдачи не бывает.
2. **Контракт события расширен** (`contracts.ts:401`): `outcome: 'success' | 'failure' | 'denied'`, `requested`, `outputCount`, `errorCode`, `reason: 'daily_download_limit'`, `remaining`. Sink (`posthog-sink.ts`) отдаёт их в `app_output_downloaded` плюс `unit: 'file'`; раньше событие шло без единицы измерения.
3. **Wizard гейтнут и измерен.** `WizardShell.tsx` `downloadOutputs` (:324) теперь проходит через `clearDownloadAllowance` (surface `wizard`, toolId реального тула) и сообщает исход; `ioAdapter` никем не передаётся, то есть публичный путь всегда был ungated. Ошибки сохранения больше не теряются: `Promise.allSettled`, при нуле доставленных — `failure` + возврат квоты.
4. **`download-output-files.ts` измерен.** Гейт был, события не было; теперь есть, с `surface`/`toolId` от вызывающего (`ocr-pdf-test-page` → `surface: 'wizard'`), частичный провал чтения не глотается.
5. **Convert-путь** (`use-studio-convert-controller.ts`, `StudioConvertWorkspace.tsx`, `AutoTocStudioPanel.tsx`) переведён на тот же контракт. Зафиксировано правило ZIP: `extract-images` (>2 картинок) и OCR text/json отдают **один архив = один файл** квоты (раньше ZIP картинок списывал N); массовая выдача (`outputIds.length`) — N файлов.
6. **share-to-phone больше не считается скачиванием.** `studio-top-nav.tsx:390` эмитил `OUTPUT_DOWNLOADED` (2.5% метрики, которой не является); теперь это `trackMonetizationEvent('app_file_shared', { destination: 'tmpfiles.org' })`.
7. **Шаренный файл у получателя — своё событие.** `mobile-share-downloader.tsx` → `SHARED_FILE_SAVED` (surface `share_receive`). Осознанно **без гейта**: получатель не экспортирует свой документ, гейтить чужую отправку нельзя.
8. **JSON-сертификат редакции** — `OUTPUT_DOWNLOADED` (`toolId: 'studio.edit.redact'`) вместо одноразового `REDACT_CERT_DOWNLOAD` (тип удалён). Осознанно **без гейта**: в сертификате хеши и результаты проверок, а не документ; списание квоты за него съело бы скачивание самого PDF.
9. **`refundDailyFileQuota`** добавлен в `daily-file-quota.ts`: неудачный экспорт не должен съедать суточный лимит.

Приёмка Step 0: `npm test` 467/467 (+7 тестов `download-exit.test.ts`, `studio-export-offer.test.ts`), `npm run build`, `npm run audit:workerization:strict` — exit 0; контрактные тесты sink обновлены под новые поля. e2e `e2e/download-exit.spec.ts` (wizard: 3 скачивания → 4-е отказано, квота 3, события success×3 + denied×1).

### Step 1 — оффер в момент успешного экспорта

1. **Правило квалификации** — `src/app/react/studio-export-offer.ts`: free-план + **2+ документа на канвасе** + не показывался в этой сессии. Правки текста в квалификацию не входят: тот, кто смонтировал два PDF перетаскиванием, — целевой покупатель.
2. **Показ** — `useStudioExportOffer` + `StudioExportOfferBanner`: немодальный баннер в правом нижнем углу, вызывается из `handleConfirmDownload` **после** успешной доставки файла. Скачивание не блокируется, канвас не перекрывается.
3. **Отдельный источник** `source='studio_export_moment'`, trigger `export_success`: воронка `paywall_shown` → `paywall_cta_clicked` → `checkout_opened` читается отдельно от исторических 18+3 кликов `upsell_overlay`. Добавлены `paywall_dismissed` и `app_file_shared` в `MonetizationEventName`.
4. Цена, `FREE_DAILY_FILE_LIMIT` и гейты не менялись.

### Найдено при живой проверке оффера (2026-10-08)

1. **Баг: `window.posthog` — массив-шим до загрузки SDK.** Инлайн-сниппет ставит `window.posthog = []` с одним `push` (`e.__SV || (window.posthog = e)`), а SDK подменяет его на клиента позже. `PostHogTelemetrySink.track()` вызывал `window.posthog.capture(...)` без проверки, то есть **любое событие в это окно бросало `TypeError: t.push is not a function` из `track()`**, а первое событие (`APP_SESSION_ATTRIBUTED`) уходит во время бутстрапа — падал рендер всего приложения. Починено: `posthogCapture()` (экспортируется через `src/core/public/telemetry.ts` — `core/public` это allowlist UI→core) — единственная точка отправки, no-op, пока SDK не загрузился, и с `try/catch` вокруг `capture`: **падающий репортёр не имеет права ломать продукт**. До `try/catch` исключение из `capture` вылетало в `catch` обработчика экспорта, и тот записывал `OUTPUT_DOWNLOADED outcome='failure'` для файла, который пользователь реально получил. Регресс-тесты: `posthog-sink.test.ts` — «survives the pre-SDK array shim and a missing reporter» и «a throwing reporter cannot break the caller». Через `posthogCapture` переведены `monetization-telemetry.ts`, `studio-platform-shell.tsx` (pageview), `plugins/auto-toc/ui/index.tsx` (5 мест) и `AutoTocStudioPanel.tsx` (7 мест).
2. **Импорт в Studio инкрементальный** (`PAGE_COMMIT_BATCH_SIZE`, сессия 2026-10-05): первый документ готов задолго до второго. Практическое следствие для будущего теста оффера — квалификацию надо проверять по состоянию на момент экспорта; в e2e это ожидание `documents.length === 2`. Первый прогон e2e падал именно на этом: экспорт случался при одном документе, и оффер (правильно) не показывался.
3. **Гонка в e2e-тесте wizard-пути (найдена ревью фаундера, исправлена).** Тест ждал только квоту (`readQuota`: 1→2→3) и затем читал снапшот телеметрии **один раз**. Квота списывается синхронно в `clearDownloadAllowance`, а `recordDownloadOutcome` пишет событие **после** `await Promise.allSettled(io.save(...))` — и это правильно: `success` до фактической выдачи файла был бы ложью. У третьего клика нет следующего клика, во время которого событие успело бы дозаписаться, поэтому тест стабильно видел 2 события из 3 (детерминированно: на фиксированной машине гонка попадает в одно и то же окно). Фикс — только в тесте: `expect.poll` на число `success`-событий перед чтением снапшота; ассерт `denied` не трогали, отказ трекается синхронно до возврата `false`. Проверено `--repeat-each=3` → 9/9 passed. Заодно фильтрация вынесена в `downloadExits(page, outcome)`: колбэк, переданный из Node в `page.evaluate`, не сериализуется — на этом уже спотыкался тест оффера.

**Важно про CI:** job `e2e-smoke` (`.github/workflows/ci.yml:33`) запускается только на PR в `main`/`release/*`, не на push. При прямых коммитах в `main` playwright не гоняется вообще, и такой тест «молчит» до первого PR, где падает и блокирует merge (на PR выполняется `npm run test:e2e` = весь `e2e/`). Либо гонять e2e локально перед push, либо расширять триггер job'а.

### Открыто после Step 0/1

- **`clearDownloadAllowance` для Pro не эмитит попытку** (гейт для Pro не нужен, отчитывается только результат). Для `attempted/succeeded` по Pro-сегменту нужен отдельный счёт; сейчас метрика честна для free.
- **ZIP-ветки списывают 1 единицу**, хотя внутри N картинок: это правило зафиксировано в коде, но при пересмотре модели (лимит на «выгрузки» вместо «файлов») менять надо здесь: `use-studio-convert-controller.ts` (`zipBranch`) и `StudioConvertWorkspace.tsx` (`handleDownloadZip`).
- **Старый отчёт по `app_output_downloaded`** (до 2026-10-08) несопоставим с новым: в нём нет `outcome`/`unit` и нет wizard-скачиваний. Любой дашборд, считающий «скачивания», надо переписать на `outcome='success'`.
- **Оффер показывается только внутри Studio** (баннер рендерится в `StudioTopNav`). Экспорт из wizard-пути в Studio (`Save to Studio`) оффер не показывает — так и задумано (квалификация — воркспейс).

## Сессия 2026-10-06 — мультимодальный слой: VideoObject с транскриптами

Триггер — вопрос «есть ли адаптация к мультимодальному поиску». Аудит показал: видео были размечены только в sitemap (`<video:video>`), а на страницах — ни `VideoObject`, ни одного транскрипта; 7 клипов без звуковой дорожки (ffprobe), то есть их содержимое существовало только в пикселях.

### Сделано

1. **VideoObject на всех 6 страницах с `<video>` (7 клипов).** Требования взяты из первоисточника (https://developers.google.com/search/docs/appearance/structured-data/video): обязательные `name`, `thumbnailUrl`, `uploadDate`; рекомендуемые `description`, `duration`, `contentUrl` (Google: «most effective way for Google to fetch your video content files»). Каждый объект содержит все семь плюс `transcript`, `inLanguage`, `creator`/`publisher`, `isPartOf`.
2. **Факты о клипах — не выдуманные.** `scripts/gen-video-manifest.mjs` собирает `website/src/data/video-manifest.json`: длительность через ffprobe и дату публикации из коммита, добавившего .mp4 (fallback — mtime). Генератор падает, если клип есть на диске, но для него не написана копирайт-строка, или наоборот. `npm run seo:lastmod` теперь пересобирает оба манифеста; отдельно есть `npm run seo:video`.
3. **Транскрипты написаны по кадрам, а не по названиям.** Из каждого клипа извлечены кадры (ffmpeg tile) и просмотрены; в тексте — то, что реально на экране: «workspace-a.pdf»/«workspace-b.pdf», строка «Confidential - Account 4417-0092», «Signed: A. Fou», панели Protect (AES-256, пресеты Basic/Business/Confidential) и Sign (Type/Draw, толщина). Транскрипт — свойство schema.org, Google его не читает; он существует ради машинного чтения беззвучных роликов.
4. **Единый источник копирайта вместо трёх.** Раньше клипы описывались в `astro.config.mjs` (sitemap) и отдельно в разметке — теперь копирайт живёт рядом со страницами: `website/src/data/page-demo-videos.ts` (главная, private editor) и `website/src/data/features/<slug>.ts` (фичи). Sitemap, JSON-LD и `<video>` читают одно и то же, `title` уникален по сайту, `description` уникален для клипа (требование Google). Проверено: 1 объявление на клип, 0 вхождений в конфиге.
5. **Видео добавлено в AI-слой.** Раздел «See it working» в `llms.txt` и «Demo recordings» в `llm.txt` с URL страниц и постеров; в llm.txt также поправлены три расхождения с бизнес-моделью: OCR «available on the Pro plan» → бесплатно на всех планах, «Core tools (merge, split, compress) are free… Pro unlocks OCR, editing, and conversion» → все инструменты бесплатны, лимит только на скачивания/workspace, и обещание про «interface works in any language» убрано.
6. **`audit:seo` расширен проверками VideoObject**: обязательные и рекомендуемые поля, ISO 8601 для `duration`, парсибельность `uploadDate`, минимальная длина транскрипта, абсолютные URL на localpdf.online, существование `contentUrl`/`thumbnailUrl` файлов в сборке (без сетевых запросов), уникальность `name` и `description` по сайту, «есть `<video>`, но нет VideoObject» и «есть VideoObject, но страницы нет в sitemap». Негативный тест на синтетическом репозитории ловит все шесть классов ошибок.

### Проверено

- schema.org validator по разметке главной и `/features/edit-pdf`: 0 ошибок, 0 предупреждений.
- Сборка: 7 `<video:video>` в sitemap, 0 медиа в `<loc>`, 7 VideoObject на 6 страницах, `npm test` 460/460, `npm run build:all`, `audit:workerization:strict`, `audit:seo` — pass.

### Осознанно не сделано

- **`image:image` в sitemap не добавлял.** Видимое растровое изображение на страницах одно — social card, одинаковая на всём сайте; постеры клипов не видны (атрибут `poster`). Секция image-sitemap для этого не нужна, а `ImageObject` на невидимый постер нарушал бы правило «разметка только о видимом контенте» (Google structured data policies). Если появится галерея скриншотов в контенте — вернуться к этому пункту.
- **`Clip`/`SeekToAction` (key moments) не добавлял**: клипы 3–5 секунд, внутри нет смысловых сегментов.

## Сессия 2026-10-05 (4) — /app, подсказки в Studio, локали /ja и /zh

Триггер — второй внешний разбор. Две находки подтвердились как есть, одна оказалась уже закрытой, одна диагнозом мимо.

### Уже было закрыто (проверено, правок не требует)

- **/app не индексируется.** `vercel.json` уже содержит `X-Robots-Tag: noindex, nofollow, noarchive` на `/app{/}?` и `/app/:path*`; прод отдаёт заголовок на всех вариантах: `/app`, `/app?upload=1&tool=ocr-pdf`, `/app/studio`, `/app/studio/convert` (curl -I → 200 + заголовок). В robots.txt `/app` намеренно **не** закрыт — иначе Google не увидел бы noindex и всё равно проиндексировал бы URL по внешним ссылкам. Добавлена регрессия в `audit:seo`: падает, если из vercel.json пропадёт заголовок или если `/app` появится в `Disallow`.

### Сделано

1. **Подсказка шорткатов в пустом состоянии Studio.** На скриншоте прод-сборки было видно, почему читалось «Uupload·⌘Oopen»: подписи `upload`/`open` рендерились тем же классом `-hint-sep`, что и разделители, — 11px цветом `--text-dim` #b3b3af, без зазора после чипа «U», то есть визуально сливались с ним в одно слово. Правка в `StudioShell.tsx`: подписи вынесены в `studio-empty-state-hint-label` (UPLOAD / OPEN, uppercase, `--text-muted`, weight 600), «DRAG & DROP» стал чипом, у контейнера `flex-wrap: wrap`. Мёртвый мобильный блок `-hint-sep` (клавиатурные подсказки на тач не рендерятся вовсе) удалён. Проверено скриншотом прод-сборки: `U UPLOAD · ⌘O OPEN · DRAG & DROP`.
2. **Локали /ja и /zh переведены в части каталога инструментов.** Обе страницы рендерили `CATEGORIES` из `src/data/tools.ts` как есть, отсюда английские «Content Design», «Organize & Optimize», «Data & Conversion», «Security», 22 названия инструментов и заголовок «Best for». Добавлен `website/src/data/tool-labels.ts` (ключи — `category.icon` и `tool.id`), оба locale-шаблона берут подписи оттуда с фолбэком на английский. Проверено на собранном HTML: 0 английских вхождений из списка.
3. **Расхождение про бесплатный тариф устранено.** Китайская и японская FAQ обещали «шесть основных инструментов бесплатно», английская — «every PDF tool runs for free». Приведено к бизнес-модели из CLAUDE.md: все инструменты бесплатны, бесплатный тир ограничен 3 рабочими областями и 3 скачиваниями в сутки, Pro — $19 разово / $39.99 в год.
4. **Граница локальности добавлена в обе локали.** Седьмой FAQ на /ja и /zh: ядро PDF-обработки в браузере, документ не загружается на сервер обработки и не хранится, вне инструмента — обычная веб-инфраструктура (хостинг, аналитика, платежи, проверка лицензии). Также убраны абсолюты в локалях: «零上传»/«无服务器存储» (hero и карточка сравнения zh), «ファイルがデバイス外に出ることは一切ありません» и «アップロードは一切不要» (ja), и переписаны meta description обеих локалей.
5. **`audit:seo` расширен**: проверка заголовка /app (см. выше), запрет «六/6つ…完全に無料» в локалях и требование наличия формулировки границы в /ja и /zh. Негативный тест на синтетическом репозитории подтверждает срабатывание.

### Приёмка

`npm test` 460/460, `npm run build:all`, `npm run audit:workerization:strict` — exit 0, `npm run audit:seo` — pass (35 URL, 5 различных lastmod, noindex /app подтверждён, 83 страницы, локали без английских подписей). Визуальная проверка подсказок — скриншот `.studio-empty-state` на прод-сборке (Vite preview 4173).

### Замечание по разбору

Мета-текст не был зашит в общий шаблон: «This page is the destination for adding protection…» лежал в `website/src/data/featurePages.ts` (строка 749 в HEAD), а не в `FeaturePageTemplate.astro` — то есть чинились именно данные страниц, а не один шаблон. Шаблон отдаёт `intentSection.intro` как есть, поэтому вся кластерная лексика приходила из данных.

## Сессия 2026-10-05 (3) — SEO: lastmod, AI-сигналы, вычистка метакомментариев из копирайта

Триггер — внешний разбор SEO. Пять находок, все проверены на прод-выдаче.

### Сделано

1. **lastmod перестал быть штампом сборки.** `website/astro.config.mjs` ставил `lastmod: TODAY` на все 35 URL (прод: `2026-10-05T00:00:00.000Z` × 35). Теперь дата берётся из `website/src/data/lastmod.json` — маршрут датируется новейшим коммитом среди файлов, которые его рендерят (`website/src/data/route-sources.json`, он же источник для аудита). `npm run seo:lastmod` пересобирает манифест. Манифест — вход сборки, а не `git log` в рантайме: на Vercel клон без `.git`, там mtime всех файлов = время чекаута, то есть ровно тот же одинаковый штамп. Данные фич разрезаны на `website/src/data/features/<slug>.ts`, чтобы каждая страница имела свой источник и свою дату (было: 9 URL на одном `featurePages.ts`).
2. **Демо-медиа в sitemap — только расширениями.** Проверено на проде: 7 блоков `<video:video>` (thumbnail/title/description/content_loc), ни одного URL с `.mp4`/`.webp` в `<loc>`. Видео есть только на страницах с реально отрендеренным `<video>`: `/`, `/private-pdf-editor`, `edit-pdf`, `merge-pdf`, `sign-pdf`, `protect-pdf`, `auto-toc-pdf`. CSP `media-src 'self' blob:` воспроизведение не блокирует, оба файла с прод-URL отдают 200 (`video/mp4`, `image/webp`).
3. **SEO-метакомментарии вычищены из видимого текста (приоритет №1).** Были в 9 фич-страницах (`intentSection.intro` + тела карточек: «satisfy the broader edit cluster», «canonical destination for merge-style searches», «main destination for OCR-style searches», «main entry point instead of scattering users across lookalike edit pages», «long-tail conversion intents», «thin pages», «intents covered here») и на `/pdf-tools-without-upload` («users who search for PDF tools without upload», заголовок «Why people search for PDF tools without upload», примеры запросов `<em>pdf editor without upload</em>`). Переписано языком читателя; проверено на собранном HTML всех 83 страниц — 0 вхождений.
4. **Content-Signal согласован с robots.txt.** `ai-train=no` соседствовал с `User-agent: Google-Extended / Allow: /` (Gemini training + grounding). Разведено по назначению из операторских доков: разрешены поисковые и user-triggered (`OAI-SearchBot`, `ChatGPT-User`, `PerplexityBot`/`-User`, `Claude-SearchBot`/`-User`, `Amzn-SearchBot`/`-User`, `Meta-ExternalFetcher`), отказано тренировочным (`Google-Extended`, `Applebot-Extended`, `GPTBot`, `ClaudeBot`, `anthropic-ai`, `Amazonbot`, `Meta-ExternalAgent`, `CCBot`, `Bytespider`). `middleware.ts` приведён к тому же allow-list (раньше отдавал markdown GPTBot/Google-Extended/Bytespider).
5. **Единая формулировка про локальность.** Появился `website/src/data/privacy-claims.ts` (`PDF_NEVER_UPLOADED_SHORT`, `LOCAL_PROCESSING_SCOPE`, `LOCAL_PROCESSING_BOUNDARY`). Убраны несовместимые абсолюты: «0 bytes uploaded» (главная, how-local, privacy-бейджи), «100% local», «100% data residency», «guarantees complete confidentiality», «absolute privacy», «no privacy policy to trust», «zero bytes» в сравнении, «never leaves your device» в FAQ фич и 4 блог-постах. Граница «что локально, что нет» теперь на `/security`, `/how-local-pdf-processing-works`, в FAQ главной и на каждой фич-странице (общий `scope-note`).

### Инструменты

- `npm run seo:lastmod` — пересобрать `lastmod.json` (запускать после коммита копирайта).
- `npm run audit:seo` — аудит собранного сайта: lastmod покрытие/разнообразие/будущее, медиа не в `<loc>`, обязательные поля `video:`, противоречие Content-Signal ↔ robots, запрещённые формулировки в 83 HTML.

### Приёмка

`npm test` 460/460, `npm run build`, `npm run build:all`, `npm run audit:workerization:strict` (exit 0), `npm run audit:seo` (pass): 35 URL, 5 различных lastmod, 7 видео-блоков, 0 медиа-URL.

### Важно

lastmod в манифесте обновится на даты коммита после `git commit` + `npm run seo:lastmod` (до коммита `audit:seo` даёт предупреждение «stale lastmod» — это ожидаемо, не ошибка).

## Сессия 2026-10-05 (2) — канвас: обнаружимость переноса страниц, счётчик скачиваний, бренд

Триггер — визуальный разбор канваса (скриншоты 1440×900 и 390×844 + интерактивные замеры). Находки с цифрами:

- **Главную фичу нельзя было обнаружить.** Перенос страниц между workspace'ами упоминался одной строкой цветом `--text-dim` #b3b3af на #f0efed — контраст **1.8:1** (WCAG AA для мелкого текста требует 4.5:1), и только в пустом состоянии. Дальше подсказка появлялась лишь когда страница уже тащилась над чужой панелью.
- **Мёртвая зона колеса.** Колесо над фоном не делает ничего (`studioViewScale` 0.4562 → 0.4562), панорама драгом работает (позиция 402,38 → 652,138). Зум колесом живёт только при курсоре над страницей, а при Fit страница — 83×115 CSS px.
- **Квота 3 скачивания в сутки нигде не показывалась** до момента отказа.
- **Брендовая надпись вела на SEO-сайт в текущей вкладке** — вся работа на канвасе терялась.

### Сделано

1. **Drop-цели при перетаскивании страницы.** `draggingPageDocId` в ui-store (ставится в `PageObject`/`DetachedPageObject`, у откреплённой страницы — пустой id = «любой workspace»); `StudioDocument` рисует на всех чужих workspace'ах пунктирный контур, заливку и плашку «Drop a page here to merge». Замер: перетаскивание страницы из 25-страничного workspace в пустой даёт `[24, 1]`, флаг снимается на dragEnd.
2. **Одноразовая подсказка** `.studio-merge-tip` («Drag a page onto another workspace to merge the files» + Got it) при 2+ workspace, запоминается в `localStorage` (`localpdf_studio_merge_tip_seen`). Строка в пустом состоянии переведена на `--text-muted` (5.3:1).
3. **Счётчик скачиваний** `DailyDownloadCounter` (`src/app/react/daily-download-counter.tsx`): в топбаре — на всех поверхностях, включая страницы инструментов, и строкой под кнопкой Download на шаге результата мастера. Показывается только при `plan === 'basic'` (ровно то же условие, что у `requestDailyDownloadAllowance`). Обновляется через `subscribeDailyFileQuota` (notify в `consumeDailyFileQuota`/`resetDailyFileQuota`). Замер: пустое состояние «3 of 3», после скачивания «2 of 3», на `/app/word-to-pdf` то же значение.
4. **Бренд `LocalPDF` открывается в новой вкладке** (`target="_blank" rel="noopener noreferrer"`), канвас больше не теряется при клике по логотипу.
5. Тест на подписку квоты (сообщения приходят на consume/reset, не при `count<=0`, отписка работает). `npm test` 460 pass.

### Открыто / найдено попутно

- **Наложенные workspace'ы:** `findDocumentUnderPointer` возвращает **первый по порядку дерева** документ, чей бокс содержит точку, поэтому если панели перекрываются, дроп уходит в верхнюю (проверено: вторая панель поверх первой — страница не переехала). Лечится выбором ближайшего/верхнего совпадения.
- **Колесо над фоном** осознанно не трогал: нужно решение, зум это или панорама (в Figma/Miro — зум). Сейчас зона молчит.
- **Счётчик скрыт на мобиле** (`@media (max-width: 640px)`) — в топбаре 390px для него нет места; на телефоне лимит по-прежнему виден только в пейволе.
- **Финальный фит после импорта** отъезжает (ранний фит на первую страницу → фит на весь документ) — записано в предыдущей сессии, не менял.

## Сессия 2026-10-05 — превью-тир канваса: память и время до первой страницы

Триггер — замер прод-сборки: текстовый PDF на 100 страниц давал **1876 МБ canvas-памяти**, 79 МБ base64-превью в сторе и 11.5 с до появления первой страницы; превью рендерилось в 1400 px и клалось в бокс 180×250, а «резкий» тир (scale 2) был по разрешению **меньше** превью.

### Сделано

1. **Превью-тир под размер экрана.** `thumbnail-service.ts`: `GRID_THUMBNAIL_WIDTH_PX` 1400 → 360 (180×2 dpr), `toDataURL('image/png')` → `toBlob('image/jpeg', 0.82)` + object URL, белая подложка перед рендером (у JPEG нет альфы), `MIN_RENDER_SCALE` 1 → 0.2 (иначе 360 px зажимался обратно до 1190).
2. **Новый `src/v6/studio/thumbnail/page-tile-cache.ts` — резкий тир, общий для канваса и редактора.** Рендер идёт под размер на экране: `quantizeTileWidth(180 × viewScale × dpr)` по лестнице ×1.5 (256…1944 px), LRU 30 записей + бюджет 48 Мпикс, pdf-документы LRU 5, эвикция по memory pressure. Канвас-плитка и фон редактора берут один и тот же рендер.
3. **`PageObject.tsx`** переведён на этот модуль: фиксированные scale 2/2.5/3 заменены на тир от зума, локальные кэши удалены. Цикл `drawImage` подтверждал передискретизацию: `1190x1684 -> 177x250`.
4. **`StudioEditWorkspace.tsx`** рисует фон своим тиром (`renderPageTileUrl` на 620×dpr), тайл канваса — только фолбэк до его прихода. Без этой правки уменьшенный тайл уронил бы качество редактора (там страница показывается в 594×840 CSS px). e2e `studio-edit-pixel-diff` (сравнение скриншота) зелёный.
5. **Инкрементальный импорт.** `document-store.ts`: новый экшен `appendPages`; `StudioShell.tsx`: workspace позиционируется по `numPages` (`NewDocumentDraft.pageCount`), первая страница коммитится и кадрируется (`fitToDocuments`) сразу, остальные догоняют батчами по 8 (`PAGE_COMMIT_BATCH_SIZE`) — каждая запись в стор перерисовывает всю сцену. При ошибке VFS-файл удаляется только если ни одна страница не доехала — частично импортированный workspace сохраняется.
6. **Гейт рендера тайлов на время импорта** (`pauseTileRendering`/`resumeTileRendering` в `page-tile-cache.ts`, вызов в `try/finally` вокруг загрузки): иначе резкий тир конкурирует с импортом за главный поток и рендерится на промежуточном зуме.
7. **`PageObject` больше не подписан на `documents`** — раньше любой аппенд перерисовывал все смонтированные страницы; массив читается через `getState()` в drag-хендлерах.
8. **Удалён мёртвый `src/v6/utils/canvas-pool.ts`** (единственный потребитель, `PageObject`; `releaseCanvas` не сбрасывал `width/height`, то есть держал backing store до 17 МБ на канвас).

### Замер A/B (прод-сборка, headless Chromium, стейдж 800×475 DPR 1 — растеризация не доминирует; 1 прогон)

| | 25 стр. | 100 стр. |
|---|---------|----------|
| первая страница на экране | 4.14 → **0.57 с** | 11.11 → **0.67 с** |
| весь импорт (все страницы в сторе) | 5.70 → **3.45 с** | 15.43 → **8.68 с** |
| создано canvas-битмапов за прогон | 461 → 31.5 МБ | 1713 → 107 МБ |
| JS heap после GC | 61 → 17.4 МБ | 256 → 19.6 МБ |
| данные превью | 604 → 45 КБ/стр | то же |

Большой стейдж (1600×950 DPR 2, по 3 прогона, медиана): данные превью 14.7 → 1.1 МБ (25 стр.) и 59 → 4.4 МБ (100 стр.); heap 68.9 → 14.5 и 256.5 → 14.5 МБ; первая страница 4.07 → 0.85 с и 11.49 → 0.70 с. Полный импорт там выглядит медленнее (28 и 80 с), но это артефакт софтверного растеризатора headless: каждая запись в стор перерисовывает сцену 5.6 Мпикс, что на GPU стоит миллисекунды (проверено переключением на стейдж 0.36 Мпикс — см. таблицу выше).

Приёмка: `npm test` 459 pass (5 новых), `npm run build` ок, `npm run audit:workerization:strict` exit 0, e2e smoke/inline-edit/text-save/pixel-diff зелёные (6 passed).

### Открыто / техдолг

- **Первый кадр после импорта кадрируется на одну страницу** (`fitToDocuments` сразу после первой), финальный фит показывает весь документ — то есть в конце импорта вид отъезжает. Осознанно: пользователь видит первую страницу через ~0.6 с вместо 11 с.
- **object URL превью не отзываются.** `thumbnailUrl` живёт в history-checkpoint'ах (`command-manager.ts`, `use-studio-edit-controller.ts`), поэтому агрессивный `revokeObjectURL` ломает undo. Цена: ~4.4 МБ blob-данных на 100-страничный документ (вне JS-heap). Если делать — отзывать только на `clear()` вместе с историей.
- **Конвертеры показывают тайл 360 px** в панели выбора страниц (`StudioConvertWorkspace`), там он растягивается на ~600 px и выглядит мягче. При необходимости — перевести на `page-tile-cache` так же, как редактор.
- **Побочный эффект:** после сохранения правки в стор пишется URL от `preview-service` (`use-studio-edit-controller.ts:675`), а сервис отзывает свои URL при эвикции — плитка может «погаснуть». Было и до этой сессии.
- **Куллинг во время пана по-прежнему заморожен**: `studioViewPosition` пишется только в `onDragEnd` (`StudioShell.tsx`), а `StudioDocument` читает его для видимости (замер: 1000 px движения мыши — значение в сторе не изменилось). Не входило в эту правку.

## Сессия 2026-10-04 — модель «обработка бесплатна, платим за скачивание»

Решение фаундера: **на всех инструментах обработка бесплатна; free-план ограничен 3 скачиваниями в сутки**; Pro снимает лимиты. Это закрывает P0-1 и переопределяет все прежние «Pro-инструменты».

### Сделано

1. **P0-1 закрыт моделью.** `BASIC_ENTITLEMENTS === PRO_ENTITLEMENTS` (11 capability у всех планов), `pdf-editor.featureTier` → `basic`, `BillingService.verifyToken` больше не сужает доступ по списку из токена, пейвол на сертификат редакции удалён вместе с типом `REDACT_CERT_PAYWALL` (эмиттеры, пропсы модалки, ветка в `studio-top-nav`). Memory `business_model.md` переписан.
2. **Пейвол переехал на скачивание.** `daily-file-quota.ts` считает только `downloaded` (3/сутки); `canAcceptDailyFiles`/`recordAcceptedFiles` и все гейты на загрузку файлов удалены из `StudioShell`, `wizard-flow-core`, `ocr-pdf-test-page`; `requestDailyFileAllowance('downloaded', n)` → `requestDailyDownloadAllowance(n)` в 6 точках выхода файла. Легаси-счётчик `processed` в localStorage игнорируется и не съедает лимит.
3. **Убрана стена Auto-TOC (>5 страниц)** — самая строгая стена в продукте, противоречила модели; вместо `Upgrade to Pro to use this feature` показывается `toUserMessage(result)`.
4. **Копирайт приведён в соответствие** (13 файлов): `pricing.astro`, `index.astro`, `faq.astro`, `features.astro`, две compare-страницы, `pdf-tools-without-upload.astro`, `public/llm.txt`, `public/.well-known/llm.txt`, `public/llms.txt`, `public/index-ai.md`, in-app `ux-feedback-overlay`. Формула: «every PDF tool free; free = 3 downloads/day + 3 workspaces; Pro = unlimited downloads and workspaces». «Unlimited pages» как Pro-бенефит убран — страничного лимита у free нет.
5. **Баг `commitDocs`** (`src/v6/components/Studio/store/document-store.ts`): отфильтрованный список пространств вычислялся и выбрасывался, поэтому пустое пространство после перетаскивания страницы оставалось на канвасе. Теперь фильтр возвращается и сохраняется; +3 регресс-теста.
6. **Телеметрия (P1-3)**: дозомаплены `TOOL_RUN_DENIED`, `PAGE_COUNT_CHECK_ERROR`, `UI_PREVIEW_ERROR`, `UI_TOAST_SHOWN` (только `level: error`), `REDACT_VERIFY_RUN/_FAIL`, `REDACT_CERT_DOWNLOAD`; в `posthog-sink.ts` зафиксирован список осознанно немапленных типов (в т.ч. `UI_UPSELL_CTA_CLICKED` — дубль `paywall_cta_clicked` из `monetization-telemetry`).
7. **Техдолг**: мёртвые ветки `applyToSelection` и `requestTextLayerSpansFallback` удалены (вместе с тестом-заглушкой); загруженный pdf-lib документ кэшируется в воркере по `fileId` (2 записи / 32 МБ) — снят повторный парс xref на каждый показ страницы; сообщение о редакции больше не называет `skip` провалом («Redaction applied · Text extract not applicable» вместо «not fully verified»).
8. **Стражи модели**: `src/app/platform/tool-access-is-free.test.ts` (падает, если у плагина появится `featureTier:'pro'` или entitlement вне free-набора), `store/document-store.test.ts`, `studio-paywall.test.ts` (3 скачивания free → 4-е платит; Pro не считается).
9. **P1-2 AcroForm на `/Rotate` — сделано.** `resolveWidgetPlacement()` в `page-rotation.ts` считает `x/y/width/height/rotate` так, чтобы напечатанный `/Rect` совпал с нарисованным прямоугольником, а `/MK /R` — с углом страницы; все 5 вызовов `addToPage` в `processFormFieldElement` используют его (text/multiline/checkbox/radio/dropdown). Способ выбран вместо ручного `/AP`-потока: pdf-lib сам умеет `/MK /R` (его провайдеры appearance вызывают `rotateInPlace`/`adjustDimsForRotation`), но ожидает уже повёрнутый прямоугольник — отсюда пре-компенсация. Тесты: `resolveWidgetPlacement swaps the box axes…` + 3 кейса `/Rotate 90|180|270` (Rect == toUserRect, `/MK /R` == углу, fit-scale == 1, AABB appearance == нарисованному боксу, advance горизонтален, глифы вверх) + проверка checkbox/dropdown. Mutation-check: с откатом правки все 3 падают.
10. **P1-1 шрифты — арабский и иврит теперь настоящий текст, CJK осознанно остаётся растром.** Ассеты `scripts/assets/studio-fonts/noto-sans-{arabic,hebrew}-400.woff` (79 084 и 8 952 Б, OFL, из `@fontsource`, копируются `copy-studio-fonts.mjs` — работает без сети), 2 новых face в `studio-text-edit-applier.ts` + `containsHebrew()`. Найдено и обойдено: fontkit из pdf-lib 1.17.1 разлагает арабские точки через `ccmp` и пишет марки без Unicode-маппинга (`مرحب\u0002ا`, рендер ломается) — лечится `embedFont(bytes, { subset: true, features: { ccmp: false } })`. **CJK не добавлен по цифрам:** полные Noto Sans JP/SC/KR = 9,59 / 17,77 / 10,41 МБ, а 125 сабсетов `@fontsource/noto-sans-jp` = 5,04 МБ — всё выше лимита ~5 МБ, поэтому иероглифы остаются растеризованными (тест `characters no shipped font can render are rasterised…` зелёный). Цена: JS +6,8 КБ (+0,07 %), статика `dist/app/fonts` +88 КБ, байтов шрифтов в JS нет. Тесты: `arabic/hebrew text is embedded as text and survives extraction` (mutation-check падает без новых face).
11. **Форм-поля с не-WinAnsi значением больше не роняют сохранение.** pdf-lib при `save()` пересобирает appearance всех «грязных» полей **шрифтом по умолчанию (Helvetica, только WinAnsi)** и бросает `WinAnsi cannot encode "П"` — исключение было вне всех try/catch, то есть одно кириллическое значение в поле убивало весь экспорт. Теперь appearance генерируется **после** `setText` (который помечает поле грязным) шрифтом, покрывающим значение (`ensureFormAppearanceFont(value)` + `pickCoveringFont` по уже загруженному `fontCache`), поле остаётся clean и save-time проход его не трогает; плюс страховка `saveWithoutLosingTheDocument()` — при любом падении `save()` документ сохраняется как `save({ updateFieldAppearances: false })`, а причина попадает в `formFieldErrors`. Тесты: `a form field with a Cyrillic value exports with a font that can encode it` (до фикса падал), `a form value no shipped face can encode still exports the document` (CJK: соседняя правка не теряется).

12. **P0-2 e2e — сделано (15 passed / 0 failed / 0 skipped).** `playwright.config.ts`: `webServer.timeout` 180 с был меньше сборки `build:all` (~4–5 мин) — прогон умирал до первого теста; теперь 600 с + `reuseExistingServer: !CI`. `test:e2e:studio-edit` = 11 файлов (было 8, из них 4 в `describe.skip`) + `--reporter=line`; `memory-leak` выведен из быстрого гейта в общий `npm run test:e2e`. Новый общий хелпер `e2e/studio-edit-helpers.ts` (upload → selectFirstPage → openEditTool → clickTextLine по bbox подсветки → fillInlineEditor → saveEdits → waitForSavedFileId → чтение VFS → Node-извлечение текста → `enableStudioTestApi`). Ключевое из разведки: кнопки `Edit` не существует (в рейле `Text`/`Whiteout`/… — кнопки, а `EDIT` — заголовок секции), оверлей `.studio-edit-shell` не меняет URL, подсветка `.studio-edit-text-highlight` с `pointer-events: none` — кликать надо `mouse.click()` по bbox, а прод-сборка не создаёт `__LOCALPDF_V6_TEST_API` без `window.__PLAYWRIGHT_TEST__ = true` через `addInitScript`. В наборе есть оба требуемых кейса: `saves a Cyrillic edit and extracts it back from the result` и `whiteout next to a text edit leaves no extractable original text` (`studio-edit-text-save.spec.ts`).
13. **Общий инflate для PDF-потоков (`src/services/pdf/inflate-deflate.ts`).** `DecompressionStream` — это `TransformStream`: ожидание `writer.write()/close()` до вычитывания `readable` дедлочится в Chromium (в Node вычитывается само, поэтому баг был невидим в тестах). Один и тот же дедлок жил в двух местах: в декодере content stream (ломал редакцию) и в `pdf-text-extractor.ts::inflateIfNeeded` (ломал OCR-путь «в PDF уже есть текст» — окно 180 мс). Теперь общий хелпер с конкурентными чтением/записью, выбором формата по zlib-заголовку 0x78 и таймаутом 3 с; оба места используют его. Тесты: `inflate-deflate.test.ts` (zlib, raw deflate, не-deflate → null, обрезанный поток → null за 200 мс), плюс `pdf-content-stream-decode.test.ts` и OCR/applier-наборы зелёные.

### Осталось / решения

- **РЕГРЕССИЯ (найдена e2e-агентом, не исправлялась): сохранение правки на все выбранные страницы потеряно.** `applyChanges` в `use-studio-edit-controller.ts` отправляет `APPLY_STUDIO_TEXT_EDITS` только для `[preview]`; фича из коммита `2648828` («save to all selected pages») исчезла в рефакторе `1ebb634`, i18n-строка `saveSelection` мертва. Поэтому `studio-edit-batch-save.spec.ts` и `studio-edit-telemetry-actions.spec.ts` фиксируют текущий контракт (сохраняется только редактируемая страница, `scope: 'single'`, `pagesTotal: 1`), а строгие ожидания сохранены комментариями в этих файлах — когда фичу вернут, тесты надо вернуть к строгой версии. Восстановление — продуктовое решение (в текущей модели batch-save упирается в суточный лимит скачиваний, но сама фича не про деньги).
- **P0-2 остаток (мелочи, найденные при переписывании спек):** мёртвый UI-код `DraggableFloatingMenu` + `studio-floating-*` testid (не рендерится), мёртвая i18n `saveSelection`; на локальной статике `dist` в консоль летят 404 от Vercel-аналитики (`/ingest/static/array.js`, `/_vercel/insights/script.js`) — безвредно.
- **`npm run test:e2e` целиком не прогонялся** (вне studio-edit остаются smoke/page-count/worker-recovery/fallback-budget, часть из них была в `skip` до этой сессии). Приёмка покрывает studio-edit-набор.
- **RTL bidi не делали** (осознанно, вне задачи шрифтов): одиночные арабские слова/фразы рендерятся и извлекаются верно, но цифры в арабской строке извлекаются в обратном порядке (`١٢٣` → `٣٢١`), смешанные LTR/RTL строки не реордерятся.
- **`plugins/pdf-editor` (легаси) — приведён в порядок, но UI недостижим (проверено заново).** `/app/pdf-editor` не рендерит плагин: `canRunStandalone()` в `shared/standalone-tools.ts` содержит только `word-to-pdf`/`excel-to-pdf`, поэтому `WizardShell` (`requiresStudioFlow`) показывает экран «Studio-first» с кнопкой Go to Studio — это осознанный дизайн из P2, а не поломка. Значит, логика плагина — защита в глубину, а не живой путь; варианты на будущее: удалить целиком (≈30 минут: роут, wizard-ветки, sidebar, категории, e2e-спек) **или** превратить тупик в правильный редирект — сопоставить `pdf-editor` → `/studio?tool=text&upload=1` (наследник этого экрана — текстовый инструмент канваса), тогда вместо «Studio-first» пользователь сразу попадает в редактор. Что уже сделано: логика прогоняет payload через общий `normalizeAndValidateStudioEditRequest` (кап 2000 элементов и per-field проверки вместо собственного нормализатора), а при нарисованном пользователем покрове запускает `verifyRedactedPdf` и **падает с внятной ошибкой**, если текст под покровом остался извлекаемым. README переписан под фактическое поведение и предупреждает о недостижимости. Тесты: 4 в `logic/index.test.ts` (включая кап и правило «skip ≠ fail»).
- **Декодер content stream (найдено e2e-агентом в браузере).** `getPdfCore()` не работал никогда: `pdf-lib/es/core/index.js` не имеет default-экспорта (`decodePDFRawStream` — именованный), а в Node этот импорт вообще падает (`ERR_MODULE_NOT_FOUND`, внутренние импорты без расширений); вдобавок `Promise.race` с 300 мс мемоизировал «недоступно» на всю жизнь воркера, ветка `getUnencodedContents` возвращала сжатые байты без проверки, а `DecompressionStream` в Chromium дедлочится, если ждать `writer.write()` до вычитывания `readable`. Следствие в проде: whiteout не стирал текст, правка оставляла призрак оригинала — при зелёных тестах в Node. Исправлено, тесты `pdf-content-stream-decode.test.ts`.
- **Дублирование шрифтовой логики — осознанно НЕ унифицировано.** `word-to-pdf`/`excel-to-pdf` определяют покрытие шириной текста (`canMeasureTextWithFont`), studio — по glyph id (`0000` = `.notdef`). Сведение к одному механизму означало бы переписать два работающих конвертера ради косметики; правило: конвертеры не трогаем, пока нет бага покрытия.
- **Пагинационные стены-заглушки.** `maxPagesPerDocument` = `Infinity`, поэтому 7 веток с триггером `page_limit_25` и `freePageLimitMessage()` недостижимы. Оставлены как записанный тумблер («включается тремя строками»); если лимит включать не будут — удалить вместе с копирайтом.
- **Остались две preview-стены на обработку/выдачу (решение фаундера, 1 строка каждая).** (1) **OCR на free** обрабатывает только первые 3 страницы (`MAX_TRIAL_OCR_PAGES` в `use-studio-convert-controller.ts`), документ >3 страниц не скачивается — размытый превью + апселл; это записанная фича Level 1 и единственная стена, реально режущая обработку (обоснование — тяжёлый воркер). (2) **extract-images на free** обрабатывает всё, но в списке результатов открыта только первая картинка (`isFreeExtract` в `StudioConvertWorkspace.tsx`). Обе снимаются одной строкой; после снятия суточный лимит скачиваний остаётся единственной стеной. Пока оставлены осознанно.

## Правка текста: корректная замена на реальных PDF (2026-10-03)

Аудит «проверь» по инструменту редактирования текста (canvas `text` + плагин `pdf-editor`) нашёл 3 критические и 2 высокие проблемы; критичные исправлены здесь, обе с приёмочными тестами.

| # | Задача | Статус | Что сделано |
|---|--------|--------|-------------|
| 1 | Новый текстовый бокс уничтожал ближайшую строку PDF | [x] | `applyTrueReplaceToTextElements` не различал «правку существующей строки» и «новый overlay-бокс»: элемент без `originalRect` уходил в true-replace, стирал ближайший `Tj` и не рисовался сам (проверено запуском: `applied=true`, строка `OLD TOKEN ONE` исчезала; пустой бокс — тоже). Теперь элементы без `originalRect` в патч не попадают, пустые боксы отбрасываются на входе applier'а. Тесты: `a new overlay box never patches (and never destroys) an existing run`, `an empty new overlay box leaves the document untouched` |
| 2 | Парсер PDF обрывался на первом `<<` | [x] | `readNextToken` возвращал null на `<<` (словарь marked content `/P <</MCID 0 >>BDC`), из-за чего парсинг потока прекращался: у демо-файла продукта 507 `Tj` → 0 операторов, True Replace не запускался, старый текст оставался извлекаемым под белой заливкой. Добавлены пропуск сбалансированных словарей, обработка одиночного `>` и защита от нулевых токенов. Тесты: `skips marked-content dictionaries instead of aborting`, `tagged content streams are patched instead of left as ghost text`. Скан 22 фикстур: мёртвых потоков 0 (было 2) |
| 3 | Координаты текста игнорировали CTM | [x] | Парсер не учитывал `q/Q/cm`, поэтому в PDF со масштабирующей матрицей (демо-файл: `3.125 0 0 3.125 … cm`) `Tm` не сопоставлялся со страницей и матчинг давал `AMBIGUOUS_TEXT_OPERATORS`. Теперь ведутся текстовая матрица и CTM (конвенция как в pdf.js), координаты отдаются в device space. Тесты: `applies the CTM to text positions`, `advances Td inside a flipped text matrix` |
| 4 | Определение шрифта и кегля источника | [x] | Новый `src/services/pdf/text-edit/source-font.ts`: по имени ресурса из `Tf` резолвит словарь шрифта → `BaseFont`/`Subtype`/`Encoding`; `simpleLatin` = Type1/TrueType + WinAnsi/Standard/MacRoman без `/Differences`. `resolveTypographyFromElement(element, baseFont)` берёт реальное PostScript-имя, если элемент совпадает с тем, что дали хинты (то есть пользователь ничего не выбирал), и уважает ручной выбор. Кегль: `estimateInlineFontSizePt` больше не зажимает 8..96 pt (сноска 6 pt и заголовок 120 pt сохраняли размер), `resolveRequestedFontSizeFromElement` сообщает, менял ли пользователь размер |
| 5 | Корректная замена: несовместимый шрифт и смена начертания | [x] | Патч литерала возможен только для simple Latin: для Type0/Identity-H и Type3 возвращается `SOURCE_FONT_COMPOSITE`, для смены family/weight/style — `SOURCE_FONT_STYLE_MISMATCH`; в обоих случаях найденный run отдаётся как anchor редакции, поэтому оригинал стирается, а текст рисуется overlay'ем. Изменённый кегль пишется в поток (`/F1 30 Tf (…) Tj`). Тест на демо-файле: старая строка не извлекается, новая на месте |
| — | Приёмка | [x] | `npm test` 422 pass / 0 fail (было 350, +72 новых), `npm run build` (tsc + vite), `npm run audit:workerization:strict` exit 0 |

| 6 | Кириллица сохранялась невидимой | [x] | Три причины сразу: (1) `getPreferredFontCandidates` ставил первым `noto-sans-latin-ext` — подмножество без кириллицы **и без ASCII**; (2) `hasMissingGlyphs` был no-op (`.notdef` = 600/1000 em → 7.2 pt против порога 0.1) и смотрел только первый нелатинский символ, а `pdf-lib encodeText` для встроенных шрифтов не бросает исключение и молча пишет glyph 0; (3) Roboto (единственный полный шрифт) грузился по корневому `/fonts/...`, тогда как база `/app` → 404. Теперь покрытие проверяется по glyph id (`countMissingGlyphs`/`pickCoveringFont` в `src/services/pdf/text-edit/glyph-coverage.ts`: `0000` = `.notdef`), полный Roboto идёт первым для не-Latin1, путь строится через `resolvePublicAssetUrl` (BASE_URL). Замер: `Итого 100 USD` → 13 глифов, **0 notdef** (было 11 из 13); без встроенных шрифтов — транслит `????? 100 USD` без пустых глифов. В собранном бандле проверил: `Kt={BASE_URL:"/app/"}` и `dist/app/fonts/Roboto-Regular.ttf` на месте |
| 7 | Fallback на транслит рисовал `.notdef` | [x] | Поймано собственным тестом: ветка транслитерации брала `noto-sans-latin-ext`/Roboto без проверки покрытия, а `?` нет даже в latin-ext → строка из 6 пустых глифов. Теперь заменённый текст проходит тот же `pickCoveringFont` |

| 8 | User-whiteout молча выбрасывался на странице с правкой текста | [x] | `processEditElement` пропускал любой прямоугольник, похожий на whiteout, если на странице сработал хоть один true-replace — вместе с заливкой пропадала и редакция. Замер запуском: `SECRET ACCOUNT 12345` оставался извлекаемым (`extractable=true`), тогда как без правки текста на той же странице редакция срабатывала. Связь `_bg` → текстовый бокс теперь берётся из id (`collectLinkedBackgroundOwners` в `src/services/pdf/text-edit/cover-rect.ts`), пропускается только companion-подложка того элемента, чей run реально пропатчен |
| 9 | Закрытие цветом кроме белого не редактировало | [x] | `isAutoWhiteoutRect` требовал именно `#ffffff`, поэтому чёрный (или любой выбранный в панели) бокс был только картинкой: текст под ним оставался в потоке. Новый `isCoverRect` = непрозрачная заливка без обводки, любого цвета; контурные фигуры (прозрачная заливка + обводка) редакцией не считаются и текст под собой не удаляют |
| 10 | Верификация редакции не запускалась при правке текста | [x] | `shouldRunRedactVerify` возвращал false при любом текстовом элементе (защита от ложного «fail» на linked-подложке), из-за чего реальный whiteout рядом с правкой не проверялся вообще — ни сертификата, ни предупреждения. Теперь запуск определяется наличием cover'а, нарисованного пользователем; замер: «правка + whiteout» проходит все 4 проверки и получает сертификат, а «правка + только linked-подложка» по-прежнему не проверяется (иначе text_extract ложно падал) |

| 11 | Повёрнутые страницы (`/Rotate` 90/180/270) | [x] | Экстрактор отдавал **позицию в экранных координатах pdf.js, а размеры — в потоковых** (pdf.js не поворачивает `item.width/height`), поэтому на повёрнутой странице рамка строки получалась поперёк текста; applier при этом считал все ratio от MediaBox и рисовал без поворота. Следствия: whiteout не находил run под собой, overlay уезжал, редакция либо не срабатывала, либо вычищала всю страницу, текст читался боком. Сделано: `page-rotation.ts` (маппинг измерен по viewport-матрицам pdf.js: `0°→dx=x,dy=H−y`, `90°→dx=y,dy=x`, `180°→dx=W−x,dy=y`, `270°→dx=H−y,dy=W−x`), все ratio в applier'е переводятся из экранных в потоковые, отрисовка идёт с `rotate = угол страницы`, экстрактор строит экранную рамку строки по углам run'а. Замер на реалистичном скане (`/Rotate 90/270`, контент нарисован повёрнутым): рамка строки wide+short, whiteout убирает только закрытую строку, правка существующей строки патчится на месте и попадает в запрошенные координаты (0.505 → 0.505), baseline на экране 0° (читается горизонтально). Эмуляция старого поведения: секрет оставался извлекаемым, overlay не находился вообще |

| 12 | Пословная (посегментная) отрисовка разными шрифтами | [x] | Последняя причина потери текста: подмножества Google кроют разные диапазоны (`cyrillic` без цифр и ASCII, `latin-ext` без ASCII вовсе), поэтому «Итого 100 USD» либо рисовалось полупустым, либо транслитерировалось целиком. Добавлен `segmented-text.ts` (`planTextSegments`: план по графемам, шрифт не переключается без нужды, непокрытое отдаётся как `font: null`), applier планирует текст и рисует run за runом, мера и перо согласованы. Замер: без Roboto `Итого 100 USD` рисуется двумя run'ами, **0 `.notdef`**, обе части извлекаются; эмуляция старого поведения роняет тест |
| 13 | Шрифты Studio грузились только внутри Vite-сборки | [x] | Noto-подмножества подтягивались через `import('...?url')` — в node-тестах они молча отсутствовали (весь шрифтовой путь был непроверяем), а URL зависел от хеша ассетов. Теперь `scripts/copy-studio-fonts.mjs` кладёт 5 подмножеств в `public/fonts/`, applier грузит их через тот же base-path, что и Roboto; `pretest`/`prebuild`/`predev` копируют файлы, сами woff'ы в .gitignore. Попутно добавлены **греческий и девангари** (раньше эти family-id в UI были без шрифта — «Ελληνικά»/«हिन्दी» уходили в `?`). Проверено в собранном бандле: 5 файлов в `dist/app/fonts/` и те же имена в воркер-чанке |

| 14 | Телеметрия правки текста не наблюдалась | [x] | Две причины: (1) события `STUDIO_EDIT_TOOL_SELECTED`, `_ZOOM_CHANGED`, `_FLOATING_MENU_ACTION`, `_GUARDRAIL` трекались, но в PostHog **не отправлялись** — в sink было 13 case'ов на ~50 объявленных типов; (2) вход/ввод/коммит текста не трекались вообще. Добавлены `STUDIO_TEXT_EDIT_STARTED` / `_COMMITTED` (сессии считаются по переходам `textEditor` в контроллере, включая переход строка→строка) и маппинг 6 событий в sink. Приватность: наружу уходят только форма и длины (`chars_before/after/delta`, `lines`, `multiline`), сам текст не покидает браузер — закреплено тестом, который сканирует сериализованные проперти |
| 15 | Цвет источника при правке строки | [x] | Палитра канвы в PDF не попадала: in-place патч меняет только литерал, `rg` оставался исходным, а слепое применение выбранного цвета перекрашивало бы цветные заголовки в чёрный (дефолт панели). Теперь `colorUserSet` (contract + валидация + панель помечает только реальный выбор пользователя) заставляет applier писать `rg` перед литералом и возвращать исходный цвет после — замер: `/1 0 0 rg (COLOUR NEW) Tj … 0 0 0 rg`; без флага поток остаётся с единственным `0 0 0 rg` |
| 16 | Двойной `pushHistory` ломал историю | [x] | `history` и `historyIndex` были двумя `useState`: два push'а в одном тике срезали по одному и тому же устаревшему курсору — первая запись терялась, курсор уходил за конец, первый Undo был no-op. Логика вынесена в `store/edit-history-stack.ts` (одно состояние, `push/undo/redo/can*`), контроллер использует её. Тест воспроизводит регресс: два push'а → обе записи достижимы, redo возможен |
| 17 | Захардкоженный `plan:'pro'` у Protect | [x] | `STUDIO_TOOL_CONTEXT` с полным набором entitlements уходил в `runner.execute('protect-pdf')`, поэтому проверка прав всегда проходила и Pro-функция шифрования доставалась бесплатно (в `BASIC_ENTITLEMENTS` только merge/split/compress). Теперь передаётся `runtime.billing.getContext()`, отказ показывается человеческим текстом (`ui.proRequired`), а upsell-оверлей публикует сам runner. Тест: базовый контекст → `TOOL_ACCESS_DENIED/ENTITLEMENT_REQUIRED`, pro без нужного entitlement → тоже отказ |
| 18 | CJK/арабский уходили в `?????` | [x] | Шрифтов для этих письменностей в репозитории нет (пакеты не установлены, лицензии на системные шрифты не позволяют их шиппить), но браузер умеет их рисовать системными. Добавлен `text-raster.ts`: непокрытые run'ы рисуются на canvas (OffscreenCanvas) и встраиваются как PNG — тот же приём, что в word-to-pdf. В node canvas нет → работает прежний честный транслит (тест на оба пути). Цена: такой текст видим, но не ищется (как и в word-to-pdf) |
| 19 | Мёртвый `StudioInPlaceEditor` | [x] | Компонент (242 строки) всегда возвращал null: `activeEditPageId` нигде не выставлялся в непустое значение. Удалён вместе с полем стора, его пробросом в снапшот/историю и тестовыми фикстурами; инлайн-редактор в `StudioPageEditor` остаётся рабочим путём |
| — | Скрытая дыра в типах | [x] | Добавление модуля с canvas вскрыло латентную ошибку типизации в `preview-service.ts` и `pdf-rasterizer.ts`: на union `OffscreenCanvas \| HTMLCanvasElement` вызов `getContext('2d')` резолвился в общий overload `RenderingContext`, который pdf.js не принимает. Проставлена явная аннотация контекста (только типы, рантайм не менялся) |

Остаток по этому блоку перенесён в раздел «Следующая сессия» в начале файла.

## Деньги: первая lifetime-продажа и три невидимых потока (2026-09-30)

Факт продажи (LS API): order 9614552 / №2850867, 30.09 14:46:43 UTC, product 1371816 «LocalPDF Pro», variant 2143549, **$19.00 + $2.47 HST = $21.47**, покупатель Tarana Steinke `tarana@bbtherapy.ca` (CA), live mode. Комиссия LS `app_fee` $1.91 → net **$17.09**. Лицензия `850B857C-…` выдана 14:46:45, activation_limit 3. Путь: /pricing 14:44 → чекаут 14:44:18 → оплата 14:46:43 → /app 14:47:38 (инструменты, save 14:50). Ключ прогнан через прод `POST /api/billing/restore` → `{success:true, tier:'pro_lifetime'}`, 12 entitlements.

| # | Задача | Статус | Что сделано |
|---|--------|--------|-------------|
| 1 | Продажа не попала в PostHog | [x] | Причина: прод до 16:09:48 UTC 30.09 крутил сборку без маппинга lifetime (фикс `ea22f53` от 24.09 19:30); вебхук отвечал `200 {ignored:true, reason:'unmapped_product'}`, LS считал доставку успешной и не ретраил. Проверено живым подписанным вебхуком: сейчас отдаёт `tier: pro_lifetime`. Событие дозалито бэкфиллом (`source: backfill_manual`, `backfilled: true`, реальный timestamp 14:46:45, distinct_id сессии покупателя) |
| 2 | Продления подписки не попадали в аналитику | [x] | `subscription_payment_success` приходит как объект инвойса: нет `product_id`/`variant_id`/`first_order_item`, только `subscription_id` → `mapProductVariantToTier('','')` → null → `ignored:true`. Добавлена ветка `resolveRenewalTier()` (LS `/v1/subscriptions/{id}`, фолбэк-тир `pro_subscription`) + 2 теста на инвойс-фикстуру. Дозалито 5 продлений ($23.67). Выручка за всё время: $17.88 (первые monthly) + $23.67 (продления) + $21.47 (lifetime) = **$63.02 gross** против $36.88, которые считались в плане |
| 3 | Активация лицензий в LS не работала by design | [x] | Приложение никогда не вызывало `/v1/licenses/activate` (только `validate`), поэтому у всех ключей было `inactive` и 0 из 3 девайсов — включая живого подписчика с июня. Теперь `restore` активирует устройство (`instance_name` = «LocalPDF · Chrome on macOS · <device id>»), матчит существующий инстанс по имени (повторная активация не тратит слот), отдаёт 409 `activation_limit_reached` при 3/3, кладёт `ins`/`lki` в JWT; `refresh` их переносит; новые `api/billing/devices.ts` (список) и `api/billing/deactivate.ts` (освобождение слота) + кнопка Devices у Pro в навбаре |
| — | Приёмка | [x] | `npm test` 346 pass / 0 fail, `npm run build` (tsc + vite), `npm run audit:workerization:strict` exit 0, `npm run billing:preflight` (1 warning про overlap product ids 917519 — ожидаемый) |
| 4 | Диагностические события в PostHog | [x] | PostHog **не удаляет отдельные события** (открытый feature request с 2023). Удалены person-профили `diag:webhook-mapping-test` и два `diag:probe-*` через `DELETE /persons/{id}/?delete_events=true` (202; persons уже нет, строки событий ClickHouse дочищает асинхронно). Навсегда закрыто в коде: вебхук распознаёт диагностический payload (`custom_data.diagnostic` или id `diag-*`), по-прежнему маппит tier для смоук-теста, но в PostHog не пишет (тест есть). Создан сохранённый инсайт «Revenue — monthly (excl. diagnostics)» с фильтром `order_id NOT LIKE 'diag%'`; текущая сумма по нему — **$63.02** |

| 7 | Платформенное правило, которое нельзя нарушать | [x] | **В `api/` нельзя импортировать ни один файл** — ни соседний `api/*.ts`, ни `src/`, ни `server/`: Vercel кладёт в бандл функции только её собственный файл (проверено диагностическим роутом: `ERR_MODULE_NOT_FOUND ... imported from /var/task/api/billing/diag.js`, Node 24 ESM, `.js`-файлы функций). Каждая функция обязана быть самодостаточной: только `node:*` и `node_modules`. Плюс два платформенных факта: Hobby разрешает 12 функций на деплой, а Cloudflare перед Vercel подменяет тело любого 5xx своей страницей `error code: 502` — бизнес-ошибки отдаём 4xx (409) |
| 8 | Проверено в проде после замены `LEMON_SQUEEZY_API_KEY` (2026-09-30, вечер) | [x] | Активация: LS показывает девайс (`LocalPDF · rerun check`, 1/3). Список в приложении: `200 {devices:[…], limit:3, usage:1}` (до замены ключа было `409 upstream:{401,401}`). Повторная активация тем же именем девайса: тот же `instanceId`, `devicesUsed` не вырос — слот не сгорел. Деактивация через `/api/billing/devices {action:'deactivate'}`: `success, wasCurrentDevice:true, usage:0`, LS вернулся к `inactive 0/3` (тестовые инстансы убраны). Вебхук: диагностическое событие маппится и не пишется; продление теперь резолвит вариант (`tier: pro_monthly`, до ключа — фолбэк `pro_subscription`). Клиентский бандл в проде содержит `billing/devices` |
| 6 | Прод-функции не видят соседние файлы `api/` | [x] | Диагностический роут в проде вернул: `ERR_MODULE_NOT_FOUND: Cannot find module '/var/task/api/billing/restore' imported from /var/task/api/billing/diag.js`, Node **v24.21.0**, ESM. То есть Vercel кладёт в бандл функции только её собственный файл, а импорт соседнего `api/*.ts` компилируется и падает в рантайме с `FUNCTION_INVOCATION_FAILED`. Следствия, которые это чинит: (1) `api/billing/refresh.ts` импортировал `./restore` → **обновление подписки по токену не работало в проде никогда** (клиент при неудачном refresh удаляет токен и падает в Free); (2) `api/keys/list.ts` импортировал `src/core/api/api-key-manager` → `/api/keys/list` тоже всегда 500 (им пользуется `cli/`). Сделано: refresh-ветка переехала внутрь `restore.ts` (роут `/api/billing/refresh` оставлен rewrite'ом в `vercel.json` + клиент ходит в `/api/billing/restore`), `keys/list.ts` инлайнит Upstash-доступ, `devices.ts` самодостаточен и обслуживает list+deactivate через `action`. В `api/` больше нет ни одного относительного импорта: 8 функций, все самодостаточные |
| 5 | Деплой не проходил: Vercel Hobby — лимит 12 функций | [x] | Ошибка: «No more than 12 Serverless Functions can be added to a Deployment on the Hobby plan». В `api/` было ровно 12 файлов (впритык), мои 4 новых дали 16. Разгрузка: тесты API переехали из `api/**` в `test/api/**` (−4; заодно тестовый код больше не деплоится публичными эндпоинтами), общий серверный хелпер убран в `api/_lib/device-auth.ts` (подчёркивание Vercel игнорирует, худший случай — 1 функция), удалён мёртвый `api/hello.ts` (ссылок в коде нет, только в сгенерированных `graphify-out`). Стало 10 функций + `_lib`: `api/billing/{restore,refresh,webhook,devices,deactivate}.ts`, `api/download-proxy.ts`, `api/keys/{create,list,validate}.ts`, `api/process.ts`. Тестовый глоб в `package.json` теперь `test/**/*.test.ts` |

Не сделано и риски:
- **Деплой не выполнялся** — изменения в рабочем дереве. Пока не задеплоено, активации в LS не появятся, а `billing_device_*` события не полетят.
- Уже выданные JWT не несут `ins`: устройство подписчика и покупателя lifetime в LS не зарегистрировано, пока они не нажмут Activate заново (слот при этом не сгорит — сработает матч по имени устройства).
- Настоящего отзыва доступа при деактивации нет: lifetime-JWT живёт 10 лет, поэтому освобождение слота не выбивает устройство из Pro до истечения токена.
- `featureTier: 'pro'` стоит только у `pdf-editor`; protect/unlock/convert/ocr помечены `basic` — за $19 гейтится почти ничего.

## P0 — гигиена (sales-plan §3) — выполнено 2026-09-25

| # | Задача | Статус | Что сделано |
|---|--------|--------|-------------|
| 0 | Зафиксировать план | [x] | `.agent/sales-plan-2026-09-25.md` + 3 файла geo-baseline теперь в git (aa2c0c6) — раньше жили вне истории |
| 1 | «25 pages» vs `maxPagesPerDocument: Infinity` | [x] | Решение: лимит **не** включаем до гейтов A/B (он добавил бы трение в окно замера активации, гейт B). Убрано обещание: 9 строк на сайте и в AI-файлах; в коде текст пейвола считает `freePageLimitMessage()` в `plan-limits.ts` (9 вызовов, 5 файлов), поэтому при включении лимита текст пересчитается сам. Приёмка: `grep -r "25 pages" website/src src` пуст |
| 2 | LS monthly variant `1442622` | [~] | Код чист — UI и ссылок нет. Вариант всё ещё `published`; у LemonSqueezy API нет метода обновления варианта (только object/retrieve/list) → только дашборд. Данные: 4 из 10 `checkout_opened` за 30 дней — `variant=monthly` |
| 3 | `download-moment-upsell` | [x] | Модуль удалён, 5 точек подключения (studio-top-nav, result-stage, `AutoTocStudioPanel`, `StudioConvertWorkspace`, v6 `WizardShell`) скачивают напрямую. 78% всех пейвол-показов и 0 покупок за всю жизнь больше не искажают сигнал |
| 4 | `demoContext {plan:'pro'}` | [x] | `ocr-pdf-test-page.tsx` использует `runtime.billing.getContext()` — free-пользователь видит реальный пейвол |
| 5 | Мёртвый код | [x] | Удалены `monthlyQuota` и `usageThisMonthByTool` (contracts, `unified-tool-runner`, `split-pdf/definition.ts`), а также вся папка `src/app/react/wizard/` (шелл + 3 stage-файла — ноль импортов, продублированы в `v6/components/Wizard/`) |
| — | Приёмка | [x] | `npm test`, `npm run build`, `npm run audit:workerization:strict`, `npm run billing:preflight` |
| — | Гигиена репо | [x] | `.gitignore`: `.cursor/`, `.cursorrules`, `.hermes/`, `.mimocode/`, `test/fixtures/pdfs/debug/` |

## Ждёт фаундера или данных

- [ ] **Дашборд LemonSqueezy:** выключить месячный вариант `1442622` (P0-2, кода не требует)
- [x] **Deploy + первая покупка $19:** состоялась 30.09 — order 9614552, lifetime, $21.47 gross / $17.09 net; restore по реальному ключу покупателя проверен в проде (`tier: pro_lifetime`). Раньше здесь стояло «lifetime — 0»
- [ ] **Гейт по lifetime:** 7 дней после запуска — 2 открытия чекаута, 0 покупок; за 30 дней lifetime 2 / yearly 4 / monthly 4. Свежие 7 дней: `paywall_shown` 116 → `paywall_cta_clicked` 1 → `checkout_opened` 2. Узкое место — клик по CTA (0.86%), не чекаут → следующий шаг P1 (видимость ядра), а не правки пейвола
- [ ] LLM probe retest web-enabled (Q1/Q3/TECH) — после деплоя
- [ ] OCR UX: оценки времени и чанки уже в коде (ebc40fa), но за 14 дней всё ещё 3 × `Worker timeout exceeded` + 1 × `Setting up fake worker failed`
- [ ] Share: ciphertext уходит на `tmpfiles.org` (~1 час жизни файла), а главная держит «0 bytes uploaded» — уточнить формулировку и решить про свой storage
- [ ] Protect/Compress на зашифрованном PDF: сообщение уже человеческое (raw pdf-lib убран), но за 14 дней 3+3 события — нет пути «Unlock → Protect» в один клик

## P1 — видимость ядра (sales-plan §3) — выполнено 2026-09-25

| # | Задача | Статус | Что сделано |
|---|--------|--------|-------------|
| 1 | Кнопка Merge | [x] | Новая секция PAGES в рейле: Merge / Split / Delete. Merge переносит выбранные страницы (или всё активное пространство) в другое; при >1 соседе показывает список пространств |
| 2 | Drop-таргет | [x] | При перетаскивании страницы на другое пространство появляется подсказка «Release to merge into <имя>» (`PageObject.tsx`), hit-test вынесен в `findDocumentUnderPointer()` |
| 3 | Split | [x] | Выбранные страницы (или всё пространство) выносятся в новое пространство рядом с исходным, вьюпорт подстраивается |
| 4 | Delete | [x] | `Delete`/`Backspace` в canvas-шелле + кнопка Delete в рейле |
| 5 | События | [x] | `studio_merge_completed` (method `button`/`drag`), `studio_split_completed`, `studio_delete_pages` — контракт + `posthog-sink.ts` + тесты (`studio-page-ops.test.ts`, `posthog-sink.test.ts`). Попутно починен пропущенный маппинг `STUDIO_EMPTY_STATE_CTA` → `studio_empty_state_cta` (событие трекалось с Level 1, но в PostHog не уходило) |
| 6 | Копирайт пустого состояния | [x] | На `pointer: coarse` вместо «⌘O / drag & drop» — «Select pages, then use Merge, Split or Delete in the toolbar»; на десктопе добавлена подсказка про перенос страниц между пространствами |
| — | Приёмка | [x] | `npm test` 319 pass / 0 fail, `npm run build`, `npm run audit:workerization:strict` |

Общая логика операций вынесена в `src/v6/components/Studio/studio-page-ops.ts` — один путь для рейла, клавиатуры и drag, с телеметрией и чекпоинтом истории в каждом. Пространство, у которого не осталось страниц, удаляется, если оно не создано вручную (`allowEmpty`).

## Ждёт фаундера или данных

- [ ] **Дашборд LemonSqueezy:** выключить месячный вариант `1442622` (P0-2, кода не требует)
- [x] **Deploy + первая покупка $19:** состоялась 30.09 — order 9614552, lifetime, $21.47 gross / $17.09 net; restore по реальному ключу покупателя проверен в проде (`tier: pro_lifetime`). Раньше здесь стояло «lifetime — 0»
- [ ] **Гейт A (+2 недели после P1):** merge ≥ 100/нед, ненулевые split/delete. Считать по `studio_merge_completed` / `studio_split_completed` / `studio_delete_pages` в PostHog. База до P1: событий не существовало
- [ ] **Проверить первые события руками (1 минута):** автоматический браузер для этого не годится — PostHog JS отбрасывает трафик веб-драйвера (в прогоне Playwright SDK загружался, `__loaded=true`, но ни одного POST на `/ingest/e`; GA4 при этом отправлял). Нужно открыть `/app`, нажать «Upload PDF» или перетащить страницу в другое пространство и посмотреть Activity в PostHog: `studio_empty_state_cta`, `studio_merge_completed`
- [ ] **Гейт B (+4 недели):** активация `app_tool_run_started` / `/app*` ≥ 25% (с 14.8%), checkout opens ≥ 15/мес (с 8). База 7 дней до P1: `paywall_shown` 116 → `paywall_cta_clicked` 1 → `checkout_opened` 2
- [ ] LLM probe retest web-enabled (Q1/Q3/TECH) — после деплоя
- [ ] OCR UX: оценки времени и чанки уже в коде (ebc40fa), но за 14 дней всё ещё 3 × `Worker timeout exceeded` + 1 × `Setting up fake worker failed`
- [ ] Share: ciphertext уходит на `tmpfiles.org` (~1 час жизни файла), а главная держит «0 bytes uploaded» — уточнить формулировку и решить про свой storage
- [ ] Protect/Compress на зашифрованном PDF: сообщение уже человеческое (raw pdf-lib убран), но за 14 дней 3+3 события — нет пути «Unlock → Protect» в один клик
- [ ] Найдено в P1: `commitDocs()` в `store/document-store.ts` считает отфильтрованный список пространств и выбрасывает его (`documents: nextDocs` без фильтра) — пустые пространства, освобождённые перетаскиванием, остаются на канвасе. Кнопочные операции обходят это через `pruneEmptiedWorkspaces()`, но жест — нет

## P2 — вход из поиска (sales-plan §3) — начато 2026-09-25

| # | Задача | Статус | Что сделано |
|---|--------|--------|-------------|
| 1 | SEO → canvas + инструмент | [x] | Все 8 страниц ведут в canvas (`/app/studio?upload=1[&tool=<id>]`). Инструмент открывается сам, как только файл загружен: ocr-pdf / compress-pdf / auto-toc — панели и workspace внутри canvas, edit/sign — canvas-редактор (`tool=text` / `sign`), merge/split/convert — сам canvas (это действия и секция рейла, предвыбирать нечего). Возврат на канвас — кнопка «Back to Canvas» (переименована из «Back to Studio» в convert-workspace) |
| 2 | `?upload=1` + `?tool=` | [x] | canvas понимает оба параметра: подсвечивает загрузку и вооружает инструмент; в мастере `?upload=1` тоже поддержан (`SmartUploadZone.autoOpen`) |
| 3 | Старые deep links | [x] | `/app/<инструмент>` больше не показывает «Studio-first» тупик: инструмент с canvas-поверхностью перенаправляется в `/studio?tool=<id>&upload=1`, остальные оставляют понятный экран с кнопкой «Go to Studio». Standalone-мастер оставлен только для word-to-pdf/excel-to-pdf (там конверсия по своей природе не canvas-задача) |
| 4 | Тест-страж | [x] | `src/app/routing/seo-app-targets.test.ts`: каждая страница обязана вести в `/studio`, каждый вооружённый инструмент — существовать в canvas-рейле (`shared/canvas-tools.ts`), карта сайта не должна расходиться с `shared/` |
| 7 | Найдено при проверке | [x] | Инструмент запускался **трижды** на одну загрузку: эффект зависел от `handleToolClick`, чья identity меняется на каждом рендере, а сброс состояния не успевал примениться — счётчик free-лимита сразу показывал 3 из 3 и вылетал пейвол. Заменено на синхронный ref-гвард: теперь одна загрузка = один запуск (`localpdf_usage_text` = 1) |
| 5 | Мобильный прогон | [ ] | `manifest` + `share_target`, e2e 390×844 — не сделано |
| 6 | Деплой deep links | [x] | **Найдено на проде:** Vercel не применяет rewrite `/app/:path*` — `/app/merge-pdf`, `/app/compress-pdf`, `/app/auto-toc`, `/app/word-to-pdf` и даже `/app/foo-bar` отдавали 404 (`x-vercel-error: NOT_FOUND`), а 200 отвечали только 5 путей, для которых `build-vercel.mjs` клал физический `index.html`. Теперь fallback-файлы генерируются для всех инструментов-плагинов (минус скрытые), список берётся из каталогов `src/plugins/` |

### Найдено и исправлено в P2: `?upload=1` никогда не открывал файловый пикер
- Chrome: «File chooser dialog can only be shown with a user activation». После загрузки нового документа transient activation нет (`navigator.userActivation.isActive === false`), поэтому программный `input.click()` блокируется — и в мастере, и в canvas (там это было с самого появления параметра). CTA «Upload PDF — it stays on your device» вёл на экран, где ничего не открывалось.
- Теперь при `?upload=1` без активации: в мастере зона подсвечивается, получает фокус и текст «Choose your PDF to continue / Click here or press Enter»; в canvas пульсируют кнопка Upload в рейле и кнопка в пустом состоянии. Если активация есть (переход внутри SPA) — пикер по-прежнему открывается сам.
- Проверено в браузере: standalone-merge проходит весь путь upload (2 файла) → config → Run Merge → result (2 страницы) → download.

## Free-лимит: 3 файла в сутки (запрос фаундера 2026-09-25)

| # | Задача | Статус | Что сделано |
|---|--------|--------|-------------|
| 1 | Единая квота | [x] | `src/app/platform/daily-file-quota.ts`: два счётчика на сегодня — `processed` и `downloaded`, лимит 3 у каждого, только для плана `basic`, хранение в localStorage (`localpdf_daily_files`), сброс по дате. Тесты: `daily-file-quota.test.ts` (5 кейсов, включая переход через сутки и отсутствие localStorage) |
| 2 | Обработка (все точки входа) | [x] | Проверка до записи файлов, списание после успешной: canvas `handleIncomingFiles`, мастер `wizard-flow-core.handleFilesAdded`, страница OCR `handlePickFiles`. Batch больше остатка отклоняется целиком с сообщением |
| 3 | Скачивание (все точки) | [x] | `download-output-files.ts`, экспорт из canvas (`studio-top-nav`), скачивания convert-workspace (`downloadResults`, `downloadSingleResult`), ZIP компресса, панель Auto-TOC. Пейвол с текстом «Free includes 3 downloads per day…» |
| 4 | Старые лимиты убраны | [x] | Удалён `daily-usage.ts` и поштучные «3/день на инструмент» (Text, Sign, Whiteout, Protect, Auto-TOC и т.д.) — заменены единой файловой квотой. Также убран мёртвый `setPaywallReason` в этой ветке |
| 5 | Копирайт сайта | [x] | `pricing.astro` (schema, FAQ, список фич — число берётся из `FREE_DAILY_FILE_LIMIT`), `index.astro`, две compare-страницы, `pdf-tools-without-upload.astro`, `llm.txt` ×2, `index-ai.md` — free описан как «3 workspaces, 3 files per day (upload and download)» |
| 6 | Проверка в браузере | [x] | canvas: 3 файла приняты, 4-й → пейвол; convert-workspace: 3 скачивания, 4-е → пейвол; страница OCR: 3 файла, 4-й → оверлей пейвола |
| 7 | $0.99 «безлимит на сутки» | [ ] | **Рекомендация: не сейчас.** Комиссия LS 5% + $0.50 → с $0.99 остаётся ≈$0.44 (44% против ≈92% с $19). Продаж нет 88 дней, 2 открытия чекаута за неделю; узкое место — не отсутствие дешёвого тарифа. Плюс третий оффер усложняет замер гейтов A/B. Вернуться после гейта B, уже с цифрой «сколько людей упёрлось в 3 файла/день» |
| 8 | Google Pay / PayPal | [ ] | Кода не требует: это методы чекаут-страницы LemonSqueezy (наш Merchant of Record). Их собственные доки перечисляют cards, PayPal, Apple Pay; сторонний обзор добавляет Google Pay, Alipay, WeChat Pay, Cash App Pay, ACH — доступность зависит от устройства и региона. Проверить в дашборде LS → Store → Payments/Checkout |

## Мобильный слой (sales-plan §2.6) — выполнено 2026-09-26

Замер до правок: живой dev-сервер, iPhone 13 (390×664, DPR 3), Playwright. База из sales-plan §1: mobile 390 польз. (16%), активация 10.6% против 14.8% в целом, ошибок 15.8%, 52 показа пейвола → 0 кликов.

| # | Задача | Статус | Что сделано |
|---|--------|--------|-------------|
| 1 | Канвас на всю ширину | [x] | Рейл (52px, 13% экрана) скрыт на ≤760px; `canvasDimensions` больше не вычитает `STUDIO_TOOL_RAIL_WIDTH`; канвас 338 → 390px |
| 2 | Инструменты доступны | [x] | `StudioToolSheet` — шторка с подписанными строками 52px; список вынесен в общий `StudioToolList`, поэтому мобильный и десктопный наборы не расходятся. Кнопка «Tools» (только при `hasFiles`). До этого: 19 кнопок 51×32 без подписей (`:hover`/`:focus-within` на тач не срабатывает), 2 инструмента ниже сгиба (scrollHeight 746 против 615), а после тапа рейл залипал раскрытым на 220px (56% экрана) |
| 3 | Тап-таргеты 44px | [x] | Замер до: 32 интерактивных элемента < 44px (нав 25–27px, нижняя панель 28px/шрифт 12px). После: 0 на canvas-экранах (остался 20×20 checkbox внутри строки 44px). Нижняя панель 52px + `env(safe-area-inset-bottom)`; Copy/Paste/сетка помечены `studio-viewport-desktop-only`; `opacity: 0` у закрытия воркспейса убран (на тач было недостижимо) |
| 4 | dvh + safe-area | [x] | `viewport-fit=cover`, `height: 100dvh` на shell и шторке, `env(safe-area-inset-*)` на наве, нижней панели, шторке, шапке редактора. До: `height: 100%` (панель уезжала под тулбар iOS Safari) и 1 упоминание safe-area на весь CSS |
| 5 | Зум пинчем | [x] | `touchstart/move/end` на контейнере Konva: два пальца — масштаб вокруг центра, состояние коммитится на `touchend`. Проверено через CDP `Input.dispatchTouchEvent`: 154% → 385%. До: только `onWheel` и кнопки ±, на телефоне зума не было |
| 6 | Стартовый зум | [x] | На мобильных документ кладётся в одну колонку (`layoutGridColumns = 1`, `StudioDocument.gridColumnsOverride`) и фитится по ширине: 45% → 154% |
| 7 | Редактор в оверлее | [x] | Шапка в две строки (было: имя файла выдавливало «+», 1:1 и fit за правый край); тулбар — одна скроллируемая строка 65px вместо 3 строк на 144px (23% экрана); `stageHeight` считается от видимой области, а не от неотмасштабированной страницы (было 882px при странице на 47% → ~250px пустоты над документом); отступ fit-to-width 48px → 16px при контейнере < 520px |
| 8 | PWA | [x] | `public/app-manifest.json` со `start_url: /app/studio`, `scope: /app/`, `display: standalone` + shortcuts (Studio / `?upload=1`), `<link rel=manifest>` и apple-touch-icon в `index.html`. До: манифест был только у сайта, с `start_url: /` — установленное приложение открывало маркетинг, а не инструмент |
| 9 | Панель настроек инструмента | [x] | **Найдено фаундером на 469×453.** Панель схлопывалась в **0px** высоты: `@media (max-width: 900px)` задавал `grid-template-rows: auto minmax(0,1fr)` на 2 строки, а детей трое — третий уходил в неявную `auto`-строку (~287px), а `minmax(0,1fr)` доставался панели настроек и обнулялся. Раскладка переведена на flex-column (2 или 3 ребёнка работают одинаково), панель `flex: 0 1 auto` + `max-height: 38dvh` уступает место канвасу, у канваса пол `min-height: 180px`. Замер после: 390×664 — панель 199px / канвас 299px; 469×453 — панель 107px (скроллится) / канвас 180px; десктоп 1440×900 не изменился (`88px 340px 1012px`) |
| 10 | Тач-размеры контролов | [x] | Вынесены в отдельный `@media (max-width: 900px), (pointer: coarse)`: сегменты/инпуты/кнопки панелей редактора 26–30px → 44px, свотчи цвета 22–30px → 36px, чекбоксы 13px → 20px внутри строк 44px, контролы мастера (`cvt-*`, `wz-btn`) 25–39px → 44px. Отдельный брейкпоинт нужен, чтобы iPad 768px получил одноколоночную раскладку **и** тач-размеры, а десктоп с мышью — ни то, ни другое |
| 11 | Панель настроек — шторка | [~] | **Первая версия была оверлеем и сломала работу с документом — см. п.13.** Итог: панель в потоке снизу + сворачивание. На ≤760px она не делит область жёстко и не перекрывает канвас: `order: 2`, `flex: 0 1 auto`, `max-height: 45dvh`, канвас `order: 1`, `min-height: 160px`, у тела `padding-bottom: 64px` под фиксированную кнопку сохранения (панель и основное действие не пересекаются никогда). Ручка 52px с грипом, названием инструмента и шевроном сворачивает панель до 53px — канвас вырастает с ~240 до ~380px. Состояние сбрасывается при смене инструмента. На десктопе ручка `display: none`, тело `display: contents` — box-model рейла не изменился |
| 12 | Остальные контролы панелей | [x] | `select` 30px → 44px, кнопки B/I 30×30 → 44×44, свотчи 36 → 44px, превью цвета 28 → 36px, строки-переключатели 20 → 44px, чекбоксы панели 14 → 20px. Проверено на всех 7 инструментах редактора: в панели 0 элементов < 40px, ошибок в консоли нет |
| — | Приёмка | [x] | `npm test` 328 pass / 0 fail, `npm run build`, `npm run audit:workerization:strict`; десктоп не изменился (рейл 52px, 19 кнопок, канвас 1388 из 1440, сетка и Copy/Paste на месте, FAB и шторки нет) |

## Developer Pro (запрос фаундера 2026-09-28)

Проблема: 3-дневный триал выведен из продукта (`activateProTrial` помечен LEGACY), а другого способа получить Pro без покупки нет — то есть **свои же Pro-функции нельзя было протестировать**.

| # | Задача | Статус | Что сделано |
|---|--------|--------|-------------|
| 1 | Оверрайд в BillingService | [x] | `realContext` (реальный контекст из лицензии/триала) отделён от `currentContext`; единственный писатель контекста — приватный `setContext()`, поэтому оверрайд нельзя обойти новой присвоенной строкой. `setLocalPro()` переключает и возвращает фактическое состояние, `initialize()` и `saveToken()` продолжают обновлять `realContext`, так что выключение оверрайда возвращает именно реальный план, а не Free |
| 2 | Жёсткая гарантия «только dev» | [x] | `allowLocalPro: import.meta.env.DEV` в `create-platform.ts`. Vite заменяет `import.meta.env.DEV` на литерал `false` — в собранном бандле это видно как `allowLocalPro:typeof …<"u"&&!1`. То есть **в проде оверрайд не существует как код**, а не «запрещён политикой» |
| 3 | Флаг в localStorage не помогает | [x] | `local-pro.ts` — только чтение/запись флага, без политики. При `allowLocalPro === false` `isLocalProEnabled()` всегда `false`, поэтому вручную записанный `localpdf_dev_pro_override=1` ничего не даёт. Проверено на прод-сборке: флаг записан руками + reload → бейджа PRO нет, Upgrade и Activate на месте, план остался Free |
| 4 | Кнопка в наве | [x] | Янтарная `DEV`/`DEV PRO` (стул 44px на тач, мобильный нав 390/390 без переполнения). Специально не похожа на синий бейдж плана: янтарный = оверрайд, синий PRO = реальная лицензия. Заголовок прямо говорит «this is not a purchase» |
| 5 | Тесты | [x] | 4 теста в `billing-service.test.ts` (денежный код): прод-сборка не может включить оверрайд; предзаписанный флаг не даёт Pro; dev-сборка даёт полный Pro и возвращает реальный контекст при выключении; оверрайд не ломает реальную Pro-лицензию (`['pdf.ocr']` сохраняется после выключения) |
| 6 | Проверка | [x] | dev: `DEV` → клик → бейдж PRO, Upgrade/Activate скрыты → клик → снова Free. prod-сборка (`dist`, SPA-fallback): кнопки нет вообще, флаг руками не работает. `npm test` 332 pass / 0 fail, `npm run build`, `npm run audit:workerization:strict` |

| 13 | **Багрепорт фаундера: не тянется текст, не рисует от руки** | [x] | Симптомы воспроизведены только на узких вьюпортах: 469×453 и 390×664 — `dragMoved: false`, `draftPolylines: 0`; на 1280×860 и перетаскивание, и рисование работали. Причина — **мой же оверлей из п.11**: на 390×664 он накрывал канвас так, что от страницы оставалось 50px, и жест уходил в панель, а не в документ. Атрибуция проверена отдельным worktree на HEAD (013153e): там панель схлопывалась в 0px и перекрытия не было — то есть регрессию внёс я, а не продукт. Исправлено переводом панели в поток. Проверка матрицей 5 кейсов (1280×860 / 469×453 / 390×664 × mouse / touch): после правки `dragMoved: true` и `drawingWorked: true` во всех пяти, `Insert` активируется, элемент добавляется |
| 14 | Диагностический инструмент | [x] | `test-results/mobile-audit/sign-matrix.mjs` — прогоняет «вставить подпись → перетащить → режим Draw → нарисовать → Insert» на матрице вьюпортов и типов указателя. Первая версия скрипта врала: целилась в точки, накрытые панелью, и «находила» баг там, где его не было; координаты берутся из скролл-контейнера `.studio-edit-canvas-wrap`, а не из контента |

Почему это не дыра: `plan: 'pro'` — единственное, что читают все гейты (`plan-limits.ts`, `daily-file-quota.ts`, `requestDailyFileAllowance`: `plan !== 'basic'`), и в прод-бандле это значение невозможно выставить через этот механизм. Для тестирования на телефоне/проде — не бэкдор, а **реальная лицензия**: скидка 100% в LemonSqueezy → обычный чекаут → ключ → «Activate». Это заодно закрывает висящую задачу «проверить restore Pro по license key» (проверять было не на чем).

Ключевые файлы: `src/styles.css` (блок «Mobile shell (<= 760px)» в конце), `src/v6/components/Studio/StudioToolRail.tsx` (`StudioToolList` + `StudioToolSheet`), `StudioShell.tsx` (брейкпоинт `STUDIO_MOBILE_BREAKPOINT = 760` дублирует медиазапрос — менять вместе), `StudioDocument.tsx`, `StudioEditWorkspace.tsx`, `edit/use-studio-edit-zoom.ts`, `src/app/react/studio-top-nav.tsx`, `index.html`.

Не сделано (осознанно, следующие шаги): share-target для PDF из других приложений — требует service worker и `POST`-обработчика, отдельное решение; лонг-пресс для переноса страницы пальцем и одно-пальцевая панорама поверх страницы (сейчас панорама работает по фону, страница тянется сразу); мобильных e2e нет; снятие hover-семантики у плавающего меню.

## Ждёт фаундера или данных

- [ ] **Решение по лимиту страниц (вопрос фаундера 25.09): не включать сейчас.** Данные против: (1) в реальных документах, которые упирались в 5-страничный лимит Auto-TOC, **9 из 14 были больше 25 страниц** (491, 548, 457, 410, 303, 126, 57, 39, 32) — лимит 25 отсекал бы большинство; (2) мастер уже разрешает free-пользователю 100–300 страниц на файл (`merge-pdf` 200, `split-pdf` 200, `encrypt-pdf` 300, `extract-images` 100), то есть canvas-лимит 25 был бы в 8 раз строже соседнего экрана; (3) единственная работающая стена (3 workspace) даёт 55 чел./мес и 0 покупок — количество стен не является ограничением; (4) включение сейчас испортит замер активации гейта B (14.8% → 25%). Включается тремя строками в `plan-limits.ts` в любой момент — текст пейвола пересчитается сам
- [ ] **Несогласованность, которую стоит решить:** Auto-TOC (заявлен как free-инструмент, `featureTier: 'basic'`) жёстко блокирует документы >5 страниц — самая строгая стена в продукте, строже, чем лимиты Pro-инструментов
- [ ] P3 (только после гейтов): убрать лимиты 3/день в Studio
- [ ] P1-follow-up (не сделано намеренно): плавающее меню по-прежнему знает только CMP — Merge/Split/Delete живут в рейле и на клавиатуре

## Future candidates (не начато)

| # | Задача | Приоритет | Заметка |
|---|--------|-----------|---------|
| 8 | SEO-статьи под OCR-запросы | Medium | Контент под органик-интент |
| 9 | Show HN / Product Hunt | Low | Аудитория подходящая (20 визитов с одного упоминания) |
| 11 | Email capture | Low | Нурчурить free-пользователей |
| 14 | PDF/A конвертер (Pro) | [ ] | Ghostscript → PDF/A-1b → VeraPDF, server opt-in |
| 15b | SEO `/features/verify-pdf-redaction` | [ ] | После появления `REDACT_CERT_*` в PostHog |
| 16 | Whiteout как настоящая редакция (Form XObjects + картинки) | Medium | Сейчас Whiteout рисует плашку: текст вырезается только из content stream страницы, поэтому в `Новогодние_рецепты_Бонус.pdf` (страница = `/X6 Do`, текст внутри Form XObject) текст после Save по-прежнему извлекается, а 30 JPEG остаются объектами в файле. Нужно: обходить вложенные Form XObjects и удалять текст/вектор под плашкой; удалять/обнулять полностью накрытые изображения; если что-то удалить нельзя — честно предупреждать в UI/экспорте. Критерий: после Save текст под плашкой не извлекается, картинки не достаются из файла. |

## Закрыто ранее (2026-06…09)

- [x] Security: `/api/download-proxy` — allowlist `tmpfiles.org` + тест (2c3afcd)
- [x] Monetization: webhook маппит `pro_lifetime` → `purchase_completed` (ea22f53)
- [x] Billing: `restore.ts` отдаёт полный entitlement-набор + parity-тест
- [x] Tests: `npm test` включает тесты API — с 30.09 они лежат в `test/api/**` (в `api/` больше нельзя: Vercel Hobby считает каждый файл в `api/` функцией и разрешает максимум 12)
- [x] Оффер: месячная подписка выведена, якорь — годовая $39.99; lifetime $19 живой (LS 1371816 / variant 2143549)
- [x] AI crawler markdown fork `/localpdf`, live curl matrix, disambiguation page
- [x] GEO baseline (`.agent/geo-baseline-2026-08-01.md`) + LLM brand probe baseline
- [x] Level 1/2 (пустой стейт, upsell→checkout, OCR-превью, OCR-триал, JA/ZH лендинги, Auto-TOC) — детали в `CLAUDE.md` §8 и `done.md`

## Status legend

- `[ ]` — not started
- `[~]` — in progress / partially
- `[x]` — done
- `[!]` — blocked
