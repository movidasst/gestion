# Centro de Gestión de Integrantes

Panel administrativo privado de La Movida SST Plus para consultar, filtrar y actualizar la base internacional de integrantes.

- Autenticación: Supabase Auth
- Autorización: administrador activo del módulo Ranking
- Datos: funciones RPC protegidas; no se expone `service_role`
- Incluye bitácora de cambios y control de reintentos de correo

Sitio: https://movidasst.github.io/gestion/

## Inscripciones

La pestaña **Inscripciones** permite elegir un curso, buscar integrantes por nombre, documento o correo y conservar una selección de varias personas entre búsquedas. Antes de inscribir, comprueba las matrículas existentes; al confirmar, crea o vincula las cuentas que falten mediante la operación protegida de Academia. Presenta el resultado por persona y permite reintentar solo los pendientes, verificando nuevamente Moodle antes de cada intento.

La interfaz reutiliza `courses`, `member_history`, `ensure_user` y `enroll` de `moodle-admin`, además de la consulta administrativa existente. Conserva Supabase Auth, la autorización de administrador y la bitácora del servidor. No requiere cambios de esquema ni nuevas funciones de servidor.
