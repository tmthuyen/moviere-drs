/**
 * JWT API performance test — DB user interactions + hybrid recommendation cursor.
 *
 * Measured:
 *   - POST /api/movies/:id/view
 *   - POST /api/interactions
 *   - POST /api/ratings
 *   - GET  /api/recommendations/for-you/cursor  (first page only = hybrid)
 *
 * Setup only:
 *   - POST /api/auth/login for 100 users from ./data/users.csv
 *   - GET  /api/movies/search to collect movie IDs + genres
 *
 * Run:
 *   $env:K6_WEB_DASHBOARD="true"
 *   $env:K6_WEB_DASHBOARD_EXPORT="performance/jwt/smoke.html"
 *   k6 run -e RUN_ONLY=smoke performance/jwt-api.test.js
 *
 * Optional:
 *   -e BASE_URL=http://localhost:8081
 *   -e LOGIN_PACE_MS=100   (0 = no pacing; rate limit do you handle)
 *
 * Tokens come from body.result, not body root.
 * VU != account: tokens are reused by __VU % tokenCount.
 */

import http from 'k6/http';
import exec from 'k6/execution';
import { check, fail, sleep } from 'k6';
import { Counter, Trend } from 'k6/metrics';

// ---------------------------------------------------------------------------
// CONFIG
// ---------------------------------------------------------------------------
const CONFIG = {
  baseUrl: __ENV.BASE_URL || 'http://localhost:8081',
  usersFile: './data/users.csv',
  runOnly: __ENV.RUN_ONLY || null,
  loginPaceMs: Number(__ENV.LOGIN_PACE_MS || 0),
  cursorLimit: 12,

  // Total must be 100. Each iteration calls exactly ONE of these APIs once.
  workload: {
    movieView: 25,
    interaction: 25,
    rating: 25,
    hybridCursor: 25,
  },
};

// k6 open() must run in the init context, not inside setup().
const USERS_CSV = open('./data/users.csv');

const SCENARIO_NAMES = [
  'smoke',
  'load',
  'stress',
  'spike',
  'breakpoint',
  'soak',
  'capacity',
  'scalability',
  'concurrency',
  'volume',
  'recovery',
];

if (CONFIG.runOnly && !SCENARIO_NAMES.includes(CONFIG.runOnly)) {
  fail(
    `Unknown RUN_ONLY="${CONFIG.runOnly}". Use one of: ${SCENARIO_NAMES.join(', ')}`,
  );
}

const TOTAL_WEIGHT = Object.values(CONFIG.workload).reduce((a, b) => a + b, 0);
if (TOTAL_WEIGHT !== 100) {
  fail(`CONFIG.workload must total 100, got ${TOTAL_WEIGHT}`);
}

if (!Number.isFinite(CONFIG.loginPaceMs) || CONFIG.loginPaceMs < 0) {
  fail(`LOGIN_PACE_MS must be >= 0, got ${__ENV.LOGIN_PACE_MS}`);
}

const SCENARIOS = {
  smoke: {
    executor: 'per-vu-iterations',
    vus: 5,
    iterations: 2,
    maxDuration: '30s',
    startTime: '0s',
    gracefulStop: '5s',
  },
  load: {
    executor: 'ramping-arrival-rate',
    startRate: 50,
    timeUnit: '1s',
    stages: [
      { target: 50, duration: '2m' },
      { target: 100, duration: '2m' },
      { target: 200, duration: '2m' },
      { target: 500, duration: '2m' },
      { target: 1000, duration: '2m' },
      { target: 1000, duration: '3m' },
    ],
    preAllocatedVUs: 200,
    maxVUs: 1000,
    startTime: '35s',
    gracefulStop: '5s',
  },
  stress: {
    executor: 'ramping-arrival-rate',
    startRate: 100,
    timeUnit: '1s',
    stages: [
      { target: 100, duration: '30s' }, // ramp up
      { target: 100, duration: '2m' }, // stable
      { target: 500, duration: '30s' }, // ramp up
      { target: 500, duration: '2m' }, // stable
      { target: 1000, duration: '30s' }, // ramp up
      { target: 1000, duration: '2m' }, // stable
      { target: 2000, duration: '30s' }, // ramp up
      { target: 2000, duration: '2m' }, // stable
      { target: 0, duration: '2m' }, // ramp down
    ],
    preAllocatedVUs: 200,
    maxVUs: 1000,
    startTime: '90s',
    gracefulStop: '5s',
  },
  spike: {
    executor: 'ramping-arrival-rate',
    startRate: 100,
    timeUnit: '1s',
    stages: [
      { target: 200, duration: '30s' },
      { target: 1500, duration: '3m' },
      { target: 0, duration: '30s' },
    ],
    preAllocatedVUs: 200,
    maxVUs: 750,
    startTime: '135s',
    gracefulStop: '5s',
  },

  breakpoint: {
    executor: 'ramping-arrival-rate',
    startRate: 100,
    timeUnit: '1s',
    stages: [
      { target: 50, duration: '1m' },
      { target: 100, duration: '1m' },
      { target: 200, duration: '1m' },
      { target: 500, duration: '1m' },
      { target: 750, duration: '1m' },
    ],
    preAllocatedVUs: 500,
    maxVUs: 750,
    startTime: '165s',
    gracefulStop: '5s',
  },
  soak: {
    executor: 'constant-arrival-rate',
    rate: 200,
    timeUnit: '1s',
    duration: '2m',
    preAllocatedVUs: 500,
    maxVUs: 20000,
    startTime: '230s',
    gracefulStop: '5s',
  },
  capacity: {
    executor: 'constant-arrival-rate',
    rate: 1000,
    timeUnit: '1s',
    duration: '1m',
    preAllocatedVUs: 500,
    maxVUs: 20000,
    startTime: '355s',
    gracefulStop: '5s',
  },
  scalability: {
    executor: 'ramping-arrival-rate',
    startRate: 500,
    timeUnit: '1s',
    stages: [
      { target: 500, duration: '10s' },
      { target: 1000, duration: '10s' },
      { target: 2000, duration: '10s' },
      { target: 5000, duration: '10s' },
    ],
    preAllocatedVUs: 500,
    maxVUs: 20000,
    startTime: '420s',
    gracefulStop: '5s',
  },
  concurrency: {
    executor: 'constant-vus',
    vus: 200,
    duration: '30s',
    startTime: '465s',
    gracefulStop: '5s',
  },
  volume: {
    executor: 'constant-vus',
    vus: 20,
    duration: '1m',
    startTime: '500s',
    gracefulStop: '5s',
  },
  recovery: {
    executor: 'ramping-arrival-rate',
    startRate: 200,
    timeUnit: '1s',
    stages: [
      { target: 200, duration: '1m' },
      { target: 2000, duration: '20s' },
      { target: 200, duration: '1m' },
    ],
    preAllocatedVUs: 500,
    maxVUs: 20000,
    startTime: '565s',
    gracefulStop: '5s',
  },
};

const ACTIVE_SCENARIOS = CONFIG.runOnly
  ? {
      [CONFIG.runOnly]: {
        ...SCENARIOS[CONFIG.runOnly],
        startTime: '0s',
      },
    }
  : SCENARIOS;

// ---------------------------------------------------------------------------
// Metrics + thresholds
// ---------------------------------------------------------------------------
const loginDuration = new Trend('login_duration', true);
const viewDuration = new Trend('movie_view_duration', true);
const interactionDuration = new Trend('interaction_duration', true);
const ratingDuration = new Trend('rating_duration', true);
const hybridCursorDuration = new Trend('hybrid_cursor_duration', true);

const http4xx = new Counter('http_4xx');
const http5xx = new Counter('http_5xx');
const rateLimited429 = new Counter('rate_limited_429');
const businessErrors = new Counter('business_errors');
const loginFailures = new Counter('login_failures');

export const options = {
  scenarios: ACTIVE_SCENARIOS,
  thresholds: {
    http_req_failed: ['rate<0.05'],
    http_req_duration: ['p(95)<1500', 'p(99)<3000'],
    checks: ['rate>0.95'],

    login_duration: ['p(95)<5000'],

    'http_req_failed{api:movie_view}': ['rate<0.05'],
    'http_req_duration{api:movie_view}': ['p(95)<1000', 'p(99)<2000'],
    movie_view_duration: ['p(95)<1000', 'p(99)<2000'],

    'http_req_failed{api:interaction}': ['rate<0.05'],
    'http_req_duration{api:interaction}': ['p(95)<1000', 'p(99)<2000'],
    interaction_duration: ['p(95)<1000', 'p(99)<2000'],

    'http_req_failed{api:rating}': ['rate<0.05'],
    'http_req_duration{api:rating}': ['p(95)<1000', 'p(99)<2000'],
    rating_duration: ['p(95)<1000', 'p(99)<2000'],

    'http_req_failed{api:hybrid_cursor}': ['rate<0.05'],
    'http_req_duration{api:hybrid_cursor}': ['p(95)<2000', 'p(99)<4000'],
    hybrid_cursor_duration: ['p(95)<2000', 'p(99)<4000'],
  },
  summaryTrendStats: ['avg', 'min', 'med', 'p(90)', 'p(95)', 'p(99)', 'max'],
  summaryTimeUnit: 'ms',
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function parseJson(res) {
  try {
    return res.json();
  } catch (e) {
    return null;
  }
}

function parseCsv(text) {
  const normalized = String(text)
    .replace(/^\uFEFF/, '')
    .trim();
  const lines = normalized.split(/\r?\n/);
  if (lines.length < 2) {
    return [];
  }

  const headers = lines[0].split(',').map((h) => h.trim());
  return lines
    .slice(1)
    .filter((line) => line.trim().length > 0)
    .map((line) => {
      const values = line.split(',').map((v) => v.trim());
      const row = {};
      headers.forEach((header, i) => {
        row[header] = values[i];
      });
      return row;
    });
}

function parseDeviceId(res) {
  const raw = res.headers['Set-Cookie'] || res.headers['set-cookie'] || '';
  const text = Array.isArray(raw) ? raw.join('; ') : String(raw);
  const match = text.match(/deviceId=([^;]+)/i);
  return match ? decodeURIComponent(match[1]) : null;
}

function randomInt(min, max) {
  return min + Math.floor(Math.random() * (max - min + 1));
}

function pick(items) {
  if (!items || items.length === 0) {
    return undefined;
  }
  return items[Math.floor(Math.random() * items.length)];
}

// Chỉ gửi đúng { id, name }: InteractionGenreDto whitelist + forbidNonWhitelisted
// sẽ reject field lạ (ví dụ enName) nếu spread nguyên object genre từ response.
function genresOf(movie) {
  if (!movie || !Array.isArray(movie.genres)) return [];
  return movie.genres
    .filter(
      (g) =>
        g &&
        typeof g.id === 'number' &&
        Number.isFinite(g.id) &&
        typeof g.name === 'string' &&
        g.name.length > 0,
    )
    .map((g) => ({ id: g.id, name: g.name }));
}

function makeTags(api, account) {
  const tags = { api, scenario: exec.scenario.name };
  if (account) {
    tags.userIndex = account.userIndex;
    tags.user = account.fullName;
  }
  return tags;
}

function request(method, path, body, api, trend, account) {
  const headers = { Accept: 'application/json' };
  if (account) {
    headers.Authorization = `Bearer ${account.accessToken}`;
  }
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const tags = makeTags(api, account);
  const res = http.request(
    method,
    `${CONFIG.baseUrl}${path}`,
    body === undefined ? null : body,
    { headers, tags },
  );

  if (trend) {
    trend.add(res.timings.duration, tags);
  }

  if (res.status >= 400 && res.status < 500) {
    http4xx.add(1, tags);
  }
  if (res.status >= 500) {
    http5xx.add(1, tags);
  }
  if (res.status === 429) {
    rateLimited429.add(1, tags);
  }

  return res;
}

function checkEnvelope(res, name, api, account, status = 200) {
  const parsed = parseJson(res);
  const tags = makeTags(api, account);

  const ok = check(res, {
    [`${name}: status ${status}`]: (r) => r.status === status,
    [`${name}: success=true`]: () => !!parsed && parsed.success === true,
    [`${name}: result present`]: () =>
      !!parsed && parsed.result !== undefined && parsed.result !== null,
  });

  if (!ok || !parsed || parsed.success !== true) {
    businessErrors.add(1, tags);
  }

  return parsed;
}

function checkArrayResult(body, name) {
  check(body, {
    [`${name}: result is array`]: (b) => !!b && Array.isArray(b.result),
  });
}

function checkCursorPagination(body, name) {
  check(body, {
    [`${name}: cursor pagination`]: (b) =>
      !!b &&
      !!b.pagination &&
      typeof b.pagination.limit === 'number' &&
      typeof b.pagination.hasMore === 'boolean' &&
      (b.pagination.nextCursor === null ||
        typeof b.pagination.nextCursor === 'string' ||
        typeof b.pagination.nextCursor === 'number'),
  });
}

// ---------------------------------------------------------------------------
// setup(): login 100 users + collect movie IDs. NOT part of measured workload.
// ---------------------------------------------------------------------------
export function setup() {
  const healthRes = http.get(`${CONFIG.baseUrl}/api/health`);
  if (healthRes.status !== 200) {
    fail(
      `Health check failed: GET /api/health -> ${healthRes.status}. Backend at ${CONFIG.baseUrl}?`,
    );
  }

  const users = parseCsv(USERS_CSV);
  if (users.length !== 100) {
    fail(
      `${CONFIG.usersFile}: expected 100 users, got ${users.length}. ` +
        `Seed with performance/sql/seed_100_users.sql or regenerate the CSV.`,
    );
  }

  const tokens = [];
  for (let i = 0; i < users.length; i++) {
    const user = users[i];
    const payload = JSON.stringify({
      username: user.email,
      password: user.password,
    });

    const res = http.post(`${CONFIG.baseUrl}/api/auth/login`, payload, {
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      tags: {
        api: 'auth_login',
        scenario: 'setup',
        userIndex: i,
        user: user.fullName,
      },
    });

    loginDuration.add(res.timings.duration, {
      api: 'auth_login',
      userIndex: i,
    });

    const body = parseJson(res);
    const result = body && body.result;
    const accessToken = result && result.accessToken;

    if (
      res.status !== 200 ||
      !body ||
      body.success !== true ||
      typeof accessToken !== 'string' ||
      accessToken.length === 0
    ) {
      loginFailures.add(1, { api: 'auth_login', userIndex: i });
      fail(
        `Login failed for userIndex=${i} (${user.email}): ` +
          `HTTP ${res.status}, success=${body && body.success}. ` +
          `Check seed hash + rate limit.`,
      );
    }

    tokens.push({
      userIndex: i,
      fullName: user.fullName,
      email: user.email,
      accessToken,
      refreshToken: result.refreshToken || null,
      deviceId: parseDeviceId(res),
    });

    if (CONFIG.loginPaceMs > 0) {
      sleep(CONFIG.loginPaceMs / 1000);
    }
  }

  const movieRes = http.get(
    `${CONFIG.baseUrl}/api/movies/search?page=1&limit=50&sort=viewCount:DESC`,
    { tags: { api: 'setup_movie_search', scenario: 'setup' } },
  );
  const movieBody = parseJson(movieRes);
  const rawMovies = (movieBody && movieBody.result) || [];
  // Giữ lại genres của chính phim để đưa vào body các API ghi.
  const movies = Array.isArray(rawMovies)
    ? rawMovies
        .filter((m) => m && m.id)
        .map((m) => ({ id: m.id, genres: genresOf(m) }))
    : [];
  const movieIds = movies.map((m) => m.id);

  if (movieRes.status !== 200 || movieIds.length === 0) {
    fail(
      `Cannot collect movie IDs from /api/movies/search ` +
        `(HTTP ${movieRes.status}). Database seeded?`,
    );
  }

  // Warm one hybrid cache entry; not counted in workload metrics.
  http.get(
    `${CONFIG.baseUrl}/api/recommendations/for-you/cursor?limit=${CONFIG.cursorLimit}`,
    {
      headers: { Authorization: `Bearer ${tokens[0].accessToken}` },
      tags: { api: 'setup_hybrid_warmup', scenario: 'setup' },
    },
  );

  return { tokens, movieIds, movies };
}

// ---------------------------------------------------------------------------
// Workloads — each API is called ONCE. No next-cursor request.
// ---------------------------------------------------------------------------
function runMovieView(data, account, movie) {
  const target = movie || pick(data.movies);
  if (!target) return;

  const res = request(
    'POST',
    `/api/movies/${target.id}/view`,
    JSON.stringify({ genres: genresOf(target) }),
    'movie_view',
    viewDuration,
    account,
  );
  checkEnvelope(res, 'movie view', 'movie_view', account, 201);
}

function runInteraction(data, account, movie) {
  const target = movie || pick(data.movies);
  if (!target) return;

  const res = request(
    'POST',
    '/api/interactions',
    JSON.stringify({
      type: 'like',
      movieId: target.id,
      genres: genresOf(target),
    }),
    'interaction',
    interactionDuration,
    account,
  );
  checkEnvelope(res, 'interaction', 'interaction', account, 201);
}

function runRating(data, account, movie) {
  const target = movie || pick(data.movies);
  if (!target) return;

  const res = request(
    'POST',
    '/api/ratings',
    JSON.stringify({
      rating: randomInt(1, 5),
      movieId: target.id,
      genres: genresOf(target),
    }),
    'rating',
    ratingDuration,
    account,
  );
  checkEnvelope(res, 'rating', 'rating', account, 201);
}

function runHybridCursor(data, account) {
  const path =
    `/api/recommendations/for-you/cursor` + `?limit=${CONFIG.cursorLimit}`;

  const res = request(
    'GET',
    path,
    undefined,
    'hybrid_cursor',
    hybridCursorDuration,
    account,
  );
  const body = checkEnvelope(res, 'hybrid cursor', 'hybrid_cursor', account);
  checkArrayResult(body, 'hybrid cursor');
  checkCursorPagination(body, 'hybrid cursor');
}

function runSmoke(data) {
  const account = data.tokens[__ITER % data.tokens.length];
  const movie = data.movies[__ITER % data.movies.length];

  runMovieView(data, account, movie);
  runInteraction(data, account, movie);
  runRating(data, account, movie);
  runHybridCursor(data, account);
}

// ---------------------------------------------------------------------------
// Main dispatcher: VU index selects token pool slot; VU != account.
// ---------------------------------------------------------------------------
export default function (data) {
  if (exec.scenario.name === 'smoke') {
    runSmoke(data);
    return;
  }

  const account = data.tokens[__VU % data.tokens.length];
  const movie = pick(data.movies);
  const roll = Math.random() * TOTAL_WEIGHT;

  if (roll < CONFIG.workload.movieView) {
    runMovieView(data, account, movie);
    return;
  }

  if (roll < CONFIG.workload.movieView + CONFIG.workload.interaction) {
    runInteraction(data, account, movie);
    return;
  }

  if (
    roll <
    CONFIG.workload.movieView +
      CONFIG.workload.interaction +
      CONFIG.workload.rating
  ) {
    runRating(data, account, movie);
    return;
  }

  runHybridCursor(data, account);
}
