# Se Busca PY

Sitio gratuito de vacancias de trabajo en las 263 ciudades del Paraguay, en español y portugués.

- **Sitio:** páginas estáticas en GitHub Pages (`src/` → `dist/` con `scripts/build.mjs`).
- **Datos y cuentas:** Supabase (proyecto `sebuscapy`, región São Paulo). Las reglas de acceso están en `supabase/migrations/` y se prueban con `tests/db/run.sh` (120 pruebas). Cómo recuperar y mantener el sitio: [`docs/RECUPERACAO.md`](docs/RECUPERACAO.md).
- **Automático (GitHub Actions):**
  - `Publicar sitio`: cada 30 minutos genera una página por vacancia (con datos para Google Vagas e imagen para WhatsApp), retira las vencidas y mantiene activa la base.
  - `Robô de vacancias`: a las 10h47 y 17h47 (Paraguay) lee fuentes públicas que lo permiten (respeta robots.txt) y carga vacancias nuevas con texto propio. Tiene memoria en la base (`robo_regras`, `robo_correcoes`, `robo_execucoes`): aprende de cada corrección y de las reglas que le enseña Claude. También lee los portales de vacancias de las propias empresas (reglas «fonte» con tipo «empresa»; la lista de sitios está en `empresas_sitios`): cierra las que salen del sitio y renueva las que siguen abiertas. Panel: pestaña «Robô de vagas».
  - `Copia de seguridad`: todos los días a las 03:00, cifrada, restaurada en una base descartable para comprobarla y guardada 30 días.

- **Empresas que reciben currículums** (`enviar-curriculum.html`): la lista se edita en `data/empresas-curriculum.json`; al compilar se revisan enlaces, correos y traducciones.

## Probar en tu computadora

```
npm install
DEMO=1 node scripts/build.mjs   # con vacancias de ejemplo
npm run serve                   # abrir http://localhost:8080/?demo=1
```

## Hacerse administrador

Después de crear tu usuario (en Supabase > Authentication > Add user; no como empresa),
en Supabase > SQL Editor:

```sql
insert into admins (user_id) select id from auth.users where email = 'TU-CORREO';
```

El panel está en `/admin/` y las empresas ingresan por `/empresa/ingresar.html`. Son entradas y sesiones separadas: una cuenta
del equipo no entra por la de empresas ni al revés. La protección está en la base: `staff_role()` exige el rol y el código del celular.
