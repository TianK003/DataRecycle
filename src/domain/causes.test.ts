import type { GiveStatus, RestReason } from '../../modules/burn-engine/give';
import {
  CAUSE_INFO,
  CAUSES,
  DEFAULT_CHOICES,
  describeGive,
  describeRest,
  MOBILE_GB_CHOICES,
  monthUse,
  nothingToGive,
  roofHeadline,
  SHELF_GB_CHOICES,
  WIFI_GB_CHOICES,
} from './causes';

const REASONS: RestReason[] = [
  'restarted', 'burning', 'country', 'no_network', 'vpn', 'roaming', 'metered_wifi', 'data_saver', 'network_off',
  'allowance_used', 'too_hot', 'battery_low', 'not_charging', 'unavailable',
];

const ON: GiveStatus = {
  phase: 'giving', cause: 'relay', reason: null, network: 'wifi', bytesPerSecond: 0, mobileUsed: 0.4e9, wifiUsed: 3.2e9,
  helpingNow: 2, nextTestAt: null,
};

describe('causes', () => {
  it.each(CAUSES)('%s says what it does, what it uses and what to agree to', (cause) => {
    const info = CAUSE_INFO[cause];
    expect(info.title).toBeTruthy();
    expect(info.about).toMatch(/\.$/);
    expect(info.expected).toMatch(/GB a day$/);
    expect(info.points.length).toBeGreaterThanOrEqual(3);
    for (const point of info.points) {
      expect(point.title).toBeTruthy();
      expect(point.text).toMatch(/\.$/);
    }
    const agreement = info.points.map((point) => point.text).join(' ');
    expect(agreement).toContain('IP address');
    expect(agreement).toMatch(/ownloads and uploads both count/);
    // Nothing about risks is said with a cheer.
    expect(agreement).not.toContain('!');
  });

  it('names who sees the IP address of a relay', () => {
    const agreement = JSON.stringify(CAUSE_INFO.relay.points);
    for (const word of ['matching server', 'person you help', 'internet provider', 'Websites do not', 'less on mobile data']) {
      expect(agreement).toContain(word);
    }
  });

  it('says that science is public forever, from 16 years on, and what it costs', () => {
    const agreement = JSON.stringify(CAUSE_INFO.science.points);
    for (const word of ['forever', 'anyone can see', '16 or older', '160 MB at 60 Mbps', 'several GB a day', '10 days']) {
      expect(agreement).toContain(word);
    }
    expect(CAUSE_INFO.science.links.map((link) => link.url)).toEqual([
      'https://www.measurementlab.net/privacy/',
      'https://github.com/TianK003/DataRecycle/blob/main/PRIVACY.md',
    ]);
  });

  it('says that library files are public and that BitTorrent may not be allowed', () => {
    const agreement = JSON.stringify(CAUSE_INFO.library.points);
    for (const word of ['visible to anyone', 'carrier, school or employer', 'BitTorrent', 'over Wi-Fi first']) {
      expect(agreement).toContain(word);
    }
  });

  it('never makes a prize of science', () => {
    const science: GiveStatus = { ...ON, cause: 'science' };
    const texts = JSON.stringify([
      CAUSE_INFO.science,
      describeGive(science),
      describeGive({ ...science, phase: 'ready' }),
      describeGive({ ...science, phase: 'ready', nextTestAt: 1_800_000_000_000 }),
    ]);
    expect(texts).not.toMatch(/badge|streak|reward|prize|\bwin|great|thank|well done|!/i);
  });
});

describe('what Loop is doing', () => {
  it('has its own text for every reason to rest, which says what to do', () => {
    const texts = REASONS.map(describeRest);
    expect(new Set(texts).size).toBe(REASONS.length);
    const advice = /tap|turn|connect|switch|pick|raise|plug|let it cool|leave it on|carries on/i;
    for (const text of texts) expect(text).toMatch(advice);
  });

  it('counts the people it helps', () => {
    expect(describeGive(ON).title).toBe('2 people are getting through');
    expect(describeGive({ ...ON, helpingNow: 1 }).title).toBe('1 person is getting through');
    expect(describeGive({ ...ON, cause: 'library', helpingNow: 1 }).title).toBe('Sharing with 1 person');
    expect(describeGive(ON).detail).toBe('Giving over Wi-Fi');
    expect(describeGive({ ...ON, network: 'mobile' }).detail).toBe('Giving over mobile data');
  });

  it.each(CAUSES)('%s makes waiting sound normal', (cause) => {
    const { title, detail } = describeGive({ ...ON, cause, phase: 'ready', helpingNow: 0 });
    expect(title).toBe('Ready to help');
    expect(detail).not.toMatch(/error|fail|wrong|cannot|could not/i);
    // One line on a small phone, like the text while giving. Loop changes between the two all day long.
    expect(detail.length).toBeLessThanOrEqual(36);
  });

  it('says when the next speed test is', () => {
    const nextTestAt = new Date(2026, 11, 25, 14, 30).getTime();
    expect(describeGive({ ...ON, cause: 'science', phase: 'ready', nextTestAt }).detail).toMatch(/30/);
  });

  it('puts the reason under a sleeping Loop', () => {
    const resting: GiveStatus = { ...ON, phase: 'resting', reason: 'vpn' };
    expect(describeGive(resting)).toEqual({ title: 'Loop is asleep', detail: describeRest('vpn') });
    expect(describeGive({ ...resting, reason: null }).detail).toMatch(/carries on/);
  });

  it('has a headline for the roof', () => {
    expect(roofHeadline('off')).toBe('Where should Loop go?');
    expect(roofHeadline('ready')).toBe(roofHeadline('giving'));
    expect(roofHeadline('resting')).not.toBe(roofHeadline('giving'));
  });
});

describe('allowances', () => {
  it('are prefilled with one of the choices', () => {
    expect(DEFAULT_CHOICES).toMatchObject({ mobileBytes: 5e9, wifiBytes: 50e9, shelfBytes: 2e9, renewalDay: 1 });
    expect(MOBILE_GB_CHOICES).toEqual([0, 1, 2, 5, 10, 20, 50]);
    expect(WIFI_GB_CHOICES).toEqual([0, 10, 20, 50, 100, 200]);
    expect(SHELF_GB_CHOICES).toEqual([1, 2, 5, 10]);
  });

  it('know when there is nothing to give', () => {
    expect(nothingToGive({ ...DEFAULT_CHOICES, mobileBytes: 0 })).toBe(false);
    expect(nothingToGive({ ...DEFAULT_CHOICES, mobileBytes: 0, wifiBytes: 0 })).toBe(true);
  });

  it('show the month of the network in use', () => {
    expect(monthUse(ON, DEFAULT_CHOICES)).toEqual({ text: 'Wi-Fi this month: 3.2 GB of 50 GB', share: 0.064 });
    // The same network as Loop's colour when the phone has none.
    expect(monthUse({ ...ON, network: null }, DEFAULT_CHOICES)).toEqual({
      text: 'Mobile data this month: 400 MB of 5 GB',
      share: 0.08,
    });
  });

  it('cope with an allowance that is off or lower than what is used', () => {
    const wifi = (wifiBytes: number) => monthUse(ON, { ...DEFAULT_CHOICES, wifiBytes });
    expect(wifi(0)).toEqual({ text: 'Wi-Fi this month: 3.2 GB, now off', share: 0 });
    expect(wifi(1e9).share).toBe(1);
  });
});
