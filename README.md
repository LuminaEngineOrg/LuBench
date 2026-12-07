# LuBench v1.0.3

**LuBench** — кроссплатформенная легковесная десктопная 3D-студия (**Tauri v2 + Rust + React + TypeScript + Three.js + Zustand**) для полного цикла создания игровых ассетов: **полигональное 3D-моделирование, PBR-текстурирование и 3D-рисование, визуальный Shader Graph и GLSL IDE, скелетная анимация, воксельный режим (Greedy Meshing), плагины, сборка игровых префабов (`.luprefab` / `.luasset`) и Live Link** для **[LuminaEngine](https://github.com/LuminaEngineOrg/LuminaEngine)**.

> Поддерживаемые форматы: `glTF / GLB` (включая Animation Clips), `OBJ`, `FBX` (импорт), `PNG`, `HDR`, `GLSL`, `.lushader.json`, `.luasset.json`, `.luprefab.json`, `.lubench` Workspace.  
> Языки интерфейса: **English (ENG)** · **Deutsch (DE)** · **Русский (RUS)** · Тёмная и светлая темы.

---

## Основные модули студии

| Модуль | Возможности |
| --- | --- |
| **3D Modeler** | Edit Mode (Vertex / Edge / Face, Box Select `B`, Loop Select `Alt+Click`), Extrude, Inset, Bevel, Subdivide, Loop Cut, Merge, Punch Hole, Knife Slice; стек модификаторов (`Mirror`, `Array`, `Subdivision Surface`, `Boolean CSG`, `Decimate`); иерархическое дерево Outliner (drag-and-drop переподчинение, Weld, Joints & Live Test Rig); полёт камеры как в Unity (`RMB + WASD/Q/E/Shift/Scroll`); HDRI-окружение, ACES/AgX Tone Mapping, Bloom и 3D-коллайдеры; импорт `.glb/.gltf/.obj/.fbx`. |
| **Texture Studio** | **UV Editor** (Box / Smart UV / Planar / Cylindrical + UV Packing); **PBR Node Graph** в отдельном Web Worker (Perlin/Voronoi/Cellular/Bricks/Blend/Levels/Warp/Slope Blur/Color Ramp/Height-to-Normal/AO/Curvature, до 4K + 2×2 тайлинг); **3D Texture Painting** прямо по поверхности модели со слоями, масками и симметрией; **Map Baker** (AO BVH, Curvature, World-Space Normal, High→Low Normal с edge padding). |
| **Shader Lab** | **Нодовый Shader Graph** (22 типа нод: Math, Vector, Noise, UV, Fresnel, Time, Texture Sample, `PBR Output` Cook-Torrance GGX и `Unlit Output` с `vertexOffset`, 6 шаблонов) с мгновенной компиляцией в GLSL; **GLSL Code IDE** с подсветкой синтаксиса, автодополнением (`Ctrl+Space`) и диагностикой ошибок WebGL по номерам строк; **Material & Shader Asset Browser** с 3D-миниатюрами, тегами, поиском и drag-and-drop прямо на меш во вьюпорте. |
| **Animation** | Простой иерархический риггинг (`Humanoid`, `Arm`, `3-Bone` или кастомные кости), автоматический расчёт весов скиннинга (`computeAutoSkinWeights`), таймлайн ключевых кадров (Transform, Bones, Morph Targets, Shader Uniforms) и экспорт в **`.glb` с `glTF` Animation Clips**. |
| **Voxel Workbench** | Интерактивный 3D-редактор вокселей (`Place`, `Erase`, `Paint`, `Pick`, X-симметрия, 4 палитры, стартовые модели Robot / Tower / Car), **3D Greedy Meshing** (сокращение полигонажа на 95–97%) и автоматическое **запекание палитры** в PBR-текстуру. |
| **Plugins & Scripts** | Встроенный редактор JS/TS плагинов с консолью и API `api.builders.{box, cylinder, sphere, lathe, terrain}`, `api.createMesh`, `api.registerExporter`, `api.downloadFile` + 5 встроенных генераторов и кастомных экспортеров. |
| **Assets & Export Hub** | Редактор игровых префабов **`.luprefab.json` / `.luasset.json`** (Box / Sphere / Capsule / Convex Hull коллайдеры, `RigidBody`, теги и custom properties); генератор **`LOD0 / LOD1 / LOD2`** и анализатор Draw Calls / VRAM; встроенный **Rust WebSocket Live Link** (`ws://127.0.0.1:47822`) + клиент `LuminaLiveLink.js`; структурированные папки **`.lubench` Workspace** с нативными диалогами ОС, автосохранением и ротацией бэкапов. |

---

## Горячие клавиши

- **Навигация:** `LMB` — орбита, `MMB` — панорамирование, `RMB + WASD / Q / E / Shift / Scroll` — свободный полёт (Unity-style), `F` — фокус на объекте.
- **Режимы и трансформ:** `1 / 2 / 3` — Object / Edit / Paint, `G / R / S` — Move / Rotate / Scale, `B` — Box Select, `/` — Isolate, `Alt+Z` — X-Ray, `Ctrl+J` — Join, `Ctrl+Z` / `Ctrl+Shift+Z` — Undo / Redo, `Ctrl+S` — Сохранить проект/workspace.
- **Анимация и код:** `Space` — Play / Pause в Animation, `Ctrl+Space` — автодополнение в GLSL IDE, `Ctrl+Enter` — запуск скрипта в Plugins.

---

## Интеграция с LuminaEngine и AI-агентами

- **Live Link WebSocket (`ws://127.0.0.1:47822`):** встроенный RFC 6455 сервер в Rust-бэкенде Tauri. Скопируйте `LuminaLiveLink.js` из вкладки **Assets & Export → Live Link**, чтобы правки моделей, текстур, шейдеров и коллайдеров в LuBench мгновенно обновлялись в запущенной игре на LuminaEngine.
- **Встроенный MCP-сервер (`http://127.0.0.1:47821/mcp`):** позволяет AI-агентам инспектировать сцену, создавать меши, настраивать свет, шарниры и снимать скриншоты вьюпорта (настройка в `Settings → MCP Server`).

---

## Установка и релизы

Готовые инсталляторы для **Windows (`.msi` / `.exe`)**, **Linux (`.AppImage` / `.deb`)** и **macOS (`.dmg`)** публикуются на странице **[GitHub Releases](https://github.com/LuminaEngineOrg/LuBench/releases)**.  
Встроенный механизм проверки обновлений доступен в **Settings → General & Save → Check for Updates**.

---

## Локальная сборка из исходников

### Требования
- **Node.js** `>= 20`
- **Rust toolchain** (`rustc` + `cargo`) — для десктопной сборки Tauri v2

### Команды

```bash
npm install

# Быстрая разработка в браузере (Vite)
npm run dev

# Полноценное десктопное приложение Tauri v2 (с MCP, Live Link WS и нативными диалогами)
npm run tauri dev

# Production-сборка фронтенда
npm run build

# Сборка десктопного инсталлятора (.msi / .exe / .AppImage / .dmg)
npm run tauri build
```

---

## Структура проекта

```text
LuBench/
├── .github/workflows/release.yml    CI/CD сборка релизов Windows / Linux / macOS
├── src/
│   ├── App.tsx                      Оболочка студии, автосохранение, Live Link & MCP sync
│   ├── store/useStudioStore.ts      Единое состояние студии (Zustand + Undo/Redo + i18n)
│   ├── components/                  MainMenu, SettingsModal, MaterialAssetBrowser, ResizableLayout
│   ├── modules/
│   │   ├── modeler/                 3D Modeler, Hierarchy Tree, Modifiers, Joint Rig, HDRI/Bloom
│   │   ├── textures/                UV Editor, PBR Node Graph, 3D Paint, Map Baker
│   │   ├── shaders/                 Shader Graph, GLSL Code IDE, PBR Preview
│   │   ├── animation/               Rigging, Auto-Skinning, Keyframe Timeline, glTF Clips
│   │   ├── voxel/                   Voxel Workbench, Greedy Mesher, Palette Baker
│   │   ├── plugins/                 JS/TS Scripting IDE, Builders & Custom Exporters
│   │   └── assets/                  Prefab Editor, LOD & Optimizer, Live Link, .lubench Workspace
│   └── utils/                       i18n (EN/DE/RU), geometry, CSG, LOD, Convex Hull, exporters
├── src-tauri/
│   ├── tauri.conf.json              Конфигурация Tauri v2 + Auto-Updater
│   └── src/
│       ├── lib.rs                   Нативные диалоги, .lubench Workspace, бэкапы
│       ├── livelink.rs              Встроенный RFC 6455 WebSocket Live Link сервер
│       └── mcp.rs                   Локальный MCP HTTP-сервер
└── ROADMAP.md                       Полная дорожная карта (Этапы 0–5 выполнены)
```

---

## Дорожная карта и лицензия

- Все этапы дорожной карты (0 → 5) завершены — подробности в **[ROADMAP.md](ROADMAP.md)**.
- Лицензия: **GNU General Public License v3.0** — см. [LICENSE](LICENSE).
