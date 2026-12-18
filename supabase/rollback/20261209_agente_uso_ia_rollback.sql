-- ROLLBACK de 20261209_agente_uso_ia.sql (medidor y freno de gasto de IA), SIN borrar filas.
-- Deja la tabla, la vista y el historial del medidor como están; solo les quita a las edge functions el permiso de
-- usar las dos funciones:
--   · agente_uso_hoy() falla → _shared/agente.ts pasa a su respaldo (suma de tokens de hoy en agente_tareas) y, si
--     tampoco puede leerlo, NO llama a la IA (falla cerrado). radar-oportunidades no tiene respaldo: deja de llamar
--     a la IA hasta que se vuelva a dar el permiso.
--   · agente_uso_registrar() falla → la librería y radar solo dejan aviso en el log.
-- Quitar la tabla, la vista y las funciones del todo borra el historial del medidor: eso no está aquí a propósito y
-- solo se hace con decisión explícita de Emir, en un archivo aparte.
-- Para volver atrás: ejecutar este archivo completo.

begin;
revoke execute on function public.agente_uso_hoy() from service_role;
revoke execute on function public.agente_uso_registrar(text, text, bigint, bigint, bigint, bigint) from service_role;
commit;

-- Reactivar el medidor (deshacer este rollback):
--   grant execute on function public.agente_uso_hoy() to service_role;
--   grant execute on function public.agente_uso_registrar(text, text, bigint, bigint, bigint, bigint) to service_role;
