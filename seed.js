name: 🗄️ Setup Database — Ação MKT Offline

on:
  workflow_dispatch:           # roda manualmente com 1 clique no GitHub
  push:
    branches: [main]
    paths:
      - 'scripts/schema.sql'   # ou quando o SQL mudar

jobs:
  setup-database:
    name: Executar schema no Supabase
    runs-on: ubuntu-latest

    steps:
      - name: 📥 Checkout do repositório
        uses: actions/checkout@v4

      - name: 🐘 Instalar PostgreSQL client
        run: sudo apt-get install -y postgresql-client

      - name: ✅ Testar conexão com Supabase
        env:
          SUPABASE_DB_URL: ${{ secrets.SUPABASE_DB_URL }}
        run: |
          echo "Testando conexão..."
          psql "$SUPABASE_DB_URL" -c "SELECT version();" | head -3
          echo "✅ Conexão OK!"

      - name: 🏗️ Executar schema completo
        env:
          SUPABASE_DB_URL: ${{ secrets.SUPABASE_DB_URL }}
        run: |
          echo "Executando schema..."
          psql "$SUPABASE_DB_URL" -f scripts/schema.sql
          echo "✅ Schema executado!"

      - name: 👤 Criar organização e admin inicial
        env:
          SUPABASE_DB_URL: ${{ secrets.SUPABASE_DB_URL }}
          SUPABASE_URL:    ${{ secrets.SUPABASE_URL }}
          SUPABASE_SERVICE_ROLE_KEY: ${{ secrets.SUPABASE_SERVICE_ROLE_KEY }}
          ADMIN_EMAIL:     ${{ secrets.ADMIN_EMAIL }}
          ADMIN_PASSWORD:  ${{ secrets.ADMIN_PASSWORD }}
          ADMIN_NAME:      ${{ secrets.ADMIN_NAME }}
        run: |
          node scripts/seed.js

      - name: 🔍 Verificar tabelas criadas
        env:
          SUPABASE_DB_URL: ${{ secrets.SUPABASE_DB_URL }}
        run: |
          echo "Tabelas criadas:"
          psql "$SUPABASE_DB_URL" -c "
            SELECT table_name
            FROM information_schema.tables
            WHERE table_schema = 'public'
            ORDER BY table_name;
          "
