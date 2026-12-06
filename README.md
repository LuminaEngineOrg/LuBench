# LuBench

Десктопная кроссплатформенная студия (Tauri + React + TypeScript + Three.js) для создания **3D-объектов, PBR-текстур, GLSL-шейдеров и игровых ассетов** с прямой интеграцией в **[LuminaEngine](https://github.com/LuminaEngineOrg/LuminaEngine)**.

---

## Что входит в текущую версию (v0.1.0 — Alpha Foundation)

- **3D Modeler:** интерактивный PBR-вьюпорт (Three.js), Orbit + Gizmo TransformControls (`G` — перемещение, `R` — вращение, `S` — масштаб), иерархия сцены, добавление/дублирование/удаление примитивов, настройка PBR-материалов и метаданных коллайдеров (`BoxCollider` / `SphereCollider`) для LuminaEngine.
- **Texture Studio:** процедурная генерация текстур (Noise, Bricks, Checker, Wood, Sci-Fi Grid) + рисование кистью на холсте, автоматическая генерация карт нормалей (**Normal Map**) и шероховатости (**Roughness Map**) из карты высот, живое превью и мгновенное назначение на выбранный 3D-объект.
- **Shader Lab:** живой редактор GLSL (Vertex + Fragment), преднастройки (Hologram, Plasma Wave, Fresnel Glow, Toon Rim), интерактивные uniform-контролы (`uColorA`, `uColorB`, `uSpeed`, `uIntensity`), вывод ошибок компиляции и применение шейдера прямо на объект в сцене.
- **Asset & Export Hub:** экспорт в `.glb` (glTF 2.0), `.obj`, PNG-текстуры, `.lushader.json` и нативный формат пакета `.luasset.json` + генератор готового кода подключения для **LuminaEngine**.
- **Desktop + Web режим:** нативная обёртка на **Tauri v2 (Rust)** с файловыми командами и полноценный fallback в браузере для быстрой разработки.

---

## Архитектура проекта

```text
LuBench/
├── src/
│   ├── main.tsx                    Точка входа React
│   ├── App.tsx                     Оболочка студии (TopBar, переключатель вкладок, StatusBar)
│   ├── store/
│   │   └── useStudioStore.ts       Единое состояние сцены, текстур, шейдеров и выделения (Zustand)
│   ├── modules/
│   │   ├── modeler/                3D-вьюпорт, Outliner, Inspector, Transform gizmos
│   │   ├── textures/               Процедурный генератор PBR-карт, рисование, Normal/Roughness
│   │   ├── shaders/                GLSL-редактор, превью-сцена, пресеты и uniforms
│   │   └── assets/                 Экспорт GLB/OBJ/.luasset.json и генерация кода LuminaEngine
│   ├── utils/
│   │   ├── proceduralTextures.ts   Генераторы шума/паттернов и расчёт Normal/Roughness карт
│   │   ├── shaderPresets.ts        Коллекция стартовых GLSL-шейдеров
│   │   └── exporters.ts            Экспортеры GLB, OBJ, .luasset.json и Tauri/Web сохранение
│   └── styles/
│       └── studio.css              Тёмная тема редактора (Blender/Substance-inspired)
├── src-tauri/
│   ├── Cargo.toml                  Rust-зависимости Tauri v2
│   ├── tauri.conf.json             Конфигурация десктопного окна и сборки
│   └── src/
│       ├── main.rs                 Точка входа Windows/Linux/macOS
│       └── lib.rs                  Нативные команды Tauri (ФС, сохранение проектов/ассетов)
├── ROADMAP.md                      Подробная дорожная карта LuBench
├── package.json
└── vite.config.ts
```

---

## Быстрый старт

### Требования
- Node.js `>= 20`
- Rust toolchain (`rustc` + `cargo`) — для десктопной сборки Tauri

### Запуск

```bash
npm install

# Режим быстрой разработки в браузере (Vite)
npm run dev

# Полноценное десктопное окно Tauri
npm run tauri dev

# Production-сборка
npm run build
npm run tauri build
```

---

## Дорожная карта

Подробный план развития (полигональное моделирование, нодовый редактор текстур и шейдеров, UV-развёртка, риггинг и Live Link с LuminaEngine) см. в **[ROADMAP.md](ROADMAP.md)**.

## Лицензия

GNU General Public License v3.0 — см. [LICENSE](LICENSE).
