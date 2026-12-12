import http from 'node:http'
import { once } from 'node:events'
import type { AddressInfo } from 'node:net'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { startStandaloneChrome } from './helpers.js'

const BROWSERS = {
    chrome: { browserName: 'chrome', 'goog:chromeOptions': { args: ['headless', 'disable-gpu'] } },
    firefox: { browserName: 'firefox', 'moz:firefoxOptions': { args: ['-headless'] } }
}
const MODES = {
    classic: { 'wdio:enforceWebDriverClassic': true },
    bidi: { webSocketUrl: true }
} as const

let server: http.Server
let url: string

beforeAll(async () => {
    server = http.createServer((_, res) => res.end('<title>cookie partitions</title>')).listen(0, '127.0.0.1')
    await once(server, 'listening')
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`
})

afterAll(() => server?.close())

describe.each(Object.entries(BROWSERS))('cookies in %s', (_, capabilities) => {
    describe.each(Object.entries(MODES))('%s', (mode, protocol) => {
        let browser: WebdriverIO.Browser

        beforeAll(async () => {
            browser = await startStandaloneChrome({ logLevel: 'warn', capabilities: { ...capabilities, ...protocol } })
        })
        afterAll(async () => {
            await browser?.deleteSession()
        })

        it.runIf(mode === 'bidi')('reads an explicit partition before navigation with legacy filters', async () => {
            const partition = { type: 'storageKey', sourceOrigin: 'https://cookies.test' } as const
            const name = 'partition-probe'
            await browser.storageSetCookie({
                cookie: { name, value: { type: 'string', value: 'synthetic' }, domain: 'cookies.test', path: '/', secure: true, sameSite: 'none' },
                partition
            })
            try {
                for (const origin of [partition.sourceOrigin, null]) {
                    for (const filter of [undefined, name, [name], { name }]) {
                        const cookies = await browser.getCookies(filter, origin)
                        expect(cookies.find((cookie) => cookie.name === name)?.value).toBe('synthetic')
                    }
                }
            } finally {
                await browser.storageDeleteCookies({ filter: { name }, partition })
            }
        })

        it.runIf(mode === 'bidi')('keeps an empty explicit partition on a populated page', async () => {
            await browser.url(url)
            await browser.addCookie({ name: 'focused-probe', value: 'synthetic' })
            try {
                expect((await browser.getAllCookies()).map((cookie) => cookie.name)).toContain('focused-probe')
                const sourceOrigin = 'https://unused.test'
                expect((await browser.storageGetCookies({ partition: { type: 'storageKey', sourceOrigin } })).cookies).toEqual([])
                expect(await browser.getCookies(undefined, sourceOrigin)).toEqual([])
            } finally {
                await browser.deleteCookie('focused-probe')
            }
        })

        it('preserves string, single-name, multiple-name and object filters', async () => {
            await browser.url(url)
            await browser.addCookie({ name: 'first-probe', value: 'first' })
            await browser.addCookie({ name: 'second-probe', value: 'second' })
            try {
                for (const filter of ['first-probe', ['first-probe'], { name: 'first-probe' }]) {
                    expect((await browser.getCookies(filter)).map((cookie) => cookie.name)).toEqual(['first-probe'])
                }
                const names = (await browser.getCookies(['first-probe', 'second-probe'])).map((cookie) => cookie.name).sort()
                expect(names).toEqual(['first-probe', 'second-probe'])
            } finally {
                await browser.deleteAllCookies()
            }
        })
    })
})
