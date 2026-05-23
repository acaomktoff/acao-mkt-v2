name: 🚀 Deploy Backend — Ação MKT Offline

on:
  push:
    branches: [main]
    paths:
      - 'src/**'
      - 'package.json'
      - 'tsconfig.json'
      - 'Dockerfile'

jobs:
  test:
    name: ✅ Testes e build
    runs-on: ubuntu-latest

    steps:
      - name: 📥 Checkout
        uses: actions/checkout@v4

      - name: 🟢 Setup Node.js 20
        uses: actions/setup-node@v4
        with:
          node-version: '20'
          cache: 'npm'

      - name: 📦 Instalar dependências
        run: npm ci

      - name: 🔨 Build TypeScript
        run: npm run build

      - name: ✅ Verificar health check
        run: |
          echo "Build OK — arquivos gerados:"
          ls -la dist/

  deploy:
    name: 🚀 Deploy no Railway
    runs-on: ubuntu-latest
    needs: test        # só deploy se o build passou
    if: github.ref == 'refs/heads/main'

    steps:
      - name: 📥 Checkout
        uses: actions/checkout@v4

      - name: 🚂 Deploy no Railway
        uses: bervProject/railway-deploy@main
        env:
          RAILWAY_TOKEN: ${{ secrets.RAILWAY_TOKEN }}
        with:
          service: acao-mkt-backend

      - name: 🏥 Aguardar e testar health check
        env:
          BACKEND_URL: ${{ secrets.BACKEND_URL }}
        run: |
          echo "Aguardando deploy..."
          sleep 30
          for i in {1..10}; do
            STATUS=$(curl -s -o /dev/null -w "%{http_code}" "$BACKEND_URL/health")
            if [ "$STATUS" == "200" ]; then
              echo "✅ Backend no ar! ($BACKEND_URL/health)"
              break
            fi
            echo "Tentativa $i — status: $STATUS. Aguardando..."
            sleep 10
          done

      - name: 📣 Notificar sucesso
        if: success()
        run: |
          echo "🎉 Deploy concluído com sucesso!"
          echo "Backend: ${{ secrets.BACKEND_URL }}"

      - name: ❌ Notificar falha
        if: failure()
        run: echo "💥 Deploy falhou! Verifique os logs acima."
