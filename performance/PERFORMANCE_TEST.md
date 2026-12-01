# Test performance với k6

- Tất cả kêt quả test luư o thu muc `performance/results`
- Cac API test cho: public, private, ai service, public fixed

## Public API

- Thu muc ket qua: `results/public`
-
- smoke

```bash
$env:K6_WEB_DASHBOARD="true"
$env:K6_WEB_DASHBOARD_EXPORT="performance/results/public/smoke.html"

k6 run -e RUN_ONLY=smoke performance/public-api-v2.test.js
```

- load

```bash
$env:K6_WEB_DASHBOARD="true"
$env:K6_WEB_DASHBOARD_EXPORT="performance/results/public/load.html"

k6 run -e RUN_ONLY=load performance/public-api-v2.test.js
```

- stress

```bash
$env:K6_WEB_DASHBOARD="true"
$env:K6_WEB_DASHBOARD_EXPORT="performance/results/public/stress.html"

k6 run -e RUN_ONLY=stress performance/public-api-v2.test.js
```

## Public API Fixed

- Thu muc ket qua: `results/fixed`
- smoke

```bash

$env:K6_WEB_DASHBOARD="true"
$env:K6_WEB_DASHBOARD_EXPORT="performance/results/fixed/smoke.html"

k6 run -e RUN_ONLY=smoke performance/public-api-fixed.test.js
```

- load

```bash
$env:K6_WEB_DASHBOARD="true"
$env:K6_WEB_DASHBOARD_EXPORT="performance/results/fixed/load.html"

k6 run -e RUN_ONLY=load performance/public-api-fixed.test.js
```

```bash
$env:K6_WEB_DASHBOARD="true"
$env:K6_WEB_DASHBOARD_EXPORT="performance/results/fixed/stress.html"

k6 run -e RUN_ONLY=stress performance/public-api-fixed.test.js
```

- spike

```bash
$env:K6_WEB_DASHBOARD="true"
$env:K6_WEB_DASHBOARD_EXPORT="performance/results/fixed/spike.html"

k6 run -e RUN_ONLY=spike performance/public-api-fixed.test.js
```

## Private or JWT API

- Thu muc ket qua: `results/jwt`

- smoke

```bash
$env:K6_WEB_DASHBOARD="true"
$env:K6_WEB_DASHBOARD_EXPORT="performance/results/jwt/smoke.html"
k6 run -e RUN_ONLY=smoke performance/jwt-api.test.js
```

- load

```bash
$env:K6_WEB_DASHBOARD="true"
$env:K6_WEB_DASHBOARD_EXPORT="performance/results/jwt/load.html"
k6 run -e RUN_ONLY=load performance/jwt-api.test.js
```

- stress

```bash
$env:K6_WEB_DASHBOARD="true"
$env:K6_WEB_DASHBOARD_EXPORT="performance/results/jwt/stress.html"
k6 run -e RUN_ONLY=stress performance/jwt-api.test.js
```

- spike

```bash
$env:K6_WEB_DASHBOARD="true"
$env:K6_WEB_DASHBOARD_EXPORT="performance/results/jwt/spike.html"
k6 run -e RUN_ONLY=spike performance/jwt-api.test.js
```

## AI Service API

- Thu muc ket qua: `results/ai`

- smoke

```bash
$env:K6_WEB_DASHBOARD="true"
$env:K6_WEB_DASHBOARD_EXPORT="performance/results/ai/smoke.html"
k6 run -e RUN_ONLY=smoke performance/ai-service.test.js
```
