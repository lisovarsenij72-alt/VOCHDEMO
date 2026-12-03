# ВОЧ ДЕМО

ВОЧ ДЕМО — самостоятельная сборка лаунчера Minecraft на основе Modrinth App. В этом репозитории опубликованы исходники изменений версии **1.7.14** и сценарий NSIS для установщика Windows.

Для одиночной игры можно выбрать офлайн-ник в панели аккаунтов. Настройки сборок и вход Microsoft доступны в обычном интерфейсе.

## Подготовка исходников

Запусти в PowerShell:

```powershell
pwsh -File ./prepare-source.ps1
```

Скрипт скачает [исходный коммит Modrinth](https://github.com/modrinth/code/tree/1734b7d9a1543065c202185cf26c9fb6b98292b6) и применит изменения из `source/`. Готовое дерево проекта появится в папке `checkout`. Инструкции по зависимостям смотри в [руководстве по Modrinth App](https://docs.modrinth.com/contributing/theseus/).

В Windows после установки зависимостей выполни из `checkout`:

```powershell
pnpm install --frozen-lockfile
pnpm -C apps/app-frontend build
cargo build --locked --release -p theseus_gui
```

Видео заставки и четыре фразы WEAK_L находятся в `source/apps/app-frontend/public/`. Для статусов локальных друзей обменяйтесь новыми кодами приглашения и включите показ своего статуса.

## Установщик 1.5

Сценарий NSIS упаковывает готовый `VOCHDEMO.exe` указанной версии. Для сборки установщика 1.5.0 используй сохранённый EXE 1.5.0; дерево исходников этого репозитория собирает 1.7.14.

```powershell
makensis /INPUTCHARSET UTF8 "/DVERSION=1.5.0" "/DPAYLOAD=C:\path\VOCHDEMO.exe" "/DOUTPUT=C:\path\VOCHDEMO-1.5.0-Setup-x64.exe" .\source\apps\app\installer\vochdemo.nsi
```

## Лицензия

Изменения лаунчера доступны по [GNU GPL версии 3](LICENSE). Исходный проект — [Modrinth App](https://github.com/modrinth/code), авторы указаны в его истории. Для зависимостей действуют их собственные лицензии.
