import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

const jwksUri = 'https://login.microsoftonline.com/test-tenant/discovery/v2.0/keys'

const mockFetch = vi.fn()
const mockLogInfo = vi.fn()
const mockLogError = vi.fn()
const mockConfig = {}

vi.mock('../../../../../src/config/config.js', () => ({
  config: { get: (key) => mockConfig[key] }
}))

vi.mock('../../../../../src/plugins/auth.js', () => ({ jwksUri }))

vi.mock('../../../../../src/common/helpers/logging/logger.js', () => ({
  createLogger: () => ({ info: mockLogInfo, error: mockLogError })
}))

const { healthCheck } = await import('../../../../../src/common/helpers/health/entra.js')

const jsonResponse = (body, status = 200) => new Response(JSON.stringify(body), { status })

describe('entra health check', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubGlobal('fetch', mockFetch)
    mockConfig['auth.enabled'] = true
    mockConfig['auth.tenant'] = 'test-tenant'
    mockConfig['auth.jwksTimeoutMs'] = 10000
    mockFetch.mockResolvedValue(jsonResponse({ keys: [{ kid: 'key-1' }] }))
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  test('should fetch the jwks keys and log success', async () => {
    // act
    await healthCheck()

    // assert
    expect(mockFetch).toHaveBeenCalledWith(jwksUri, { signal: expect.any(AbortSignal) })
    expect(mockLogInfo).toHaveBeenCalledWith('SUCCESS: Fetched Entra JWKS keys')
    expect(mockLogError).not.toHaveBeenCalled()
  })

  test('should skip the check when auth is disabled', async () => {
    // arrange
    mockConfig['auth.enabled'] = false

    // act
    await healthCheck()

    // assert
    expect(mockFetch).not.toHaveBeenCalled()
    expect(mockLogInfo).toHaveBeenCalledWith('Skipping Entra JWKS health check: auth is disabled')
  })

  test('should fail without calling entra when the tenant is not set', async () => {
    // arrange
    mockConfig['auth.tenant'] = null

    // act / assert
    await expect(healthCheck()).rejects.toThrow('AUTH_TENANT_ID is not set')
    expect(mockFetch).not.toHaveBeenCalled()
    expect(mockLogError).toHaveBeenCalledWith(expect.any(Error), 'Error fetching Entra JWKS keys')
  })

  test('should log and rethrow when entra cannot be reached', async () => {
    // arrange
    const error = new TypeError('fetch failed')
    mockFetch.mockRejectedValueOnce(error)

    // act / assert
    await expect(healthCheck()).rejects.toThrow(error)
    expect(mockLogError).toHaveBeenCalledWith(error, 'Error fetching Entra JWKS keys')
  })

  test('should give up when entra does not respond within the timeout', async () => {
    // arrange
    mockConfig['auth.jwksTimeoutMs'] = 10
    mockFetch.mockImplementationOnce((_uri, { signal }) => new Promise((_resolve, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason))
    }))

    // act / assert
    await expect(healthCheck()).rejects.toMatchObject({ name: 'TimeoutError' })
    expect(mockLogError).toHaveBeenCalledWith(expect.any(Error), 'Error fetching Entra JWKS keys')
  })

  test('should fail when entra returns an error status', async () => {
    // arrange
    mockFetch.mockResolvedValueOnce(jsonResponse({ error: 'invalid_tenant' }, 400))

    // act / assert
    await expect(healthCheck()).rejects.toThrow('Entra JWKS endpoint returned status 400')
    expect(mockLogError).toHaveBeenCalledWith(expect.any(Error), 'Error fetching Entra JWKS keys')
  })

  test.each([
    ['has no keys property', {}],
    ['has a keys property that is not an array', { keys: 'key-1' }],
    ['has an empty keys array', { keys: [] }],
    ['has no key with a kid', { keys: [{ kty: 'RSA' }] }]
  ])('should fail when the response %s', async (_description, body) => {
    // arrange
    mockFetch.mockResolvedValueOnce(jsonResponse(body))

    // act / assert
    await expect(healthCheck()).rejects.toThrow('Entra JWKS response does not contain any keys with a kid')
    expect(mockLogError).toHaveBeenCalledWith(expect.any(Error), 'Error fetching Entra JWKS keys')
  })
})
