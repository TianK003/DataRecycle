import type { NetworkKind } from '../../modules/burn-engine';
import type { Cause, GiveOptions, GivePhase, GiveStatus, RestReason } from '../../modules/burn-engine/give';
import { NETWORK_NAMES } from './messages';
import { BYTES_PER_GB, formatBytes, gbToBytes } from './units';

/** Their order in the house. */
export const CAUSES: readonly Cause[] = ['relay', 'science', 'library'];

type CauseInfo = {
  title: string;
  about: string;
  /** Data a day. Estimates. */
  expected: string;
  /** What the user agrees to before the first start. */
  points: readonly { title: string; text: string }[];
  links: readonly { label: string; url: string }[];
};

export const CAUSE_INFO: Record<Cause, CauseInfo> = {
  relay: {
    title: 'Open internet',
    about: 'Help people in censored countries get online.',
    expected: 'About 0.7 GB a day',
    points: [
      {
        title: 'What Loop does',
        text:
          'Some countries block large parts of the internet. Loop passes data on for people there, so that they can reach ' +
          'the Tor network. The project behind it is called Snowflake.',
      },
      {
        title: 'Who sees your IP address',
        text: "Tor's matching server, the person you help and your internet provider see your IP address. Websites do not.",
      },
      {
        title: 'The risk',
        text:
          'Your internet provider may notice that you run a relay. If that could get you into trouble where you are, ' +
          'pick another cause.',
      },
      { title: 'Data', text: 'About 0.7 GB a day, less on mobile data. Downloads and uploads both count.' },
    ],
    links: [],
  },
  science: {
    title: 'Internet science',
    about: 'Run up to 4 speed tests a day for researchers.',
    expected: 'About 0.5 GB a day',
    points: [
      {
        title: 'What Loop does',
        text:
          'Loop runs up to 4 speed tests a day at random times for M-Lab, a project that studies how good internet ' +
          'connections are.',
      },
      {
        title: 'What becomes public',
        text:
          'M-Lab publishes your IP address, the time and the results. They stay public forever and anyone can see them. ' +
          'You can stop at any time, but what is published cannot be taken back.',
      },
      { title: 'Your age', text: 'You must be 16 or older. By agreeing you confirm that you are.' },
      {
        title: 'Data',
        text:
          'One test takes about 160 MB at 60 Mbps, which makes about 0.5 GB a day. On very fast lines it can be several ' +
          'GB a day. 5 GB of mobile data lasts about 10 days. Downloads and uploads both count.',
      },
    ],
    links: [
      { label: "M-Lab's privacy policy", url: 'https://www.measurementlab.net/privacy/' },
      {
        label: "DataRecycle's privacy policy",
        url: 'https://github.com/TianK003/DataRecycle/blob/main/PRIVACY.md',
      },
    ],
  },
  library: {
    title: 'Free library',
    about: 'Share offline Wikipedia and medical guides.',
    expected: 'Up to 0.5 GB a day',
    points: [
      {
        title: 'What Loop does',
        text:
          'Loop fills a shelf on your phone with free files, such as offline Wikipedia and medical guides, and shares ' +
          'them with others over BitTorrent.',
      },
      {
        title: 'Who sees what',
        text: 'Your IP address and the files you share are visible to anyone.',
      },
      {
        title: 'The risk',
        text: 'Your carrier, school or employer may not allow BitTorrent, even for legal files like these.',
      },
      {
        title: 'Data',
        text:
          'Files are downloaded over Wi-Fi first, up to the size of the shelf. After that it is up to 0.5 GB a day. ' +
          'Downloads and uploads both count.',
      },
    ],
    links: [],
  },
};

/** What the relay's room says where relaying may be unsafe. */
export const RELAY_COUNTRY = {
  off: 'Closed. Running a relay could put you at risk where you are.',
  warn: 'Take care. Running a relay may be risky where you are.',
};

const REST_REASONS: Record<RestReason, string> = {
  restarted: 'Your phone was restarted, so Loop asks first. Tap Carry on to give again.',
  burning: 'Burn mode is using data. Loop carries on when it is done.',
  country: 'The relay is off in the country of your SIM card or network, to keep you safe. Pick another cause.',
  no_network: 'No internet. Turn on Wi-Fi or mobile data to carry on.',
  vpn: 'Your VPN is on. Turn it off to carry on.',
  roaming: 'You are roaming, which could cost money. Connect to Wi-Fi to carry on.',
  metered_wifi: 'This Wi-Fi is metered, like most phone hotspots. Connect to another one to carry on.',
  data_saver: 'Data Saver is on. Turn it off or connect to Wi-Fi to carry on.',
  network_off: 'You gave this network no allowance. Switch to the other one, or change it in settings.',
  allowance_used: "This month's allowance is used up. Loop carries on from your renewal day, or when you raise it in settings.",
  too_hot: 'Your phone is hot. Let it cool down, and Loop carries on.',
  battery_low: 'Battery is below 30%. Plug in to carry on.',
  not_charging: 'Loop only gives while your phone is charging. Plug in to carry on.',
  // Also when Android does not count the app's data, so it does not blame the project.
  unavailable: 'Loop cannot get to work right now. It keeps trying by itself, so you can leave it on.',
};

export const describeRest = (reason: RestReason | null): string =>
  REST_REASONS[reason as RestReason] ?? 'Loop carries on by itself. You can leave it on.';

const people = (count: number) => (count === 1 ? '1 person' : `${count} people`);

const clock = (time: number) => new Date(time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

/** What Loop is up to while a cause is on. Waiting is normal, so it must not sound like a fault. */
export function describeGive(status: GiveStatus): { title: string; detail: string } {
  const { phase, cause, helpingNow, network, nextTestAt } = status;
  if (phase === 'resting') return { title: 'Loop is asleep', detail: describeRest(status.reason) };
  if (phase === 'giving') {
    const helped = people(Math.max(1, helpingNow));
    const title = {
      relay: `${helped} ${helpingNow > 1 ? 'are' : 'is'} getting through`,
      science: 'Running a speed test',
      library: `Sharing with ${helped}`,
    }[cause ?? 'relay'];
    return { title, detail: network ? `Giving over ${NETWORK_NAMES[network]}` : 'Giving' };
  }
  const detail = {
    relay: 'Nobody needs help right now, which is normal.',
    science: nextTestAt === null ? 'Tests come at random times.' : `The next test is around ${clock(nextTestAt)}.`,
    library: 'Loop looks after the shelf and waits for readers.',
  }[cause ?? 'relay'];
  return { title: 'Ready to help', detail };
}

export function roofHeadline(phase: GivePhase): string {
  if (phase === 'off') return 'Where should Loop go?';
  return phase === 'resting' ? 'Loop is taking a nap' : 'Loop is on duty';
}

/** Everything the user can choose for giving, apart from the cause. */
export type Choices = Omit<GiveOptions, 'cause'>;

/** Allowances a month. 0 means off. */
export const MOBILE_GB_CHOICES = [0, 1, 2, 5, 10, 20, 50];
export const WIFI_GB_CHOICES = [0, 10, 20, 50, 100, 200];
export const SHELF_GB_CHOICES = [1, 2, 5, 10];

export const DEFAULT_CHOICES: Choices = {
  mobileBytes: gbToBytes(5),
  wifiBytes: gbToBytes(50),
  renewalDay: 1,
  onlyCharging: false,
  shelfBytes: gbToBytes(2),
};

export const nothingToGive = (choices: Choices) => choices.mobileBytes === 0 && choices.wifiBytes === 0;

export const sameChoices = (a: Choices, b: Choices) =>
  (Object.keys(DEFAULT_CHOICES) as (keyof Choices)[]).every((key) => a[key] === b[key]);

/** Without a network, Loop is green and the house speaks of mobile data. */
export const networkInUse = (status: GiveStatus): NetworkKind => status.network ?? 'mobile';

/** This month's use of the network that the phone is on, and its share of the allowance from 0 to 1. */
export function monthUse(status: GiveStatus, choices: Choices): { text: string; share: number } {
  const wifi = networkInUse(status) === 'wifi';
  const used = wifi ? status.wifiUsed : status.mobileUsed;
  const allowance = wifi ? choices.wifiBytes : choices.mobileBytes;
  const start = `${wifi ? 'Wi-Fi' : 'Mobile data'} this month: ${formatBytes(used)}`;
  if (allowance === 0) return { text: `${start}, now off`, share: 0 };
  return { text: `${start} of ${allowance / BYTES_PER_GB} GB`, share: Math.min(1, used / allowance) };
}
