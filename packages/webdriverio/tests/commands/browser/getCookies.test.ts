import path from 'node:path'
import { expect, describe, it, vi, afterEach, beforeEach, beforeAll, type MockInstance } from 'vitest'
import { remote } from '../../../src/index.js'

vi.mock('fetch')
vi.mock('@wdio/logger', () => import(path.join(process.cwd(), '__mocks__', '@wdio/logger')))

describe('getCookies', () => {
    let browser: WebdriverIO.Browser

    describe('classic', () => {
        beforeAll(async () => {
            browser = await remote({
                baseUrl: 'http://foobar.com',
                capabilities: {
                    browserName: 'foobar'
                }
            })
        })

        beforeEach(() => {
            vi.mocked(fetch).mockClear()
        })

        it('should return all cookies', async () => {
            const cookies = await browser.getCookies()
            expect(vi.mocked(fetch).mock.calls[0][1]!.method).toBe('GET')
            // @ts-expect-error mock implementation
            expect(vi.mocked(fetch).mock.calls[0][0]!.pathname)
                .toBe('/session/foobar-123/cookie')
            expect(cookies).toEqual([
                { name: 'cookie1', value: 'dummy-value-1' },
                { name: 'cookie2', value: 'dummy-value-2' },
                { name: 'cookie3', value: 'dummy-value-3' },
            ])
        })

        it('should support passing a string', async () => {
            const cookies = await browser.getCookies('cookie1')

            expect(vi.mocked(fetch).mock.calls[0][1]!.method).toBe('GET')
            // @ts-expect-error mock implementation
            expect(vi.mocked(fetch).mock.calls[0][0]!.pathname)
                .toBe('/session/foobar-123/cookie')
            expect(cookies).toEqual([{ name: 'cookie1', value: 'dummy-value-1' }])
        })

        it('should support passing a array with strings', async () => {
            const cookies = await browser.getCookies(['cookie1'])

            expect(vi.mocked(fetch).mock.calls[0][1]!.method).toBe('GET')
            // @ts-expect-error mock implementation
            expect(vi.mocked(fetch).mock.calls[0][0]!.pathname)
                .toBe('/session/foobar-123/cookie')
            expect(cookies).toEqual([{ name: 'cookie1', value: 'dummy-value-1' }])
        })

        it('should get all cookies and filter out cookies that match by name', async () => {
            const cookieNames = ['cookie1', 'doesn-not-exist', 'cookie3']
            const cookies = await browser.getCookies(cookieNames)

            expect(vi.mocked(fetch).mock.calls[0][1]!.method).toBe('GET')
            // @ts-expect-error mock implementation
            expect(vi.mocked(fetch).mock.calls[0][0]!.pathname)
                .toBe('/session/foobar-123/cookie')
            expect(cookies).toEqual([
                { name: 'cookie1', value: 'dummy-value-1' },
                { name: 'cookie3', value: 'dummy-value-3' },
            ])
        })

        it('should require all attributes in an object filter to match', async () => {
            vi.mocked(fetch).setMockResponse([[
                { name: 'session', value: 'matching', domain: 'webdriver.io' },
                { name: 'session', value: 'wrong-domain', domain: 'example.com' },
                { name: 'another', value: 'wrong-name', domain: 'webdriver.io' },
            ]])

            const cookies = await browser.getCookies({
                name: 'session',
                domain: 'webdriver.io'
            })

            expect(cookies).toEqual([
                { name: 'session', value: 'matching', domain: 'webdriver.io' }
            ])
        })

        it('should decode base64 values in an object filter', async () => {
            vi.mocked(fetch).setMockResponse([[
                { name: 'session', value: 'matching', domain: 'webdriver.io' },
            ]])

            const cookies = await browser.getCookies({
                name: 'session',
                value: { type: 'base64', value: btoa('matching') },
                domain: 'webdriver.io'
            })

            expect(cookies).toEqual([
                { name: 'session', value: 'matching', domain: 'webdriver.io' }
            ])
        })

        it('should throw error if invalid arguments are passed', async () => {
            // @ts-ignore test invalid input
            const cookies = await browser.getCookies([2])
            expect(cookies).toEqual([])
        })

        it('should not throw for an invalid cookie value filter', async () => {
            // @ts-expect-error test invalid input
            const cookies = await browser.getCookies({ value: null })
            expect(cookies).toEqual([])
        })

        afterEach(() => {
            vi.mocked(fetch).mockClear()
        })
    })

    describe('bidi', () => {
        let storageGetCookies: MockInstance

        beforeAll(async () => {
            browser = await remote({
                baseUrl: 'http://foobar.com',
                capabilities: {
                    browserName: 'bidi'
                }
            })

            storageGetCookies =  vi.spyOn(browser, 'storageGetCookies')
            storageGetCookies.mockImplementation((() => ({
                cookies: [{
                    name: 'cookie',
                    value: {
                        type: 'base64',
                        value: btoa('hello world')
                    }
                }]
            }) as any))
            vi.spyOn(browser, 'getUrl').mockResolvedValue('https://webdriver.io')
        })

        beforeEach(() => {
            vi.mocked(fetch).mockClear()
            storageGetCookies.mockClear()
        })

        describe.each([
            { description: 'no filter', filter: undefined },
            { description: 'a string filter', filter: 'cookie' },
            { description: 'a single-name array', filter: ['cookie'] },
            { description: 'an object filter', filter: { name: 'cookie' } }
        ])('with $description', ({ filter }) => {
            it.each(['https://other.example', null])('should read an explicit partition on about:blank (%s)', async (sourceOrigin) => {
                vi.mocked(browser.getUrl).mockResolvedValue('about:blank')
                const getAllCookies = vi.spyOn(browser, 'getAllCookies')
                getAllCookies.mockClear()
                try {
                    const cookies = await browser.getCookies(filter, sourceOrigin)
                    expect(cookies).toEqual([{ name: 'cookie', value: 'hello world' }])
                    expect(storageGetCookies).toBeCalledWith({
                        ...(sourceOrigin === null ? {} : { partition: { type: 'storageKey', sourceOrigin } }),
                        ...(filter === undefined ? {} : { filter: { name: 'cookie' } })
                    })
                    expect(getAllCookies).not.toBeCalled()
                } finally {
                    vi.mocked(browser.getUrl).mockResolvedValue('https://webdriver.io')
                }
            })
        })

        it.each(['https://other.example', null])('should keep an empty explicit partition (%s)', async (sourceOrigin) => {
            storageGetCookies.mockResolvedValueOnce({ cookies: [] })
            const getAllCookies = vi.spyOn(browser, 'getAllCookies')
            getAllCookies.mockClear()
            expect(await browser.getCookies(undefined, sourceOrigin)).toEqual([])
            expect(getAllCookies).not.toBeCalled()
        })

        it.each(['https://other.example', null])('should propagate an explicit partition error (%s)', async (sourceOrigin) => {
            storageGetCookies.mockRejectedValueOnce(new Error('no such storage partition'))
            const getAllCookies = vi.spyOn(browser, 'getAllCookies')
            getAllCookies.mockClear()
            await expect(browser.getCookies(undefined, sourceOrigin)).rejects.toThrow('no such storage partition')
            expect(getAllCookies).not.toBeCalled()
        })

        it('should keep the Classic fallback for an implicit empty partition', async () => {
            storageGetCookies.mockResolvedValueOnce({ cookies: [] })
            const getAllCookies = vi.spyOn(browser, 'getAllCookies')
            getAllCookies.mockClear()
            const cookies = await browser.getCookies()
            expect(getAllCookies).toHaveBeenCalledOnce()
            expect(cookies).toHaveLength(3)
        })

        it('should keep multiple-name arrays on the Classic path', async () => {
            const getAllCookies = vi.spyOn(browser, 'getAllCookies')
            getAllCookies.mockClear()
            const cookies = await browser.getCookies(['cookie1', 'cookie3'], 'https://other.example')
            expect(cookies.map((cookie) => cookie.name)).toEqual(['cookie1', 'cookie3'])
            expect(getAllCookies).toHaveBeenCalledOnce()
            expect(storageGetCookies).not.toBeCalled()
        })

        it('should return all cookies', async () => {
            const cookies = await browser.getCookies()
            expect(storageGetCookies).toBeCalledTimes(1)
            expect(storageGetCookies).toBeCalledWith({
                partition: {
                    type: 'storageKey',
                    sourceOrigin: 'https://webdriver.io'
                }
            })
            expect(cookies).toEqual([
                {
                    name: 'cookie',
                    value: 'hello world'
                }
            ])
        })

        afterEach(() => {
            vi.mocked(fetch).mockClear()
        })
    })
})
