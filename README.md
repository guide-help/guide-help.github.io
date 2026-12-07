# guide-help.github.io

Публичное зеркало выбранных страниц Notion.

## Текущий статус

- React + TypeScript + Vite — базовое приложение добавлено.
- Интерфейс: боковая навигация, поиск по страницам, режим просмотра.
- Рендерер основных типов Notion-блоков подготовлен.
- Источник контента: `public/content/site.json`.
- GitHub Actions workflow для сборки и публикации в GitHub Pages добавлен.
- Импорт из Notion и webhook-синхронизация ещё не подключены.

## Публикация

В репозитории открой **Settings → Pages** и выбери **Build and deployment → Source → GitHub Actions**. После этого следующий push запустит workflow публикации.

Ожидаемый адрес сайта: https://guide-help.github.io/

## Локальная разработка

```bash
npm install
npm run dev
```

Сборка:

```bash
npm run build
```

## Формат контента

Файл `public/content/site.json` содержит дерево страниц. Каждая страница имеет `id`, `title`, необязательный `icon`, массив `blocks` и необязательный массив вложенных `children`.

Поддерживаемые типы блоков на текущем этапе: `paragraph`, `heading_1`, `heading_2`, `heading_3`, `bulleted_list_item`, `numbered_list_item`, `quote`, `callout`, `code`, `divider`, `image`, `to_do`.
