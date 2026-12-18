# PLAN MAESTRO — Desarmaduría Saravia

Índice único del proyecto. No reemplaza los documentos que ya existen: los conecta y ordena por plata.
Regla: nada se marca "completado" sin evidencia. Nada nuevo se crea si ya existe.

Última actualización: 2026-12-09.

---

## 1. Qué ya existe (no rehacer)

| Tema del plan maestro | Dónde vive hoy | Estado |
|---|---|---|
| Backlog del sitio (P0–P3) + revisión 9-dic | `docs/BACKLOG_MAESTRO.md` | Vigente |
| Auditoría técnica del sitio (seguridad, pagos, datos) | `MASTER_SITE_AUDIT.md`, `PAYMENT_SECURITY_AUDIT.md` | Vigente |
| SEO (auditoría, backlog, log) | `SEO_AUDIT_REPORT.md`, `SEO_BACKLOG.md`, `SEO_AGENT_LOG.md` | Vigente |
| Inventario y conciliación de precios/stock | `INVENTORY_RECONCILIATION.md`, `PRICE_STOCK_RECONCILIATION.md`, `DZ13_CHECKOUT_RECONCILIATION.md` | Vigente |
| Roadmap de mejoras del sitio | `SITE_IMPROVEMENT_ROADMAP.md` | Vigente |
| Equipo IA / cuellos de botella / compras | `docs/equipo-ia/` | Vigente |
| Prompt de anuncios Meta | `docs/anuncios/prompt_sesion_anuncios.md` | Vigente |
| Atención, leads, competencia, precios, marketplace | skills `anthropic-skills:*` | Vigentes |
| Informe de transformación del sitio (9-dic) | `docs/informe_transformacion_9dic.md` | Vigente |

**Conclusión honesta:** el plan maestro cubre mucho que ya está hecho o documentado. Lo nuevo real es:
branding/identidad formal, SAVI como personaje y ecosistema, y auditorías de canales sociales (Instagram,
TikTok, YouTube, Facebook) que **requieren accesos que esta sesión no tiene**.

---

## 2. Bloqueos (dependen de Emir / accesos)

- Instagram, TikTok, YouTube: no hay acceso autorizado en esta sesión → no se pueden auditar.
- Estadísticas internas de Meta (Business Suite, Ads) y WhatsApp Business: requieren login de Emir.
- Google Maps / reseñas: la función de reseñas da REQUEST_DENIED (falta clave de Places habilitada).
- Datos legales del sitio (razón social, RUT, correo): los entrega Emir.
- Dzire 2013: 67 SKUs del HTML no existen en la base.

Mientras no se levanten, esos frentes quedan en "Bloqueado", no en "Pendiente".

---

## 3. Top 10 por impacto en plata (orden de ataque)

Prioridad sobre branding/SAVI/ERP: primero lo que recupera o cierra ventas.

1. **WhatsApp — leads sin respuesta y pagos pendientes.** La plata más rápida. Bloqueado por acceso. → Emir abre WhatsApp y el agente clasifica (skill `seguimiento-leads-ventas`).
2. **Inventario: productos vendidos aún publicados y sin stock real.** Pierde ventas y confianza. Parcial en `INVENTORY_RECONCILIATION.md`.
3. **Precios desincronizados web vs base.** CSV listo: revisar diferencias. Riesgo de vender a precio malo.
4. **Dzire 2013 y páginas de vehículo con SKUs inexistentes.** Páginas casi vacías = ventas perdidas.
5. **Reputación: protocolo de reseñas + respuesta a la reseña negativa de caja.** Sube confianza y SEO local.
6. **Catálogo: fichas sin foto / sin OEM.** La mayoría del inventario. Baja conversión.
7. **Medición real (GA4 purchase solo con pago, ROAS).** Sin esto, la publicidad es a ciegas.
8. **Directorios que aún apuntan a AutopartsChile.** Confunden al cliente y diluyen SEO.
9. **Contenido real (desarme del día, SAVI explica).** Tráfico orgánico sostenido.
10. **Branding formal + SAVI + ecosistema SAVI.** Importante, pero NO antes de 1–9.

---

## 4. Tareas nuevas que aporta este plan (no duplicadas)

Se agregan al backlog cuando se empiecen, con id, responsable y criterio de aceptación:

- Manual de marca formal (`BRAND_GUIDELINES.md`) con #D10B0C / #111111 / #FFFFFF y la A diagonal.
- Sistema de personaje SAVI (`SAVI_BRAND_SYSTEM.md`): diseño maestro, expresiones, usos; INAPI y dominios a verificar.
- Roadmap ecosistema SAVI (ERP/Stock/Sales/AI/…): MVP sobre lo que ya existe (Supabase, paneles), sin reconstruir.
- Matriz competitiva + FODA (`AUDITORIA_COMPETENCIA.md`): verificar cifras (reseñas, inventario) antes de usarlas.
- Auditorías de canales sociales: al tener acceso.

---

## 5. Reglas del proyecto (del documento y de Emir)

- No inventar cifras, reseñas, compradores, garantías ni diagnósticos.
- Fundación: 2021. No confundir con Grúas Saravia.
- Piezas eléctricas: sin "garantía"; se prueban y se envía video. Mecánicas: 7 días.
- Nada de escasez falsa. Despacho gratis en RM desde $40.000.
- Precios: los cambia Emir.
- Aprobación de Emir para: publicaciones públicas, mensajes a clientes, gasto en publicidad, pagos,
  borrar datos, cambios irreversibles y despliegues a producción.
- No marcar completado sin evidencia. No afirmar haber hecho algo que solo se preparó.

---

## 6. Dónde seguir

El detalle operativo vive en los documentos de la tabla (sección 1). Este archivo solo dice **qué sigue y por qué**.
Próxima decisión de Emir: por cuál de los 3 primeros del Top 10 partir (los demás están bloqueados por acceso).
