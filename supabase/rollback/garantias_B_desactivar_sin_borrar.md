# ESCENARIO B — Desactivar el centro de garantías sin borrar nada (con datos reales)

Se usa cuando el módulo ya recibió solicitudes. **No se borra ninguna tabla ni registro.** Todo se puede volver a activar.

1. **Respaldar los expedientes.** En el panel, en la pestaña Configuración, usar «Exportar todo (JSON)». Por SQL: `select public.garantia_exportar_todo();`. Guardar el archivo fuera de Supabase.
2. **Cerrar el formulario público.** En el panel: Configuración → «Formulario abierto: No», con su motivo. Por SQL: `update garantia_config set valor='false' where clave='formulario_abierto';`.
   - El formulario muestra el mensaje con WhatsApp y la dirección del local.
   - Los clientes siguen consultando su caso con folio y código.
3. **Si hay que retirar las páginas públicas,** desplegar con estas redirecciones en `_redirects`:
   `/solicitar-garantia  /garantias#solicitud  302` y `/estado-garantia  https://wa.me/56953817335  302`.
   La política pública sigue visible.
4. **Mantener el acceso administrativo.** `/admin/garantias` y las tablas siguen igual, con sus RLS: solo administradores. Los expedientes, la evidencia y el historial quedan intactos.
5. **Canales alternativos:** WhatsApp +56 9 5381 7335 y el local de Av. Lo Blanco 1072. El mensaje de cierre se edita en Configuración.
6. **Recuperar el servicio:** volver a poner «Formulario abierto: Sí» y quitar las redirecciones. No hay pérdida de datos ni de folios.

Funciones problemáticas: se reemplazan con `create or replace` por la versión anterior desde git. Nunca se usa `drop table`.
