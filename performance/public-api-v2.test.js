/**
 * Public API performance test — DB search + recommendation cursor endpoints.
 *
 * Scope (measured):
 *   - GET /api/movies/search                              (<= 20 query variants)
 *   - GET /api/recommendations/similar/:id/cursor        (first page only)
 *   - GET /api/recommendations/semantic-search/cursor    (first page only)
 *   - GET /api/recommendations/search-rerank/cursor      (first page only)
 *
 * Run:
 *   $env:K6_WEB_DASHBOARD="true"
 *   $env:K6_WEB_DASHBOARD_EXPORT="performance/results/public-api-v2.html"
 *   k6 run -e RUN_ONLY=smoke performance/public-api-v2.test.js
 *
 * Optional:
 *   -e BASE_URL=http://localhost:8081
 *
 * No JWT. No user accounts. No next-cursor follow-up.
 */

import http from 'k6/http';
import exec from 'k6/execution';
import { check, fail } from 'k6';
import { Counter, Trend } from 'k6/metrics';

// ---------------------------------------------------------------------------
// CONFIG
// ---------------------------------------------------------------------------
const CONFIG = {
  baseUrl: __ENV.BASE_URL || 'http://localhost:8081',

  runOnly: __ENV.RUN_ONLY || null,

  cursorLimit: 12,

  // Total must be 100. Each iteration calls exactly ONE of these APIs once.
  workload: {
    search: 40,
    similarCursor: 20,
    semanticCursor: 20,
    rerankCursor: 20,
  },
};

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
    startRate: 100,
    timeUnit: '1s',
    stages: [
      { target: 100, duration: '10s' },
      { target: 500, duration: '10s' },
      { target: 1000, duration: '10s' },
      { target: 2000, duration: '10s' },
      { target: 5000, duration: '10s' },
    ],
    preAllocatedVUs: 500,
    maxVUs: 20000,
    startTime: '35s',
    gracefulStop: '5s',
  },
  stress: {
    executor: 'ramping-arrival-rate',
    startRate: 1000,
    timeUnit: '1s',
    stages: [
      { target: 1000, duration: '10s' },
      { target: 2000, duration: '10s' },
      { target: 5000, duration: '10s' },
      { target: 10000, duration: '10s' },
    ],
    preAllocatedVUs: 500,
    maxVUs: 20000,
    startTime: '90s',
    gracefulStop: '5s',
  },
  spike: {
    executor: 'ramping-arrival-rate',
    startRate: 100,
    timeUnit: '1s',
    stages: [
      { target: 100, duration: '5s' },
      { target: 1000, duration: '5s' },
      { target: 5000, duration: '5s' },
      { target: 10000, duration: '5s' },
      { target: 100, duration: '5s' },
    ],
    preAllocatedVUs: 500,
    maxVUs: 20000,
    startTime: '135s',
    gracefulStop: '5s',
  },
  breakpoint: {
    executor: 'ramping-arrival-rate',
    startRate: 100,
    timeUnit: '1s',
    stages: [
      { target: 100, duration: '10s' },
      { target: 500, duration: '10s' },
      { target: 1000, duration: '10s' },
      { target: 2000, duration: '10s' },
      { target: 5000, duration: '10s' },
      { target: 10000, duration: '10s' },
    ],
    preAllocatedVUs: 500,
    maxVUs: 20000,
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
const searchDuration = new Trend('search_duration', true);
const similarCursorDuration = new Trend('similar_cursor_duration', true);
const semanticCursorDuration = new Trend('semantic_cursor_duration', true);
const rerankCursorDuration = new Trend('rerank_cursor_duration', true);

const http4xx = new Counter('http_4xx');
const http5xx = new Counter('http_5xx');
const rateLimited429 = new Counter('rate_limited_429');
const businessErrors = new Counter('business_errors');

export const options = {
  scenarios: ACTIVE_SCENARIOS,
  thresholds: {
    http_req_failed: ['rate<0.05'],
    http_req_duration: ['p(95)<1500', 'p(99)<3000'],
    checks: ['rate>0.95'],

    'http_req_failed{api:search}': ['rate<0.01'],
    'http_req_duration{api:search}': ['p(95)<800', 'p(99)<1500'],
    search_duration: ['p(95)<800', 'p(99)<1500'],

    'http_req_failed{api:similar_cursor}': ['rate<0.05'],
    'http_req_duration{api:similar_cursor}': ['p(95)<1500', 'p(99)<3000'],
    similar_cursor_duration: ['p(95)<1500', 'p(99)<3000'],

    'http_req_failed{api:semantic_cursor}': ['rate<0.05'],
    'http_req_duration{api:semantic_cursor}': ['p(95)<2000', 'p(99)<4000'],
    semantic_cursor_duration: ['p(95)<2000', 'p(99)<4000'],

    'http_req_failed{api:rerank_cursor}': ['rate<0.05'],
    'http_req_duration{api:rerank_cursor}': ['p(95)<2000', 'p(99)<4000'],
    rerank_cursor_duration: ['p(95)<2000', 'p(99)<4000'],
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

function pick(items) {
  if (!items || items.length === 0) {
    return undefined;
  }
  return items[Math.floor(Math.random() * items.length)];
}

function randomInt(min, max) {
  return min + Math.floor(Math.random() * (max - min + 1));
}

function request(path, api, trend) {
  const tags = {
    api,
    scenario: exec.scenario.name,
  };

  const res = http.get(`${CONFIG.baseUrl}${path}`, { tags });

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

function checkEnvelope(res, name, api) {
  const body = parseJson(res);

  const ok = check(res, {
    [`${name}: status 200`]: (r) => r.status === 200,
    [`${name}: success=true`]: () => !!body && body.success === true,
    [`${name}: result present`]: () =>
      !!body && body.result !== undefined && body.result !== null,
  });

  if (!ok || !body || body.success !== true) {
    businessErrors.add(1, { api, scenario: exec.scenario.name });
  }

  return body;
}

function checkArrayResult(body, name) {
  check(body, {
    [`${name}: result is array`]: (b) => !!b && Array.isArray(b.result),
  });
}

function checkSearchPagination(body, name) {
  check(body, {
    [`${name}: search pagination`]: (b) =>
      !!b &&
      !!b.pagination &&
      typeof b.pagination.total === 'number' &&
      typeof b.pagination.limit === 'number',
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
// setup(): health + catalog. Setup calls are NOT part of the measured workload.
// ---------------------------------------------------------------------------
export function setup() {
  const healthRes = http.get(`${CONFIG.baseUrl}/api/health`);
  if (healthRes.status !== 200) {
    fail(
      `Health check failed: GET /api/health -> ${healthRes.status}. Backend at ${CONFIG.baseUrl}?`,
    );
  }

  const searchRes = http.get(
    `${CONFIG.baseUrl}/api/movies/search?page=1&limit=50&sort=viewCount:DESC`,
  );
  const searchBody = parseJson(searchRes);
  const movies = (searchBody && searchBody.result) || [];

  if (
    searchRes.status !== 200 ||
    !Array.isArray(movies) ||
    movies.length === 0
  ) {
    fail(
      `Cannot load movies from /api/movies/search (HTTP ${searchRes.status}). Database seeded?`,
    );
  }

  const genresRes = http.get(`${CONFIG.baseUrl}/api/genres?page=1&limit=50`);
  const genres = (parseJson(genresRes) || {}).result || [];

  const countriesRes = http.get(
    `${CONFIG.baseUrl}/api/countries?page=1&limit=50`,
  );
  const countries = (parseJson(countriesRes) || {}).result || [];

  const keywordSet = new Set();
  for (const movie of movies) {
    for (const value of [movie.titleVi, movie.title, movie.originalTitle]) {
      if (typeof value === 'string' && value.trim().length > 0) {
        keywordSet.add(value.trim());
      }
    }
  }

  const keywords = Array.from(keywordSet);
  if (keywords.length === 0) {
    keywords.push('the', 'love', 'war', 'family', 'future');
  }

  const firstMovie = movies[0];
  const releaseYear =
    Number(String(firstMovie.releaseDate || '').slice(0, 4)) || 2000;

  const warmupPaths = [
    '/api/movies/search?page=1&limit=10&sort=viewCount:DESC',
    `/api/recommendations/similar/${firstMovie.id}/cursor?limit=${CONFIG.cursorLimit}`,
    `/api/recommendations/semantic-search/cursor?keyword=${encodeURIComponent(keywords[0])}&limit=${CONFIG.cursorLimit}`,
    `/api/recommendations/search-rerank/cursor?keyword=${encodeURIComponent(keywords[0])}&limit=${CONFIG.cursorLimit}`,
  ];
  for (const path of warmupPaths) {
    http.get(`${CONFIG.baseUrl}${path}`);
  }

  return {
    movies,
    genres,
    countries,
    keywords,
    hotMovie: firstMovie,
    hotKeyword: keywords[0],
    longKeyword: keywords.reduce(
      (best, value) => (value.length > best.length ? value : best),
      keywords[0],
    ),
    releaseYearFrom: Math.max(1900, releaseYear - 10),
    releaseYearTo: Math.min(2100, releaseYear + 1),
  };
}

// ---------------------------------------------------------------------------
// Search DB: 14 variants (<= 20 as required)
// ---------------------------------------------------------------------------
const SORT_OPTIONS = [
  'viewCount:DESC',
  'voteAverage:DESC',
  'releaseDate:DESC',
  'likeCount:DESC',
];

function buildSearchPath(data, variant) {
  const page = variant === 13 ? 50 : randomInt(1, 3);
  const limit = variant === 13 ? 50 : 10;

  let path = `/api/movies/search?page=${page}&limit=${limit}`;

  switch (variant) {
    case 1:
      path += `&keyword=${encodeURIComponent(data.hotKeyword)}`;
      break;
    case 2:
      path += `&keyword=${encodeURIComponent(pick(data.keywords))}`;
      break;
    case 3:
      path += `&sort=viewCount:DESC`;
      break;
    case 4:
      path += `&sort=voteAverage:DESC`;
      break;
    case 5:
      path += `&sort=releaseDate:DESC`;
      break;
    case 6:
      path += `&sort=likeCount:DESC`;
      break;
    case 7: {
      const genre = pick(data.genres);
      if (genre) path += `&genreIds=${genre.id}`;
      break;
    }
    case 8: {
      const country = pick(data.countries);
      if (country) path += `&countryIds=${country.id}`;
      break;
    }
    case 9: {
      const genre = pick(data.genres);
      path += `&keyword=${encodeURIComponent(data.hotKeyword)}`;
      if (genre) path += `&genreIds=${genre.id}`;
      break;
    }
    case 10: {
      const country = pick(data.countries);
      path += `&keyword=${encodeURIComponent(data.hotKeyword)}`;
      if (country) path += `&countryIds=${country.id}`;
      break;
    }
    case 11:
      path +=
        `&releaseYearFrom=${data.releaseYearFrom}` +
        `&releaseYearTo=${data.releaseYearTo}`;
      break;
    case 12: {
      const genre = pick(data.genres);
      path += `&keyword=${encodeURIComponent(pick(data.keywords))}`;
      if (genre) path += `&genreIds=${genre.id}`;
      break;
    }
    case 13:
      path += `&keyword=${encodeURIComponent(data.longKeyword || data.hotKeyword)}`;
      break;
    default:
      path += `&sort=${pick(SORT_OPTIONS)}`;
      break;
  }

  return path;
}

// ---------------------------------------------------------------------------
// Workloads — each API is called ONCE. No next-cursor request.
// ---------------------------------------------------------------------------
function runSearch(data, variant) {
  const path = buildSearchPath(data, variant);
  const res = request(path, 'search', searchDuration);
  const body = checkEnvelope(res, 'search', 'search');
  checkArrayResult(body, 'search');
  checkSearchPagination(body, 'search');
}

function runSimilarCursor(data, movie) {
  const target = movie || pick(data.movies);
  if (!target) return;

  const path =
    `/api/recommendations/similar/${target.id}/cursor` +
    `?limit=${CONFIG.cursorLimit}`;

  const res = request(path, 'similar_cursor', similarCursorDuration);
  const body = checkEnvelope(res, 'similar cursor', 'similar_cursor');
  checkArrayResult(body, 'similar cursor');
  checkCursorPagination(body, 'similar cursor');
}

function runSemanticCursor(data, keyword) {
  const value = keyword || pick(data.keywords);
  const path =
    `/api/recommendations/semantic-search/cursor` +
    `?keyword=${encodeURIComponent(value)}&limit=${CONFIG.cursorLimit}`;

  const res = request(path, 'semantic_cursor', semanticCursorDuration);
  const body = checkEnvelope(res, 'semantic cursor', 'semantic_cursor');
  checkArrayResult(body, 'semantic cursor');
  checkCursorPagination(body, 'semantic cursor');
}

function runRerankCursor(data, keyword) {
  const value = keyword || pick(data.keywords);
  const path =
    `/api/recommendations/search-rerank/cursor` +
    `?keyword=${encodeURIComponent(value)}&limit=${CONFIG.cursorLimit}`;

  const res = request(path, 'rerank_cursor', rerankCursorDuration);
  const body = checkEnvelope(res, 'rerank cursor', 'rerank_cursor');
  checkArrayResult(body, 'rerank cursor');
  checkCursorPagination(body, 'rerank cursor');
}

function runSmoke(data) {
  const movie = data.movies[__ITER % data.movies.length];
  const keyword = data.keywords[__ITER % data.keywords.length];

  runSearch(data, __ITER % 14);
  runSimilarCursor(data, movie);
  runSemanticCursor(data, keyword);
  runRerankCursor(data, keyword);
}

// ---------------------------------------------------------------------------
// Main dispatcher
// ---------------------------------------------------------------------------
export default function (data) {
  if (exec.scenario.name === 'smoke') {
    runSmoke(data);
    return;
  }

  const movie = pick(data.movies);
  const keyword = pick(data.keywords);
  const roll = Math.random() * TOTAL_WEIGHT;

  if (roll < CONFIG.workload.search) {
    runSearch(data, randomInt(0, 13));
    return;
  }

  if (roll < CONFIG.workload.search + CONFIG.workload.similarCursor) {
    runSimilarCursor(data, movie);
    return;
  }

  if (
    roll <
    CONFIG.workload.search +
      CONFIG.workload.similarCursor +
      CONFIG.workload.semanticCursor
  ) {
    runSemanticCursor(data, keyword);
    return;
  }

  runRerankCursor(data, keyword);
}
