# Дорожная карта LuBench (Roadmap)

**LuBench** — единая легковесная десктопная студия для создания 3D-ассетов (модели, PBR-текстуры, шейдеры, префабы), спроектированная специально под экосистему **LuminaEngine** (а также совместимая со стандартными форматами `glTF/GLB`, `OBJ`, `PNG`, `GLSL`).

---

## Этап 0 — Фундамент студии и сквозной пайплайн (v0.1.0 — выполнено)

- [x] Каркас приложения на **Tauri v2 + React + TypeScript + Vite + Three.js + Zustand**.
- [x] **3D Modeler MVP:** PBR-вьюпорт, Orbit/Transform gizmos (`G/R/S`), Outliner, примитивы, Inspector трансформов, PBR-материалы и метаданные коллайдеров.
- [x] **Texture Studio MVP:** процедурные генераторы (Noise, Bricks, Checker, Wood, Sci-Fi Grid), рисование кистью, автогенерация Normal/Roughness карт, назначение на 3D-меш.
- [x] **Shader Lab MVP:** редактор GLSL Vertex/Fragment с живым превью, пресетами, uniform-контролами и применением на объекты сцены.
- [x] **Asset & Export Hub MVP:** экспорт `.glb`, `.obj`, `.lushader.json`, `.luasset.json` и генератор кода для LuminaEngine.

---

## Этап 1 — Полноценное 3D-моделирование (v0.2.0 — выполнено)

Переход от композиции примитивов к редактированию геометрии на уровне вершин, рёбер и граней.

- [x] **Edit Mode (Vertex / Edge / Face)**
  - Выделение вершин, рёбер и полигонов (клик, рамка Box Select `[B]`, loop select `Alt+Click`), живой 3D-гизмо перемещения выделенных элементов.
  - Базовые операции моделирования: **Extrude / Indent**, **Inset**, **Bevel**, **Subdivide**, **Loop Cut**, **Merge**, **Punch Hole**, **Delete Face/Vertex**, **Knife Slice (Bisect / Trim Half)**.
- [x] **Стек модификаторов (Non-destructive Modifiers)**
  - `Mirror` (симметрия по X/Y/Z), `Array`, `Subdivision Surface` (сглаживание поверхности), `Boolean (CSG Union / Subtract / Intersect)`, `Decimate` (оптимизация полигонажа), с включением/отключением, сортировкой и запеканием (`Apply`).
- [x] **Привязки и сетка (Snapping)**
  - Привязка к сетке (Grid Snap), вершинам (Vertex Snap), шагу угла и переключение `World / Local` осей.
- [x] **История действий (Undo / Redo Stack)**
  - Единый стек истории изменений для всех модулей студии (`Ctrl+Z` / `Ctrl+Shift+Z`) с подписями операций.
- [x] **Импорт сторонних моделей**
  - Загрузка `.glb/.gltf`, `.obj`, `.fbx` (через кнопку **Import 3D** или Drag & Drop во вьюпорт) для доработки, оптимизации и перетекстурирования.
- [x] **Дополнительные улучшения UX:** полёт камеры как в Unity (`RMB + WASD/Q/E/Shift/Scroll` + `F` фокус), 6 пресетов освещения с настройкой интенсивности/угла, светлая и тёмная темы, свободное сжатие/растяжение и сворачивание панелей, 3D-рисование на выбранной грани.

---

## Этап 2 — UV-развёртка и 3D-рисование текстур (v0.3.0 — выполнено)

Полный цикл текстурирования прямо внутри LuBench.

- [x] **UV Editor**
  - Автоматическая развёртка (Box / Smart UV / Planar / Cylindrical projection).
  - 2D UV-вьюпорт с перемещением, вращением, масштабированием, отражением, UV-чекером и упаковкой островов (UV Packing).
- [x] **Нодовый генератор PBR-текстур (Procedural Texture Graph)**
  - Граф нод в духе Substance Designer: Noise (Perlin / Voronoi / Cellular / Worley), Bricks, Gradient, Blend, Levels, Blur, Warp, Slope Blur, Color Ramp, Height-to-Normal, Curvature, Ambient Occlusion.
  - Выходные каналы: `Albedo`, `Normal`, `Roughness`, `Metalness`, `AO`, `Height`, `Emissive` (до 4K, бесшовный тайлинг + 2×2 проверка).
- [x] **3D Texture Painting**
  - Рисование кистью напрямую по поверхности 3D-модели (raycast → UV-координаты) со слоями, масками, режимами наложения, мультиканальной кистью (Albedo/Roughness/Metalness/Emissive) и 3D-симметрией (X/Y/Z).
- [x] **Запекание карт (Texture Baking)**
  - Запекание Ambient Occlusion (BVH-трассировка), Curvature, World-Space Normal и High-Poly → Low-Poly Normal Map с расширением краёв (edge padding/dilation).

---

## Этап 3 — Визуальный Shader Graph и библиотека материалов (v0.4.0 — выполнено)

Создание сложных игровых шейдеров без обязательного написания GLSL вручную (с двусторонним экспортом в код).

- [x] **Нодовый Shader Graph**
  - Визуальный граф нод (Math, Vector, Noise, UV, Fresnel, Time, Texture Sample, PBR Output / Unlit Output) с мгновенной компиляцией в чистый GLSL для Three.js / LuminaEngine.
- [x] **Улучшенный Code Mode (GLSL IDE)**
  - Подсветка синтаксиса GLSL, автодополнение стандартных uniforms/функций, подсветка строки с ошибкой компиляции WebGL.
- [x] **Библиотека материалов и шейдеров (Asset Browser)**
  - Локальный каталог с миниатюрами, тегами, поиском и drag-and-drop на любой объект в сцене.
- [x] **Окружение и превью-освещение**
  - Переключение HDRI-карт, студийных пресетов света, теней и пост-обработки (Bloom / ACES Tone Mapping) для точной оценки PBR.

---

## Этап 4 — Игровые ассеты, коллайдеры и интеграция с LuminaEngine (v0.5.0 — выполнено)

Превращение LuBench в главный производственный инструмент для игр на LuminaEngine.

- [x] **Редактор игровых ассетов (`.luasset` / `.luprefab`)**
  - Сборка готового игрового префаба: меш + LOD-уровни + материалы/шейдеры + физические коллайдеры (Box, Sphere, Capsule, Convex Hull) + параметры `RigidBody` + пользовательские теги и свойства.
- [x] **Генератор LOD и оптимизатор мешей**
  - Автоматическое создание уровней детализации (`LOD0`, `LOD1`, `LOD2`), подсчёт draw calls / треугольников и предупреждения о тяжёлых ассетах.
- [x] **Live Link с LuminaEngine**
  - Встроенный WebSocket-сервер в Rust-бэкенде Tauri: правка модели, текстуры или шейдера в LuBench в реальном времени обновляет ассет в запущенной игре на LuminaEngine.
- [x] **Проекты LuBench (`.lubench` Workspace)**
  - Сохранение/открытие целых папок проектов через нативные диалоги ОС, автосохранение и резервные копии.

---

## Этап 5 — Анимация, риггинг и v1.0 Release (v1.0.0 — выполнено)

- [x] **Скелетная анимация и ключевые кадры (Timeline)**
  - Простой риггинг (создание костей, автоматические веса) и таймлайн ключевых кадров (Transform / Morph / Shader uniform keyframes) с экспортом в `glTF` Animation Clips.
- [x] **Воксельный режим (Voxel Workbench)**
  - Отдельный инструмент для быстрого создания стилизованных воксельных/low-poly ассетов с автоматическим greedy-meshing и запеканием палитры.
- [x] **Система плагинов и скриптинга**
  - JS/TS API для пользовательских генераторов геометрии, процедурных пропсов и кастомных экспортеров.
- [x] **Релиз v1.0 (Windows / Linux / macOS)**
  - Автоматическая сборка инсталляторов (`.msi` / `.nsis`, `.AppImage`, `.dmg`) через GitHub Actions и автообновление Tauri.

