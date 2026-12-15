# Informe Técnico de Seguridad — Bloqueo Externo en picomatch (18 de noviembre de 2026)

- **Fecha**: 18 de noviembre de 2026
- **Tarea**: SOLOWEED_PICOMATCH_R3 (Cierre documental final: investigación local verificada y delimitación de remediación en dos vías)
- **Estado de Cierre**: **Investigación local verificada; remediación pendiente de parche upstream; auditoría completa bloqueada.**
- **Orquestador / Revisor**: Codex | **Ejecutor**: Gemini 3.8 Flash High
- **Directorio de trabajo (`cwd`)**: `E:/soloWeed`
- **Modelo utilizado**: `gemini-3.8-flash-high`
- **Alcance de archivos autorizados**:
  - `docs/QA_PICOMATCH_20261118.md` (informe técnico de bloqueo y análisis de runtime)
  - `docs/PROJECT_STATUS.md` (actualizado estado superior)
  - `docs/MEJORAS_CHECKLIST.md` (actualizado ítem BM11)
- **Archivos congelados**: Código de la aplicación, dependencias (`package.json`, `package-lock.json`), configuración (`eslint.config.mjs`, `next.config.ts`), workflows de CI e informes históricos.
- **Evidencia local autoritativa**: `scratch/picomatch-security-20261118/` (`final-results.json`, `runtime-review.json`, `bounded-probe-results.json`, `audit-before.json`, `audit-high-before.json`, `audit-production-before.json`, `glob-tree-before.log`, `picomatch-registry.json`, `meta-*.json`).

---

## 1. Naturaleza del Hallazgo y Análisis del Advisory

- **Advisory Identificado**: [GHSA-fc5q-39xc-vjpf](https://github.com/advisories/GHSA-fc5q-39xc-vjpf) (CWE-1333: *picomatch vulnerable to ReDoS through single-branch repeated extglobs*, CVSS 7.5 High).
- **Rango Afectado**: `<=4.0.7`.
- **Estado del Registro Upstream (`picomatch-registry.json`)**:
  - `dist-tags.latest`: `"4.0.7"` (publicada el 24 de agosto de 2026).
  - No existe ninguna versión publicada superior a `4.0.7` en el registro público de npm.
- **Estado del Repositorio Upstream**:
  - Pull Request [micromatch/picomatch#194](https://github.com/micromatch/picomatch/pull/194) (*fix: treat a leading ? in an extglob body as a wildcard*) permanece abierto; el autor no lo cataloga como security fix y constituye una referencia de discusión técnica en curso, **no un parche ReDoS publicado ni oficial**.
- **Relación de Paquetes Afectados en Dev**:
  - `npm audit` reporta **14 paquetes de severidad alta**.
  - **No corresponden a 14 vulnerabilidades independientes**: los 14 avisos se originan en un único advisory raíz en `picomatch`, propagado a través del grafo transitivo de la cadena de herramientas de desarrollo (linting y parsing TypeScript).
- **Versiones Instaladas en Dev**:
  - `picomatch@2.3.2` y `picomatch@4.0.4`.
  - Dado que el advisory afecta a todas las versiones `<=4.0.7`, actualizar `4.0.4` a `4.0.7` **no resuelve la vulnerabilidad** y mantiene la misma alerta alta activa.

---

## 2. Árbol de Dependencias y Estado de Consumidores Upstream

### Cadenas Transitivas en el Proyecto (`glob-tree-before.log`)
1. **Cadena Fast-Glob / Micromatch (picomatch v2)**:
   ```text
   eslint-config-next@16.4.6
   └─┬ @next/eslint-plugin-next@16.4.6
     └─┬ fast-glob@3.3.1
       └─┬ micromatch@4.0.8
         └── picomatch@2.3.2
   ```
2. **Cadena Resolver TypeScript / Tinyglobby (picomatch v4)**:
   ```text
   eslint-config-next@16.4.6
   └─┬ eslint-import-resolver-typescript@3.10.1
     └─┬ tinyglobby@0.2.16
       ├─┬ fdir@6.5.0
       │ └── picomatch@4.0.4 deduped
       └── picomatch@4.0.4
   ```
3. **Cadena TypeScript-ESLint / Estree (picomatch v4)**:
   ```text
   eslint-config-next@16.4.6
   └─┬ typescript-eslint@8.59.2
     └─┬ @typescript-eslint/typescript-estree@8.59.2
       └── tinyglobby@0.2.16 deduped (-> picomatch@4.0.4)
   ```

### Metadata de Consumidores Upstream Más Recientes
La inspección de la metadata del registro npm en `scratch/picomatch-security-20261118/` confirma que las últimas versiones disponibles de los paquetes consumidores siguen requiriendo `picomatch` vulnerable:
- `eslint-config-next@16.4.6` y `@next/eslint-plugin-next@16.4.6` declaran `fast-glob: 3.3.1`.
- `fast-glob@3.3.3` declara `micromatch: ^4.0.8`.
- `micromatch@4.0.8` declara `picomatch: ^2.3.1`.
- `@typescript-eslint/typescript-estree@8.73.0` declara `tinyglobby: ^0.2.15`.
- `tinyglobby@0.2.17` declara `picomatch: ^4.0.4` y `fdir: ^6.5.0`.
- `eslint-import-resolver-typescript@4.4.5` declara `tinyglobby: ^0.2.14`.

**Conclusión técnica**: Ninguna actualización intermedia de consumidores intermedios elimina `picomatch` ni soluciona el aviso.

### Rechazo Estricto de Sugerencias Automáticas de npm
- `npm audit` sugiere como corrección un downgrade de `eslint-config-next` a `14.2.35`.
- **Prohibición**: Dicho downgrade está terminantemente rechazado por romper la compatibilidad con Next.js 16.4.6 y React 19.2.4.
- No se acepta sustitución desordenada de herramientas, migraciones cosméticas ni instalación de paquetes adicionales únicamente para simular un reporte limpio.

---

## 3. Delimitación de Exposición, Runtime y Verificación Independiente de Codex

### A. Instalación Limpia de Producción (`runtime-install`)
- Comando ejecutado independientemente por Codex:
  ```bash
  npm ci --omit=dev --ignore-scripts --no-audit --no-fund
  ```
  - Exit code: **0** (145 paquetes agregados).
  - `npm ls --omit=dev --all`: exit code **0**, confirmando que ninguna dependencia de la cadena dev afectada (`micromatch`, `tinyglobby`, `fast-glob`, etc.) está presente como paquete independiente.
  - `npm audit --omit=dev --audit-level=high`: exit code **0** (**0 vulnerabilidades detectadas en la metadata de dependencias de producción del checkout local**).
  - *Limitaciones*: Se ejecutó con scripts de ciclo de vida deshabilitados (`--ignore-scripts`); no constituyó generación de Prisma Client, compilación de imagen Docker ni arranque del servicio productivo. No certifica la seguridad del entorno desplegado en producción.

### B. Hallazgo en Copia Interna de Next.js 16.4.6
- **Presencia de copia compilada**: La instalación local limpia de dependencias de producción examinada contiene la copia interna compilada en `next/dist/compiled/picomatch`.
- **Campo de versión ausente**: El archivo `package.json` de dicha copia compilada no posee campo `version` (`versionField: null`).
- **Integridad de hash SHA-256**: El hash SHA-256 del archivo `index.js` en el checkout base y en la instalación fresh de producción es estrictamente idéntico:
  ```text
  607dc79784c1161c33076903769dba23e63d9d9ccfe3c4695a32ebe3a5ab892d
  ```
- **Distinción fundamental**: Los 14 avisos de `npm audit` corresponden exclusivamente a paquetes dev independientes declarados en el lockfile. `npm audit` **NO analiza el código embebido/compilado** dentro de los archivos internos de `next`. Por ende, **cero avisos en la auditoría de dependencias de producción NO prueba la ausencia de código de picomatch** en el runtime productivo.

### C. Trazas de Build Local Next.js 16.4.6 (`runtime-review.json`)
- Trazas analizadas: **29 archivos `.nft.json` con 5260 entradas** del build previamente testeado.
- El escaneo inicial de paquetes independientes (`runtime-traces.json`) buscaba `node_modules/picomatch/` y reportó 0 hallazgos.
- El escaneo exhaustivo (`runtime-review.json`) identificó **2 entradas de la copia interna compilada de Next** en `.next/next-server.js.nft.json`:
  - `../node_modules/next/dist/compiled/picomatch/index.js`
  - `../node_modules/next/dist/compiled/picomatch/package.json`
- **Corrección de inferencia R1**: Se descarta toda afirmación de que el código de `picomatch` estuviera ausente del artefacto de runtime. El código forma parte del servidor Next.js compilado.

### D. Probe Limitado en Subprocesos Sintéticos Aislados (`bounded-probe-results.json`)
Codex ejecutó pruebas acotadas en subprocesos locales estrictamente aislados (sin peticiones HTTP, sin acceso a base de datos, sin red y sin modificar código de la aplicación) sobre tres targets:
1. `standalone picomatch@2.3.2`
2. `standalone picomatch@4.0.4`
3. `next/dist/compiled/picomatch` (sin versión declarada)

Resultados:
- **Caso control (`*.ts` contra `index.ts`)**:
  - Los 3 targets completaron exitosamente con exit code **0** en menos de 1 ms (tiempo de evaluación regex < 0.05 ms).
- **Caso ReDoS del advisory (`+(*a)` contra 40 caracteres `a` seguidos de `!`)**:
  - Los 3 targets superaron el timeout establecido de 1000 ms y fueron terminados por señal `SIGTERM` / `ETIMEDOUT`.
  - En los 3 procesos, el bloqueo ocurrió **después** de emitir el marcador `{"ready": true}`, lo que confirma que la fase de compilación del patrón terminó y el tiempo se consumió en la evaluación de la expresión regular generada.
- **Interpretación técnica estricta**: Se trata de una **evaluación sintética local compatible con el comportamiento ReDoS descrito en el advisory** en los tres objetivos. **NO constituye una demostración de explotabilidad vía HTTP** ni permite atribuir una versión arbitraria a la copia compilada interna de Next.

### E. Análisis de Alcanzabilidad (Reachability)
- **Ubicación en el framework**: Next.js utiliza la copia compilada en `next/dist/shared/lib/match-remote-pattern.js` para validar imágenes remotas.
- **Generación de expresiones regulares**: `match-remote-pattern.js` genera regex a partir de los campos `pattern.hostname` y `pattern.pathname` definidos en la configuración de Next.js.
- **Configuración del proyecto**: El archivo `next.config.ts` declara 4 hosts HTTPS literales y el `pathname` predeterminado `**`.
- **Vector de entrada**: En peticiones entrantes, la URL suministra el texto a contrastar, **no el patrón glob**.
- **Evaluación de riesgo**: No se demostró ningún vector de entrada HTTP que permita a un atacante inyectar un patrón glob malicioso en el flujo revisado de imágenes remotas.
- *Limitaciones*: Análisis acotado a la ruta de remote patterns de imágenes; no representa una auditoría exhaustiva de todos los módulos internos del framework Next.js, no constituye inspección de la infraestructura desplegada ni permite aseverar seguridad o explotabilidad global.

### F. Empaquetado y Entorno de CI
- **Empaquetado ([Dockerfile](../Dockerfile))**: El uso de `npm ci --omit=dev --ignore-scripts` aísla las herramientas de desarrollo, pero no excluye la copia compilada interna de `next`.
- **Integración Continua ([ci.yml](../.github/workflows/ci.yml))**: El gate `npm audit --audit-level=high` (línea 57) analiza el árbol completo y bloquea localmente con exit code 1 debido a los 14 paquetes dev. El gate de CI debe mantenerse estricto con `--audit-level=high` sin rebajas ni directivas permisivas.

---

## 4. Fuentes Consultadas y Verificadas (por Codex)

- [GitHub Advisory Database: GHSA-fc5q-39xc-vjpf](https://github.com/advisories/GHSA-fc5q-39xc-vjpf)
- [Releases de picomatch en GitHub](https://github.com/micromatch/picomatch/releases)
- [Pull Request micromatch/picomatch#194](https://github.com/micromatch/picomatch/pull/194) (*fix: treat a leading ? in an extglob body as a wildcard*; referencia técnica de discusión abierta, no security release).
- *Nota*: Las fuentes remotas fueron revisadas independientemente por Codex; el ejecutor no realizó peticiones de red.

---

## 5. Delimitación de Remediación y Aceptación en Dos Vías

> [!IMPORTANT]
> **Distinción Crítica**: Un bloque `"overrides"` de `picomatch` en `package.json` modifica exclusivamente la resolución de dependencias independientes del árbol; **NO altera ni reemplaza `next/dist/compiled/picomatch`**. Por lo tanto, ni un override de dependencias ni un reporte de auditoría en verde resuelven por sí solos la copia interna de Next.js.

La remediación requiere abordar y verificar formalmente dos vías independientes:

### Vía A: Paquetes Dev Independientes (Árbol de Dependencias)
- **Disparador**: Publicación oficial en el registro de npm de releases corregidas de `picomatch` por parte de sus mantenedores y actualización formal de los rangos afectados en GitHub Advisory Database.
- **Evaluación previa de compatibilidad**: Comprobación rigurosa de compatibilidad de cada rama major (v2 y v4) antes de configurar `overrides` en `package.json` (no asumir que `picomatch@4` sea drop-in de `picomatch@2`).
- **Criterios de aceptación**:
  1. Configuración mínima y justificada de `overrides` en `package.json`.
  2. Regeneración acotada de `package-lock.json` bajo aislamiento.
  3. Verificación de auditorías: `npm audit --omit=dev --audit-level=high` (exit code 0) y `npm audit --audit-level=high` completo (exit code 0).
  4. Suite de calidad aprobada: `npm run lint`, `npm run test`, `npx tsc --noEmit` y `npm run build` Webpack.

### Vía B: Copia Interna Embebida en Next.js (Runtime)
- **Disparador**: Publicación de una versión oficial de `next` que actualice su vendor interno compilado con el parche upstream o incorpore una mitigación oficial verificable.
- **Prohibiciones estrictas**: Prohibido aplicar parches manuales en `node_modules` o utilizar forks no auditados.
- **Criterios de aceptación**:
  1. Validación en instalación limpia de dependencias de producción (`npm ci --omit=dev`) del módulo exacto y su hash SHA-256 en `next/dist/compiled/picomatch`.
  2. Verificación de trazas estáticas en archivos `.nft.json`.
  3. Repetición del probe sintético aislado asegurando la resolución correcta del patrón ReDoS sin incurrir en timeout.
  4. Revisión de alcanzabilidad y validación de ausencia de regresiones en la compilación y ejecución de la aplicación.

*Nota sobre estrategia*: La actualización conservadora depende de las publicaciones upstream; no se afirma que sea la única opción viable a perpetuidad. Si en el futuro se evaluara sustituir la cadena de herramientas de globbing o linter, deberá abordarse como un proyecto independiente con estricta paridad de reglas.

---

## 6. Estado Final y Limitaciones Operativas

- **Estado Documentado**: **Investigación local verificada; remediación pendiente de parche upstream; auditoría completa bloqueada.**
- **Conclusión de Riesgo**: Se delimitó la presencia de código compilado interno en la instalación local limpia de dependencias de producción de Next.js 16.4.6 y no se demostró un vector HTTP en el flujo de imágenes revisado.
- **Limitaciones**:
  - Cero mutaciones en Git (sin commit, push ni stage).
  - Cero ejecuciones de CI remoto.
  - Cero accesos o modificaciones sobre PostgreSQL de producción.
  - La migración en vivo de `AuthRateLimit` `20261113090000` y el despliegue permanecen pendientes de autorización.
  - No se ejecutó una nueva corrida funcional (los resultados 582 unit / 140 E2E son histórico de la tanda anterior).
