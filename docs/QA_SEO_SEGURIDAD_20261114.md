# Informe QA: Seguridad de Canal HTTP y Redirecciones Salientes (Cierre QA Local - 14/11/2026)

Este documento certifica el cierre técnico y las verificaciones independientes completadas para la segunda tanda de SEO y seguridad local (cabeceras HTTP perimetrales, cabeceras no-store/noindex para rutas técnicas y privadas y saneamiento de redirecciones salientes en `/ir`).

## 1. Alcance de Implementación (8 Archivos Autorizados)
- `next.config.ts`: CSP mínima obligatoria aplicada (`base-uri 'self'`, `object-src 'none'`, `frame-ancestors 'none'`, `form-action 'self'`), preservación de Report-Only para scripts/estilos y reglas `X-Robots-Tag: noindex, nofollow` + `Cache-Control: private, no-store` para `/interno`, `/api`, `/ir` y `/precios`.
- `src/lib/outbound-redirect.ts`: Helper puro con validación estricta de URLs absolutas HTTP/HTTPS (case-insensitive), rechazo total de credenciales, esquemas peligrosos y anomalías de barras. Validación de `offerId` acotada a enteros de PostgreSQL (`1 <= id <= 2,147,483,647`).
- `src/app/ir/[offerId]/route.ts`: Sanitización perimetral de redirección saliente, emisión obligatoria de cabeceras en todos los fallbacks y enrutamiento con logging protegido sin fuga de secretos.
- `tests/outbound-redirect.test.ts`: Suite unitaria con dobles de Prisma para helper y route GET.
- `tests/security-headers.test.ts`: Suite unitaria de verificación semántica de cabeceras en Next.js.
- `tests/e2e/http-security.spec.ts`: Especificación Playwright para validación en el wire y en navegador.
- `docs/RUNBOOK.md`: Documentación técnica de cabeceras perimetrales, redirecciones y limitaciones.
- `docs/QA_SEO_SEGURIDAD_20261114.md`: Este informe de trazabilidad técnica.

## 2. Trazabilidad de Rondas R1 y R2
- **R1**: Suite unitaria global con 527 PASS y ESLint con exit code 0 (`lint.log`). La compilación inicial fue interrumpida tras 10 minutos por el timeout configurado en la CLI mientras Next.js comenzaba a generar el build; no constituyó un fallo de código.
- **R2**: Corrección del límite PostgreSQL Int (`MAX_SAFE_OFFER_ID = 2_147_483_647`), soporte de esquemas case-insensitive (`/^https?:\/\/[^\/\s]/i`), robustez en especificación E2E (tolerancia a 503 por seed antiguo en `/api/health`, combobox en búsqueda y aserción de `disposition === 'enforce'`). Verificación enfocada exitosa con 24/24 PASS (`r2-focused.log`) y typecheck exit code 0 (`r2-typecheck.log`).

## 3. Verificaciones Independientes Concluidas por Codex (R3)
- **Pruebas unitarias completas (528/528 PASS)**: 108 suites sin fallos ni omisiones registradas en `review-unit.log` (exit code 0).
- **Calidad de código y tipado**: ESLint exit code 0 (`review-lint.log`) y `tsc --noEmit --incremental false` exit code 0 (`review-typecheck.log`).
- **Compilación de producción Webpack**: `next build --webpack` exit code 0 registrado en `review-build.log`. Build aislado con base de datos loopback inalcanzable y `SKIP_DATABASE_STATIC_PARAMS=1`; artefacto utilizado directamente en la suite E2E.
- **Suite E2E Unificada (132/132 PASS)**: Ejecución unificada en 3.7 min con 0 fallos en los 4 proyectos (`chromium`, `mobile-chromium`, `firefox`, `webkit`), registrada en `review-e2e.log` y reporte HTML `playwright-review/index.html`. Desglose: 128 pruebas del proyecto (108 previas + 20 nuevas de esta tanda [5 por proyecto]) más 4 pruebas independientes de validación de canal en `scratch/seo-security2-20261114/review-outbound.spec.ts`.
- **Validación independiente de `/ir`**: Fixtures sintéticos propios con UUID en tienda deshabilitada temporal; confirmación de que URLs válidas (incluyendo esquemas `HTTPS://` en mayúsculas) preservan query/hash, emiten 302 y registran `OutboundClick`. Los IDs fuera del rango PostgreSQL Int se rechazan antes de consultar la base; las URLs inválidas leídas del catálogo se rechazan antes de redirigir al exterior y registrar clics. En ambos casos se responde 302 a la portada. Fixtures eliminados limpiamente.
- **Cabeceras HTTP en el Wire (14 rutas auditadas)**: Evidenciadas en `review-http-headers.json`. CSP aplicada presente en rutas públicas; `X-Robots-Tag: noindex, nofollow` ausente en páginas indexables (home, categoría, marca, producto, sitemap); `private, no-store` y `noindex` activos en `/interno`, `/api`, `/ir` y `/precios`. `/api/health` emite 503 coherente por antigüedad del seed de catálogo con base de datos operativa (`database: "ok"`).
- **Seguridad en Navegador**: En los 4 motores, directivas `base-uri` y `object-src` verificadas con disposición `enforce` real sin solicitudes de red hacia `attacker.example.test`. `document.baseURI` permanece inalterado; el combobox de búsqueda conserva interactividad real y los flujos HTTPS de login/logout se mantienen intactos.

## 4. Estado de Base de Datos y Entorno
- **PostgreSQL QA (puerto 55434)**: Servidor temporal detenido limpiamente (`server stopped` verificado en `qa-closure.log`). Catálogo sintético conservado (42 Product, 84 Offer, 2 Store con hashes de filas idénticos before/after normalizando saltos de línea). Tablas de usuarios, sesiones y fixtures propios limpiadas a 0; 4 clics sintéticos generados por las pruebas de catálogo conservados.
- **Servicio PostgreSQL existente (puerto 5432)**: conservado y online antes y después de QA. La base de producción no se consultó ni modificó; no se verificó su salud.
- **Despliegue**: Sin commits, push, ejecución de CI remoto ni despliegue a producción. La rama principal y la base de datos viva permanecen intactas y sin publicar.
