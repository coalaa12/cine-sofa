# Backup do Cine Sofá

## Pela administração (mais rápido)

Entre com a conta administradora, abra seu perfil → **Administração** → **Criar backup criptografado**. Informe a sua senha da conta e uma senha diferente para o arquivo (mínimo de 16 caracteres). Baixe o arquivo `.csbackup` e guarde uma segunda cópia em local privado. Não compartilhe a senha ou o arquivo.

O arquivo usa AES-256-GCM e scrypt, e contém um snapshot consistente dos dados persistidos da aplicação (contas, amigos, bloqueios, fotos, figurinhas, avaliações, favoritos, eventos, histórico e último estado persistido das salas). Sessões de login, mídia temporária, variáveis do Render e dados exclusivamente do navegador não estão incluídos. Não é um dump integral do PostgreSQL; limite de exportação descompactada: 40 MiB. Para uma exportação integral ou acima do limite, use `pg_dump`.

## Backup diário gratuito no Windows

1. Baixe/clone este repositório. Na pasta `cine-sofa`, instale as dependências com `npm ci` (requer Node.js).
2. No painel privado do Render → seu PostgreSQL → Connections, obtenha a **External Database URL**. Não cole a URL em mensagens ou no GitHub.
3. Em Windows PowerShell, na pasta `cine-sofa`, execute:

   ```powershell
   .\scripts\backup-windows.ps1 -Setup
   ```

   O script solicita a URL e a senha de criptografia de forma oculta; configura-as com DPAPI no computador e usuário atuais. Você escolhe a pasta de destino. Ele cria e autentica uma cópia antes de agendar a tarefa diária às 10h. O PC e seu usuário precisam estar ativos; a tarefa começa quando disponível. Se não puder executar um script por causa da política de segurança do Windows, revise a política e o arquivo antes de executar; não desative proteções do sistema.
4. Confira a pasta de backups e mantenha uma cópia independente em um pendrive ou armazenamento privado. Não use a pasta pública do GitHub. A tarefa não apaga cópias antigas; monitore espaço disponível. Se trocar de URL do banco, execute a configuração novamente.

Sem agendamento Windows, o script `scripts/backup-auto.js` pode ser executado em um ambiente confiável a partir das variáveis `CINESOFA_BACKUP_DATABASE_URL`, `CINESOFA_BACKUP_PASSWORD` e `CINESOFA_BACKUP_DIR`. Nunca coloque esses valores em commits ou comandos visíveis.

## Verificar e restaurar

Para verificar a integridade de um arquivo local, defina uma variável de ambiente **CINESOFA_BACKUP_PASSWORD** de forma segura no terminal e rode:

```
node scripts/backup-restore.js verify caminho/do/arquivo.csbackup
```

A verificação autentica toda a cópia e confirma o formato e as contagens, mas não substitui uma restauração real. Para restaurar, inicialize a mesma versão do projeto em uma **base PostgreSQL separada e vazia**, desligue o aplicativo nela e defina `RESTORE_DATABASE_URL` para essa base. Rode:

```
node scripts/backup-restore.js restore caminho/do/arquivo.csbackup --empty-database
```

A restauração rejeita qualquer destino com dados, não executa DROP/TRUNCATE e não restaura sessões de login. Valide a base antes de alterar qualquer conexão de produção. Guarde a senha de backup em local separado: não existe recuperação da senha perdida.

O banco gratuito do Render tem data de expiração; backup não prorroga a data. Planeje a migração **antes** do vencimento. Veja [documentação do Render](https://render.com/docs/free#free-postgres).
