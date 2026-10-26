# Mapa municipal SP · MG · RJ · ES · BA · SE · AL

Dashboard interativo com malhas municipais do IBGE e filtros da planilha Potencial SCS Milho (distrito / marca).

## Como abrir

1. Abra esta pasta no Cursor.
2. No PowerShell, na raiz do projeto:

```powershell
powershell -ExecutionPolicy Bypass -File .\serve.ps1 -Port 5180
```

3. Acesse [http://127.0.0.1:5180/](http://127.0.0.1:5180/).

## Colaboração

1. Clone o repositório no Cursor (`Clone repo`).
2. Altere o que precisar.
3. Commit e push para compartilhar com o time.

## Fontes

- Malhas: [API IBGE v4](https://servicodados.ibge.gov.br/api/docs/malhas?versao=4)
- Distritos: coluna G da planilha Potencial SCS Milho (célula Rio Verde excluída)
