import { describe, it, expect, vi } from 'vitest';
import { fetchLocalSponsorship } from './localD1Client';
function response(body: unknown, status = 200) {
  const mock = vi.fn(async () => ({ status, ok: status >= 200 && status < 300, json: async () => body }));
  return { mock, fetcher: mock as unknown as typeof fetch };
}
const item = { edition_slug: 'latest', edition_year: 2024, edition_month: 2, edition_number: 2, sponsor_name: 'Marca', sponsor_logo: null };
describe('local synthetic sponsorship', () => {
  it('encodes slug, omits credentials and whitelists fields', async () => {
    const { mock, fetcher } = response({ sponsorship: { ...item, extra: 'ignored' } });
    expect(await fetchLocalSponsorship('a/b ?', fetcher)).toEqual(item);
    expect(mock).toHaveBeenCalledWith('/_d1/api/sponsorship/a%2Fb%20%3F', { credentials: 'omit', headers: { Accept: 'application/json' } });
  });
  it('distinguishes absence from errors or malformed data', async () => {
    expect(await fetchLocalSponsorship('a', response({ sponsorship: null }).fetcher)).toBeNull();
    await expect(fetchLocalSponsorship('a', response({}, 500).fetcher)).rejects.toThrow('request failed');
    for (const body of [{}, { sponsorship: {} }, { sponsorship: { ...item, edition_month: 13 } }, { sponsorship: { ...item, sponsor_name: 4 } }, { sponsorship: { ...item, edition_number: '2' } }]) {
      await expect(fetchLocalSponsorship('a', response(body).fetcher)).rejects.toThrow('Invalid local sponsorship');
    }
  });
});
