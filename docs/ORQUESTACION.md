# Orquestación de Agentes en SoloWeed

Este documento define el flujo de trabajo, los roles operativos, el ciclo de delegación y la matriz de validaciones para la colaboración entre agentes en SoloWeed. Este flujo reside en el repositorio versionado y no depende del historial del chat.

---

## 1. Objetivos y Roles Permanentes

La colaboración en el proyecto se basa en una división estricta de responsabilidades entre dos agentes permanentes:

- **Codex (Orquestador)**:
  - Explora el contexto del repositorio.
  - Planifica soluciones y redacta encargos estructurados.
  - Delega tareas de ejecución mediante Herdr.
  - Inspecciona de forma independiente los diffs, archivos creados/modificados y pruebas ejecutadas.
  - Evalúa la aceptación o solicita correcciones (rondas R2/R3).
  - **Regla estricta**: Codex no sustituye al ejecutor por conveniencia ni atajos operativos.
- **Gemini 3.8 Flash High (Ejecutor)**:
  - Agente ejecutor dedicado que opera en el directorio del proyecto (`E:\soloWeed`) a través de la CLI de Antigravity (`agy`).
  - Implementa código, documentación, configuración y pruebas asignadas dentro del alcance del encargo.
  - Modelo seleccionado obligatorio: `gemini-3.8-flash-high`.
  - **Sin fallback automático**: Si el modelo falla o se agota la cuota, no se debe conmutar silenciosamente a otro modelo. Se documenta la causa, se notifica el bloqueo y se consulta al usuario.

---

## 2. Arranque Seguro y Descubrimiento del Entorno

Antes de delegar cualquier tarea o iniciar agentes, el orquestador debe validar el estado del entorno de orquestación.

### Comprobaciones obligatorias de activación
1. Variable de entorno: comprobar que `HERDR_ENV` sea exactamente `1`. Si `HERDR_ENV` no es exactamente `1`, detener el control de Herdr e informar al usuario que hace falta un contexto gestionado. No inspeccionar ni controlar la sesión enfocada desde fuera.
2. Comandos base de Herdr:
   - `herdr --skill`
   - `herdr --help`
   - `herdr status`
   - `herdr integration status` (comprobar integración; no ejecutar installs).
3. Integración de Antigravity y modelo:
   - `agy models` (verificar disponibilidad de `gemini-3.8-flash-high`).

### Identificación dinámica de panel y `cwd` (Prevención de contexto cruzado)
- `herdr pane list` y `herdr agent list` devuelven JSON por defecto (no pasar `--json`).
- Los IDs de panel y agente no son fijos entre distintas sesiones, pero sí son handles estables durante su tiempo de vida dentro de la sesión.
- **Distinción de resolución de contexto**: `--current` resuelve el contexto heredado del entorno (la variable `HERDR_PANE_ID`), mientras que la omisión de un target explícito puede caer en el panel enfocado.
- **Hallazgo crítico de contexto cruzado**: La variable heredada `HERDR_PANE_ID` puede apuntar a otro proyecto (por ejemplo `DigitalStore`) mientras Codex trabaja en `SoloWeed`.
  - Es obligatorio cotejar `herdr pane current --current` contra la lista de paneles (`herdr pane list`) y validar que su `cwd` corresponda estrictamente a `E:\soloWeed`.
  - Reutilizar únicamente un ejecutor identificado y dedicado a SoloWeed, nunca de otro `cwd`. Si hay varios paneles candidatos, confirmar su identidad además de validar que su directorio de trabajo sea `E:\soloWeed`.
  - Si discrepan o apuntan a un proyecto ajeno, identificar el ID confirmado del panel de SoloWeed (`<ID_CONFIRMADO>`) y no usar `--current` a ciegas.

### Lanzamiento en panel dedicado (`soloweed-executor`)
- **Requisito de shell disponible**: `herdr agent start` requiere un panel de **shell disponible en el prompt** interactivo, sin ningún agente, editor ni comando ejecutándose en foreground. El `<ID_CONFIRMADO>` debe ser el de ese shell libre destinado al ejecutor, **NUNCA el panel ocupado por Codex**.
- **Reutilización de agente**: Si ya existe un agente `soloweed-executor`, verificar previamente su identidad, su `cwd` (`E:\soloWeed`), su modelo (`gemini-3.8-flash-high`) y su estado (`status`). No enviar encargos nuevos mientras esté trabajando en una tarea previa ni reiniciar o interrumpir sesiones ajenas.
- **Inicio de nuevo agente**: Si el shell disponible está confirmado y libre, ejecutar:
  ```bash
  herdr agent start soloweed-executor --kind agy --pane <ID_CONFIRMADO> -- --model gemini-3.8-flash-high --mode accept-edits
  ```
  *(Nota: `<ID_CONFIRMADO>` debe reemplazarse en tiempo de ejecución por el ID real del panel de shell libre obtenido de `herdr pane list`; no fijar IDs en scripts o documentos. Nunca incluir `--no-focus` en `agent start`).*
- **Creación de panel hermano (split)**: Si no existe un panel de shell libre para el ejecutor, crear uno nuevo mediante split:
  1. Consultar la geometría actual del layout:
     ```bash
     herdr pane layout --pane <ID_ORQUESTADOR_CONFIRMADO>
     ```
  2. Ejecutar el split usando explícitamente `--cwd E:\soloWeed` y `--no-focus`:
     ```bash
     herdr pane split --pane <ID_ORQUESTADOR_CONFIRMADO> --direction right --cwd E:\soloWeed --no-focus
     ```
     *(Elegir la dirección `--direction right` o `--direction down` según la geometría del multiplexor, y tomar como `<ID_CONFIRMADO>` el nuevo ID de panel devuelto en la respuesta JSON).*

### Prueba de lectura inicial R0
Antes de asignar encargos que modifiquen archivos o ejecuten comandos complejos, se debe realizar una prueba de lectura inicial (R0):
- Encargo R0: lectura de documentación y confirmación de restricciones.
- Prohibición estricta de escrituras, mutaciones de git o acceso a base de datos en R0.
- Esperar la entrega `ENTREGA_SOLOWEED_CANAL_R0` antes de proceder a R1.

### Registro de baseline previo a cada tarea
Antes de emitir un encargo de modificación:
1. Registrar el estado del repositorio (`git status`).
2. Identificar y registrar contenido o hashes de archivos previamente modificados o creados por otros agentes para asegurar que el ejecutor preserve el trabajo ajeno.

---

## 3. Ciclo de Vida de la Tarea (Iteración y Rondas)

### Límite de rondas por tarea
- Cada tarea tiene una ronda inicial de implementación (**R1**) y hasta dos rondas de corrección (**R2**, **R3**).
- Tras tres rondas no conformes:
  - **No continuar en bucle infinito**.
  - **No asumir la implementación por conveniencia**.
  - **No cambiar de modelo en silencio**.
  - Reportar formalmente el estado de bloqueo al usuario con toda la evidencia técnica acumulada.

### Manejo de estados e inspección independiente
- **Marcador y estado no bastan por sí solos**: Los estados "idle" o "done", las confirmaciones de "envío exitoso" o la sola presencia del marcador `ENTREGA_SOLOWEED_<TAREA>_R<N>` no son suficientes para dar por aceptada una tarea. Codex debe comparar los cambios contra el baseline previo, revisar los archivos reales modificados y los resultados informados, realizar las verificaciones independientes pertinentes y solo entonces evaluar la aceptación.
- **Separación de resultados**: Se debe separar claramente el resultado verificado de los pendientes operacionales según la evidencia concreta obtenida.
- **Timeout / Stalled**: Si el agente tarda o no responde, NO reenviar el encargo a ciegas. Inspeccionar el estado con:
  ```bash
  herdr agent get soloweed-executor
  herdr agent read soloweed-executor --source recent-unwrapped --lines 120
  ```
- **Blocked / Diálogos interactivos**:
  - Si el agente queda esperando confirmación, inspeccionar el diálogo.
  - Utilizar el alcance y las autorizaciones del encargo y de la conversación para responder ante acciones normales (Puntos 2, 3 y 4 del encargo). El Punto 5 trata y gobierna **únicamente los permisos de DATOS**, no todas las autorizaciones del encargo.
  - No volver a pedir al usuario permisos que ya hayan sido otorgados en el encargo o en la conversación.
  - Si el diálogo no es comprendido o falta una autorización o decisión técnica no prevista, consultar al usuario la decisión concreta requerida.
  - **Prohibido**: Otorgar permisos globales indiscriminados o aceptar ciegamente diálogos no comprendidos.

---

## 4. Plantillas Copyable de Encargo y Entrega

### Plantilla de Encargo (Codex → Ejecutor)

```markdown
SOLOWEED-<TAREA>-R<N>. [Descripción breve de la tarea].

1. Objetivo:
[Descripción clara y precisa de lo que se debe lograr].

2. Alcance y archivos permitidos:
- Archivos autorizados para modificar o crear: [Lista exhaustiva de rutas relativas].
- Prohibido modificar cualquier otro archivo no listado.

3. Prohibiciones terminantes:
- Prohibido cualquier acceso a base de datos, consultas directas o efectos secundarios en datos vivos no autorizados expresamente en el Punto 5.
- No consultar .env ni revelar secretos.
- No ejecutar deploy ni restauraciones o migraciones (prisma migrate) fuera de alcance.
- No hacer git commit ni git push.
- No revertir trabajo previo ajeno (respetar baseline).

4. Validaciones requeridas:
- [Listar validaciones: ej. solo docs, npm run lint, npm run test, npm run build Webpack].

5. Operaciones de datos autorizadas (GOBIERNA EXACTAMENTE qué operaciones de datos se permiten; default: Ninguna):
- [Ninguna | Solo lectura | Scrape limitado con variables de entorno | Curación con protect --save].

6. Criterios de aceptación y formato de entrega:
- Al terminar, responder con el marcador ENTREGA_SOLOWEED_<TAREA>_R<N>.
- Resumen conciso, archivos modificados/creados, resultados de verificaciones y limitaciones/pendientes.
```

### Plantilla de Entrega (Ejecutor → Codex)

```markdown
ENTREGA_SOLOWEED_<TAREA>_R<N>

- Directorio de trabajo: `E:/soloWeed`
- Modelo utilizado: `gemini-3.8-flash-high`

### 1. Resumen de la entrega
[Explicación concisa de los cambios realizados y su justificación técnica].

### 2. Archivos modificados / creados
- `ruta/al/archivo1` (Modificado / Creado)
- `ruta/al/archivo2` (Modificado / Creado)

### 3. Verificaciones realizadas
- Comando / Prueba 1: [Resultado obtenido]
- Comando / Prueba 2: [Resultado obtenido]

### 4. Limitaciones y tareas pendientes
- [Limitaciones técnicas detectadas, validaciones operacionales pendientes o aspectos que requieren navegador/datos vivos].
```

---

## 5. Matriz de Validaciones y Límites Operativos

### A. Tareas exclusivamente documentales
- No ejecutar builds, tests ni scripts de datos.
- Inspeccionar diff contra el baseline capturado.
- Comprobar que los enlaces relativos existan y apunten a los documentos correctos.
- Verificar consistencia con [AGENTS.md](../AGENTS.md), [PROJECT_RULES.md](PROJECT_RULES.md) y demás guías operativas.
- Garantizar la preservación de texto previo y trabajo de otros agentes.

### B. Cambios de código (App, Scraper, Matching)
- **Revisión previa obligatoria de efectos en base de datos**: Antes de ejecutar scripts, `npm run test`, `test:integration` o `e2e`, comprobar cuáles consultan o escriben en la base de datos y validar que su ejecución esté expresamente autorizada en el Punto 5 del encargo.
- **Ejecución obligatoria de pruebas y validaciones**: Tras revisar los efectos en base de datos y confirmar autorización, es obligatorio **EJECUTAR `npm run test`** además de `npm run lint` y `npm run build` (Webpack en Next.js App Router). No basta con describir qué pruebas existen o enumera el runner; deben ejecutarse y reportarse sus resultados reales. `npm run test` ejecuta los archivos en `tests/*.test.ts` (no solo los cuatro históricos). Las pruebas de integración (`test:integration`) corren por separado y no deben ejecutarse automáticamente.
- **Build aislado sin static params de base de datos**:
  - Si se requiere compilar la app sin acceder a la base de datos de producción o en entornos sin conectividad PostgreSQL:
    ```powershell
    $env:SKIP_DATABASE_STATIC_PARAMS="1"; npm run build
    ```
  - Restaurar la variable a su valor anterior inmediatamente al finalizar la comprobación.
  - **Aviso obligatorio**: Esta comprobación valida tipos y compilación estática de rutas, pero NO certifica integridad de datos ni comportamiento en runtime. Debe declararse explícitamente como una limitación.
- **Validaciones de UI**: Las pruebas de interfaz requieren navegador web o inspección visual; no asumir que una vista funciona solo porque compila.

### C. Scraper y datos vivos
- **Scraper limitado**: El comando de scraping con límites (`$env:SCRAPE_LIMIT_PER_STORE="20"; $env:SCRAPE_DELAY_MS="100"; npm run scrape`, con `$env:SCRAPE_STORES=...` si aplica) se ejecuta ÚNICAMENTE cuando el alcance operativo haya sido expresamente autorizado en el Punto 5 del encargo.
- **Distinción código vs datos**: Modificaciones en el código fuente del scraper NO autorizan a tocar datos vivos.
- **Validación operacional pendiente**: Si no existe autorización explícita para interactuar con datos reales, reportar la validación operacional como **pendiente** y no correr el scraper de forma automática.

### D. Base de datos activa y datos vivos (PostgreSQL de producción)
- **La base activa es PRODUCCIÓN**: La variable `DATABASE_URL` en `.env` apunta al PostgreSQL local del servidor casero. Todo script que conecte a la base toca datos vivos.
- **Prohibido consultar `.db` históricos**: Los archivos SQLite en `prisma/` son respaldos históricos de solo lectura; jamás deben considerarse base activa ni consultarse como referencia actual.
- **Secretos protegidos**: No mostrar ni volcar el contenido de `.env`, cadenas de conexión o contraseñas en transcripciones o reportes.

### E. Inmutabilidad de productos verificados (Regla estricta ≥ 4 tiendas)
- Los productos curados que ya cuentan con ofertas de 4 o más tiendas son **ESTRICTAMENTE INTOCABLES**.
- No se deben alterar sus enlaces, slugs, desvincular ofertas ni modificar sus URLs.
- **Excepción "solo sumar"**: Se permite exclusivamente incorporar la oferta de una nueva tienda (5ª o 6ª tienda) si el producto corresponde inequívocamente al mismo artículo, sin degradar ni perder las ofertas existentes.
- Toda optimización o curación debe centrarse en productos de 1, 2 y 3 tiendas.

### F. Procedimiento para curación autorizada
Cuando el Punto 5 autorice explícitamente operaciones de curación sobre datos:
1. **Paso 1 (Respaldo preventivo)**:
   ```powershell
   npx tsx scripts/protect-multistore-links.ts --save
   ```
   *(Respalda en `reports/protected-links.json` los enlaces de productos con ≥ 3 tiendas).*
2. **Paso 2 (Curación)**: Ejecutar el script de curación (`curate-comparable-products.ts`).
3. **Paso 3 (Vinculado manual dirigido)**: Ejecutar scripts específicos de vinculación (ej. tipo `link-ronda*-reviewed.ts`) para ofertas evaluadas individualmente.
4. **Paso 4 (Auditoría)**: Ejecutar scripts de auditoría **sin volver a correr la curación**.
5. **Paso 5 (Verificación de integridad)**:
   ```powershell
   npx tsx scripts/protect-multistore-links.ts --verify
   ```
   *(Si se detecta discrepancia, la restauración `--restore` es una operación de escritura y solo procede dentro del alcance autorizado).*

### G. Matching y URLs públicas
- Algoritmos de imagen (`match:image`) y embeddings (`match:embedding`) son herramientas de diagnóstico: **la imagen propone, el texto decide**. Cada par debe validarse individualmente (descartar packs vs unidades, variaciones de medidas, etc.).
- **Ofertas ya vinculadas**: Jamás reasignar ni mover una oferta que ya tenga `productId` asignado.
- **Estructura de URLs estables**: Las URLs aprobadas tienen la forma `/productos/<brandKey>/<modelSlug>`. No modificar, simplificar ni renormalizar slugs de productos aprobados.

### H. Prohibiciones operativas de alcance
- No hay autorización implícita para:
  - `git commit` o `git push`.
  - Deploys o reinicios de servicios.
  - Ejecución de migraciones (`prisma migrate`).
  - Restauración destructiva de snapshots.
- **Comandos de sesión**: Respetar los comandos exactos de inicio y fin (`Inicio soloweed` y `Cerrar soloweed`) definidos en `.claude/commands/`.
- **Modo activo**: En modo plan o solo lectura, queda estrictamente prohibida cualquier mutación de código, configuración o datos.

### I. Fuentes de verdad
No duplicar extensamente reglas que ya cuentan con documentos canónicos en el repositorio. Referenciar siempre mediante enlaces relativos:
- [AGENTS.md](../AGENTS.md): Reglas operativas rápidas y comandos de sesión.
- [PROJECT_RULES.md](PROJECT_RULES.md): Invariantes de arquitectura y producto.
- [RUNBOOK.md](RUNBOOK.md): Guía de comandos exactos.
- [SCRAPER_RULES.md](SCRAPER_RULES.md): Especificación de tiendas y reglas de scraping.
- [MATCHING_AND_SLUGS.md](MATCHING_AND_SLUGS.md): Reglas de normalización, slugs y matching.
- [DATA_MODEL.md](DATA_MODEL.md): Esquema de datos y relaciones de Prisma.
