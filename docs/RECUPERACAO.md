# Se Busca PY: como recuperar e manter

Este arquivo é público: **não escreva aqui senhas, chaves ou a frase do backup**.

## O que existe

| Parte | Onde |
|---|---|
| Código e publicação | GitHub `sebuscapy/sebuscapy.github.io` (GitHub Pages e Actions) |
| Banco e contas | Supabase, projeto `sebuscapy` (região São Paulo) |
| Proteção contra robôs | Cloudflare Turnstile |
| E-mails de confirmação e senha | Brevo (SMTP configurado no Supabase) |

Guarde num gerenciador de senhas: senha do banco, chave SMTP do Brevo, chave secreta do Turnstile e a frase do backup.

## Rotina

- **Todo mês:** abrir a aba *Actions* e ver se “Publicar sitio” e “Copia de seguridad” estão verdes.
- **Sem alterações no código por 60 dias**, o GitHub pode desligar os agendamentos. Basta reativar na aba *Actions*.
- `pg_cron` também dispara «Publicar en LinkedIn» (tarefa `github-linkedin`, 1 por hora das 9h às 21h, máx. 10/dia, sempre com imagem).
- **Todo dia 5**, «Lista de RUC (DNIT)» baixa a lista pública de empresas e troca a anterior (esquema `dnit`, fora das cópias de segurança). Depois de restaurar o banco, rode essa tarefa uma vez: sem a lista, nenhuma empresa é aprovada sozinha.
- **Todo dia 4**, «Ciudades por conexión (DB-IP)» atualiza a lista que estima a cidade das visitas (esquema `geo`, fora das cópias de segurança). Depois de restaurar o banco, rode uma vez: sem a lista, a cidade não é contada.
- «Correos para empresas» avisa as empresas (conta aprovada, recusada ou suspensa; vaga retida publicada, recusada ou retirada). A fila fica em `agendador.correos_empresa`; `pg_cron` confere a cada 5 minutos (`correos-empresas`).
- **Uma vez por ano:** renovar o token do GitHub guardado no Vault do Supabase (segredo `github_agendador`).

## Restaurar o banco a partir de uma cópia

1. Em *Actions* > *Copia de seguridad*, baixar o arquivo `copia-…` do dia desejado.
2. Abrir no computador: `gpg --decrypt sebuscapy-AAAA-MM-DD.sql.gpg > copia.sql` (pede a frase do backup).
3. Num projeto novo do Supabase, aplicar em ordem os arquivos de `supabase/migrations/` e depois `supabase/manual/01-permisos-finales.sql`.
4. Carregar só os dados de `copia.sql` (os blocos `COPY` de `auth.users`, `auth.identities` e das tabelas `public`), com `set session_replication_role = replica;` antes, para os gatilhos não criarem linhas repetidas. Faça primeiro num projeto de teste.
5. Apagar `copia.sql` do computador.

## Montar do zero

1. Banco: passo 3 acima.
2. Supabase > *Authentication*: confirmação de e-mail ligada; senha mínima de 8 com letras e números; “Secure password change” ligada; CAPTCHA Turnstile; SMTP do Brevo; *Site URL* e *Redirect URLs* com o endereço do site.
3. Atualizar `src/assets/js/config.js` com a URL, a chave **publicável** e a chave pública do Turnstile. Atualizar também as listas de redirecionamento.
4. Administrador: criar a conta pelo site e executar no editor SQL:
   `insert into public.admins (user_id) select id from auth.users where email = 'SEU-EMAIL';`
5. Atualização automática: criar no Vault o segredo `github_agendador` (token do GitHub com permissão só de *Actions* neste repositório) e conferir a tarefa `publicar` em `cron.job`.
6. GitHub: Pages por *Actions*; segredos `SUPABASE_DB_URL` e `BACKUP_PASSPHRASE`.

## Perdi o celular do código do painel

No Supabase > *SQL Editor* (entre na sua conta do Supabase, que deve ter verificação em duas etapas):

```sql
delete from auth.mfa_factors where user_id in (select user_id from public.admins);
```

Depois entre no painel com a senha e ative o código no celular novo.

## Suspeita de invasão

1. Trocar a senha do painel e as senhas do Supabase, GitHub, Cloudflare, Brevo e e-mail.
2. No Supabase > *Authentication* > *Users*, encerrar sessões e remover contas desconhecidas; conferir a tabela `public.admins`.
3. Trocar a chave SMTP, a chave secreta do Turnstile e o token do GitHub.
4. Anotar o que aconteceu e quando. A Lei 7593/2025, quando em vigor, exige avisar a autoridade em até 72 horas.
