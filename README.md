# CNC Telemetry

Сбор телеметрии со стендов ЧПУ, хранение в PostgreSQL и дашборд.

Фронтенд не хранит свои данные и не подставляет заглушки. Страницы читают HTTP API, API читает базу, в базу пишет сборщик.

## Откуда берутся данные

```text
MQTT-брокер 91.240.87.171:1883
        \                         cnc.kovalev.team/get/3
         \                        cnc.kovalev.team/get/5
          \---- mqtt-reader ----/
                     |
                  PostgreSQL
                     |
                  Go API :8080
                     |
         nginx (web) :443  cnc-monitor.ru
         порт 80 только для проверки сертификата и редиректа
```

Сборщик `mqtt-reader` подписывается на топики `demodata/#`, `sensor/#`, `cncmqtt/#`, `cnc/lathe/#` и раз в 5 секунд опрашивает стенды 3 и 5. Каждое MQTT-сообщение остаётся в `mqtt_messages` и одновременно раскладывается по смыслу. `sensor/t3`, `sensor/h3`, `sensor/t5`, `sensor/h5` — климат стендов 3 и 5. Топики `demodata/*`, `cncmqtt/*` и `cnc/lathe/*` относятся к стенду 1 «Демо-токарный»: климат в `sensor_readings`, оси и программа в `demo_lathe_signals`. Ответ стенда 3 или 5 пишется в `cnc_status_snapshots`, оси в `cnc_axes`, блоки ошибки в `cnc_errors`.

Стенд считается offline, если время ядра не меняется дольше минуты или последний снимок старше минуты. Колонки `online` в базе нет: признак считает API при чтении.

## Компоненты

| Каталог | Что это |
|---|---|
| `mqtt-reader` | Сборщик MQTT и HTTP. Свой образ, наружу порт не открывает |
| `api` | Чтение базы и JSON для фронта. Внутри сети слушает `0.0.0.0:8080`. Swagger: `/swagger` |
| `web` | Дашборд. Nginx слушает 80 и 443, отдаёт сборку и проксирует `/api`, `/openapi.yaml` и `/swagger` на сервис `api` |
| `certbot` | Каталоги сертификата Let's Encrypt. Образ `certbot/certbot`, сам по себе сайт не держит |
| `cnc-db` | Миграции PostgreSQL. Отдельный `cnc-db/compose.yaml` поднимает только базу для локальной разработки |
| `docker-compose.yaml` | Весь стек: postgres, mqtt-reader, api, web, certbot |

У `api`, `mqtt-reader` и `web` есть Dockerfile. На сервере образы собираются там же, где лежит код: `docker compose build`, затем `docker compose up -d`.

## Модель данных

Семь таблиц. Два независимых потока пишутся в одной транзакции каждый: MQTT-сообщение и HTTP-снимок стенда. Удаление каскадом нигде не настроено: снимок с осями или ошибками просто так не удалить, стенд не удалить, пока на него ссылается `sensor_readings`.

```text
stands 1 ── * sensor_readings.stand_id     внешний ключ, NULL допустим
stands        cnc_status_snapshots.stand_id  только CHECK (stand_id IN (3, 5)), ключа на stands нет
cnc_status_snapshots 1 ── * cnc_axes
cnc_status_snapshots 1 ── * cnc_errors      строки может не быть
mqtt_messages                               связей нет
demo_lathe_signals                          связей нет
```

`received_at` везде — момент, когда запись принял сборщик (`time.Now()`), тип `timestamptz`. Время с часов станка лежит отдельно в `cnc_errors.reported_at`.

### `stands`

Справочник. Миграция сразу вставляет две строки.

| Колонка | Тип | Ограничение |
|---|---|---|
| `id` | `integer` | первичный ключ. `3` и `5` — реальные стенды, номера в `/get/3` и `/get/5`. `1` — демо-токарный, его создаёт сборщик при старте |
| `name` | `text` | NOT NULL. «Стенд 3», «Стенд 5», «Демо-токарный» |

### `mqtt_messages`

Сырой журнал. Сюда попадает каждое сообщение из подписок `demodata/#`, `sensor/#`, `cncmqtt/#`, `cnc/lathe/#`, даже если дальше оно никуда не раскладывается.

| Колонка | Тип | Ограничение |
|---|---|---|
| `id` | `bigserial` | первичный ключ |
| `received_at` | `timestamptz` | NOT NULL |
| `topic` | `text` | NOT NULL |
| `value_num` | `double precision` | NULL, если текст не разобрался как число |
| `value_text` | `text` | NOT NULL, пробелы по краям срезаны |

Индекс: `(topic, received_at)`.

### `sensor_readings`

Температура и влажность. Строка пишется только для топиков из таблицы ниже и только если значение — число. Иначе сообщение остаётся в `mqtt_messages`, а в эту таблицу не попадает.

| Колонка | Тип | Ограничение |
|---|---|---|
| `id` | `bigserial` | первичный ключ |
| `received_at` | `timestamptz` | NOT NULL |
| `source` | `text` | NOT NULL. Одно из `demodata`, `stand`, `demo_lathe` |
| `stand_id` | `integer` | внешний ключ на `stands.id`. У `source = stand` это 3 или 5. У `demodata` и `demo_lathe` это 1 |
| `metric` | `text` | NOT NULL. `temp` или `humidity` |
| `value` | `double precision` | NOT NULL |

Индексы: `(stand_id, received_at DESC)`, `(source, metric, received_at DESC)`.

Откуда берётся строка:

| Топик | `source` | `stand_id` | `metric` |
|---|---|---|---|
| `demodata/temp` | `demodata` | `1` | `temp` |
| `demodata/hump` | `demodata` | `1` | `humidity` |
| `cncmqtt/temp` | `demo_lathe` | `1` | `temp` |
| `cncmqtt/hump` | `demo_lathe` | `1` | `humidity` |
| `sensor/t3`, `sensor/t5` | `stand` | `3` или `5` | `temp` |
| `sensor/h3`, `sensor/h5` | `stand` | `3` или `5` | `humidity` |

`sensor/t…` и `sensor/h…` с другим номером стенда в `sensor_readings` не пишутся.

### `demo_lathe_signals`

Сигналы демонстрационного токарного. Число и текст хранятся оба: `value_num` заполнен, когда текст парсится как `float64`.

| Колонка | Тип | Ограничение |
|---|---|---|
| `id` | `bigserial` | первичный ключ |
| `received_at` | `timestamptz` | NOT NULL |
| `signal` | `text` | NOT NULL |
| `value_num` | `double precision` | NULL |
| `value_text` | `text` | NULL |

Индекс: `(signal, received_at DESC)`.

| Топик | `signal` |
|---|---|
| `cnc/lathe/x` | `x` |
| `cnc/lathe/z` | `z` |
| `cnc/lathe/program` | `program` |
| `cnc/lathe/programpercent` | `program_percent` |

Другие хвосты `cnc/lathe/…` в эту таблицу не попадают.

### `cnc_status_snapshots`

Один успешный опрос `https://cnc.kovalev.team/get/3` или `/get/5`. Тело больше 2 МБ и не-JSON отбрасываются, строка не создаётся. Колонки статуса берутся только из секций «Моточасы» и «Канал 1». Остальные секции остаются в `sections`.

| Колонка | Тип | Откуда в ответе |
|---|---|---|
| `id` | `bigserial` | первичный ключ |
| `stand_id` | `integer` | NOT NULL, `CHECK (stand_id IN (3, 5))`. Внешнего ключа на `stands` нет |
| `received_at` | `timestamptz` | NOT NULL, время приёма |
| `core_runtime_total` | `text` | «Моточасы» / «Время работы ядра (всего)» |
| `core_runtime_current` | `text` | «Моточасы» / «Время работы ядра (текущее)». По нему считается online |
| `core_restarts` | `integer` | «Количество перезапусков ядра». NULL, если это не целое |
| `channel_count` | `integer` | «Количество каналов». NULL, если это не целое |
| `channel_runtime_total` | `text` | «Канал 1» / «Время работы канала (всего)» |
| `channel_runtime_current` | `text` | «Канал 1» / «Время работы канала (текущее)» |
| `status` | `text` | «Канал 1» / «Статус канала» |
| `mode` | `text` | «Канал 1» / «Режим канала» |
| `program_time` | `text` | «Канал 1» / «Время работы программы» |
| `program_percent` | `integer` | «Процент выполнения программы», символ `%` срезается. NULL, если это не целое |
| `program_name` | `text` | «Канал 1» / «Программа» |
| `sections` | `jsonb` | NOT NULL. Разобранные секции: имя секции → пары «поле / значение» |
| `payload` | `jsonb` | NOT NULL. Исходное тело ответа |

Текстовые поля без значения в секции сохраняются пустой строкой, не NULL. Индекс: `(stand_id, received_at DESC)`.

`sections` и `payload` в JSON API не отдаются. Ответ снимка собирает колонки статуса плюс оси и ошибки.

Online для последнего снимка истинный только если оба условия выполнены:

- `received_at` не старше одной минуты;
- `core_runtime_current` менялся не раньше чем минуту назад. Момент смены — последний снимок, где текущее время ядра другое. Если у стенда все снимки с одним и тем же значением, отсчёт идёт от самого первого снимка.

Та же минута режет интервал в отчёте доступности: промежуток между снимками с неизменным ядром дольше минуты делится на online до этой минуты и offline после.

Доли статуса, режима и программы считаются по промежуткам между снимками. Промежуток обрезается двумя минутами, длинная дыра без новых снимков не растягивает старое значение на весь простой.

### `cnc_axes`

Позиции осей этого снимка. Секция с именем «Оси Канала N», поле «Перемещение по оси …». Из значения срезается «мм», запятая меняется на точку. Нечисловое значение пропускается, снимок при этом всё равно пишется.

| Колонка | Тип | Ограничение |
|---|---|---|
| `id` | `bigserial` | первичный ключ |
| `snapshot_id` | `bigint` | NOT NULL, внешний ключ на `cnc_status_snapshots.id` |
| `channel` | `integer` | NOT NULL, номер из имени секции |
| `axis` | `text` | NOT NULL, буква или имя после «Перемещение по оси » |
| `position_mm` | `double precision` | NOT NULL |

Индексы: `(snapshot_id)`, `(axis, snapshot_id)`.

### `cnc_errors`

Ошибки этого снимка. Секция называется «Ошибка» или начинается с «Ошибка_». Если «Ошибка на канале» не целое, секция пропускается.

| Колонка | Тип | Откуда в ответе |
|---|---|---|
| `id` | `bigserial` | первичный ключ |
| `snapshot_id` | `bigint` | NOT NULL, внешний ключ на `cnc_status_snapshots.id` |
| `channel` | `integer` | NOT NULL, «Ошибка на канале» |
| `code` | `text` | «Номер ошибки» |
| `reported_at` | `timestamptz` | «Время» на станке. Форматы `2.1.2006 15:04:05`, `2.1.2006 15:04`, `2006-01-02 15:04:05`, RFC3339, локальная зона сборщика. Неразобранное время — NULL |
| `message` | `text` | «Текст» |
| `description` | `text` | «Описание» |
| `action` | `text` | «Что сделать» |

Индексы: `(snapshot_id)`, `(code, reported_at DESC)`.

В журнале ошибок API к строке добавляет программу снимка и последние на тот момент температуру и влажность стенда: `sensor_readings` с `source = stand`, `metric = temp` или `humidity`, `received_at` не позже снимка. Это не колонки `cnc_errors`.

## HTTP API

Чтение, CORS открыт на GET. Истории режутся 5000 точками, в ответе тогда `truncated: true`. `from` и `to` — RFC3339, по умолчанию последние 24 часа. `stand` и `{id}` — только `3` или `5`.

| Метод | Путь | Что отдаёт |
|---|---|---|
| GET | `/api/overview` | последние климат, сигналы демо-токарного и снимки стендов 3 и 5 |
| GET | `/api/mqtt/latest`, `/api/mqtt/history` | последние значения по топикам и история топика |
| GET | `/api/sensors/latest`, `/api/sensors/history` | климат |
| GET | `/api/demo-lathe/latest`, `/api/demo-lathe/history` | сигналы демо-токарного |
| GET | `/api/cnc/latest`, `/api/cnc/history` | снимки с осями, ошибками и `online` |
| GET | `/api/analytics/stands/{id}/status` | доли статусов |
| GET | `/api/analytics/stands/{id}/modes` | доли режимов |
| GET | `/api/analytics/stands/{id}/programs` | доли программ |
| GET | `/api/analytics/stands/{id}/availability` | секунды и проценты online/offline |
| GET | `/api/analytics/stands/{id}/errors` | журнал ошибок с климатом стенда |
| GET | `/api/analytics/demo/programs` | доли программ демо-токарного |
| GET | `/api/analytics/demo/temp-humidity` | моменты, где температура и влажность демо-токарного равны в окне ±2 секунды, не больше 500 точек |
| GET | `/openapi.yaml`, `/swagger` | схема и Swagger UI |

## Запуск на сервере

Рядом с `docker-compose.yaml` нужен файл `.env`. В git его не кладут.

```bash
POSTGRES_PASSWORD=пароль_базы
MQTT_USERNAME=логин_брокера
MQTT_PASSWORD=пароль_брокера
```

В пароле базы не должно быть символов `@ : / # ?`: из него собирается `DATABASE_URL` с хостом `postgres`. Локальный `DATABASE_URL` с `127.0.0.1` в контейнер передавать не нужно.

```bash
docker compose build mqtt-reader
docker compose build api
docker compose build web
docker compose up -d
```

Сборка по одному сервису нужна на машине с небольшим объёмом памяти: три компилятора сразу могут быть убиты ядром. Повторный деплой после `git pull` — те же команды для изменившихся сервисов и снова `docker compose up -d`.

Сайт открыт на портах 80 и 443. Имя в nginx: `cnc-monitor.ru` и `www.cnc-monitor.ru`. Порт 80 отдаёт проверку Let's Encrypt по `/.well-known/acme-challenge/` и остальное перенаправляет на HTTPS. Сертификат и ключ nginx читает из `certbot/conf/live/cnc-monitor.ru/`. Каталог `certbot/` в git не входит.

Контейнер `web` не стартует, пока этих файлов нет: nginx читает их при запуске, а порт 80 в этом конфиге уже не раздаёт сайт. Первый сертификат кладут в `certbot/conf` до `docker compose up`. Продление, когда сайт уже работает:

```bash
docker compose run --rm certbot renew
docker compose exec web nginx -s reload
```

Postgres слушает `127.0.0.1:5432` на самом сервере. API с хоста не публикуется, к нему ходит nginx внутри сети Docker. Логи контейнеров режутся: три файла по 10 МБ.

Миграции из `cnc-db/migrations` применяются, когда том базы создаётся пустым. На уже заполненном томе они сами не переигрываются.

Проверка:

```bash
docker compose ps
curl -fsS https://cnc-monitor.ru/api/overview
```

Сайт: `https://cnc-monitor.ru/`. Swagger: `https://cnc-monitor.ru/swagger`. В логе сборщика должны быть `MQTT SAVED` и `CNC SAVED`:

```bash
docker compose logs --tail 50 mqtt-reader
```

## Локальная разработка

База, из каталога `cnc-db`:

```bash
docker compose up -d
```

Этот файл и корневой `docker-compose.yaml` используют один и тот же контейнер `cnc-postgres` и том `cnc-db_pgdata`. Вместе их не запускают.

Сборщик и API, из каталога проекта, в Git Bash:

```bash
./run.sh log
```

Скрипт читает `.env` (`DATABASE_URL`, `MQTT_USERNAME`, `MQTT_PASSWORD`) и поднимает оба процесса на хосте. Остановка: Ctrl+C и `./stop.sh`.

Фронт:

```bash
cd web
npm install
npm run dev
```

Открыть `http://localhost:5173`. Vite проксирует `/api` на `127.0.0.1:8080`. В контейнере этого прокси нет: там запросы пересылает `web/nginx.conf`.

## Дашборд

- **Обзор** (`/`) — стенды 3 и 5 и демо-токарный как третий стенд. Пока вкладка открыта, новая ошибка показывается красной плашкой снизу, без звука. У каждой ошибки есть переключатель «слежу / выкл», он запоминается в браузере.
- **Стенд** (`/stands/3`, `/stands/5`) — статус, режим, программа, оси, доли времени, online/offline, журнал ошибок с температурой, влажностью и программой. Журнал скачивается в CSV.
- **Демо-токарный** (`/stands/lathe`) — оси X и Z, программа, климат `demodata` и `cncmqtt`, доли программ и моменты равенства температуры и влажности.
- **История** (`/history`) — таблица сохранённых снимков, сигналов и климата. Сырой MQTT по-прежнему на `/mqtt`.
- **MQTT** (`/mqtt`) — список топиков и график выбранного.
- **Аналитика** (`/analytics`) — доступность стендов, программы демо-токарного, моменты равенства температуры и влажности. Отчёт скачивается в CSV.

Обзор и последние снимки опрашиваются раз в 5 секунд, история на графиках — раз в 30 секунд, отчёты аналитики — раз в минуту. Период на графиках и отчётах: 1 час, 6 часов или 24 часа. Это параметры `from` и `to` к API, не локальные массивы.

## Локальные демо-строки

`cnc-db/seed-demo.sql` можно загрузить вручную, если нужно посмотреть дашборд без живого брокера. Compose его не выполняет, фронтенд про него не знает. Скрипт вставляет выдуманные снимки в те же таблицы, поэтому после запуска сборщика на экране будут и они, и живые данные.

Из каталога `cnc-db`, пароль тот же, что `POSTGRES_PASSWORD`:

```bash
psql "postgres://cnc@127.0.0.1:5432/cnc" -f seed-demo.sql
```
