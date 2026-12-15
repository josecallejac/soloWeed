# Runbook

Comandos reproducibles para operar el proyecto. Los ejemplos usan PowerShell porque el entorno principal es Windows.

## Entornos

El proyecto usa dos direcciones distintas para el mismo PostgreSQL:

- Desde el notebook/host: `192.168.100.2:5435` (puerto publicado por Docker).
- Desde el contenedor web: `db:5432` (DNS y puerto internos de Compose; el
  contenedor se llama `soloweed-db`).

No intercambies estas URLs. El servidor casero que publica `soloweed.store`
ejecuta Next.js con `NODE_ENV=production`; estar alojado en casa no lo convierte
en modo de desarrollo.

## Setup Local En El Notebook

```powershell
npm install
Copy-Item .env.example .env.development.local
```

Edita solamente la copia ignorada por Git:

```text
DATABASE_URL="postgresql://soloweed:<password-url-encoded>@192.168.100.2:5435/soloweed"
NEXT_PUBLIC_SITE_URL="http://localhost:3000"
```

La base local ya contiene las migraciones y los datos migrados. No ejecutes
`npm run db:migrate` ni comandos de restauración durante un deploy normal.

## Desarrollo

```powershell
npm run dev
```

El proyecto debe seguir usando Webpack. Reinicia por completo `npm run dev`
después de cambiar variables: Next.js no recarga el entorno con hot reload.

La preview simulada está disponible en desarrollo en
`/precios/friendlygrow-preview`. Sus datos y enlaces están aislados de
PostgreSQL; las fichas reales `/productos/...` sí requieren la base.

La canasta inteligente (`/canasta`) es deliberadamente local al navegador: conserva
la clave v1 de productos, agrega cantidades de 1 a 99 y guarda el despacho bajo
`soloweed:basket-shipping:v1`. El botón Compartir genera un fragmento `#v=1` con
IDs, cantidades y valores de despacho; no envía esa información en la query ni la
persiste en PostgreSQL. Al abrir un enlace se muestra una vista previa y el usuario
debe elegir `Reemplazar local` o `Mezclar con local`.

Las alertas se guardan localmente y vuelven a consultar los precios al abrir la
página o cuando la pestaña recupera el foco (con una espera de 30 segundos para no
duplicar peticiones). Desde `/alertas` puedes activar Web Push por dispositivo; no
se crea una cuenta ni se asocian los objetivos a una identidad. Al activar Push,
los objetivos se sincronizan con un identificador anónimo del dispositivo. La activación y sus
gates operativos están descritos en `Alertas push por dispositivo` más abajo.

Las páginas públicas indexables de crecimiento usan rutas canónicas separadas de los
filtros temporales del home:

- `/categorias/<slug>` para una categoría curada (el slug elimina acentos y conserva
  palabras legibles como `filtros-y-boquillas`).
- `/marcas/<brandKey>` para una marca cuyo `brandKey` ya forma parte de sus URLs de
  producto.

Ambas rutas muestran solo comparaciones con ofertas activas en dos o más tiendas,
incluyen metadata/JSON-LD y reutilizan la paginación del catálogo. `/sitemap.xml`
las agrega únicamente cuando existen productos comparables en la base viva; no se
generan rutas durante el build seguro sin PostgreSQL.

## Docker En El Servidor Casero

Docker se versiona en `Dockerfile` y `docker-compose.yml`. Antes del primer uso,
confirma la imagen y el volumen que ya utiliza la base existente:

```bash
docker inspect soloweed-db --format '{{.Config.Image}}'
docker inspect soloweed-db --format '{{range .Mounts}}{{println .Name .Destination}}{{end}}'
```

Copia la plantilla y completa la contraseña, la imagen exacta y el nombre del
volumen existente. El volumen está declarado como `external`, por lo que Compose
fallará en vez de crear silenciosamente una base vacía.

```bash
cp .env.docker.example .env.docker.local
```

Dentro de `.env.docker.local`, `DATABASE_URL` debe apuntar a `db:5432` y
`NEXT_PUBLIC_SITE_URL` a `https://soloweed.store`.
La contraseña incluida en la URL debe estar codificada para URL.

Valida sin imprimir el entorno resuelto y despliega con el script dedicado:

```bash
docker compose --env-file .env.docker.local config --quiet
DEPLOY_ENV_FILE=.env.docker.local bash deploy.sh
docker compose --env-file .env.docker.local ps
curl -fsS http://127.0.0.1:8093/api/health
```

`deploy.sh` ejecuta `NODE_ENV=development npm ci --include=dev` y `npm run build`
en el host bajo `flock` compartido con el dispatch de alertas, adaptando `db:5432`
al host PostgreSQL local (`127.0.0.1:5435`). Construye solo la imagen web, crea
antes del swap un backup comprimido con checksum en
`/mnt/ollama_models/backups/soloweed/pre-deploy` y conserva las 7 copias más
recientes (el scrape semanal escribe por separado en `pre-scrape`). Si el build,
el swap o el healthcheck falla, mantiene la base existente y restaura la imagen
anterior. No hace `git checkout`, no ejecuta Prisma migrate y no recrea el servicio
PostgreSQL. No uses `docker compose restart` para cambiar variables: un restart no
recrea el contenedor.

Cada imagen lleva `SOLOWEED_RELEASE_SHA` y `SOLOWEED_BUILD_TIME`. El script toma
la SHA del árbol actual (o `EXPECTED_RELEASE_SHA` si el webhook la fija), exige
que `/api/health` reporte esa misma SHA y valida `/`, `/sitemap.xml` y, si se
define, `SMOKE_PRODUCT_URL`. El healthcheck espera hasta 90 segundos por defecto.
Si falla una de esas comprobaciones restaura la imagen anterior; el rollback
solo exige que la aplicación vuelva a estar sana.

El webhook del servidor debe invocar la entrada versionada
`bash scripts/deploy-webhook.sh <sha-completa>`. El wrapper toma un lock antes de
`fetch`/checkout, delega en `deploy.sh` y, si el deploy falla, restaura el checkout
a la SHA previa. El script asume que la base existente ya está ejecutándose y que
el volumen externo está presente.

Opcionalmente, `PRICING_DEMO_TOKEN=<token-largo-y-aleatorio>` habilita la preview
simulada dentro del Docker productivo en `/precios/<token>`. Si no se define, la
preview permanece deshabilitada en producción.

## Build Y Verificacion

```powershell
npm run lint
npm run build
```

El `prebuild` bloquea URLs de Railway heredadas antes de que Next consulte
PostgreSQL. Para un build deliberadamente sin acceso a la base, define
`SKIP_DATABASE_STATIC_PARAMS=1`; esa opción omite los static params de productos.

`npm run dev` usa `scripts/dev.mjs` para iniciar Next con Webpack y mantener
`AGENTS.md` intacto aunque el entorno detecte un agente de código.

## Tests

```powershell
npm run test
```

Las pruebas unitarias no consultan PostgreSQL. Las pruebas de integración se
ejecutan explícitamente con `npm run test:integration`; nunca las apuntes a la
base productiva.

## E2E

Las pruebas Playwright y el seed comparten una guarda de destino. Exigen
`E2E_DATABASE=1`, protocolo PostgreSQL, host `localhost`/`127.0.0.1` y base Y
usuario exactamente `soloweed_e2e`. No se admiten parametros de conexion que
puedan redirigir el destino; solo se permite opcionalmente `schema=public`.
Los errores de validacion no imprimen la URL ni las credenciales.

El seed valida la URL antes de importar/crear Prisma y fija la URL validada en su
cliente. Antes del primer borrado comprueba tambien la identidad real: base,
usuario y usuario de sesion de QA, esquema `public`, propiedad de la base y rol
sin superusuario, creacion de bases/roles, replicacion, bypass de RLS ni membresias.
Playwright verifica esa identidad en su global setup antes de ejecutar pruebas.
No reutiliza un servidor Next.js ya iniciado. `--list` solo enumera casos y no
conecta a PostgreSQL ni ejecuta el global setup.

En una instancia PostgreSQL desechable dedicada a QA, su administrador prepara
una unica vez el rol y la base. Estas instrucciones no se ejecutan en produccion:

```sql
CREATE ROLE soloweed_e2e LOGIN PASSWORD '<password-de-QA>'
  NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
CREATE DATABASE soloweed_e2e OWNER soloweed_e2e;
```

Con esa instancia de QA en el puerto `5432`, usar su contraseña URL-encoded y
verificar la identidad ANTES de migrar o cargar fixtures:

```powershell
$env:E2E_DATABASE="1"
$env:DATABASE_URL="postgresql://soloweed_e2e:<password-de-QA-url-encoded>@127.0.0.1:5432/soloweed_e2e"
npx tsx scripts/verify-e2e-database.ts
if ($LASTEXITCODE -ne 0) { throw "Conexion E2E rechazada; no continuar." }
npx prisma migrate deploy
if ($LASTEXITCODE -ne 0) { throw "Migracion de QA fallida; no cargar fixtures." }
npx tsx scripts/seed-e2e.ts
if ($LASTEXITCODE -ne 0) { throw "Seed E2E rechazado o fallido; no continuar." }
$previousSkipStaticParams=$env:SKIP_DATABASE_STATIC_PARAMS
try {
  $env:SKIP_DATABASE_STATIC_PARAMS="1"
  npm run build
  if ($LASTEXITCODE -ne 0) { throw "Build QA fallido; no iniciar E2E." }
} finally { $env:SKIP_DATABASE_STATIC_PARAMS=$previousSkipStaticParams }
npx playwright install chromium
npm run test:e2e -- --project=chromium
```

El workflow de GitHub Actions crea su propio servicio PostgreSQL y provisiona el
rol restringido `soloweed_e2e`. Verifica identidad/permisos antes de migraciones y
seed; el usuario administrador del servicio se usa solo para provisionar QA, no
para Prisma, el seed ni las pruebas. Estos checks no certifican una corrida real
de CI hasta que el workflow se ejecute. No uses la `DATABASE_URL` del `.env`
productivo para este flujo; restaura las variables de tu shell al terminar.

Playwright inicia `npm run start` para probar el build existente. La compilacion
es un requisito previo; no usa el servidor de desarrollo ni reutiliza uno ya
iniciado. CI aplica tambien `npm audit --audit-level=high` al arbol completo,
incluidas las herramientas de desarrollo. Los avisos moderados siguen visibles.
En CI `ONNXRUNTIME_NODE_INSTALL=skip` evita descargas CUDA opcionales; el job no
valida matching por embeddings ni requiere GPU.

Validacion local del 2 de noviembre de 2026: el provisionado del workflow,
migraciones, seed repetido y global setup aislado pasaron en PostgreSQL 16.13
desechable. Verificador y seed rechazaron ocho configuraciones de identidad o
permisos inseguras sin alterar los fixtures. Esto no ejecuta GitHub Actions ni
pruebas en navegador. Evidencia local en `scratch/a02-postgres-review/`.

### Integracion de curacion protegida

`npm run test` excluye `tests/curation-persistence.integration.test.ts`. Para
ejecutarla, usar un PostgreSQL desechable ya migrado mediante el flujo QA anterior,
con `E2E_DATABASE=1`, URL/base/usuario `soloweed_e2e` y `CURATION_DB_TEST=1`:

```powershell
$env:CURATION_DB_TEST="1"
npx tsx --test tests/curation-persistence.integration.test.ts
if ($LASTEXITCODE -ne 0) { throw "Integracion de curacion fallida; revisar logs de QA." }
```

La suite verifica las guardas de A02 antes de crear Prisma, usa prefijos de
fixtures unicos y los limpia al finalizar. CI la ejecuta expresamente con su
servicio QA. No ejecutar el script principal de curacion para validar estas
pruebas: el script principal consulta la base activa incluso en dry-run.

La persistencia de curacion bloquea y revalida filas dentro de Serializable;
no mueve una oferta que haya adquirido `productId` desde el descubrimiento.
Productos de >=4 tiendas no cambian identidad ni ofertas existentes. Las
adiciones automaticas solo aceptan nuevas tiendas, una oferta por tienda, GTIN
con checksum valido y titulo/modelo/marca/categoria exactos. Las propuestas
ambiguas se omiten; no se relajan reglas globales de matching.

Las consultas de sesion durante renderizado tampoco limpian cookies ni filas.
La revocacion se ejecuta en logout y el login exitoso reemplaza la cookie desde
su Server Action. No se introduce una limpieza masiva automatica de sesiones.
Referencia: [restricciones de cookies de Next.js](https://nextjs.org/docs/app/api-reference/functions/cookies).

### Rate limit de login interno y migración pendiente

El login interno (`/interno/login`) implementa mitigación de fuerza bruta atómica y persistente en PostgreSQL mediante la tabla `AuthRateLimit`:
- **Límites independientes**: máximo 5 intentos por cuenta y máximo 20 intentos por IP en una ventana de 15 minutos. Todos los intentos consumen cupo (incluso exitosos) para garantizar atomicidad concurrente y no borrar contadores ante carreras.
- **Header confiable (`AUTH_TRUSTED_IP_HEADER`)**: por defecto `none` (ignora encabezados IP y usa bucket conservador compartido). Solo debe cambiarse a `x-real-ip` o `cf-connecting-ip` si el origen está estrictamente detrás de un reverse proxy que sobreescribe la cabecera. `X-Forwarded-For` se ignora siempre.
- **Migración aditiva (`20261113090000_auth_rate_limit`)**: está preparada en `prisma/migrations/`. La aplicación en la base de datos viva REQUIERE autorización explícita previa; no forma parte de un deploy normal. Se aplica exclusivamente mediante `npx prisma migrate deploy` en una ventana controlada. Nunca ejecutar `prisma migrate dev` en producción.
- **Transporte HTTPS efímero en pruebas E2E de login**: en navegadores como WebKit sobre Windows, la API `context.cookies()` no reporta confiablemente SameSite (`None` observado para cookies sintéticas Lax), y el transporte HTTP no reproduce fielmente las restricciones de cookies `Secure`. La prueba de login usa un proxy HTTPS efímero en loopback (`127.0.0.1`) que replica el transporte `Secure`, asegura la revocación real de sesión en base de datos al cerrar sesión y valida directamente en el wire que la cabecera `Set-Cookie` emitida contiene `SameSite=lax; Secure; HttpOnly`.
- **Generación local de certificados temporales para E2E**: no usar certificados versionados, no instalar CAs globales ni usar `NODE_TLS_REJECT_UNAUTHORIZED=0`. En CI se generan automáticamente en `$RUNNER_TEMP`. En entorno local, se pueden generar certificados temporales en un directorio efímero o ignorado:
  ```powershell
  # Ejemplo PowerShell (rutas absolutas locales, sin versionar)
  openssl req -x509 -newkey rsa:2048 -nodes -sha256 -days 1 -keyout "$PWD/scratch/qa-tls-key.pem" -out "$PWD/scratch/qa-tls-cert.pem" -subj "/CN=127.0.0.1" -addext "subjectAltName=DNS:localhost,IP:127.0.0.1"
  $env:E2E_TLS_KEY_FILE = "$PWD/scratch/qa-tls-key.pem"
  $env:E2E_TLS_CERT_FILE = "$PWD/scratch/qa-tls-cert.pem"
  npm run test:e2e
  ```
  O en Bash:
  ```bash
  openssl req -x509 -newkey rsa:2048 -nodes -sha256 -days 1 -keyout "/tmp/qa-tls-key.pem" -out "/tmp/qa-tls-cert.pem" -subj "/CN=127.0.0.1" -addext "subjectAltName=DNS:localhost,IP:127.0.0.1"
  export E2E_TLS_KEY_FILE="/tmp/qa-tls-key.pem"
  export E2E_TLS_CERT_FILE="/tmp/qa-tls-cert.pem"
  npm run test:e2e
  ```


### Avisos de herramientas de desarrollo

Se aplicaron parches a adm-zip, js-yaml, brace-expansion, browserslist y zod.
Los consumidores modernos de minimatch 10 usan mediante override 11.0.1;
los plugins que requieren la API callable de minimatch 3 conservan esa rama.
`npm audit --audit-level=high` incluye desarrollo y pasa sin altos ni criticos.
`npm audit` sin umbral sigue informando avisos moderados derivados de minimatch
3 en ESLint y sus plugins; no se filtran ni se silencian esos avisos.

Los plugins de React/imports/accesibilidad actuales aun declaran minimatch 3
y peers de ESLint 9. Forzar minimatch 11 globalmente o cambiar a ESLint 10
requiere una migracion de herramientas con compatibilidad y reglas verificadas.
ESLint 9.39.5 tambien informa fin de soporte; esa migracion queda pendiente.
El aviso del mantenedor identifica [minimatch 11.0.1 como parche](https://github.com/isaacs/minimatch/security/advisories/GHSA-g3hv-75wg-m249).

## Healthcheck

El deploy nuevo exige siempre `/api/health` completo y la SHA esperada. Si debe
revertir, valida que la imagen anterior vuelva a servir una portada `2xx`; la
frescura puede seguir fallando por una causa de datos externa a ambas imágenes.

El contenedor puede verificar disponibilidad real de la app y PostgreSQL con:

```text
GET /api/health
```

Responde `200` solo cuando la base está disponible y el catálogo está fresco;
responde `503` si la base falla, el catálogo está vacío o alguna tienda habilitada
no alcanza la cobertura de frescura requerida. El `docker-compose.yml` versionado ya usa este
endpoint como healthcheck de readiness de la app.

El JSON incluye `release.sha` y `release.builtAt` para confirmar qué commit está
sirviendo el host. La respuesta usa `Cache-Control: no-store` y
`X-Robots-Tag: noindex, nofollow`, por lo que no se debe cachear ni indexar.

Para auditar qué evidencia sigue rastreada en Git sin borrar nada, ejecuta
`npm run ops:reports`. El modo `--strict` se reserva para después de respaldar y
autorizar la limpieza; los reportes históricos deben permanecer en el volumen
operativo `catalog-audit-data`.

## Monitoreo Y Backups Del Servidor

Estos scripts se ejecutan **en el host Linux** que tiene el `docker-compose.yml`;
no los ejecutes desde una estación de trabajo contra producción.

```bash
# Instalación reproducible para el usuario que ejecuta Docker. El timer push
# queda opt-in y se habilita solo después de migrar y configurar sus secretos.
bash scripts/ops/install-systemd-user.sh

# Inspección de los tres timers base y sus próximas ejecuciones.
systemctl --user list-timers --all soloweed-backup.timer soloweed-catalog.timer soloweed-healthcheck.timer

# Ejecuciones manuales (el runner semanal escribe en la base productiva).
bash scripts/ops/run-backup-scheduled.sh
bash scripts/ops/run-weekly-catalog-scheduled.sh
bash scripts/ops/run-price-alerts-scheduled.sh
bash scripts/ops/check-health.sh
```

### Alertas push por dispositivo

La pantalla `/alertas` conserva las alertas en el navegador y permite activar Web
Push sin cuenta. El navegador entrega una suscripcion por dispositivo; el servidor
guarda solo su payload cifrado y un token de gestion en cookie HttpOnly. En iPhone o
iPad, primero hay que agregar el sitio a la pantalla de inicio y abrirlo como PWA;
Safari solo expone Web Push en ese contexto.

Antes de habilitar el timer en el host, agrega al `.env` ignorado:

```text
WEB_PUSH_VAPID_PUBLIC_KEY=<clave-publica>
WEB_PUSH_VAPID_PRIVATE_KEY=<clave-privada>
WEB_PUSH_VAPID_SUBJECT=mailto:operaciones@soloweed.store
PUSH_SUBSCRIPTION_ENCRYPTION_KEY=<32-bytes-base64url-o-64-hex>
```

Genera VAPID con `npx web-push generate-vapid-keys` y genera la clave de cifrado
con un gestor de secretos. No las incluyas en Git, logs, capturas ni reportes.
La migracion es aditiva y debe aplicarse de forma explicita en el servidor antes
de publicar la app y activar el timer:

```bash
# Backup verificable obligatorio antes de cambiar el esquema.
bash scripts/ops/run-backup-scheduled.sh
# Tras construir la imagen candidata, aplica la migracion con esa imagen.
docker compose --env-file .env build soloweed
docker compose --env-file .env run --rm --no-deps soloweed npx prisma migrate deploy
ENABLE_PRICE_ALERTS_TIMER=1 bash scripts/ops/install-systemd-user.sh
systemctl --user list-timers --all soloweed-price-alerts.timer soloweed-price-alerts-retry.timer
```

La operación de alertas Web Push se divide en dos timers desacoplados:
1. **Refresco diario y detección (`soloweed-price-alerts.timer`)**:
   Corre una vez al día a las 09:00 de America/Santiago. Refresca exclusivamente las
   páginas de tiendas de productos con alertas activas, exige que el backup PostgreSQL
   más reciente tenga menos de 36 horas con checksum válido, y comparte lock con el
   catálogo semanal (`soloweed-catalog-weekly.lock`) para evitar escrituras de scraping
   concurrentes. Detecta cruces de precio, evalúa el rearme y genera filas en la outbox
   `WebPushDelivery`.
2. **Despacho frecuente y reintentos (`soloweed-price-alerts-retry.timer`)**:
   Corre cada 5 minutos (`OnCalendar=*:0/5`) ejecutando `npm run price-alerts:run -- --deliver-only`
   con log diario rotado (`price-alerts-retry-YYYYMMDD.log`) y cortocircuito antes de crear
   filas `WebPushRun` cuando la outbox no tiene entregas vencidas.
   Tiene su propio lock (`PRICE_ALERT_DISPATCH_LOCK_FILE`, por defecto en
   `/tmp/soloweed-price-alerts-dispatch.lock`), no ejecuta scraping ni verificación de
   backup en cada tick, y procesa la outbox pendiente respetando con precisión los
   plazos de reintento de 5 minutos y 30 minutos.

Las entregas implementan garantías de outbox:
- **Claims atómicos y leases**: Se reclaman mediante actualización condicional a estado
  `sending` con lease temporal (`CLAIM_LEASE_MS = 2h`), exigiendo coincidencia de snapshot
  (`attempts`, `nextAttemptAt <= now` y alertas/suscripciones habilitadas). Un worker que no
  concrete la entrega dentro de la lease permite su recuperación automática.
- **Límite de 3 intentos y backoff**: El límite operativo es de 3 intentos totales. El backoff
  efectivo entre intentos es de 5 minutos (tras el primer fallo) y 30 minutos (tras el segundo
  fallo). Al fallar el tercer intento, la entrega pasa a `status: "failed"` definitivamente
  (no se alcanza el retardo de 6h, el cual queda como constante de salvaguarda fuera de alcance).
- **Fallos parciales y preservación de éxito**: Las entregas no agrupadas ($\le 3$) se
  despachan individualmente. Si una entrega falla por causa transitoria (503/429/timeout),
  no se abortan las demás entregas de la misma suscripción; si al menos una entrega tiene
  éxito, se actualiza `lastSuccessAt` en la suscripción. En lotes agrupados ($\ge 4$), cada
  entrega se clasifica individualmente por su número real de intentos ante un fallo del lote.
- **Limpieza de endpoints caducados**: Respuestas HTTP 404 o 410 eliminan la suscripción
  afectada y terminan sus entregas en vuelo, sin tocar otras suscripciones activas.
- **Protección de datos y secretos**: Ante fallos de entrega, `lastError` almacena
  únicamente el código HTTP numérico o un mensaje genérico seguro, impidiendo la persistencia
  de URLs de endpoint, tokens o payloads en base de datos.
- **Distinción de estados**: CLI y procesos finalizan con código de salida 0 para `ok`,
  2 para `degraded` (fallos parciales o refresco degradado con outbox atendido) y 1 para
  `failed` (incluyendo configuración VAPID/cifrado ausente con outbox pendiente).
  Notifier de Telegram reporta explícitamente fallos parciales sin marcar `ok`.
El runner ignora los limites generales de refresco y usa cobertura completa por
defecto. Si hace falta acotarlo temporalmente, usa solo `PRICE_ALERT_REFRESH_LIMIT`,
`PRICE_ALERT_REFRESH_STORES` o `PRICE_ALERT_REFRESH_STALE_HOURS` en el entorno del
timer; no reutiliza `REFRESH_LIMIT`, `REFRESH_STORES` ni `REFRESH_STALE_HOURS` del
scrape semanal.

Para exigir Web Push en el gate funcional de una release ya migrada, ejecuta:

```bash
RELEASE_REQUIRE_PUSH=1 EXPECTED_RELEASE_SHA=<sha-completa> \
  bash scripts/ops/verify-release.sh
```

Para fijar qué release debe responder el monitor, exporta
`EXPECTED_RELEASE_SHA=<sha-completa>` junto con `HEALTH_URL`. El monitor puede
notificar por `HEALTHCHECK_WEBHOOK_URL` y, si se configuran los secretos del host,
por Telegram. Las alertas Telegram tienen deduplicación por estado y un aviso de
recuperación; el estado queda en `reports/ops/` y nunca contiene el token.

El chequeo de rendimiento público es de solo lectura:
`npm run ops:performance`. Usa `PERF_URL` para revisar otro host y `--strict`
solo cuando el entorno tenga los límites esperados. `PERF_TIMEOUT_MS` limita cada
petición (15 s por defecto) para que un host caído no deje el monitor colgado.

Variables opcionales:

```bash
BACKUP_DIR=/mnt/backups/soloweed RETENTION_DAYS=30 COMPOSE_ENV_FILE=.env sudo scripts/ops/backup-postgres.sh
# El deploy usa el mismo script con retención por cantidad:
BACKUP_DIR=/mnt/ollama_models/backups/soloweed RETENTION_COUNT=7 COMPOSE_ENV_FILE=.env sudo scripts/ops/backup-postgres.sh
HEALTHCHECK_WEBHOOK_URL='https://<webhook>' scripts/ops/check-health.sh
```

Telegram usa la Bot API. Crea el bot con `@BotFather`, guarda el token solo en el
`.env` del servidor, envía `/start` al bot y define el chat numérico obtenido en:

```text
SOLOWEED_TELEGRAM_BOT_TOKEN=<token-del-bot>
SOLOWEED_TELEGRAM_CHAT_ID=<chat-id>
```

El token no se necesita para construir ni publicar la aplicación. Si falta, los
timers siguen funcionando y dejan el detalle en el journal.

El backup usa un lock, comprueba que `db` esté corriendo, ejecuta `pg_dump` con
`pipefail`, valida gzip y escribe el dump y su `.sha256` de forma atómica. Para
probar una restauración sin tocar producción, usa un dump copiado a una carpeta
temporal del notebook o del host:

```bash
scripts/ops/restore-postgres-test.sh /ruta/soloweed-20260813T120000Z.sql.gz
```

Si existe el archivo hermano `.sha256`, el script valida el checksum antes de
abrir el contenedor temporal.

El comando crea un contenedor PostgreSQL efímero, valida tablas y cuenta
`Store`, `Product` y `Offer`, y lo elimina incluso si la restauración falla.

Los timers versionados sustituyen a cron: el backup corre diariamente a las 03:15,
el healthcheck arranca cinco minutos después del boot y se repite cada 15 minutos,
y el catálogo corre los lunes a las 11:00 (hora local del host). Los timers tienen
`Persistent=true`, por lo que una ejecución perdida mientras el servidor estaba
apagado se recupera al volver a encenderlo. El catálogo reintenta una vez después
de 30 minutos y avisa por Telegram si ambos intentos fallan.

El cuarto timer, `soloweed-price-alerts.timer`, corre cada dia a las 09:00 de
America/Santiago y
refresca solo los productos vigilados. Requiere un backup reciente con checksum
valido, comparte lock con el catalogo y reintenta las entregas push desde el
outbox; un endpoint 404/410 se elimina junto con sus alertas.

El healthcheck de Docker expone el estado `healthy`/`unhealthy`, pero Docker
Compose no reinicia automáticamente un contenedor solo por quedar `unhealthy`.
Usa el monitor anterior para alertar y define cualquier reinicio automático de
forma explícita en la operación del servidor.

`CATALOG_FRESHNESS_HOURS` controla la ventana exigida por `/api/health`; por defecto
son 192 horas. `CATALOG_MIN_FRESH_PERCENT` exige, por defecto, que al menos el 90%
de las ofertas curadas de CADA tienda habilitada se haya observado dentro de esa
ventana. Se admiten porcentajes mayores que 0 y hasta 100, incluidos decimales;
un valor ausente, vacio o invalido usa 90. La fecha limite se incluye en la ventana.

El denominador son ofertas con `productId` asignado, el mismo alcance que usa el
refresco de precios. Incluye ofertas con y sin stock; excluye tiendas deshabilitadas
y filas historicas sin producto. Una tienda habilitada sin ofertas curadas tiene
estado `empty` y hace fallar readiness. Si no hay ofertas curadas en ninguna tienda,
el estado global es `catalog=empty`.

La respuesta agrega `coverage`: `totalOffers`, `freshOffers`, `percent`,
`minFreshPercent` y `stores`. Cada tienda incluye ID, nombre, conteos, porcentaje,
ultima observacion y estado `fresh`, `stale` o `empty`. El porcentaje global es
ponderado por ofertas; no permite ocultar una tienda desactualizada. Los porcentajes
se muestran con hasta dos decimales, pero el umbral se compara sin redondear.
`lastScrapeAt` indica la observacion mas reciente de las ofertas curadas y no basta
por si sola para acreditar frescura. Si PostgreSQL falla, `coverage=null` y
`catalog=unknown`.

Este criterio mas estricto tambien se aplica al healthcheck de Docker, al monitor
y al gate del deploy, que ya exigen `catalog=fresh`. Antes de publicar esta candidata,
revisar la cobertura real y cualquier ajuste operativo del umbral; el codigo local
no comprueba el estado actual del servidor ni modifica su entorno.

## Informe B2B

El panel privado para growshops está en `/interno/inteligencia-precios`. Desde allí un
administrador puede generar, rotar o desactivar un token de solo lectura para
`/precios/<token>`. Solo se muestran tiendas habilitadas y rotar el token invalida el
enlace anterior.

El informe compartible incluye posición frente a la mediana, alertas de rebajas,
brecha de surtido y tráfico referido a la tienda desde `/ir`. Los clics son agregados
y no representan ventas. Los botones de contacto pueden medirse en Umami con el evento
`b2b-contacto`; configura `NEXT_PUBLIC_CONTACT_EMAIL` y, opcionalmente,
`NEXT_PUBLIC_CONTACT_WHATSAPP` en el entorno del servidor.

La analítica pública usa eventos agregados (`busqueda-enviada`, `clic-tienda`,
`favorito-agregado`, `canasta-agregada`, `lista-compartida` y `lista-importada`) para
medir el embudo sin enviar la consulta ni los IDs de una lista compartida. Umami es
opcional: si falta el script o un bloqueador lo intercepta, las acciones siguen
funcionando y `/ir` conserva el registro server-side del clic.

Los CSV de `reports/catalog-audit` se guardan en el volumen Docker
`soloweed-catalog-audit` y sobreviven a la recreación del contenedor web. Puedes
personalizar el nombre con `CATALOG_AUDIT_VOLUME_NAME` en `.env.docker.local`.

`npm run test` ejecuta todos los archivos `tests/*.test.ts` mediante `tsx --test`,
incluidos los checks de password, exportacion de catalogo, matching y catalogo.

Para correr un solo archivo:

```powershell
npx tsx --test tests/matching.test.ts
```

## Scraping

Scrape normal:

```powershell
npm run scrape
```

Scrape limitado recomendado para validar cambios:

```powershell
$env:SCRAPE_LIMIT_PER_STORE="20"; $env:SCRAPE_DELAY_MS="100"; npm run scrape
```

Scrape de una tienda especifica:

```powershell
$env:SCRAPE_STORES="astrogrowshop"; $env:SCRAPE_LIMIT_PER_STORE="20"; $env:SCRAPE_DELAY_MS="100"; npm run scrape
```

Variables utiles:

- `SCRAPE_LIMIT_PER_STORE`: limita productos por tienda.
- `SCRAPE_DELAY_MS`: pausa entre requests.
- `SCRAPE_TIMEOUT_MS`: timeout de requests.
- `SCRAPE_STORES`: filtra tiendas por slug/configuracion.
- `SCRAPE_STORE_CONCURRENCY`: tiendas simultáneas (3 por defecto, máximo 6).
- `SCRAPE_SAVE_BATCH_SIZE`: ofertas por lote de persistencia (100 por defecto).

## Catálogo semanal combinado

`npm run catalog:weekly` combina el descubrimiento y el refresco de ofertas
vinculadas. Mantiene una petición activa por tienda y procesa hasta tres tiendas
en paralelo; `REFRESH_LIMIT` puede limitar páginas de refresco para una prueba.

```bash
SCRAPE_STORE_CONCURRENCY=3 npm run catalog:weekly
```

En el servidor casero se ejecuta desde el checkout del host, no dentro de la
imagen web (la imagen productiva no incluye `tsx` ni los scripts de operación).
`run-weekly-catalog-scheduled.sh` es la entrada del timer: llama al runner,
reintenta una vez a los 30 minutos y registra los cambios de estado en Telegram.

El runner usa `flock`, crea un backup PostgreSQL, guarda un snapshot temporal de
los enlaces de productos de 4+ tiendas, ejecuta el comando y verifica el snapshot
antes de devolver éxito. No instala dependencias ni ejecuta migraciones.

## Verificación funcional de release

Además del healthcheck, `deploy.sh` ejecuta `scripts/ops/verify-release.sh`. El
verificador consulta la SHA y frescura, exige al menos una landing de categoría y
una de marca en el sitemap, prueba ambas rutas con HTTP 200 y confirma que
`/api/canasta` procese 50 IDs. Así un commit antiguo no puede declararse correcto
solo porque el contenedor esté `healthy`.

## Scrape Completo Frugal (Tokens)

Un scrape completo + sus diagnosticos generan mucho output (logs de MB, cientos de
warnings, decenas de fotos). Para no fundir el presupuesto de tokens, **el output crudo
nunca debe entrar al contexto del hilo principal**: se procesa en un subagente (que
tiene su propia ventana) o via scripts que emiten un resumen de pocas lineas.

Reglas duras: nunca `Read`/`cat`/`tail` de `reports/catalog-audit/*.log` ni de logs de
scrape crudos; nunca un `Monitor` que vuelque el cuerpo del log (solo grep de `Done.` +
`tasklist node.exe`); nunca `Read` de imagenes en lote fuera de un subagente.

### Patron desacoplado del harness

Los procesos largos (scrape completo, `match:image`/`match:embedding`) mueren si se
corren como tarea background del harness. Se lanzan desacoplados escribiendo a un log en
el scratchpad y se vigilan con la herramienta Monitor:

```powershell
Start-Process -FilePath "cmd.exe" -ArgumentList '/c npm run scrape > "<scratchpad>\scrape-<tienda>.log" 2>&1' -WindowStyle Hidden
```

Para vigilarlo, **una tarea background del hilo principal** (NO de un subagente) con un
loop que grepea el fin y sale, dando una sola notificacion (NO volcar el log):

```bash
LOG="<scratchpad>/scrape-<tienda>.log"
for i in $(seq 1 90); do
  grep -qE "^Done\." "$LOG" 2>/dev/null && { echo "FIN OK"; exit 0; }
  grep -qiE "npm ERR|Cannot find module|FATAL" "$LOG" 2>/dev/null && { echo "FIN ERROR"; exit 1; }
  sleep 10
done
echo "TIMEOUT"; exit 2
```

**El vigia NO puede vivir dentro de un subagente** (ensayado 16 jul 2026): el subagente
arma el watch, su turno se da por completado y la notificacion de fin no re-invoca a
nadie — el scrape termina bien pero el resultado queda colgado. El scrape en si
(`Start-Process` desacoplado) nunca muere; lo que se pierde es quien lo recoge.
Tampoco lo rescata darle al subagente un wait fijo (ej. 5 min): Monitor es asincrono
por diseño (no bloquea el turno), el sleep en foreground esta bloqueado y cada Bash
capea a 10 min — menos de lo que dura un scrape completo. Y con el digest el log ya
no entra al contexto de nadie, asi que delegar el scrape no ahorra tokens.

**El vigia debe grepear el marcador de fin REAL de cada proceso** (mirar los ultimos
`console.log` del script antes de armarlo): scrape → `^Done\.`; `match:image` →
`Revisar siempre titulo` (su leyenda final); `match:embedding` → `alta certeza sem`.
Un vigia armado con el marcador equivocado espera su timeout completo en vano.

**Siempre redirigir dentro de `cmd.exe /c ...`, nunca con `>` directo de PowerShell**:
PS 5.1 escribe UTF-16 LE en la redireccion nativa y los digests (que leen UTF-8) no
parsean ninguna linea — fallan ruidosamente (exit 1) pero es mejor evitarlo.

El scrape completo de 4 tiendas no cabe en la ventana de kill: correr **por tienda**
(`$env:SCRAPE_STORES="astrogrowshop"`), una a la vez, **con un nombre de log distinto
por tienda** (`scrape-astrogrowshop.log`, `scrape-fumetas.log`, ...) — reusar el mismo
path trunca el log anterior y el digest solo ve la ultima tienda corrida.

### Digest del scrape (en vez de leer el log)

```powershell
npx tsx scripts/scrape-digest.ts snapshot                        # ANTES del scrape (para el delta)
# ... correr el scrape por tienda, un log por tienda ...
npx tsx scripts/scrape-digest.ts "<scratchpad>\scrape-<tienda>.log" # digest: saved/skipped/failed + warnings contados + ofertas nuevas
```

Si el digest no reconoce ninguna linea, sale con exit 1 y NO imprime el delta (para no
sugerir falsamente "0 ofertas nuevas") — revisar el path del log y su encoding.

### Triage de matching (en vez de leer el log de MB)

`scripts/triage-matches.ts` parsea un log de `match:image` o `match:embedding`, aplica
los filtros de rechazo estandar (reutiliza `scoreSuggestion`; ademas categoria distinta,
tienda-ya-en-el-producto, congelado 4t, ratio de precio, foto-wildcard) contra el estado
ACTUAL de la BD y escribe un CSV compacto de candidatos, imprimiendo solo conteos + los
ambiguos a foto:

```powershell
$env:MATCH_IMG_MAX_DIST="60"; Start-Process cmd.exe -ArgumentList '/c npm run match:image > "<scratchpad>\img.log" 2>&1' -WindowStyle Hidden
Start-Process cmd.exe -ArgumentList '/c npm run match:embedding > "<scratchpad>\emb.log" 2>&1' -WindowStyle Hidden  # despues de match:image (puebla cache)
npx tsx scripts/triage-matches.ts "<scratchpad>\emb.log"
```

Env de triage: `TRIAGE_RATIO_MAX` (1.40), `TRIAGE_STRONG` (0.70), `TRIAGE_FREQ_MAX` (3),
`TRIAGE_FROZEN` (4).

**El bucket "fuerte" (score >= `TRIAGE_STRONG`) NO es un pase libre sin foto.**
`scoreSuggestion` veta marca/tipo/modelo RAW/cantidad, pero el conflicto de color solo
esta cubierto en Papelillos, el de mm solo en Moledores/Repuestos/Filtros, y no hay veto
de ml/mAh ni de "quemador generico" (el motor historico de r15/r16 si los tenia — puerto
pendiente). Para Bongs/Pipas/Moledores/baterias con mm o color en el titulo, revisar por
foto tambien los "fuertes", no solo los ambiguos — sigue aplicando "la imagen propone, el
texto decide" de la seccion Matching Por Imagen mas abajo.

Los pares **huerfana-huerfana** (sin producto ancla en ningun lado) no se pueden scorear
con `scoreSuggestion` (asume un lado ya vinculado) — se escriben sin scorear a un CSV
aparte (`triage-<log>-orphan-orphan.csv`) para revision manual; son la materia prima de
productos nuevos (ver rondas r19-r29).

### Flujo recomendado

**El scrape lo corre el hilo principal** (es barato: 4 tool calls chicos por tienda y
unas pocas lineas de salida). Solo se delega a subagentes lo verdaderamente ruidoso:
los logs de MB del matching y la comparacion de fotos.

1. Hilo principal: `scrape-digest.ts snapshot` + `protect-multistore-links --save`.
2. Hilo principal, por tienda: `Start-Process` desacoplado -> vigia background -> `scrape-digest.ts <log>`.
   Despues `diagnose-stale-prestashop-offers --apply` + `prices:refresh`.
3. Subagente "diagnostico+triage": `match:image` -> `match:embedding` + `triage-matches.ts`;
   devuelve conteos + candidatos filtrados + cuantos ambiguos (pide salida COMPACTA).
4. Subagente foto (o el mismo): compara las fotos de los `<=~15` ambiguos y devuelve
   veredictos razonados; las imagenes se quedan en su contexto.
5. Hilo principal + usuario: aprobar; escribir `link-r*-reviewed.ts`; aplicar; `protect --verify`/`--save`;
   `catalog:short-desc --apply`; lint + build; commit.

Tiempos de referencia (limitado a 20 URLs/tienda): Astro 3m25s, Fumetas 3m54s.

Separar **datos** (scrape/precios/short-desc — casi gratis, todo delegado) de **juicio**
(la ronda de matching por foto — lo caro) en turnos distintos, y correr el matching por
categoria en lotes chicos (`MATCH_IMG_CATEGORIES=Bongs,Pipas`).

## Curacion De Catalogo

Antes de curar, respalda los vinculos de los productos multi-tienda (los de 4 tiendas no deben cambiar jamas):

```powershell
npx tsx scripts/protect-multistore-links.ts --save
```

Dry-run con reglas normales:

```powershell
npm run catalog:curate
```

Aplicar reglas normales aprobadas:

```powershell
$env:CURATE_MIN_STORES="2"; npx tsx scripts/curate-comparable-products.ts --apply
```

Variables:

- `CURATE_MIN_STORES=2`: minimo aprobado para curacion normal.
- `CURATE_MAX_PRODUCTS_PER_CATEGORY=20`: maximo base por categoria.

Nota: si `npm run catalog:curate -- --apply` no pasa argumentos correctamente en tu shell, usa `npx tsx scripts/curate-comparable-products.ts --apply`.

## Auto-Match

Ejemplo por categorias:

```powershell
$env:AUTO_MATCH_MIN_STORES="2"; $env:AUTO_MATCH_CATEGORIES="Bongs,Pipas"; npm run match:auto
```

## Expansion De Ofertas Curadas

```powershell
$env:EXPAND_MIN_SCORE="0.86"; npm run catalog:expand
```

## Matching Por Imagen (Diagnostico)

Encuentra pares de ofertas de tiendas distintas con la misma foto de fabricante (dHash 512 bits con recorte de margenes). Solo imprime candidatos, nunca escribe en la BD:

```powershell
npm run match:image                                          # todas las categorias
$env:MATCH_IMG_CATEGORIES="Bongs,Pipas"; npm run match:image # categorias concretas
$env:MATCH_IMG_MAX_DIST="60"; npm run match:image            # solo alta certeza
```

Distancia <= 60 es casi siempre el mismo arte de fabricante; la banda 60-140 exige mirar las fotos. **La imagen propone, el texto decide**: las tiendas reusan la misma foto para medidas distintas (14 vs 18mm), displays 24U/50U y variantes de color, asi que cada par se confirma contra titulo/precio/medidas y se aplica con un script dirigido (patron `scripts/apply-image-matching-r*.ts`, con guardia que nunca mueve ofertas ya vinculadas). Las imagenes se cachean por offerId en `MATCH_IMG_CACHE` (default `scratch/img/cache`).

## Potencial De Cobertura Total

El diagnóstico de cobertura busca ofertas huérfanas en cada tienda faltante y
clusters partidos por EAN o referencia de fabricante. Es estrictamente de solo
lectura y no admite `--apply`:

```powershell
npm run catalog:six-store
```

Genera `reports/six-store-potential.json` y `.csv`. Revisa primero los registros
`reachesAllStores=true`, confirma marca, modelo, variante, medida y cantidad, y
aplica únicamente los aprobados mediante un `link-r*-reviewed.ts` dirigido. Una
oferta vinculada nunca se mueve y un producto de 4 o más tiendas solo puede
recibir ofertas de una tienda que todavía no tenga.

Variables opcionales: `SIX_MIN_CURRENT_STORES` (default 2),
`SIX_MIN_TEXT_SCORE` (default 0.62), `SIX_TOP_PER_STORE` (default 3) y
`SIX_INCLUDE_OUT_OF_STOCK` (default 1, porque el stock no cambia la identidad).

## Crecimiento Seguro

Los diagnósticos de upgrades son solo lectura. Antes de preparar una ronda, respalda
los vinculos de productos con 3 o mas tiendas:

```powershell
npx tsx scripts/protect-multistore-links.ts --save
$env:UPGRADE_STORES="friendlygrow"; $env:UPGRADE_LEVELS="2,3,4,5"; npx tsx scripts/find-store-upgrades.ts
```

Despues de revisar manualmente cada candidato, crea un JSON explicito con esta forma:

```json
{
  "links": [
    { "offerId": 123, "productId": 456, "evidence": "EAN exacto ..." }
  ]
}
```

Validalo contra el estado actual antes de escribir mediante
`npm run catalog:growth:validate -- reports/growth-reviewed.json`. El validador no
modifica PostgreSQL, rechaza ofertas ya vinculadas, tiendas repetidas, tiendas
deshabilitadas y productos sin una tienda faltante. Los productos con 4 o mas tiendas
solo pueden recibir una oferta de una tienda nueva; nunca se mueven sus vinculos
existentes.

## Proteccion De Productos Multi-Tienda

Despues de curar y linkear, verifica que los productos protegidos conserven sus ofertas; restaura si algo se rompio:

```powershell
npx tsx scripts/protect-multistore-links.ts --verify
npx tsx scripts/protect-multistore-links.ts --restore
```

Variables: `PROTECT_MIN_STORES` (default 3) controla que productos se respaldan.

## Backfills

```powershell
npm run brand:backfill
npm run model:backfill
```

`brand:backfill` es no destructivo: no pisa `brandKey` existentes con null ni cambia `Product.brandKey` (parte de la URL publica). Las listas de marcas/aliases viven en `src/lib/matching-constants.ts`.

Si cambias slugs o keys, verifica que `brandKey`, `modelKey` y `modelSlug` sigan sincronizados.

## Seguridad HTTP, Cabeceras y Redirecciones Salientes (/ir)

El proyecto cuenta con una política de cabeceras perimetrales configurada en `next.config.ts`:

- **Content-Security-Policy (CSP) aplicada mínima vs Report-Only**:
  - Directivas forzadas: `base-uri 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'`.
  - Esta CSP mínima limita las etiquetas `<base>` exclusivamente al origen propio (`'self'`) previniendo su secuestro hacia dominios externos, bloquea la inyección de `<object>`/plugins, previene clickjacking mediante iframes y restringe el envío de formularios al origen propio.
  - *Alcance de seguridad*: Esta política estructural no constituye una protección completa contra XSS; las restricciones de scripts y estilos se mantienen deliberadamente en `Content-Security-Policy-Report-Only` (en producción) para garantizar que la hidratación de Next.js, analíticas y esquemas JSON-LD funcionen sin interrupciones.

- **Cabeceras de Privacidad y Caché (`/interno`, `/api`, `/ir`, `/precios`)**:
  - `X-Robots-Tag: noindex, nofollow` y `Cache-Control: private, no-store`.
  - Evitan que endpoints internos, técnicos o de redirección queden almacenados en intermediarios o cachés compartidas.
  - En `/ir`, evita que intermediarios y navegadores reutilicen respuestas `302` de caché. El registro de métricas en `OutboundClick` sigue siendo tolerante a fallos (best-effort), asegurando que el usuario siempre sea redirigido a la tienda incluso si la persistencia de analítica en base de datos no se completa.
  - *Limitaciones*: La cabecera `X-Robots-Tag: noindex` requiere que el bot rastree la URL para ser procesada; si un rastreador está bloqueado en `robots.txt`, no descargará la página ni leerá la cabecera (por lo que `noindex` no garantiza desindexado inmediato de URLs ya conocidas por motores de búsqueda). Asimismo, `noindex` y `no-store` no reemplazan la autenticación de usuarios.
  - *Referencias*: [MDN Content-Security-Policy](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy) y [Google Search Central - Bloqueo de indexación con noindex](https://developers.google.com/search/docs/crawling-indexing/block-indexing).

- **Redirecciones Salientes (/ir/[offerId]) y Helper Puro**:
  - La ruta `/ir/[offerId]` usa `parseSafeOfferId` para validar que el parámetro sea un entero decimal positivo seguro para PostgreSQL Int (`<= 2,147,483,647`) antes de cualquier consulta a base de datos.
  - La URL de destino es validada estrictamente por `validateOutboundUrl` (`src/lib/outbound-redirect.ts`):
    - Requiere protocolo absoluto `http:` o `https:` (esquemas case-insensitive) y un hostname no vacío.
    - Rechaza de forma estricta (sin intentar sanitizar) URLs con credenciales embebidas (`username:password@`), caracteres de control (CR, LF, TAB, C0, DEL), esquemas inseguros (`javascript:`, `data:`, `file:`), barras anómalas (`https:///path`, `https:/host`) y enlaces relativos.
    - Preserva intactos los parámetros de consulta legítimos (`query`), fragmentos (`hash`) y variantes.
    - URLs corruptas o inexistentes redirigen de forma segura a la portada (`/`) con cabeceras `noindex` y `private, no-store`, sin emitir registros de clic erróneos en base de datos.
    - El registro de métricas es tolerante a fallos de base de datos y no vuelca trazas de error con URLs completas o datos sensibles en los logs del servidor.
    - *Nota*: Por diseño de comparador de precios, `/ir` redirige a los dominios de comercios aliados dados de alta en el catálogo.

## Operaciones SEO, Fallback de Imagen y Rendimiento

### 1. Rasterizado de Fallback Social (SVG a PNG 1200x630)
El archivo fuente vectorial es `public/og-default.svg`. Para regenerar el PNG sin herramientas externas ni conexión de red:
```powershell
node -e "import('sharp').then(({default: sharp}) => sharp('public/og-default.svg').png().toFile('public/og-default.png'))"
```
Requisitos: Usa `sharp` YA instalado en dependencias. Genera `public/og-default.png` (1200x630, 4 canales) de forma determinista.

### 2. Chequeo de Rendimiento HTTP Ampliado
Comando local para medir latencia y peso de respuestas HTTP en servidor local o remoto:
```powershell
# Ejecución estándar (portada, sitemap, health):
npm run ops:performance

# Ejecución ampliada con rutas específicas y reporte JSON:
$env:PERF_URL="http://localhost:3000"
$env:PERF_SAMPLES="3"
$env:PERF_TIMEOUT_MS="15000"
$env:PERF_PRODUCT_PATH="/productos/raw/classic"
$env:PERF_CATEGORY_PATH="/categorias/papelillos"
$env:PERF_JSON_FILE="scratch/seo-release-20261118/http-perf.json"
node scripts/ops/check-public-performance.mjs --strict
```
Reglas de validación y límites:
- Validación previa completa (pre-flight) vía `parsePublicPerformanceConfig`: valida todas las opciones y sondas (`probes`) antes de ejecutar cualquier petición de red o escritura de archivo.
- Exige `PERF_URL` raíz absoluta `http:` o `https:` sin path, credenciales, query ni hash.
- Lista blanca estricta de rutas de solo lectura: exactas (`/`, `/sitemap.xml`, `/api/health`) y prefijos en español (`/productos/`, `/categorias/`, `/marcas/`). Rechaza terminantemente `/ir`, `/interno`, `/precios` o cualquier `/api` no autorizada.
- Rechaza path traversal codificado (`%2e`), backslashes, caracteres de control y espacios.
- Límites estrictos: `PERF_SAMPLES` acotado a 1..10 (default 3); `PERF_TIMEOUT_MS` acotado a 1000..30000 ms (default 15000); `maxBytes` y `maxMs` deben ser números finitos positivos.
- Política de redirecciones: `redirect: "error"`. Las rutas medidas deben ser finales y canónicas; se prohíbe el seguimiento automático de redirecciones hacia endpoints internos o externos.
- `probeTarget` valida argumentos antes de cualquier fetch; un error en cualquier muestra invalida el objetivo bajo `--strict`.
- Fallo al guardar el JSON solicitado interrumpe el script con error explícito.

### 3. Chequeo de Línea Base Móvil en Navegador (Laboratorio Playwright)
Runner determinista con perfil Google Pixel 7 para medir métricas Navigation y Paint Timing:
```powershell
# Requiere servidor web levantado en loopback (ej. npm run start) y base de datos QA:
$env:DATABASE_URL="postgresql://soloweed_e2e:qa@127.0.0.1:1/soloweed_e2e"
$env:E2E_DATABASE="1"
$env:PERF_URL="http://127.0.0.1:3000"
$env:PERF_SAMPLES="3"
$env:PERF_PRODUCT_PATH="/productos/raw/classic"
$env:BROWSER_PERF_JSON_FILE="scratch/seo-release-20261118/mobile-baseline.json"
node --import tsx scripts/ops/check-browser-performance.mjs
```
Garantías de seguridad y metodología:
- Validación previa pura (`parseBrowserPerformanceConfig`): valida `baseUrl`, objetivos y muestras antes de cualquier verificación de base de datos o lanzamiento de Chromium. Si las opciones son inválidas, falla de inmediato sin consultas a BD.
- Verificación posterior de la base de datos de QA vía `assertSafeE2eEnvironment(env)` y `verifyE2eDatabase(env)` antes de lanzar Chromium.
- Exige `PERF_URL` explícita apuntando estrictamente a `127.0.0.1` o `localhost` (sin fallback a producción), origen raíz sin query/hash/path/credenciales.
- Emula perfil Google Pixel 7 (mobile Chromium) con viewport `412x915` y `serviceWorkers: "block"`.
- Intercepción de red estricta: bloquea peticiones fuera del origen exacto autorizado (`reqUrl.origin === allowedOrigin`) y aborta navegación/recursos hacia rutas prohibidas (`/ir`, `/interno`, `/precios`, `/api`).
- Verificación de respuesta HTTP 200 y `content-type` HTML; valida que la URL final navegada no haya redirigido fuera del origen ni a rutas restringidas.
- Medición de LCP real mediante `PerformanceObserver` inyectado vía `addInitScript` antes de la navegación.
- Espera explícita de `document.fonts.ready` y ventana fija de observación de 1500 ms antes de leer las métricas de rendimiento.
- Excluye deliberadamente INP (`inp: null`) documentando que es una métrica de campo (CrUX) dependiente de la interacción humana continua. Omite CLS al no contar con sesión de usuario completa.
- Reporte JSON registra metadatos precisos (`clientCache: "freshContextPerSample"`, `serverCache: "unreset"`, `cpuThrottle: "none"`, `networkThrottle: "none"`). Fallo en la persistencia del archivo JSON solicitado provoca error explícito.

### 4. Verificación de Pruebas Focalizadas de SEO y Rendimiento
```powershell
$env:DATABASE_URL="postgresql://soloweed_e2e:qa@127.0.0.1:1/soloweed_e2e"
$env:E2E_DATABASE="1"
$env:SKIP_DATABASE_STATIC_PARAMS="1"
$env:NEXT_PUBLIC_SITE_URL="http://localhost:3000"
$env:AUTH_TRUSTED_IP_HEADER="none"
npx.cmd tsx --test tests/product-metadata.test.ts tests/public-performance.test.ts
npx.cmd tsc --noEmit --incremental false
```

### 5. Estado de Seguridad de Dependencias y Puntero a QA

> [!NOTE]
> **Parche Acotado de Seguridad en Dependencias de Producción y Estado de QA (18 de noviembre de 2026)**:
> Se implementó la actualización acotada de `next` y `eslint-config-next` a `16.4.6` con su respectivo cierre transitivo en `package-lock.json` (+48/-48 líneas).
> La auditoría de dependencias de producción (`npm audit --omit=dev`) finaliza con exit 0 y 0 vulnerabilidades (remediando [GHSA-mfr8-8qww-v76h](https://github.com/vercel/next.js/security/advisories/GHSA-mfr8-8qww-v76h) y [GHSA-vc7v-qv4w-wrv8](https://github.com/vercel/next.js/security/advisories/GHSA-vc7v-qv4w-wrv8)).
> Codex verificó de forma independiente la QA funcional completa a nivel local: 582 unit tests PASS, lint exit 0, `tsc --noEmit` exit 0, compilación Webpack exit 0 en el primer intento y suite Playwright 140/140 PASS en 4 navegadores (Chromium, Mobile Chromium, Firefox, WebKit).
> La auditoría completa del árbol (`npm audit`) finaliza con exit 1 debido a 14 avisos de severidad alta limitados estrictamente a la cadena de herramientas de desarrollo (`devDependencies`) originados por ReDoS en `picomatch` `<=4.0.7` ([GHSA-fc5q-39xc-vjpf](https://github.com/advisories/GHSA-fc5q-39xc-vjpf), sin parche publicado upstream al 17 de noviembre de 2026). Este resultado local bloquea el gate de CI `npm audit --audit-level=high`. No se debe forzar la reducción del umbral de auditoría ni aplicar upgrades/downgrades desordenados. CI remoto no ha sido ejecutado.
> Consulte el informe completo del parche en [docs/QA_NEXT_SECURITY_20261118.md](QA_NEXT_SECURITY_20261118.md) y el histórico de la tanda SEO previa en [docs/QA_SEO_RELEASE_20261118.md](QA_SEO_RELEASE_20261118.md).

### Índices aditivos de rendimiento (`20261215090000_performance_indexes`)

La migración aditiva `prisma/migrations/20261215090000_performance_indexes/migration.sql`
agrega cinco índices sin alterar datos (`Product(updatedAt)`, `Offer(storeId, lastSeenAt)`,
`Offer(lastSeenAt)`, `PriceHistory(recordedAt)` y `OutboundClick(createdAt)`).
Debe aplicarse explícitamente en la próxima ventana de mantenimiento tras un backup
verificable (`bash scripts/ops/run-backup-scheduled.sh` seguido de
`npx prisma migrate deploy`); no se ejecuta automáticamente en un deploy normal.

## Checklist Por Tipo De Cambio

- App/UI/rutas: `npm run lint`; `npm run build`.
- Scraper: corrida limitada; `npm run lint`; `npm run build`.
- Matching/curacion: dry-run; apply si corresponde; verificar slugs; `npm run lint`; `npm run build`.
- Datos derivados: no editar respaldos SQLite ni PostgreSQL manualmente; usar scripts o migraciones.
