# Changelog

## 7.0.0

First release of the 7.x line. `^6` ranges do not receive it.

### Breaking changes

- NodeJS >= 18 is now required (`engines.node` was `>12`): `toBuffer()`, `toDataURI()` and `toFile()` use the native `fetch`.
- The `request` and `requestretry` runtime dependencies are removed (`request` is deprecated, unmaintained and pulls vulnerable `tough-cookie`, `form-data`, `qs` and `uuid` versions). The package has no runtime dependency anymore.
- `buffer._response` and `err._response` are no longer `request` response objects. They are plain objects `{ statusCode, statusMessage, headers, body, attempts }`; `headers` names are lower-cased as before. Other `request` response members (`rawHeaders`, `httpVersion`, `request`, socket...) are gone.
- `toBuffer(options)` only honors `maxAttempts`, `retryDelay` and `retryStrategy`. Other `request` / `requestretry` options (`proxy`, `agent`, `delayStrategy`, `promiseFactory`, `fullResponse`...) are ignored.
- `retryStrategy(err, response, body, options)` keeps the `requestretry` signature but receives the plain response object above and must return a boolean or a promise of a boolean (the `requestretry` `{ mustRetry, options }` return form is not supported).

### Unchanged

- 3 attempts, 2 s between attempts, retry on network errors, `429 Too Many Requests` and 5xx responses, never on other 4xx.
- Request timeout (`timeout` constructor option) and the `User-Agent` header.
- A timed-out request still rejects with `Error: ETIMEDOUT` (`err.code === 'ETIMEDOUT'`), network errors keep their NodeJS code (`ECONNREFUSED`, `ENOTFOUND`...) and `err.attempts` is still set.
- API errors keep the same `err.message`, `err.code` and `err.statusCode` (built from the `x-ic-error-validation` and `x-ic-error-code` headers).

### Added

- TypeScript: `toBuffer(options?: ToBufferOptions)`, `toFile(file)`, the `userAgent` constructor option and the `ImageChartsResponse` type.
