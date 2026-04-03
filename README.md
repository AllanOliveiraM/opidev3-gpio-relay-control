# API

Base URL:

```txt
http://opi-dev.granosafe.com.br:3170
```

Controla dois relés:

* `relayA`
* `relayB`

Também permite:

* ativar/desativar o timer automático
* configurar horário de ligar e desligar de cada relé
* persistir timer, horários e último estado aplicado dos relés 

---

# GET /read-all

Retorna o estado atual dos relés e do timer.

## Exemplo

> GET [http://opi-dev.granosafe.com.br:3170/read-all](http://opi-dev.granosafe.com.br:3170/read-all)

## Resposta

```json
{
  "relayA": false,
  "relayB": true,
  "timerEnabled": true
}
```

---

# POST /write

Altera manualmente o estado dos relés.

## Exemplo

> POST [http://opi-dev.granosafe.com.br:3170/write](http://opi-dev.granosafe.com.br:3170/write)

## Enviar

```json
{
  "relayA": true,
  "relayB": true
}
```

## Resposta

```json
{
  "relayA": true,
  "relayB": true,
  "timerEnabled": true
}
```

---

# GET /timer

Retorna se o timer automático está ativado.

## Exemplo

> GET [http://opi-dev.granosafe.com.br:3170/timer](http://opi-dev.granosafe.com.br:3170/timer)

## Resposta

```json
{
  "enabled": true
}
```

---

# POST /timer

Ativa ou desativa o timer automático.

## Exemplo

> POST [http://opi-dev.granosafe.com.br:3170/timer](http://opi-dev.granosafe.com.br:3170/timer)

## Enviar

```json
{
  "enabled": false
}
```

## Resposta

```json
{
  "relayA": true,
  "relayB": false,
  "timerEnabled": false
}
```

Quando `enabled` for `true`, o timer aplica automaticamente o estado esperado conforme os horários configurados.

---

# GET /schedule

Retorna a configuração atual dos horários.

## Exemplo

> GET [http://opi-dev.granosafe.com.br:3170/schedule](http://opi-dev.granosafe.com.br:3170/schedule)

## Resposta

```json
{
  "relayA": {
    "onTime": "18:00",
    "offTime": "23:00"
  },
  "relayB": {
    "onTime": "18:00",
    "offTime": "00:00"
  }
}
```

---

# POST /schedule

Altera os horários de ligar e desligar de cada relé.

Formato: `HH:mm`

## Exemplo

> POST [http://opi-dev.granosafe.com.br:3170/schedule](http://opi-dev.granosafe.com.br:3170/schedule)

## Enviar

```json
{
  "relayA": {
    "onTime": "08:00",
    "offTime": "12:00"
  },
  "relayB": {
    "onTime": "14:00",
    "offTime": "22:00"
  }
}
```

## Resposta

```json
{
  "relayA": {
    "onTime": "08:00",
    "offTime": "12:00"
  },
  "relayB": {
    "onTime": "14:00",
    "offTime": "22:00"
  }
}
```

## Erro de validação

```json
{
  "message": "Invalid schedule"
}
```

---

# Persistência

A aplicação salva o estado dos relés e sempre que inicia, retoma de onde parou.

---

# Regras do timer

O cron roda a cada 1 minuto.

Cada relé tem:

* `onTime`
* `offTime`

Regras:

* se horário atual estiver entre `onTime` e `offTime`, o relé fica ligado
* se `onTime` for maior que `offTime`, o período atravessa a meia-noite
* se `onTime` e `offTime` forem iguais, o relé fica desligado
