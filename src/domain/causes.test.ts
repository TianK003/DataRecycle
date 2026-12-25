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
    const words = [
      'matching server', 'the Tor server that the traffic goes to',
      'servers of Google and BlackBerry that help two devices find each other', 'the person you help',
      'your internet provider', 'Websites do not',
    ];
    for (const word of words) expect(agreement).toContain(word);
  });

  it('warns that a relay can use a lot of data', () => {
    // Several GB for one busy person, and almost nothing on other days.
    expect(CAUSE_INFO.relay.expected).toBe('Up to several GB a day');
    const agreement = JSON.stringify(CAUSE_INFO.relay.points);
    for (const words of ['changes a lot from day to day', '1 GB an hour', 'gone in an afternoon', 'stops at your allowance']) {
      expect(agreement).toContain(words);
    }
  });

  it('says that science is public forever, from 16 years on, and what it costs', () => {
    const agreement = JSON.stringify(CAUSE_INFO.science.points);
    for (const word of ['forever', 'anyone can see them and use them', '16 or older', '160 MB at 60 Mbps', 'several GB a day', '10 days']) {
      expect(agreement).toContain(word);
    }
    expect(CAUSE_INFO.science.links.map((link) => link.url)).toEqual([
      'https://www.measurementlab.net/privacy/',
      'https://github.com/TianK003/DataRecycle/blob/main/PRIVACY.md',
    ]);
  });

  it.each(CAUSES)('%s links to our privacy policy', (cause) => {
    expect(CAUSE_INFO[cause].links.map((link) => link.url)).toContain(
      'https://github.com/TianK003/DataRecycle/blob/main/PRIVACY.md',
    );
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
      describeGive(science, DEFAULT_CHOICES),
      describeGive({ ...science, phase: 'ready' }, DEFAULT_CHOICES),
      describeGive({ ...science, phase: 'ready', nextTestAt: 1_800_000_000_000 }, DEFAULT_CHOICES),
    ]);
    expect(texts).not.toMatch(/badge|streak|reward|prize|\bwin|great|thank|well done|!/i);
  });
});

describe('what Loop is doing', () => {
  /** What the user can do, or what Loop waits for. */
  const ADVICE: Record<RestReason, RegExp> = {
    restarted: /Tap Carry on/,
    burning: /carries on when it ends or you stop it/,
    country: /Pick another cause/,
    no_network: /Turn on Wi-Fi or mobile data/,
    vpn: /Turn it off/,
    roaming: /Connect to Wi-Fi/,
    metered_wifi: /Connect to another one/,
    data_saver: /Turn it off or connect to Wi-Fi/,
    network_off: /when your phone uses mobile data/,
    allowance_used: /when your phone uses mobile data, or from your renewal day/,
    too_hot: /Let it cool down/,
    battery_low: /Plug in/,
    not_charging: /Plug in/,
    unavailable: /leave it on/,
  };
  const rest = (reason: RestReason | null, more: Partial<GiveStatus> = {}, choices = DEFAULT_CHOICES) =>
    describeRest({ ...ON, phase: 'resting', reason, ...more }, choices);

  it.each(Object.entries(ADVICE))('says what to do about %s, in a few words', (reason, advice) => {
    const text = rest(reason as RestReason);
    expect(text).toMatch(advice);
    expect(text.length).toBeLessThanOrEqual(130);
  });

  it('says that a Burn run holds up giving even while it waits itself', () => {
    expect(rest('burning')).toMatch(/run or speed test is going on/);
    expect(rest('burning')).not.toMatch(/using data/);
  });

  it('only sends the user to the other network when Loop can give there', () => {
    const none = { ...DEFAULT_CHOICES, mobileBytes: 0, wifiBytes: 0 };
    expect(rest('network_off', {}, none)).toBe('Giving over Wi-Fi is off. Pick an amount for it in settings.');
    expect(rest('network_off', { network: 'mobile' })).toBe(
      'Giving over mobile data is off. Loop carries on when your phone uses Wi-Fi.',
    );
    const used = rest('allowance_used', { mobileUsed: 5e9 });
    expect(used).toBe(
      "This month's Wi-Fi allowance is used up. Loop carries on from your renewal day, or when you raise it in settings.",
    );
  });

  it('knows that science stops before everything is used up', () => {
    const science = (mobileUsed: number) => rest('allowance_used', { cause: 'science', wifiUsed: 49.8e9, mobileUsed });
    expect(science(0)).toMatch(/^Too little of the Wi-Fi allowance is left for a speed test\./);
    expect(science(4.65e9)).toMatch(/uses mobile data/);
    // 340 MB are not enough for a whole test either.
    expect(science(4.66e9)).not.toMatch(/uses mobile data/);
    expect(rest('allowance_used', { cause: 'relay', mobileUsed: 4.66e9 })).toMatch(/uses mobile data/);
  });

  it('counts the people it helps', () => {
    expect(describeGive(ON, DEFAULT_CHOICES).title).toBe('2 people are getting through');
    expect(describeGive({ ...ON, helpingNow: 1 }, DEFAULT_CHOICES).title).toBe('1 person is getting through');
    expect(describeGive({ ...ON, cause: 'library', helpingNow: 1 }, DEFAULT_CHOICES).title).toBe('Sharing with 1 person');
    expect(describeGive(ON, DEFAULT_CHOICES).detail).toBe('Giving over Wi-Fi');
    expect(describeGive({ ...ON, network: 'mobile' }, DEFAULT_CHOICES).detail).toBe('Giving over mobile data');
  });

  it.each(CAUSES)('%s makes waiting sound normal', (cause) => {
    const { title, detail } = describeGive({ ...ON, cause, phase: 'ready', helpingNow: 0 }, DEFAULT_CHOICES);
    expect(title).toBe('Ready to help');
    expect(detail).not.toMatch(/error|fail|wrong|cannot|could not/i);
    // One line on a small phone, like the text while giving. Loop changes between the two all day long.
    expect(detail.length).toBeLessThanOrEqual(36);
  });

  it('says when the next speed test is', () => {
    const nextTestAt = new Date(2026, 11, 25, 14, 30).getTime();
    expect(describeGive({ ...ON, cause: 'science', phase: 'ready', nextTestAt }, DEFAULT_CHOICES).detail).toMatch(/30/);
  });

  it('puts the reason under a sleeping Loop', () => {
    const resting: GiveStatus = { ...ON, phase: 'resting', reason: 'vpn' };
    expect(describeGive(resting, DEFAULT_CHOICES)).toEqual({
      title: 'Loop is asleep',
      detail: 'Your VPN is on. Turn it off to carry on.',
    });
    expect(describeGive({ ...resting, reason: null }, DEFAULT_CHOICES).detail).toMatch(/carries on/);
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
